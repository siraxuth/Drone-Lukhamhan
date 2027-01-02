"""Regenerate the millimetre SolidCraft design from drone.blend and the original I2 files."""
from pathlib import Path
import json, subprocess, shutil, tempfile

root = Path(__file__).resolve().parent
cli = shutil.which('solidcraft-cli') or '/opt/solidcraft/bin/solidcraft-cli'
steps = []
def cmd(command, **params):
    steps.append(dict(command=command,params=params))
def run(*args):
    result=subprocess.run([cli,'run','-',*args,'--results'],input=json.dumps(steps),text=True,stdout=subprocess.PIPE)
    if result.returncode: raise RuntimeError(result.stdout[:450])
    report=json.loads(result.stdout)
    assert all(item.get('dof',0)==0 for item in report)
    print(len(steps), 'SolidCraft commands',flush=True)
    steps.clear()

def insert(name, convert=False):
    cmd('file.insert_mesh',name=name,path=str(dest/(name+'.stl')))
    if convert:
        cmd('mesh.convert',name='Solid '+name,body=name,repair=True)
    cmd('appearance.assign',bodies=[name],color=palette[name],opacity=.42 if 'Holder-2x2' in name else 1)

def mounts():
    # Arm_2 and its three mirrors. From the inboard end, holes 1 and 2 are occupied.
    cmd('parameters.add',name='PinDiameter',expression='4.4 mm')
    for side,port in [(1,3),(-1,6)]:
        for sy,end in [(-1,'front'),(1,'rear')]:
            name=f'P{port}-{end}'
            x,y=side*42.55,sy*32.75
            cmd('solid.cylinder',name=name+' hole 3',body_name=name,base=[x,y,7],diameter='PinDiameter',height=14.8)
            cmd('solid.cylinder',name=name+' cap',base=[x,y,21.8],diameter=7,height=2.6,operation='join',targets=[name])
            cmd('solid.cylinder',name=name+' drive',base=[x,y,23.1],diameter=3,height=1.5,operation='cut',targets=[name])
            cmd('appearance.assign',bodies=[name],color='#b1b5bc')

with tempfile.TemporaryDirectory() as folder:
    dest=Path(folder)
    subprocess.run(['blender','-b','--python-exit-code','1','--python',root.parent/'blender/build_drone.py','--','--arm3',dest],check=True)
    subprocess.run(['blender','-b',dest/'arm3.blend','--python-exit-code','1','--python',root/'export.py','--',dest],check=True)
    palette=json.loads((dest/'materials.json').read_text())
    core=[n for n in palette if n.startswith(('Body','Arm_','Leg_','Guard','Motor_','Prop_','3-hole-beam_')) or n in ['Sensor-plate','Camera','Lens','Battery','BatteryLabel']]
    for n in core: insert(n,True)
    corefile=root/'RCSA-EDU.sc'
    run('--save',str(corefile))
    mounts()
    run('--chord','0.03','--out',str(root.parents[1]/'public/studio/servo/V-locks.glb'))
    for n in palette:
        if n not in core and not n.startswith('PORT'): insert(n)
    bare=root/'RCSA-LED-ready.sc'
    run('--in',str(corefile),'--save',str(bare))
    mounts()
    for n in palette:
        if n.startswith('PORT'): insert(n)
    run('--in',str(bare),'--save',str(root/'RCSA-Arm3-I2.sc'))
    subprocess.run([cli,'run',corefile,'--out',root/'RCSA-EDU.step','--quiet'],check=True)
