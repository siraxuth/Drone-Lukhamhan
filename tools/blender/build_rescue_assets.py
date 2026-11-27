"""Build the original Rescue quadcopter and four modular landmarks."""
import argparse
import json
from math import pi, sin
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parent))
from export_glb import export
from bake_static import bake_landmark

ROOT = Path(__file__).resolve().parents[2]
COLORS = [
    ("enamel", (.62,.67,.66), .32,.32), ("graphite", (.085,.10,.12), .34,.56),
    ("signal_orange", (.91,.23,.052), .37,.18), ("alloy", (.29,.35,.38), .31,.76),
    ("dark_glass", (.044,.17,.23), .1,.5), ("wood", (.36,.24,.145), .86,.0),
    ("paint_blue", (.15,.32,.37), .44,.15), ("cement", (.41,.42,.39), .9,.04),
    ("light_sand", (.71,.66,.50), .75,.0), ("rubber", (.065,.065,.07), .84,.05),
    ("rail_green", (.27,.37,.34), .62,.28), ("warning_amber", (.95,.48,.09), .49,.03),
    ("fabric", (.46,.47,.31), .9,.0), ("slate", (.26,.24,.23), .72,.20),
    ("stripe_white", (.87,.83,.74), .53,.03), ("red_led", (.87,.10,.068), .32,.08),
]


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1
    image = bpy.data.images.new("Rescue_color_atlas", width=128, height=128, alpha=False)
    pixels = []
    for y in range(128):
        for x in range(128):
            color = COLORS[(y//32)*4+x//32][1]
            variation = .96 + .032 * sin(x*1.91+y*.77) + .018 * sin(x*.39-y*1.7)
            pixels.extend([min(1, c*variation) for c in color] + [1])
    image.pixels.foreach_set(pixels)
    image.pack()
    mats = []
    for index, (name, color, roughness, metalness) in enumerate(COLORS):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        mat.diffuse_color = (*color, 1)
        node = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        node.inputs["Roughness"].default_value = roughness
        node.inputs["Metallic"].default_value = metalness
        tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = image
        mat.node_tree.links.new(tex.outputs["Color"], node.inputs["Base Color"])
        if index in (11, 15):
            node.inputs["Emission Color"].default_value = (*color, 1)
            node.inputs["Emission Strength"].default_value = .35
        mats.append(mat)
    return mats


def empty(name, pos=(0,0,0), parent=None):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = pos
    obj.empty_display_size = .4
    return obj


def finish(obj, name, mat, parent, bevel=0, smooth=False):
    obj.name = "SM_" + name
    obj.parent = parent
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if bevel:
        modifier = obj.modifiers.new("Edge bevel", "BEVEL")
        modifier.width = bevel
        modifier.segments = 2 if bevel >= .02 else 1
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    obj.data.materials.append(mats[mat])
    uv = obj.data.uv_layers.active
    if uv:
        tx,ty = mat % 4, mat//4
        for loop in uv.data:
            u,v = loop.uv
            loop.uv = ((tx+.10+.80*u)/4, (ty+.10+.80*v)/4)
    if smooth:
        for poly in obj.data.polygons:
            poly.use_smooth = len(poly.vertices) <= 4
    return obj


def box(name, pos, dims, mat, parent, bevel=0, rot=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos)
    obj = bpy.context.object
    obj.scale = dims
    if rot:
        obj.rotation_euler = rot
    return finish(obj, name, mat, parent, bevel)


def cylinder(name, pos, radius, height, mat, parent, segments=18, rotation=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=segments, radius=radius, depth=height, location=pos)
    obj = bpy.context.object
    if rotation:
        obj.rotation_euler = rotation
    return finish(obj, name, mat, parent, smooth=True)


def beam(name, start, end, width, tall, mat, parent, bevel=0):
    a,b = Vector(start), Vector(end)
    return box(name, (a+b)*.5, (width,tall,(a-b).length), mat, parent, bevel,
               (b-a).to_track_quat('Z','Y').to_euler())


def drone(lod):
    root = empty(f"LOD{lod}")
    bevel = .042 if lod == 0 else .024 if lod == 1 else 0
    segments = (24, 16, 10)[lod]
    box("main_shell", (0,0,.40), (.59,.87,.26), 0, root, bevel)
    box("battery_hatch", (0,-.11,.55), (.47,.53,.085), 2, root, bevel*.6)
    box("power_rail", (0,-.11,.271), (.35,.66,.11), 1, root, bevel*.6)
    box("battery_latch", (0,-.49,.45), (.28,.08,.10), 3, root, bevel*.33)
    for sx in (-1,1):
        box("skid", (sx*.31,0,.055), (.058,.88,.062), 9, root, bevel*.42)
        for sy in (-1,1):
            beam("undercarriage", (sx*.30,sy*.25,.08), (sx*.19,sy*.23,.34), .041,.046,3,root,bevel*.2)
            x,y = sx*.74, sy*.64
            beam("carbon_arm", (sx*.22,sy*.20,.38), (x,y,.432), .094,.078,1,root,bevel*.32)
            if lod == 0:
                beam("arm_brace", (sx*.28,sy*.12,.362), (x,y,.415), .038,.047,3,root,bevel*.2)
            cylinder("motor_mount", (x,y,.426), .095,.06,3,root,segments)
            cylinder("motor_bell", (x,y,.493), .081,.102,1,root,segments)
            if lod < 2:
                cylinder("motor_ring", (x,y,.523), .084,.02,3,root,segments)
            n = (0 if sx < 0 else 2) + (0 if sy > 0 else 1)
            rotor = empty(f"PROP_{n}_L{lod}", (x,y,.568), root)
            cylinder("hub", (0,0,.017), .041,.047,3,rotor,segments)
            for side in (-1,1):
                box("prop_blade", (side*.125, side*.021,.024), (.26,.053,.014), 9, rotor, bevel*.14,
                    (.06*side,0,.16))
            box("nav_led", (x,y,.378), (.086,.057,.028), 11 if sy > 0 else 15, root, bevel*.18)
    gimbal = empty(f"GIMBAL_L{lod}", (0,.407,.268), root)
    box("gimbal_fork", (0,.008,0), (.26,.18,.15), 1,gimbal,bevel*.38)
    cylinder("lens_bezel", (0,.114,-.012), .083,.08,3,gimbal,segments,(pi/2,0,0))
    cylinder("lens_glass", (0,.156,-.012), .063,.022,4,gimbal,segments,(pi/2,0,0))
    if lod == 0:
        for side in (-1,1):
            for i in range(5):
                box("cooling_slot", (side*.295,-.25+i*.106,.413), (.012,.057,.038), 9,root,.003)
        for x in (-.2,.2):
            for y in (-.26,.24):
                cylinder("fastener", (x,y,.543), .017,.016,3,root,10)
    return root


def landmark(layout, lod):
    ident = layout["id"]
    anchor = layout["landmark"]
    x, y, z = anchor["x"], anchor["y"], anchor["z"]
    root = empty(f"LOD{lod}", (x,-z,y))
    bevel = (.05, .023, 0)[lod]
    box("footing", (0,0,.12), (5.4,3.7,.28),7,root,bevel)
    if ident == "river":
        for tx in (-2.12,2.12):
            for ty in (-1.28,1.28):
                box("riverside_post", (tx,ty,1.51), (.21,.21,2.85),5,root,bevel)
        for side in (-1,1):
            box("canopy", (0,side*.78,3.13), (5.5,1.93,.15),10,root,bevel,(side*.20,0,0))
        box("bench", (0,-.82,.62), (3.2,.52,.32),5,root,bevel)
    elif ident == "mountain":
        box("watch_hut", (0,0,1.32), (4.8,3.15,2.21),5,root,bevel)
        for side in (-1,1):
            box("tin_roof", (0,side*.84,2.65), (5.25,1.88,.17),13,root,bevel,(side*.26,0,0))
        box("observation_window", (.8,1.59,1.68), (1.38,.067,.72),4,root,bevel*.48)
        cylinder("antenna", (-1.38,-.69,3.57), .045,2.0,3,root,12)
    elif ident == "industry":
        box("operations_cabin", (0,0,1.34), (4.65,3.10,2.23),6,root,bevel)
        box("rim", (0,0,2.56), (4.94,3.44,.23),3,root,bevel)
        box("window_band", (0,1.56,1.54), (3.4,.08,.69),4,root,bevel*.5)
        for side in (-1,1):
            cylinder("bollard", (side*2.15,1.57,.58), .09,.91,11,root,12)
    else:
        box("coastal_office", (0,0,1.32), (4.69,3.16,2.19),8,root,bevel)
        box("front_shade", (0,.3,2.51), (5.16,4.08,.19),6,root,bevel)
        box("counter", (0,1.59,1.14), (2.55,.14,.88),4,root,bevel*.42)
        cylinder("flag_mast", (2.1,-1.09,3.31), .046,2.28,3,root,12)
    if lod == 0:
        for i in range(9):
            box("side_siding", (-2.34,0,.42+i*.217), (.038,2.96,.057),3 if ident == "industry" else 13,root,.008)
        box("rescue_sign", (0,1.72,2.34), (1.24,.065,.31),11,root,.018)
    return root


def batch_static(root):
    materials = {}
    for obj in bpy.context.scene.objects:
        if obj.parent == root and obj.type == "MESH" and len(obj.data.materials) == 1:
            materials.setdefault(obj.data.materials[0].name, []).append(obj)
    for material, objects in materials.items():
        if len(objects) < 2:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objects:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objects[0]
        bpy.ops.object.join()
        bpy.context.object.name = "SM_" + material + "_batch"


def save_asset(name, basis):
    source = ROOT / "assets/blender/rescue" / (name + ".blend")
    source.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(source), compress=True)
    export(ROOT / "public/rescue/models" / (name + ".glb"), basis)


def author(layouts, basis):
    global mats
    mats = reset()
    for lod in range(3):
        batch_static(drone(lod))
    collider = empty("COL_airframe")
    collider["radius"] = .94
    collider["height"] = .61
    save_asset("quadcopter", basis)
    for layout in layouts:
        mats = reset()
        roots = [landmark(layout, lod) for lod in range(3)]
        for ident, point in layout["poi"].items():
            node = empty("POI_" + ident, (point["x"],-point["z"],point["y"]))
            node["surface"] = point.get("surface", "")
        col = empty("COL_landmark", tuple(roots[0].location))
        col["radius"] = 2.82
        col["height"] = 3.6
        bake_landmark(roots, ROOT / "public/rescue/models" / layout["id"])
        for root in roots:
            batch_static(root)
        save_asset(layout["id"], basis)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("layout", type=Path)
    parser.add_argument("--basisu", required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    author(json.loads(args.layout.read_text()), args.basisu)
