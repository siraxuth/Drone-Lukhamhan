"""Run from the original drone.blend. Preserve all evaluated parts, pivots and colours."""
import bpy, json, re, struct, math, sys
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from collections import defaultdict

dest = Path(sys.argv[-1])
root = Path(__file__).resolve().parents[2]
dg = bpy.context.evaluated_depsgraph_get()
groups = defaultdict(list)
checks = {}
colors = {}
def rgb(v):
    return round(255 * min(1, 12.92*v if v <= .0031308 else 1.055*v**(1/2.4)-.055))
def record(name,triangles,color):
    groups[name].extend(triangles)
    colors[name]=color
def tree(tris):
    return BVHTree.FromPolygons([v for t in tris for v in t],[(i,i+1,i+2) for i in range(0,len(tris)*3,3)],all_triangles=True)

for source in bpy.context.scene.objects:
    if source.type not in {'MESH','CURVE'}:continue
    obj=source.evaluated_get(dg)
    mesh=obj.to_mesh()
    mesh.calc_loop_triangles()
    points=[tuple((obj.matrix_world@v.co)*160) for v in mesh.vertices]
    batches=defaultdict(list)
    for tri in mesh.loop_triangles:
        batches[tri.material_index].append(tuple(points[i] for i in tri.vertices))
    for i,tris in batches.items():
        mat=mesh.materials[i] if mesh.materials else None
        color='#'+''.join(f'{rgb(v):02x}' for v in mat.diffuse_color[:3]) if mat else '#888888'
        name=re.sub(r'[^A-Za-z0-9_-]+','-',re.sub(r'\.\d+$','',source.name))
        if len(batches)>1:name+=f'-{i}'
        record(name,tris,color)
    obj.to_mesh_clear()

airframe={name:tree(tris) for name,tris in groups.items()}
for side,port in [(1,3),(-1,6)]:
    for mesh,color in [('Holder-2x2','#98dbff'),('Mounted-SG90','#2056c9'),('Teal-I2','#18a59d')]:
        data=(root/'public/studio/servo'/(mesh+'.stl')).read_bytes()
        local=[[f[i:i+3] for i in [3,6,9]] for f in struct.iter_unpack('<12fH',data[84:])]
        def position(x,y,z):
            return (side*(87.5-y),side*x,z-22.2)
        name=f'PORT{port}-{mesh}'
        record(name,[[position(*v) for v in t] for t in local],color)
        for angle in ([-90,-41,0,41,90] if mesh=='Teal-I2' else [0]):
            a=math.radians(angle)
            def turn(x,y,z):
                return position(x*math.cos(a)-(y+38.5)*math.sin(a),x*math.sin(a)+(y+38.5)*math.cos(a)-38.5,z)
            # Suppress only coplanar seating contact for the BVH test, not the saved geometry.
            def clearance(v):
                x,y,z=turn(*v)
                return x,y,z+(.001 if mesh=='Holder-2x2' else 0)
            part=tree([[clearance(v) for v in tri] for tri in local])
            checks[name+' @ '+str(angle)]=[n for n,b in airframe.items() if b.overlap(part)]
# Validate the axes against the original bore vertices, including their pitch.
for j,(sx,sy) in enumerate([(1,-1),(-1,-1),(-1,1),(1,1)],1):
    arm=[v for tri in groups[f'Arm_{j}'] for v in tri]
    holder=[v for tri in groups[f'PORT{3 if sx==1 else 6}-Holder-2x2'] for v in tri]
    for i in range(11):
        delta=(i-2)*8/math.sqrt(2)
        x,y=sx*(42.55+delta),sy*(32.75+delta)
        assert (abs(x)+abs(y)<68)==(i<2)
        def has_bore(vertices,r):
            return len({(a,b) for a,b,_ in vertices if abs(math.hypot(a-x,b-y)-r)<.005})>=20
        assert has_bore(arm,2.4),(j,i)
        if i==2: assert has_bore(holder,2.5)
print('Fit check',checks,flush=True)
assert not any(checks.values())
for name,triangles in groups.items():
    with (dest/(name+'.stl')).open('wb') as f:
        f.write(bytes(80)+struct.pack('<I',len(triangles)))
        for a,b,c in triangles:
            normal=(Vector(b)-Vector(a)).cross(Vector(c)-Vector(a)).normalized()
            f.write(struct.pack('<12fH',*normal,*a,*b,*c,0))
(dest/'materials.json').write_text(json.dumps(colors))

# Flight models share the same part transforms as the SolidCraft import.
meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in meshes: o.select_set(not o.name.startswith('Prop_'))
bpy.context.view_layer.objects.active=bpy.data.objects['Body']
bpy.ops.object.join()
for o in bpy.context.scene.objects:o.select_set(o.type=='MESH')
for suffix in ['', '-lite']:
    if suffix:
        mod=bpy.data.objects['Body'].modifiers.new('Flight LOD','DECIMATE')
        mod.ratio=.55
    bpy.ops.export_scene.gltf(filepath=str(root/'public/models'/('rcsa-cad'+suffix+'.glb')),export_format='GLB',use_selection=True,export_extras=True,export_apply=True,export_draco_mesh_compression_enable=True,export_draco_mesh_compression_level=6)
