"""Build the rescue simulator's two GLBs from the same metric airframe.
Run from the repository root with blender -b -P tools/blender/build_rescue_lifter.py.
"""

import bpy
import math
import tempfile
import subprocess
from pathlib import Path
from mathutils import Vector, Matrix

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "public/rescue/models"
SOURCE = ROOT / "assets/blender/rescue/rescue-lifter.blend"
TAU = math.tau


def empty(name, parent=None, pos=(0, 0, 0)):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = pos
    obj.empty_display_size = 0.04
    return obj


def material(name, color, metal=0, rough=0.45, emit=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    shader = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    for key, value in [
        ("Base Color", (*color, 1)),
        ("Metallic", metal),
        ("Roughness", rough),
        ("Emission Color", (*color, 1)),
        ("Emission Strength", emit),
    ]:
        shader.inputs[key].default_value = value
    return mat


def texture(mat, filename):
    node = mat.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = bpy.data.images.load(str(filename))
    node.image.pack()
    shader = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    mat.node_tree.links.new(node.outputs["Color"], shader.inputs["Base Color"])


def materials(tmp):
    global orange, shell, carbon, metal, rubber, white, lens, lamp, led, plate
    orange = material("Rescue orange enamel", (0.92, 0.135, 0.012), 0.18, 0.31)
    shell = material("Graphite molded composite", (0.047, 0.06, 0.067), 0.21)
    carbon = material("Twill carbon satin", (0.05, 0.06, 0.07), 0.34, 0.38)
    metal = material("Machined titanium", (0.24, 0.29, 0.31), 0.79, 0.29)
    rubber = material("Rubber contact pads", (0.018, 0.023, 0.025), 0, 0.87)
    white = material("Reflective ivory", (0.82, 0.87, 0.82), 0.15, 0.31)
    lens = material("Coated optical glass", (0.022, 0.095, 0.137), 0.57, 0.1)
    lamp = material("Searchlight optic", (0.92, 0.84, 0.55), 0.22, 0.12, 0.7)
    led = material("warning_amber", (1, 0.23, 0.015), 0.15, 0.22, 1)
    plate = material("Rescue identification print", (0.9, 0.9, 0.87))
    texture(carbon, tmp / "carbon.png")
    texture(rubber, tmp / "contact.png")
    texture(plate, tmp / "plate.png")
    for mat in (carbon, rubber, shell):
        shader = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(str(tmp / "surface.png"), check_existing=True)
        tex.image.colorspace_settings.name = "Non-Color"
        tex.image.pack()
        normal = mat.node_tree.nodes.new("ShaderNodeNormalMap")
        normal.inputs["Strength"].default_value = 0.22 if mat == carbon else 0.11
        mat.node_tree.links.new(tex.outputs["Color"], normal.inputs["Color"])
        mat.node_tree.links.new(normal.outputs["Normal"], shader.inputs["Normal"])


def mesh(name, verts, faces, mat, parent, uv=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.materials.append(mat)
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    for poly in data.polygons:
        poly.use_smooth = len(poly.vertices) == 4
    if uv:
        layer = data.uv_layers.new()
        for loop in data.loops:
            layer.data[loop.index].uv = uv[loop.vertex_index]
    return obj


def rings(name, layers, mat, parent):
    n = len(layers[0])
    faces = [tuple(reversed(range(n)))]
    for j in range(len(layers) - 1):
        for i in range(n):
            a = j * n + i
            b = j * n + (i + 1) % n
            faces.append((a, b, b + n, a + n))
    faces.append(tuple(range((len(layers) - 1) * n, len(layers) * n)))
    uv = (
        [(4 * i / n, j * 1.25) for j in range(len(layers)) for i in range(n)]
        if mat in (carbon, shell, rubber)
        else None
    )
    return mesh(name, [p for row in layers for p in row], faces, mat, parent, uv)


def pod(name, pos, dims, mat, parent, exponent=0.72):
    # Superelliptic cross-sections taper into a continuous moulded shoulder.
    rows = []
    profile_rings = [
        (0, 0.78),
        (0.06, 0.92),
        (0.2, 0.99),
        (0.48, 1),
        (0.76, 0.97),
        (0.94, 0.86),
        (1, 0.70),
    ]
    if segments <= 14:
        profile_rings = [(0, 0.8), (0.2, 0.99), (0.72, 1), (1, 0.72)]
    for h, size in profile_rings:
        row = []
        for i in range(segments):
            a = TAU * i / segments

            def profile(v):
                return math.copysign(abs(v) ** exponent, v)

            row.append(
                (
                    pos[0] + dims[0] * size * profile(math.cos(a)),
                    pos[1] + dims[1] * size * profile(math.sin(a)),
                    pos[2] + dims[2] * h,
                )
            )
        rows.append(row)
    return rings(name, rows, mat, parent)


def tube(name, path, radius, mat, parent, sides=None):
    rows = []
    centers = [Vector(p) for p in path]
    n = sides or max(8, segments // 2)
    # Fixed guide preserves section orientation along gently bent tubes.
    axis = (centers[-1] - centers[0]).normalized()
    guide = Vector((1, 0, 0)) if abs(axis.x) < 0.8 else Vector((0, 1, 0))
    for i, p in enumerate(centers):
        tangent = (
            centers[min(i + 1, len(path) - 1)] - centers[max(0, i - 1)]
        ).normalized()
        u = tangent.cross(guide).normalized()
        v = tangent.cross(u)
        r = radius[i] if isinstance(radius, tuple) else radius
        rows.append(
            [
                p + r * (u * math.cos(TAU * k / n) + v * math.sin(TAU * k / n))
                for k in range(n)
            ]
        )
    return rings(name, rows, mat, parent)


def blade(parent, sign, angle, handedness):
    # Airfoil sections sweep back and flatten toward the end of each blade.
    rows = []
    for r, chord, sweep, pitch in [
        (0.017, 0.024, 0, 0.36),
        (0.065, 0.052, 0.003, 0.34),
        (0.14, 0.069, 0.011, 0.27),
        (0.28, 0.058, 0.027, 0.19),
        (0.38, 0.039, 0.040, 0.13),
        (0.414, 0.019, 0.048, 0.09),
        (0.419, 0.004, 0.050, 0.08),
    ]:
        row = []
        for k in range(10):
            a = TAU * k / 10
            y = chord * 0.5 * math.cos(a)
            x, yy = sign * r, sign * (y + handedness * sweep)
            row.append(
                (
                    x * math.cos(angle) - yy * math.sin(angle),
                    x * math.sin(angle) + yy * math.cos(angle),
                    0.006 * math.sin(a) * (chord / 0.069) + handedness * y * pitch,
                )
            )
        rows.append(row)
    rings("Twisted blade", rows, carbon, parent)


def build(root, level, bench=False):
    global segments
    segments = (40, 24, 12)[level] if bench else (20, 14, 10)[level]

    def part(key, pos=(0, 0, 0)):
        return empty(key if bench else key + "_L" + str(level), root, pos)

    body = part("FRAME")
    pod("Lower monocoque", (0, 0, 0.449), (0.216, 0.307, 0.147), shell, body)
    pod("Weather seal", (0, 0, 0.565), (0.219, 0.308, 0.038), rubber, body)
    pod("Upper fairing", (0, 0.018, 0.584), (0.213, 0.303, 0.123), orange, body)
    pod("Antenna fairing", (0, 0.209, 0.675), (0.086, 0.06, 0.048), shell, body)
    pod("Ceramic antenna cap", (0, 0.211, 0.711), (0.073, 0.054, 0.019), white, body)
    for s in [-1, 1]:
        if level == 0:
            for t in [-1, 1]:
                tube(
                    "Captive cover screw",
                    [(s * 0.131, t * 0.139, 0.693), (s * 0.131, t * 0.139, 0.699)],
                    0.007,
                    metal,
                    body,
                    8,
                )
            tube(
                "Carry rail",
                [
                    (s * 0.212, -0.108, 0.548),
                    (s * 0.254, -0.087, 0.551),
                    (s * 0.257, -0.05, 0.553),
                    (s * 0.257, 0.068, 0.553),
                    (s * 0.25, 0.095, 0.551),
                    (s * 0.213, 0.115, 0.548),
                ],
                0.012,
                shell,
                body,
            )
        pod(
            "Shoulder reflector",
            (s * 0.154, 0.115, 0.668),
            (0.016, 0.112, 0.015),
            white,
            body,
        )
        if level == 0:
            for i in range(5):
                pod(
                    "Cooling louvre",
                    (s * 0.115, -0.15 + i * 0.021, 0.694),
                    (0.027, 0.004, 0.006),
                    shell,
                    body,
                )
    mesh(
        "Fleet marking",
        [
            (-0.074, -0.09, 0.708),
            (0.074, -0.09, 0.708),
            (0.074, 0.09, 0.708),
            (-0.074, 0.09, 0.708),
        ],
        [(0, 1, 2, 3)],
        plate,
        body,
        [(0, 0), (1, 0), (1, 1), (0, 1)],
    )
    for i, s in enumerate([-1, 1]):
        skid = part("SKID_" + str(i))
        tube(
            "Upturned runner",
            [
                (s * 0.26, -0.36, 0.063),
                (s * 0.26, -0.33, 0.026),
                (s * 0.26, -0.28, 0.015),
                (s * 0.26, 0.28, 0.015),
                (s * 0.26, 0.33, 0.028),
                (s * 0.26, 0.36, 0.066),
            ],
            0.015,
            metal,
            skid,
        )
        for t in [-1, 1]:
            tube(
                "Composite strut",
                [
                    (s * 0.155, t * 0.17, 0.49),
                    (s * 0.165, t * 0.17, 0.43),
                    (s * 0.235, t * 0.21, 0.17),
                    (s * 0.26, t * 0.23, 0.047),
                    (s * 0.26, t * 0.23, 0.025),
                ],
                (0.026, 0.028, 0.022, 0.018, 0.016),
                carbon,
                skid,
            )
            tube(
                "Sole",
                [(s * 0.26, t * 0.20, 0.016), (s * 0.26, t * 0.26, 0.016)],
                0.016,
                rubber,
                skid,
            )
    for i, (sx, sy) in enumerate([(-1, 1), (1, 1), (1, -1), (-1, -1)]):
        x, y = sx * 0.515, sy * 0.485
        arm = part("ARM_" + str(i))
        tube(
            "Carbon boom",
            [
                (sx * 0.14, sy * 0.15, 0.55),
                (sx * 0.23, sy * 0.225, 0.56),
                (x, y, 0.614),
            ],
            (0.038, 0.035, 0.028),
            carbon,
            arm,
        )
        tube(
            "Lock sleeve",
            [(sx * 0.185, sy * 0.184, 0.555), (sx * 0.239, sy * 0.235, 0.565)],
            0.042,
            metal,
            arm,
        )
        if level == 0:
            tube(
                "Braided harness",
                [
                    (sx * 0.167, sy * 0.19, 0.543),
                    (sx * 0.246, sy * 0.276, 0.54),
                    (sx * 0.315, sy * 0.306, 0.552),
                    (x, sy * 0.468, 0.589),
                ],
                0.008,
                rubber,
                arm,
            )
            for f in (0.57, 0.81):
                tube(
                    "Harness clip",
                    [
                        (
                            sx * 0.14 + (x - sx * 0.14) * f,
                            sy * 0.15 + (y - sy * 0.15) * f,
                            0.55 + 0.064 * f,
                        ),
                        (
                            sx * 0.14 + (x - sx * 0.14) * (f + 0.025),
                            sy * 0.15 + (y - sy * 0.15) * (f + 0.025),
                            0.55 + 0.064 * (f + 0.025),
                        ),
                    ],
                    0.034,
                    shell,
                    arm,
                )
        lever = pod(
            "Hinge lever",
            (sx * 0.211, sy * 0.209, 0.59),
            (0.03, 0.017, 0.013),
            orange,
            arm,
        )
        if bench:
            pivot = Vector((sx * 0.195, sy * 0.19, 0.59))
            lever.data.transform(Matrix.Translation(-pivot))
            lever.location = pivot
            lever.name = "CATCH_ARM_" + str(i)
        pod("End bell", (x, y, 0.57), (0.068, 0.078, 0.057), shell, arm)
        pod(
            "Position beacon",
            (x, y + sy * 0.061, 0.594),
            (0.022, 0.015, 0.015),
            led,
            arm,
        )
        motor = part("MOTOR_" + str(i), (x, y, 0.615))
        for z, r, h, m in [
            (0, 0.058, 0.029, metal),
            (0.02, 0.063, 0.051, shell),
            (0.064, 0.055, 0.022, metal),
        ]:
            pod("Motor casing", (0, 0, z), (r, r, h), m, motor, 1)
        if level == 0:
            for k in range(10):
                a = TAU * k / 10
                pod(
                    "Cooling slot",
                    (0.046 * math.cos(a), 0.046 * math.sin(a), 0.081),
                    (0.006, 0.006, 0.005),
                    rubber,
                    motor,
                    1,
                )
        prop = part("PROP_" + str(i), (x, y, 0.716))
        angle = 0.78 if sx == sy else -0.78
        for sign in [-1, 1]:
            blade(prop, sign, angle, 1 if i % 2 == 0 else -1)
        pod(
            "Hub cap",
            (0, 0, -0.014),
            (0.029, 0.029, 0.034),
            orange if i % 2 == 0 else white,
            prop,
            1,
        )
    gimbal = part("GIMBAL_HEAD", (0, 0.234, 0.395))
    pod("Optics turret", (0, 0, -0.053), (0.075, 0.071, 0.103), shell, gimbal, 1)
    for x, r, mat in [(-0.027, 0.029, lens), (0.036, 0.017, lamp)]:
        tube("Machined bezel", [(x, 0.043, 0), (x, 0.073, 0)], r * 1.25, metal, gimbal)
        tube("Optical window", [(x, 0.072, 0), (x, 0.077, 0)], r, mat, gimbal)
    winch = part("WINCH")
    pod("Hoist enclosure", (0, -0.02, 0.348), (0.112, 0.112, 0.111), shell, winch)
    if level == 0:
        tube(
            "Cable drum",
            [(-0.102, 0.006, 0.405), (0.102, 0.006, 0.405)],
            0.041,
            metal,
            winch,
        )
        for i in range(13):
            x = (i - 6) * 0.01
            tube(
                "Drum winding",
                [(x, -0.056, 0.377), (x, -0.061, 0.417)],
                0.004,
                rubber,
                winch,
            )
        pod("Service lid", (0, -0.074, 0.368), (0.085, 0.046, 0.058), orange, winch)
    tube("Fairlead", [(0, 0, 0.326), (0, 0, 0.35)], 0.028, metal, winch)
    for s in [-1, 1]:
        tube(
            "Gimbal yoke",
            [
                (s * 0.065, 0.23, 0.395),
                (s * 0.081, 0.23, 0.405),
                (s * 0.081, 0.23, 0.46),
                (s * 0.055, 0.23, 0.476),
            ],
            0.011,
            metal,
            body,
        )
    battery = part("BATTERY")
    for s in [-1, 1]:
        tube(
            "Battery guide strip",
            [(s * 0.14, -0.335, 0.526), (s * 0.14, -0.114, 0.526)],
            0.009,
            rubber,
            battery,
        )
        pod(
            "Battery cartridge",
            (s * 0.083, -0.22, 0.494),
            (0.074, 0.14, 0.144),
            shell,
            battery,
        )
        tube(
            "Pull handle",
            [
                (s * 0.083 - 0.046, -0.332, 0.588),
                (s * 0.083 - 0.044, -0.368, 0.589),
                (s * 0.083 + 0.044, -0.368, 0.589),
                (s * 0.083 + 0.046, -0.332, 0.588),
            ],
            0.009,
            metal,
            battery,
        )
        pod(
            "Battery catch",
            (s * 0.083, -0.329, 0.624),
            (0.03, 0.015, 0.013),
            orange,
            battery,
        )
    # One rigid mesh per replaceable part; keep moving pivots at the shaft.
    if not bench:
        for group in list(root.children):
            if group == body or group.name.startswith(("PROP_", "GIMBAL_")):
                continue
            for child in list(group.children):
                child.parent = body
                child.location += group.location
            bpy.data.objects.remove(group, do_unlink=True)
    for group in list(root.children):
        bpy.ops.object.select_all(action="DESELECT")
        children = [c for c in group.children if not c.name.startswith("CATCH_")]
        for child in children:
            child.select_set(True)
        bpy.context.view_layer.objects.active = children[0]
        bpy.ops.object.join()


def export(name):
    bpy.ops.export_scene.gltf(
        filepath=str(PUBLIC / name),
        export_format="GLB",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_cameras=False,
        export_lights=False,
    )


with tempfile.TemporaryDirectory() as folder:
    tmp = Path(folder)
    subprocess.run(
        [
            "python3",
            "-c",
            """
from PIL import Image,ImageDraw,ImageFont
import sys, os, math, random
os.chdir(sys.argv[1])
im=Image.new('RGB',(128,128))
for y in range(128):
    for x in range(128):
        warp=((x//8-y//8)%4)<2
        v=int(46+15*math.sin(math.pi*((x if warp else y)%8)/8)+3*math.sin((y if warp else x)*math.pi/2))
        im.putpixel((x,y),(v,v+4,v+6))
im.save('carbon.png')
normal=Image.new('RGB',(128,128))
for y in range(128):
    for x in range(128):
        warp=((x//8-y//8)%4)<2
        tilt=int(36*math.cos(math.pi*((x if warp else y)%8)/8))
        normal.putpixel((x,y),(128+tilt if warp else 128,128 if warp else 128+tilt,250))
normal.save('surface.png')
contact=Image.new('RGB',(128,128),'#303337')
draw=ImageDraw.Draw(contact)
rng=random.Random(15)
for _ in range(85):
    x,y=rng.randrange(128),rng.randrange(128)
    draw.line((x,y,x+rng.randrange(2,13),y+1), fill=rng.choice(['#34383b','#414548','#292c2e']))
contact.save('contact.png')
im=Image.new('RGB',(256,320),'#e8e9df')
d=ImageDraw.Draw(im)
for y,t,sz in [(40,'SAR',82),(139,'กู้ภัย',58),(238,'15 KG',34)]:
    d.text((128,y),t,font=ImageFont.truetype(os.path.join(sys.argv[2], 'noto-thai-600.ttf' if t=='กู้ภัย' else 'noto-latin-600.ttf'),sz),anchor='mt',fill='#25353b')
im.save('plate.png')
""",
            str(tmp),
            str(ROOT / "src/app/og/fonts"),
        ],
        check=True,
    )
    for bench in [True, False]:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.unit_settings.system = "METRIC"
        materials(tmp)
        if bench:
            build(empty("RESCUE_15"), 0, True)
            bpy.context.preferences.filepaths.save_version = 0
            for screen in bpy.data.screens:
                for area in screen.areas:
                    if area.type == "VIEW_3D":
                        view = area.spaces.active
                        view.overlay.show_overlays = False
                        view.shading.color_type = "MATERIAL"
                        view.region_3d.view_location = (0, 0, 0.34)
                        view.region_3d.view_rotation = Vector(
                            (-1.1, -1.65, -0.72)
                        ).to_track_quat("-Z", "Y")
                        view.region_3d.view_distance = 2.8
            bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE), compress=True)
            export("rescue-lifter-workshop.glb")
        else:
            for i in range(3):
                build(empty("LOD" + str(i)), i)
            export("rescue-lifter.glb")
