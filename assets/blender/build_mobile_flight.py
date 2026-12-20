"""Run blender -b assets/blender/drone.blend --python assets/blender/build_mobile_flight.py.

Export the landing page's phone model without modifying the editable CAD.
"""
from pathlib import Path
import bpy

root = Path(__file__).resolve().parents[2]
outer = (
    "Body", "Arm_", "3-hole-beam", "Leg_", "Motor_", "Motor bell", "Motor shoe",
    "Guard", "Cage", "Prop_", "Camera", "Lens", "LED_", "Battery", "Cooling vent",
    "Power button", "USB-C", "Servo port", "Servo recess", "Motor socket",
    "Motor connector", "Motor wire", "Outer screw cover", "Sensor plate",
)
parts = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.name.startswith(outer)]
rotors = [o for o in parts if o.name.startswith('Prop_')]
assert len(rotors) == 4
bpy.ops.object.select_all(action='DESELECT')
for obj in parts:
    bpy.context.view_layer.objects.active = obj
    # Keep the thin concentric rings and blade profiles round at 2x DPR.
    if obj.name.startswith(('Guard', 'Prop_', 'Cage', 'Body')):
        ratio = .58
    elif obj.name.startswith(('Arm_', '3-hole-beam', 'Motor wire')):
        ratio = .10
    else:
        ratio = .30
    if len(obj.data.polygons) > 48:
        mod = obj.modifiers.new('Phone silhouette', 'DECIMATE')
        mod.ratio = ratio
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if obj in rotors:
        for face in obj.data.polygons:
            face.material_index = 0
    else:
        obj.select_set(True)

bpy.context.view_layer.objects.active = bpy.data.objects['Body']
bpy.ops.object.join()
for rotor in rotors:
    rotor.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=str(root / 'public/models/drone-flight-mobile.glb'),
    export_format='GLB', use_selection=True, export_texcoords=False,
    export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
)
