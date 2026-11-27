"""Validate Rescue source meshes or exported GLBs before including them in the site."""
import argparse
import json
from math import isfinite
from pathlib import Path
import struct
import sys

import bpy


def validate_blend():
    scene = bpy.context.scene
    if abs(scene.unit_settings.scale_length - 1.0) > .0001:
        raise ValueError("Rescue sources must use 1 meter per unit")
    result = {}
    for index in range(3):
        collection = bpy.data.objects.get(f"LOD{index}")
        if collection is None:
            raise ValueError(f"LOD{index} is missing")
        tris, draws = 0, 0
        for obj in collection.children_recursive:
            if obj.type != "MESH":
                continue
            if not obj.name.startswith(("SM_", "SK_", "COL_")):
                raise ValueError(f"Invalid mesh name: {obj.name}")
            if max(abs(v - 1) for v in obj.scale) > .001:
                raise ValueError(f"Unapplied scale: {obj.name}")
            obj.data.calc_loop_triangles()
            if any(not isfinite(tri.area) or tri.area < 1e-11 for tri in obj.data.loop_triangles):
                raise ValueError(f"Degenerate triangle: {obj.name}")
            if any(abs(poly.normal.length - 1) > .01 for poly in obj.data.polygons):
                raise ValueError(f"Invalid normal: {obj.name}")
            tris += len(obj.data.loop_triangles)
            draws += max(1, len(obj.data.materials))
        if not tris or tris > 30_000 or draws > 100:
            raise ValueError(f"LOD{index} over asset budget: {tris} tris, {draws} draws")
        result[f"LOD{index}"] = {"triangles": tris, "draws": draws}
    for name, upper in [("LOD1","LOD0"),("LOD2","LOD1")]:
        if result[name]["triangles"] >= result[upper]["triangles"]:
            raise ValueError(f"{name} must be simpler than {upper}")
    for obj in scene.objects:
        if obj.name.startswith(("POI_", "COL_")) and obj.type != "EMPTY":
            raise ValueError(f"{obj.name} must be an Empty")
    return result


def validate_glb(path):
    raw = path.read_bytes()
    length, kind = struct.unpack_from("<I4s", raw, 12)
    if raw[:4] != b"glTF" or kind != b"JSON":
        raise ValueError(f"Invalid GLB: {path}")
    doc = json.loads(raw[20:20+length])
    required = {"KHR_draco_mesh_compression", "KHR_texture_basisu"}
    if not required.issubset(doc.get("extensionsUsed", [])):
        raise ValueError(f"Missing Draco or Basis texture in {path}")
    if not any(image.get("mimeType") == "image/ktx2" for image in doc.get("images", [])):
        raise ValueError(f"No KTX2 atlas in {path}")
    if path.stem != "quadcopter":
        if not any("TEXCOORD_1" in p["attributes"] for mesh in doc["meshes"] for p in mesh["primitives"]):
            raise ValueError(f"Missing secondary bake UVs in {path}")
        for suffix in ("ao", "light"):
            if not path.with_name(path.stem + "-" + suffix + ".png").is_file():
                raise ValueError(f"Missing {suffix} bake in {path}")
        if not any(node.get("name", "").startswith("POI_") for node in doc["nodes"]):
            raise ValueError(f"No POI empties in {path}")
    else:
        if len([node for node in doc["nodes"] if node.get("name", "").startswith("PROP_")]) != 12:
            raise ValueError("Quadcopter needs four independent rotors per LOD")
    return {"bytes": len(raw), "nodes": len(doc["nodes"])}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--glb", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])
    print(json.dumps({"source": validate_blend(), "glb": validate_glb(args.glb)}))
