"""Export the open Blender file to web glTF, optionally encoding its atlas to KTX2."""
import argparse
import json
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile

import bpy


def package_basis(path, encoder):
    raw = path.read_bytes()
    size, kind = struct.unpack_from("<I4s", raw, 12)
    if kind != b"JSON":
        raise ValueError("Expected GLB JSON chunk")
    data = json.loads(raw[20:20 + size])
    if not data.get("images"):
        return
    binary_pos = 20 + size + 8
    binary = bytearray(raw[binary_pos:])
    textures = {}
    with tempfile.TemporaryDirectory(prefix="rescue-basis-") as temp:
        for index, image in enumerate(data["images"]):
            source = data["bufferViews"][image["bufferView"]]
            start = source.get("byteOffset", 0)
            png = Path(temp) / ("image-" + str(index) + ".png")
            png.write_bytes(binary[start:start + source["byteLength"]])
            ktx = png.with_suffix(".ktx2")
            subprocess.run([encoder, "-ktx2", "-uastc", "-mipmap", "-file",
                            str(png), "-output_file", str(ktx)], check=True,
                           stdout=subprocess.DEVNULL)
            binary.extend(bytes(-len(binary) % 4))
            payload = ktx.read_bytes()
            view = len(data["bufferViews"])
            data["bufferViews"].append({
                "buffer": 0, "byteOffset": len(binary), "byteLength": len(payload),
            })
            textures[index] = len(data["images"]) + len(textures)
            binary.extend(payload)
            data.setdefault("_basisImages", []).append({"bufferView": view, "mimeType": "image/ktx2"})
    data["images"].extend(data.pop("_basisImages"))
    for texture in data["textures"]:
        texture.setdefault("extensions", {})["KHR_texture_basisu"] = {"source": textures[texture["source"]]}
    data.setdefault("extensionsUsed", []).append("KHR_texture_basisu")
    binary.extend(bytes(-len(binary) % 4))
    data["buffers"][0]["byteLength"] = len(binary)
    metadata = json.dumps(data, separators=(",", ":")).encode()
    metadata += b" " * (-len(metadata) % 4)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(metadata) + len(binary)) +
                     struct.pack("<I4s", len(metadata), b"JSON") + metadata +
                     struct.pack("<I4s", len(binary), b"BIN\x00") + binary)


def export(path, basis=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(path), export_format="GLB", export_yup=True, export_apply=True,
        export_extras=True, export_cameras=False, export_lights=False,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
    )
    if basis:
        package_basis(path, basis)


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("output", type=Path)
    args.add_argument("--basisu", default=shutil.which("basisu"))
    parsed = args.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    export(parsed.output, parsed.basisu)
