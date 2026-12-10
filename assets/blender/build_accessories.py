"""Build the add-on parts for the web drone designer: public/models/accessories.glb.

Run:  blender -b --factory-startup -P assets/blender/build_accessories.py -- public/models/accessories.glb

Reads drone.blend only to copy the real kit beam and bolt meshes (never saves it).
Modelled in millimetres, Blender Z up and +Y = nose (glTF/app: Y up, -Z nose).
Each add-on is an empty named acc-<kind>; moving parts are empties named
acc-<kind>-horn (turns about its local Z = servo shaft) or acc-cargo-gate
(turns about its local X = hinge axle).
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(sys.argv[sys.argv.index("--") + 1]) if "--" in sys.argv else ROOT / "public/models/accessories.glb"
SERVO = ROOT / "public/studio/servo"

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------- materials ----------
MATS = {}


def mat(name, color, rough=0.55, metal=0.0, alpha=1.0, emit=None):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if alpha < 1:
        bsdf.inputs["Alpha"].default_value = alpha
        m.blend_method = "BLEND"
    if emit:
        bsdf.inputs["Emission Color"].default_value = (*emit, 1)
        bsdf.inputs["Emission Strength"].default_value = 1.0
    MATS[name] = m
    return m


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


PLA = mat("Print PLA graphite", srgb("#3a3f47"), 0.72)
PLA_LIGHT = mat("Print PLA light", srgb("#d9dde3"), 0.7)
PETG = mat("Print PETG clear", srgb("#c9e3f2"), 0.15, alpha=0.32)
SG90 = mat("SG90 blue polycarbonate", srgb("#2c56c9"), 0.35, alpha=0.88)
HORN = mat("SG90 horn nylon", srgb("#f1f3f5"), 0.6)
STEEL = mat("Steel", srgb("#b8bec6"), 0.3, 0.9)
BRASS = mat("Brass", srgb("#c9a24a"), 0.35, 0.9)
CARBON = mat("Carbon fibre", srgb("#15171a"), 0.35)
RUBBER = mat("Rubber black", srgb("#121314"), 0.9)
PCB_PURPLE = mat("PCB purple solder mask", srgb("#4b2a7b"), 0.45)
PCB_BLACK = mat("PCB black solder mask", srgb("#151719"), 0.45)
GOLD = mat("PCB ENIG pads", srgb("#d4af37"), 0.3, 1.0)
EPOXY = mat("PCB IC epoxy", srgb("#111111"), 0.5)
GLASS = mat("Sensor window glass", srgb("#1f2a33"), 0.05, alpha=0.8)
LED_BODY = mat("LED 5050 white body", srgb("#f4f4f0"), 0.4)
LED_LENS = mat("LED lens", srgb("#fff7d6"), 0.1, emit=srgb("#ffffff"))
WIRE = {c: mat("Wire " + c, srgb(h), 0.6) for c, h in (("brown", "#5a3a22"), ("red", "#c62828"), ("orange", "#ef8a17"))}
DART_FLIGHT = mat("Dart flight", srgb("#f97316"), 0.5)
BALL = mat("Ball", srgb("#fbbf24"), 0.45)
DUMMY = mat("Graphite hardware", srgb("#4b5058"), 0.4, 0.5)


# ---------- helpers ----------
def link(obj, parent):
    scene.collection.objects.link(obj)
    obj.parent = parent
    return obj


def empty(name, parent=None, loc=(0, 0, 0), rot=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 5
    e.location = loc
    e.rotation_euler = rot
    return link(e, parent)


def mesh_obj(name, bm, material, parent, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0, smooth=False):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    o.data.materials.append(material)
    o.location = loc
    o.rotation_euler = rot
    link(o, parent)
    if bevel:
        mod = o.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = "ANGLE"
        mod.harden_normals = True
    return o


def box(name, size, material, parent, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.35):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    return mesh_obj(name, bm, material, parent, loc, rot, bevel)


def cyl(name, r, h, material, parent, loc=(0, 0, 0), rot=(0, 0, 0), seg=32, r2=None, bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    o = mesh_obj(name, bm, material, parent, loc, rot, bevel, smooth=True)
    o.data.shade_smooth()
    o.modifiers.new("ws", "WEIGHTED_NORMAL") if not bevel else None
    return o


def sphere(name, r, material, parent, loc=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=r)
    o = mesh_obj(name, bm, material, parent, loc, smooth=True)
    return o


def cut(target, cutter):
    mod = target.modifiers.new("cut", "BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.solver = "EXACT"
    mod.object = cutter
    cutter.hide_render = True
    cutter.hide_set(True)
    cutter["cutter"] = True


def hole(target, loc, r, depth, rot=(0, 0, 0)):
    c = cyl(target.name + " hole", r, depth, DUMMY, target.parent, loc, rot, seg=20)
    cut(target, c)
    return c


def import_stl(path, name, material, parent):
    bpy.ops.wm.stl_import(filepath=str(path))
    o = bpy.context.selected_objects[0]
    o.name = name
    o.data.name = name
    o.data.materials.clear()
    o.data.materials.append(material)
    for p in o.data.polygons:
        p.use_smooth = False
    scene.collection.objects.unlink(o) if o.name in scene.collection.objects else None
    for c in list(o.users_collection):
        c.objects.unlink(o)
    return link(o, parent)


# Real kit parts from the drone model (model units are mm / 160).
with bpy.data.libraries.load(str(ROOT / "assets/blender/drone.blend"), link=False) as (src, dst):
    dst.objects = [n for n in src.objects if n in ("Arm_1", "3-hole-beam_1", "Beam bolt 1-0")]
KIT = {o.name: o for o in dst.objects if o}


def kit(name, new_name, parent, loc, rot=(0, 0, 0)):
    """Copy of a real kit beam/bolt, scaled to mm, centred on its own origin."""
    o = KIT[name].copy()
    o.data = KIT[name].data.copy()
    o.name = new_name
    o.matrix_world = Matrix.Identity(4)
    o.parent = None
    o.data.transform(Matrix.Scale(160, 4))
    centre = sum((v.co for v in o.data.vertices), Vector()) / len(o.data.vertices)
    o.data.transform(Matrix.Translation(-centre))
    o.data.materials.clear()
    o.data.materials.append(PLA if "bolt" not in name else STEEL)
    o.location = loc
    o.rotation_euler = rot
    return link(o, parent)


def kit_dims(name):
    o = KIT[name]
    return Vector(o.dimensions) * 160


# ---------- SG90 micro servo (real CAD STL) ----------
PIVOT = Vector((11.05, 29.8, 6.25))      # shaft top in the STL (Y up)
HORN_PIVOT = Vector((17.2, 1.95, 8.35))  # A1 horn spline centre


def servo(prefix, parent, loc=(0, 0, 0), rot=(0, 0, 0), horn_name=None):
    """SG90 with its shaft top at the local origin, shaft along local +Z. Returns the horn empty."""
    base = empty(prefix + " SG90", parent, loc, rot)
    body = import_stl(SERVO / "microservoSG90.STL", prefix + " SG90 body", SG90, base)
    # STL is Y-up: rotate so its Y becomes Z, then put the shaft top at the origin.
    body.data.transform(Matrix.Rotation(math.pi / 2, 4, "X") @ Matrix.Translation(-PIVOT))
    horn_empty = empty(horn_name or (prefix + " horn"), base)
    horn = import_stl(SERVO / "microservoArmA1.STL", prefix + " horn A1", HORN, horn_empty)
    horn.data.transform(Matrix.Translation((0, 0, 1.95)) @ Matrix.Rotation(math.pi / 2, 4, "X") @ Matrix.Translation(-HORN_PIVOT))
    cyl(prefix + " horn screw", 1.0, 1.2, STEEL, horn_empty, (0, 0, 4.2), seg=16)
    # three-core lead leaving the body end
    for i, colour in enumerate(("brown", "red", "orange")):
        box(f"{prefix} lead {colour}", (1.1, 14, 0.9), WIRE[colour], base, (-1.1 + i * 1.1, -6.0, -24.5 - 7), (math.radians(90), 0, 0), 0.2)
    return horn_empty


# ---------- add-ons ----------
def build_servo():
    root = empty("acc-servo")
    servo("Servo", root, horn_name="acc-servo-horn")


def build_cargo():
    """Ball drop: two pockets, one gate hinged under the middle, one SG90 tilts it either way."""
    root = empty("acc-cargo")
    W, L, H, T = 26.0, 52.0, 30.0, 1.6
    shell = box("Cargo hopper PETG", (W, L, H), PETG, root, (0, 0, -3 - H / 2), bevel=0.6)
    for y in (-(L / 4 + T / 4), L / 4 + T / 4):
        pocket = box("Cargo pocket", (W - 2 * T, L / 2 - 1.5 * T, H + 2), DUMMY, root, (0, y, -3 - H / 2), bevel=0)
        cut(shell, pocket)
    flange = box("Cargo mounting flange", (40, 58, 3), PLA, root, (0, 0, -1.5), bevel=0.5)
    for y in (-L / 4 - 1, L / 4 + 1):
        cut(flange, box("flange window", (W - 2 * T, L / 2 - 1.5 * T, 6), DUMMY, root, (0, y, -1.5), bevel=0))
    for x in (-16, 16):
        for y in (-24, 24):
            hole(flange, (x, y, -1.5), 1.7, 6)
            cyl("Cargo bolt head", 2.75, 1.8, STEEL, root, (x, y, -3.9), seg=24, bevel=0.3)
    # hinge lugs under the hopper; the gate tilts about the X axle: one side opens pocket 1, the other pocket 2
    za = -3 - H - 3.5
    for x in (-W / 2 + 1.5, W / 2 - 1.5):
        lug = box("Cargo hinge lug", (3, 6, 6), PLA, root, (x, 0, za + 1), bevel=0.4)
        hole(lug, (x, 0, za), 1.6, 6, (0, math.radians(90), 0))
    gate = empty("acc-cargo-gate", root, (0, 0, za))
    box("Cargo gate plate", (W - 4, L - 2, 1.6), PLA_LIGHT, gate, (0, 0, -1.6), bevel=0.4)
    for y in (-L / 4, L / 4):
        box("Cargo gate rib", (W - 6, 1.2, 1.4), PLA_LIGHT, gate, (0, y, -3.0), bevel=0.2)
    cyl("Cargo gate axle", 1.5, W + 9, STEEL, gate, (4.5, 0, 0), (0, math.radians(90), 0), seg=16)
    # SG90 lying along +X, its shaft on the axle; horn turns with the gate, body is bolted to the bracket
    sx = W / 2 + 6
    servo("Cargo", root, (sx, 0, za), (0, math.radians(-90), 0), horn_name="Cargo horn")
    bpy.context.view_layer.update()
    horn = bpy.data.objects["Cargo horn"]
    world = horn.matrix_world.copy()
    horn.parent = gate
    horn.matrix_world = world
    tab_x = sx + 14.2
    holder = box("Cargo servo bracket", (2.4, 26, za * -1 + 12), PLA, root, (tab_x + 1.3, 0, (za - 12) / 2), bevel=0.5)
    cut(holder, box("bracket window", (6, 12.8, 23), DUMMY, root, (tab_x + 1.3, 0, za + 5.4), bevel=0))
    box("Cargo flange arm", (tab_x + 2.5 - 20, 26, 3), PLA, root, ((20 + tab_x + 2.5) / 2, 0, -1.5), bevel=0.5)
    # balls are drawn by the app inside the two pockets (local, mm):
    root["pockets"] = [[0, -(L / 4 + T / 4), -3 - H / 2, W - 2 * T, L / 2 - 1.5 * T, H], [0, L / 4 + T / 4, -3 - H / 2, W - 2 * T, L / 2 - 1.5 * T, H]]


def build_shooter():
    """Dart launcher: PETG barrel, dart, SG90 latch on top, kit-beam clamp."""
    root = empty("acc-shooter")
    Lb = 86.0
    barrel = cyl("Shooter barrel", 7.0, Lb, PETG, root, (0, 0, -14), (math.radians(90), 0, 0), seg=40)
    cut(barrel, cyl("bore", 5.6, Lb + 2, DUMMY, root, (0, 0, -14), (math.radians(90), 0, 0), seg=40))
    for y in (-Lb / 2 + 6, Lb / 2 - 6):
        ring = box("Shooter saddle", (18, 8, 12), PLA, root, (0, y, -10), bevel=0.6)
        cut(ring, cyl("saddle bore", 7.05, 10, DUMMY, root, (0, y, -14), (math.radians(90), 0, 0), seg=40))
    box("Shooter spine", (18, Lb - 4, 3), PLA, root, (0, 0, -2.5), bevel=0.6)
    d = kit_dims("3-hole-beam_1")
    kit("3-hole-beam_1", "Shooter kit beam", root, (0, 0, d.z / 2), (0, 0, math.radians(90)))
    for y in (-8, 8):
        kit("Beam bolt 1-0", "Shooter beam bolt", root, (0, y, d.z + 0.6))
    box("Shooter latch slot", (4, 6, 3), PLA_LIGHT, root, (0, -Lb / 2 + 22, -7), bevel=0.3)
    # rubber band hooks at the muzzle
    for x in (-8.5, 8.5):
        cyl("Shooter band hook", 1.0, 6, STEEL, root, (x, Lb / 2 - 3, -14), seg=12)
    box("Shooter band", (17, 1.4, 1.2), RUBBER, root, (0, Lb / 2 - 3, -11), bevel=0.3)
    # SG90 beside the barrel; its horn swings into the latch slot and lets the dart go
    servo("Shooter", root, (13, -Lb / 2 + 22, -12), (0, math.radians(-90), 0), horn_name="acc-shooter-horn")
    box("Shooter servo arm", (20, 26, 3), PLA, root, (18, -Lb / 2 + 22, -2.5), bevel=0.5)
    box("Shooter servo cheek", (2.4, 26, 16), PLA, root, (27.5, -Lb / 2 + 22, -10), bevel=0.4)
    dart = empty("acc-shooter-dart", root, (0, 0, -14))
    cyl("Dart shaft", 1.6, 60, CARBON, dart, (0, 4, 0), (math.radians(90), 0, 0), seg=16)
    cyl("Dart tip", 1.6, 10, STEEL, dart, (0, 39, 0), (math.radians(-90), 0, 0), seg=16, r2=0.25)
    for a in (0, 90):
        box("Dart flight", (0.4, 12, 9), DART_FLIGHT, dart, (0, -22, 0), (0, math.radians(a), 0), bevel=0)


def build_needle():
    root = empty("acc-needle")
    cyl("Needle carbon tube", 1.5, 118, CARBON, root, (0, 64, 0), (math.radians(90), 0, 0), seg=20)
    cyl("Needle steel pin", 0.6, 16, STEEL, root, (0, 130, 0), (math.radians(-90), 0, 0), seg=12, r2=0.08)
    cyl("Needle ferrule", 2.2, 8, BRASS, root, (0, 121, 0), (math.radians(90), 0, 0), seg=20, bevel=0.3)
    clamp = box("Needle clamp", (16, 14, 10), PLA, root, (0, 2, 0), bevel=0.8)
    cut(clamp, cyl("clamp bore", 1.55, 20, DUMMY, root, (0, 2, 0), (math.radians(90), 0, 0), seg=20))
    cyl("Needle clamp screw", 1.5, 6, STEEL, root, (0, 2, 6), seg=16)
    cyl("Needle clamp screw head", 2.75, 1.8, STEEL, root, (0, 2, 9.5), seg=24, bevel=0.3)
    d = kit_dims("3-hole-beam_1")
    kit("3-hole-beam_1", "Needle kit beam", root, (0, -5 - d.y / 2 + 4, 5 + d.z / 2), (0, 0, 0))
    for x in (-8, 8):
        kit("Beam bolt 1-0", "Needle beam bolt", root, (x, -5, 5 + d.z + 0.6))


def build_led():
    """One pixel of a WS2812B strip (144 LED/m). The app repeats it along the strip."""
    root = empty("acc-led")
    P = 1000 / 144
    box("LED strip PCB", (P, 10, 0.4), PCB_BLACK, root, (0, 0, 0.2), bevel=0)
    box("LED strip silicone", (P, 10.6, 1.0), PETG, root, (0, 0, 2.4), bevel=0.2)
    for y in (-3.4, 0, 3.4):
        box("LED strip pad", (0.9, 1.4, 0.06), GOLD, root, (P / 2 - 0.45, y, 0.43), bevel=0)
    box("LED 5050 package", (5, 5, 1.6), LED_BODY, root, (0, 0, 1.2), bevel=0.2)
    lens = cyl("acc-led-lens", 1.9, 0.3, LED_LENS, root, (0, 0, 2.05), seg=24)
    lens.name = "acc-led-lens"
    box("LED capacitor", (1.0, 0.5, 0.5), EPOXY, root, (0, 4.0, 0.65), bevel=0)


def build_shade():
    """Black skirt around the flow camera and ToF, bolted to the belly with four M3."""
    root = empty("acc-shade")
    plate = box("Shade mounting plate", (62, 62, 2), PLA, root, (0, 0, -1), bevel=0.6)
    cut(plate, cyl("plate opening", 17, 6, DUMMY, root, (0, 0, -1), seg=48))
    for x in (-25, 25):
        for y in (-25, 25):
            hole(plate, (x, y, -1), 1.7, 6)
            cyl("Shade bolt head", 2.75, 1.8, STEEL, root, (x, y, -2.9), seg=24, bevel=0.3)
    bm = bmesh.new()
    prof = [(17.0, 0), (18.2, 0), (27.2, -22), (26.0, -22)]
    verts = [bm.verts.new((r, 0, z)) for r, z in prof]
    bm.faces.new(verts)
    bmesh.ops.spin(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], cent=(0, 0, 0), axis=(0, 0, 1), angle=math.radians(360), steps=64)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.01)
    mesh_obj("Shade skirt", bm, PLA, root, (0, 0, -2), smooth=True)


def build_sensor():
    """VL53L0X-style ToF breakout, 25 x 13 mm, with header pins."""
    root = empty("acc-sensor")
    pcb = box("Sensor PCB", (25, 13, 1.6), PCB_PURPLE, root, (0, 0, 0), bevel=0.3)
    for x in (-10, 10):
        hole(pcb, (x, 3.5, 0), 1.1, 4)
    box("Sensor ToF module", (4.4, 2.4, 1.0), EPOXY, root, (0, 3.2, -1.3), bevel=0.1)
    for x in (-0.9, 0.9):
        box("Sensor window", (1.0, 1.0, 0.1), GLASS, root, (x, 3.2, -1.85), bevel=0)
    box("Sensor regulator", (2.9, 1.6, 1.1), EPOXY, root, (-6, -1, -1.35), bevel=0.1)
    box("Sensor header", (15.2, 2.5, 2.5), RUBBER, root, (0, -4.8, 2.05), bevel=0.2)
    for i in range(6):
        x = -6.35 + i * 2.54
        box("Sensor pin", (0.64, 0.64, 8.5), GOLD, root, (x, -4.8, 2.6), bevel=0)
        box("Sensor pad", (1.6, 1.6, 0.05), GOLD, root, (x, -4.8, -0.82), bevel=0)


def build_beam():
    """'Free part': the kit's own 11-hole beam with two bolts."""
    root = empty("acc-decoration")
    d = kit_dims("Arm_1")
    kit("Arm_1", "Kit 11-hole beam", root, (0, 0, 0), (0, 0, 0))
    for x in (-d.x / 2 + 4, d.x / 2 - 4):
        kit("Beam bolt 1-0", "Kit beam bolt", root, (x, 0, d.z / 2 + 0.6))


for build in (build_servo, build_cargo, build_shooter, build_needle, build_led, build_shade, build_sensor, build_beam):
    build()

# Apply booleans, drop cutters and the copied library objects, scale mm -> m.
bpy.context.view_layer.update()
for o in list(scene.objects):
    if o.get("cutter"):
        continue
    if o.type == "MESH" and any(m.type == "BOOLEAN" for m in o.modifiers):
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers):
            if m.type == "BOOLEAN":
                bpy.ops.object.modifier_apply(modifier=m.name)
for o in list(scene.objects):
    if o.get("cutter"):
        bpy.data.objects.remove(o)
for o in scene.objects:
    if o.parent is None:
        o.scale = (0.001, 0.001, 0.001)

# Sizes for the app (glTF axes, metres): bounding box size and the box centre
# measured from the part's own origin (its mounting face).
import json
bpy.context.view_layer.update()
dims = {}
for r in scene.objects:
    if r.parent is not None or not r.name.startswith("acc-"):
        continue
    pts = [c.matrix_world @ Vector(b) for c in r.children_recursive if c.type == "MESH" for b in c.bound_box]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    size, centre = hi - lo, (hi + lo) / 2
    gl = lambda v: [round(v.x, 4), round(v.z, 4), round(-v.y, 4)]
    dims[r.name[4:]] = {"size": [round(size.x, 4), round(size.z, 4), round(size.y, 4)], "centre": gl(centre)}
(ROOT / "src/drone/accessory-dims.json").write_text(json.dumps(dims).replace("-0.0,", "0,").replace("-0.0]", "0]") + "\n")

if "--preview" in sys.argv:
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT.with_suffix(".blend")))
else:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUT), export_format="GLB", export_yup=True, export_apply=True,
        export_extras=True, export_cameras=False, export_lights=False,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
    )
    print("WROTE", OUT)
