import { useEffect,useLayoutEffect,useMemo,useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as T from 'three';
import { solidTop, type Terrain } from './rescue-landscape';

function Grove({terrain}:{terrain:Terrain}){
  const trunks=useRef<T.InstancedMesh>(null), crowns=useRef<T.InstancedMesh>(null);
  const pine = terrain.style === 'mountain';
  const trees=useMemo(()=>terrain.solids.filter(o=>o.kind==='tree'),[terrain]);
  useLayoutEffect(()=>{
    if(!trunks.current||!crowns.current)return;
    const node=new T.Object3D();
    trees.forEach((s,i)=>{
      const ground = terrain.heightAt(s.x, s.z);
      node.rotation.set(0,i,0);node.position.set(s.x,ground+s.height*0.32,s.z);node.scale.set(s.radius*0.115,s.height*0.64,s.radius*0.115);node.updateMatrix();trunks.current!.setMatrixAt(i,node.matrix);
      for(let j=0;j<3;j++){
        const theta=i+j*2.1,r=s.radius;
        node.position.set(s.x+Math.cos(theta)*r*(pine ? .055 : .25),
          ground+s.height*(pine ? .36+j*.20 : 0.64+j*0.067),s.z+Math.sin(theta)*r*(pine ? .055 : .25));
        node.rotation.set(0,theta,0.13*Math.sin(theta));
        node.scale.set(r*(pine ? 1.07-j*.18 : .85+j*.065),
          s.height*(pine ? .58-j*.09 : .30-j*.032),r*(pine ? 1-j*.17 : .92));
        node.updateMatrix();crowns.current!.setMatrixAt(i*3+j,node.matrix);
        crowns.current!.setColorAt(i*3+j,new T.Color(['#526644','#5e7047','#63784a','#465c44'][(i+j)%4]));
      }
    });
    for(const m of [trunks.current,crowns.current]){m.instanceMatrix.needsUpdate=true;m.computeBoundingSphere();}
    if(crowns.current.instanceColor)crowns.current.instanceColor.needsUpdate=true;
  },[trees,terrain,pine]);
  return <><instancedMesh ref={trunks} castShadow={Boolean(terrain.heightfield)} args={[undefined,undefined,trees.length]}><cylinderGeometry args={[0.65,1,1,7]}/><meshStandardMaterial color="#675340"/></instancedMesh>
    <instancedMesh ref={crowns} castShadow={Boolean(terrain.heightfield)} receiveShadow args={[undefined,undefined,trees.length*3]}>{pine ? <coneGeometry args={[1,1,9]} /> : <icosahedronGeometry args={[1,1]}/>}<meshStandardMaterial roughness={1}/></instancedMesh></>;
}

function River({terrain:t}:{terrain:Terrain}){
  const strips=useMemo(()=>[0,2.6].map(extra=>{
    const pos:number[]=[],tri:number[]=[];
    for(let i=0;i<=180;i++){
      const x=i*2.5-225,z=t.riverZ(x),w=t.width(x)+extra;
      pos.push(x,0,z-w,x,0,z+w);
      if(i){const p=i*2;tri.push(p-2,p-1,p,p,p-1,p+1);}
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(tri);g.computeVertexNormals();return g;
  }),[t]);
  useEffect(()=>()=>strips.forEach(g=>g.dispose()),[strips]);
  const time=useMemo(()=>({value:0}),[]);
  useFrame(({clock})=>{time.value=clock.elapsedTime;});
  return <><mesh geometry={strips[1]} position-y={0.023}><meshStandardMaterial color="#a59b74"/></mesh>
    <mesh geometry={strips[0]} position-y={0.05}><shaderMaterial uniforms={{time}} vertexShader={`varying vec2 p;void main(){p=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
    fragmentShader={`uniform float time;varying vec2 p;void main(){float a=sin(p.x*1.8+p.y*3.4-time*2.+1.2*sin(p.x*.43+time*.4));float b=sin(p.x*.63-p.y*2.3+time);float light=smoothstep(.68,1.,a*b);vec3 c=mix(vec3(.055,.23,.23),vec3(.16,.39,.37),.5+.5*sin(p.x*.05+p.y*.14));gl_FragColor=vec4(c+light*.14,1.);
    #include <colorspace_fragment>
    }`}/></mesh></>;
}

function Reeds({ terrain }: { terrain: Terrain }) {
  const mesh = useRef<T.InstancedMesh>(null);
  const geometry = useMemo(() => {
    const blade = new T.BufferGeometry();
    blade.setAttribute('position', new T.Float32BufferAttribute([
      -.08,0,0,.08,0,0,-.07,.53,.03,.04,.52,.03,-.19,1,.09,
      0,0,-.07,0,0,.09,-.07,.53,.08,-.04,.58,.16,-.07,1,.25,
    ],3));
    blade.setIndex([0,1,2,1,3,2,2,3,4,5,6,7,6,8,7,7,8,9]);
    blade.computeVertexNormals();
    return blade;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const reeds = mesh.current;
    const node = new T.Object3D();
    const green = new T.Color();
    let count = 0;
    for (let i = 0; i < 680; i++) {
      const side = i % 2 ? 1 : -1;
      const x = (i - 340) * .49 + 2.2 * Math.sin(i * 1.27);
      const z = terrain.riverZ(x) + side * (terrain.width(x) + .4 + 3 * Math.sin(i * .038) ** 2);
      if (Math.sin(i * .081 + side) < -.26 || terrain.wet(x,z) ||
        terrain.docks.some(dock => Math.hypot(dock.x - x,dock.z - z) < 6) ||
        terrain.bridge && Math.abs(terrain.bridge.x - x) < 6) continue;
      node.position.set(x, terrain.heightAt(x,z), z);
      node.rotation.y = i * 2.14;
      node.scale.setScalar(.57 + .6 * Math.sin(i * .91) ** 2);
      node.updateMatrix();
      reeds.setMatrixAt(count, node.matrix);
      reeds.setColorAt(count++, green.setHSL(.22 + .026 * Math.sin(i * 1.7), .23, .24 + .05 * Math.cos(i)));
    }
    reeds.count = count;
    reeds.instanceMatrix.needsUpdate = true;
    if (reeds.instanceColor) reeds.instanceColor.needsUpdate = true;
    reeds.computeBoundingSphere();
  }, [terrain]);
  return <instancedMesh ref={mesh} args={[undefined, undefined, 680]} geometry={geometry} receiveShadow>
    <meshStandardMaterial side={T.DoubleSide} roughness={.9} />
  </instancedMesh>;
}

function Dock({ dock, water }: { dock: Terrain['docks'][number]; water: number }) {
  const boards = useRef<T.InstancedMesh>(null);
  const count = Math.ceil(dock.length / .32);
  useLayoutEffect(() => {
    if (!boards.current) return;
    const board = new T.Object3D();
    const wood = new T.Color();
    const length = dock.length / count;
    for (let i = 0; i < count; i++) {
      board.position.set(0, 0, (i + .5) * length - dock.length / 2);
      board.scale.set(dock.width, .14, length * .93);
      board.updateMatrix();
      boards.current.setMatrixAt(i, board.matrix);
      boards.current.setColorAt(i, wood.setHSL(.086, .26, .23 + .035 * Math.sin(i * 2.1)));
    }
    boards.current.instanceMatrix.needsUpdate = true;
    if (boards.current.instanceColor) boards.current.instanceColor.needsUpdate = true;
    boards.current.computeBoundingSphere();
  }, [count, dock]);
  return <group position={[dock.x, water + .8, dock.z]}>
    <instancedMesh ref={boards} args={[undefined, undefined, count]} castShadow receiveShadow>
      <boxGeometry args={[1,1,1]} /><meshStandardMaterial roughness={.86} />
    </instancedMesh>
    {[-1,1].flatMap(side => [-.41,.41].map(offset => <mesh key={`${side}-${offset}`} position={[side*dock.width*.46,-.7,offset*dock.length]} castShadow>
      <boxGeometry args={[.22,2.2,.22]} /><meshStandardMaterial color="#685745" roughness={.87} />
    </mesh>))}
  </group>;
}

function Boat({ boat, water }: { boat: Terrain['boats'][number]; water: number }) {
  const hull = useMemo(() => {
    const shape = new T.Shape();
    shape.moveTo(-.82, -2.18);
    shape.lineTo(.82, -2.18);
    shape.quadraticCurveTo(1.24, 1.17, 0, 2.91);
    shape.quadraticCurveTo(-1.24, 1.17, -.82, -2.18);
    return new T.ExtrudeGeometry(shape, { depth: .44, bevelEnabled: true, bevelSize: .1, bevelThickness: .075, bevelSegments: 1, curveSegments: 7 });
  }, []);
  useEffect(() => () => hull.dispose(), [hull]);
  return <group position={[boat.x, water - .12, boat.z]} rotation-y={boat.yaw}>
    <mesh geometry={hull} rotation-x={-Math.PI/2} castShadow><meshStandardMaterial color="#7b5141" roughness={.58} /></mesh>
    <mesh geometry={hull} scale={[.91,.91,.07]} rotation-x={-Math.PI/2} position-y={.47}><meshStandardMaterial color="#dfd3b4" roughness={.72} /></mesh>
    {[-1,.04,.96].map(z => <mesh key={z} position={[0,.55,z]}><boxGeometry args={[1.45,.11,.31]}/><meshStandardMaterial color="#735642" roughness={.88}/></mesh>)}
    <mesh position={[0,.35,2.2]}><boxGeometry args={[.42,.52,.56]} /><meshStandardMaterial color="#384545" roughness={.55}/></mesh>
  </group>;
}

function Bridge({ bridge }: { bridge: NonNullable<Terrain['bridge']> }) {
  const { x, z, deckY, width, length } = bridge;
  const rails = useRef<T.InstancedMesh>(null);
  const posts = Math.ceil(length / 3);
  useLayoutEffect(() => {
    if (!rails.current) return;
    const node = new T.Object3D();
    for (const side of [-1,1]) for (let i = 0; i < posts; i++) {
      node.position.set(side * (width / 2 - .14), .34, (i / (posts - 1) - .5) * (length - .7));
      node.updateMatrix();
      rails.current.setMatrixAt((side === -1 ? 0 : posts) + i, node.matrix);
    }
    rails.current.instanceMatrix.needsUpdate = true;
    rails.current.computeBoundingSphere();
  }, [length, posts, width]);
  return <group position={[x,deckY,z]}>
    <mesh castShadow receiveShadow><boxGeometry args={[width,.58,length]} /><meshStandardMaterial color="#858982" roughness={.9} /></mesh>
    <mesh position-y={.297} receiveShadow><boxGeometry args={[width-.48,.017,length-.05]} /><meshStandardMaterial color="#515553" roughness={.95} /></mesh>
    <mesh position-y={.313} receiveShadow><boxGeometry args={[.091,.012,length-.15]} /><meshStandardMaterial color="#c0ab6f" roughness={.87} /></mesh>
    <instancedMesh ref={rails} args={[undefined,undefined,posts*2]} castShadow>
      <boxGeometry args={[.15,1.02,.15]} /><meshStandardMaterial color="#989e98" roughness={.68} />
    </instancedMesh>
    {[-1,1].flatMap(side => [.58,.83].map(height => <mesh key={`${side}-${height}`} position={[side*(width/2-.13),height,0]} castShadow>
      <boxGeometry args={[.097,.09,length]} /><meshStandardMaterial color="#b5b9a9" roughness={.62} />
    </mesh>))}
  </group>;
}

function Tower({ radius, height }: { radius: number; height: number }) {
  return <>
    <mesh position-y={height/2} castShadow><cylinderGeometry args={[.19,.31,height,8]} />
      <meshStandardMaterial color="#6e7979" metalness={.55} roughness={.38} /></mesh>
    {[.66,.82].map(fraction => <mesh key={fraction} position-y={height*fraction} castShadow>
      <boxGeometry args={[radius*1.85,.13,.16]}/><meshStandardMaterial color="#5a6b70" metalness={.51}/>
    </mesh>)}
    <mesh position-y={height+.04}><sphereGeometry args={[.16,10,8]}/><meshStandardMaterial color="#aa6249"
      emissive="#c9452e" emissiveIntensity={.46}/></mesh>
  </>;
}

function Warehouse({ radius, height }: { radius: number; height: number }) {
  return <>
    <mesh position-y={height*.46} castShadow receiveShadow>
      <boxGeometry args={[radius*1.46,height*.92,radius*1.36]}/>
      <meshStandardMaterial color="#868e91" roughness={.83} metalness={.12}/>
    </mesh>
    <mesh position-y={height*.95} castShadow receiveShadow>
      <boxGeometry args={[radius*1.53,height*.10,radius*1.44]}/>
      <meshStandardMaterial color="#58636c" roughness={.72} metalness={.26}/>
    </mesh>
    <mesh position={[0,height*.33,radius*.685]}>
      <boxGeometry args={[radius*.68,height*.53,.09]}/><meshStandardMaterial color="#3a4c54" roughness={.73}/>
    </mesh>
    <mesh position={[0,height*.70,radius*.686]}>
      <boxGeometry args={[radius*1.12,.22,.075]}/><meshStandardMaterial color="#ae8654" roughness={.73}/>
    </mesh>
  </>;
}

export function RescueTerrain({ terrain }: { terrain: Terrain }) {
  const { boats, docks, bridge, heightfield, waterLevel } = terrain;
  return <>
    <Grove terrain={terrain} />
    {terrain.water && (heightfield ? <Reeds terrain={terrain} /> : <River terrain={terrain}/>)}
    {boats.map(boat => <Boat key={boat.x} boat={boat} water={waterLevel} />)}
    {docks.map(dock => <Dock key={dock.x} dock={dock} water={waterLevel} />)}
    {terrain.solids.filter(s => s.kind !== 'tree').map((s,i) => {
      const base = terrain.heightAt(s.x,s.z);
      const height = solidTop(terrain,s) - base;
      return <group key={i} position={[s.x,base,s.z]}>
        {s.kind === 'tower' ? <Tower radius={s.radius} height={height} /> : s.kind === 'warehouse'
          ? <Warehouse radius={s.radius} height={height} /> : s.kind === 'pier'
          ? <mesh position-y={height/2} castShadow receiveShadow><cylinderGeometry args={[s.radius,s.radius*1.1,height,10]}/><meshStandardMaterial color="#85847a" roughness={.92}/></mesh>
          : <>
            <mesh position-y={height*.32} castShadow receiveShadow><boxGeometry args={[s.radius*1.4,height*.64,s.radius*1.4]}/><meshStandardMaterial color={s.kind==='house'?'#bab09a':'#828368'} roughness={.89}/></mesh>
            <mesh position-y={height*.82} rotation-y={Math.PI/4} castShadow receiveShadow><coneGeometry args={[s.radius*1.113,height*.36,4]}/><meshStandardMaterial color={s.kind==='house'?'#845a47':'#d4a05a'} roughness={.82}/></mesh>
            <mesh position={[0,.91,s.radius*.7+.02]}><planeGeometry args={[.94,1.82]}/><meshStandardMaterial color="#505149" roughness={.91}/></mesh>
            {heightfield && [-1,1].map(side => <mesh key={side} position={[side*s.radius*.39,height*.43,s.radius*.7+.07]}><boxGeometry args={[.94,.73,.09]} /><meshStandardMaterial color="#52635f" roughness={.38} /></mesh>)}
          </>}
      </group>;
    })}
    {bridge && <Bridge bridge={bridge} />}
  </>;
}
