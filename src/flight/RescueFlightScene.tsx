'use client';

import { PhoneSceneCamera } from '@/field/PhoneSceneCamera';
import type { CapturePhoneFrame } from './phone-remote';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { RoundedBox, useTexture } from '@react-three/drei';
import { Suspense, useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { fairleadHeight, caseHeight } from '@/rescue/airframe';
import { flightStep, type RescueFlight } from '@/rescue/flight';
import { currentObjective, objectiveIndex } from '@/rescue/mission-engine';
import { objectiveTarget, sampleHold, surveyCells } from '@/rescue/objectives';
import { RescueTerrain } from './RescueTerrain';
import type { Terrain } from './rescue-landscape';
import { RescueEnvironment } from '@/rescue/rendering/Riverside';
import { FactoryRoads, OperationalProps } from '@/rescue/rendering/OperationalProps';
import { MapModel, RescueDrone } from '@/rescue/rendering/RescueModels';

function SampleBottle() {
  return <group><mesh><cylinderGeometry args={[.12,.12,.28,16]}/><meshStandardMaterial color="#93d4d5" metalness={.2} roughness={.22}/></mesh>
    <mesh position-y={.16}><cylinderGeometry args={[.08,.08,.06,12]}/><meshStandardMaterial color="#f3a555"/></mesh></group>;
}

function MedicalCase() {
  return <group>
    <RoundedBox args={[0.36,0.23,0.29]} radius={0.025}><meshStandardMaterial color="#d24832"/></RoundedBox>
    <mesh position-y={0.117}><boxGeometry args={[0.19,0.006,0.05]}/><meshStandardMaterial color="white"/></mesh>
    <mesh position-y={0.118}><boxGeometry args={[0.05,0.006,0.18]}/><meshStandardMaterial color="white"/></mesh>
  </group>;
}

function LegacySurface({ spawn }: { spawn: { x: number; z: number } }) {
  const [ground,grass]=useTexture(['/field/rescue-riverside-4k.webp','/field/rescue-grass.webp']);
  const renderer=useThree(state=>state.gl);
  useEffect(()=>{
    for(const texture of [ground,grass]){
      texture.colorSpace=THREE.SRGBColorSpace;
      texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
      texture.needsUpdate=true;
    }
    grass.wrapS=grass.wrapT=THREE.RepeatWrapping;
  },[ground,grass,renderer]);
  const detailMaterial=useMemo(()=>{
    const material=new THREE.MeshStandardMaterial({map:ground,roughness:1});
    material.onBeforeCompile=shader=>{
      shader.uniforms.grassDetail={value:grass};
      shader.fragmentShader='uniform sampler2D grassDetail;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        vec2 uv = vMapUv;
        float shore = smoothstep(-0.012, 0.016, uv.y - (1.02 - 0.93 * uv.x));
        float closeDetail = 1.0 - smoothstep(15.0, 78.0, length(vViewPosition));
        vec3 textureA = texture2D(grassDetail, uv * 235.0).rgb;
        vec3 textureB = texture2D(grassDetail, vec2(-uv.y, uv.x) * 145.0).rgb;
        vec3 fine = mix(textureA, textureB, 0.3);
        vec3 meadow = fine * (.83 + .16*sin(uv.x*39.+sin(uv.y*26.)));
        diffuseColor.rgb = mix(meadow, mix(diffuseColor.rgb, diffuseColor.rgb*.5+fine*.65, closeDetail), shore);
      `);
    };
    return material;
  },[ground,grass]);
  useEffect(()=>()=>detailMaterial.dispose(),[detailMaterial]);
  const [color,normal]=useTexture(['/field/gravel-diff.jpg','/field/gravel-nor_gl.jpg']);
  return <>
    <color attach="background" args={['#c2dbe3']}/><fog attach="fog" args={['#c2dbe3',100,280]}/>
    <hemisphereLight args={['#f1f6ff','#928268',1.8]}/><directionalLight position={[-20,40,15]} intensity={2.1}/>
    <mesh position={[-68,0,90]} rotation-x={-Math.PI/2}><planeGeometry args={[560,560]}/><primitive object={detailMaterial} attach="material"/></mesh>
    <mesh rotation-x={-Math.PI/2} position={[spawn.x, 0.012, spawn.z]}><circleGeometry args={[4,64]}/><meshStandardMaterial map={color} normalMap={normal}/></mesh>
  </>;
}

function ObjectiveRing({ terrain, x, z, floor, radius }: {
  terrain: Terrain; x: number; z: number; floor: number; radius: number;
}) {
  const geometry = useMemo(() => {
    const ring = new THREE.RingGeometry(radius * .9, radius * (2.84 / 3), 64);
    ring.rotateX(-Math.PI / 2);
    const positions = ring.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      positions.setY(i, terrain.surfaceAt(x + positions.getX(i), z + positions.getZ(i)) - floor + .017);
    }
    ring.computeBoundingSphere();
    return ring;
  }, [terrain, x, z, floor, radius]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry}><meshBasicMaterial color="#ffd47f" depthWrite={false} /></mesh>;
}

const AIRCRAFT_LAYER = 1;

function World({flight,report}:{flight:RefObject<RescueFlight>;report:()=>void}) {
  const { scenario, terrain } = flight.current;
  const stations = scenario.objectives;
  const stage = objectiveIndex(flight.current);
  const current = currentObjective(flight.current);
  const mapId = scenario.map.id;
  const mapAsset = scenario.map.asset;
  const waterMission = stations.some(step => step.kind === 'collect_sample');
  const { spawn } = scenario.map;
  const drone=useRef<THREE.Group>(null), marker=useRef<THREE.Group>(null);
  const cameraGoal=useMemo(()=>new THREE.Vector3(),[]);
  const photoCamera=useMemo(()=>new THREE.PerspectiveCamera(55,1,.04,500),[]);
  function gimbalPose(camera: THREE.Camera, f: RescueFlight) {
    const yaw = THREE.MathUtils.degToRad(f.yaw);
    camera.position.set(f.x, f.h + .3, f.z);
    camera.rotation.set(-THREE.MathUtils.degToRad(f.gimbalPitch),-yaw,0,'YXZ');
  }
  const shadow=useRef<THREE.Mesh>(null);
  const last=useRef(0);
  useFrame(({camera,clock,gl,scene},delta)=>{
    const f = flight.current;
    const previousImpact = f.lastImpact;
    const dt = flightStep(f, delta, clock.elapsedTime * 1000);
    const height = f.terrain.surfaceAt(f.x, f.z);
    shadow.current?.position.set(f.x,height + .02,f.z);
    shadow.current?.scale.setScalar(1 + .012 * (f.h - height));
    const yaw=-THREE.MathUtils.degToRad(f.yaw);
    if(drone.current){
      drone.current.traverse(node => node.layers.set(AIRCRAFT_LAYER));
      drone.current.position.set(f.x,f.h,f.z);
      drone.current.rotation.set(f.phase==='flight'?-f.dynamics.pitch:0,yaw,f.phase==='flight' || (f.mission.status==='fail' && f.mission.reason==='crash')?-f.dynamics.roll:0,'YXZ');
    }
    const target = objectiveTarget(f, currentObjective(f));
    marker.current?.position.set(target.x,f.terrain.surfaceAt(target.x,target.z) + .04,target.z);
    if (f.surveyCamera) {
      camera.layers.disable(AIRCRAFT_LAYER);
      gimbalPose(camera, f);
    } else {
      camera.layers.enable(AIRCRAFT_LAYER);
      cameraGoal.set(f.x+5.4*Math.sin(yaw),f.h+3.1,f.z+5.4*Math.cos(yaw));
      camera.position.lerp(cameraGoal,1-Math.exp(-dt*5));
      camera.lookAt(f.x-1.8*Math.sin(yaw), f.h+.38, f.z-1.8*Math.cos(yaw));
    }
    if(f.pendingPhoto){
      photoCamera.aspect = gl.domElement.width / gl.domElement.height;
      photoCamera.updateProjectionMatrix();
      gimbalPose(photoCamera, f);
      if (marker.current) marker.current.visible=false;
      try {
        gl.render(scene, photoCamera);
      } finally {
        if (marker.current) marker.current.visible = true;
      }
      const thumb=document.createElement('canvas');
      thumb.width=Math.min(1280,gl.domElement.width);thumb.height=Math.max(1,Math.round(thumb.width*gl.domElement.height/gl.domElement.width));
      thumb.getContext('2d')?.drawImage(gl.domElement,0,0,thumb.width,thumb.height);
      f.previewImage=thumb.toDataURL('image/jpeg',0.9);
      if (f.previewAccepted) f.photos.push({label:f.pendingPhoto,image:f.previewImage});
      report();
      f.pendingPhoto='';
    }
    if(f.lastImpact !== previousImpact || clock.elapsedTime-last.current>0.16){last.current=clock.elapsedTime;report();}
  });
  const cableLength = Math.max(0, flight.current.h - terrain.waterLevel) *
    Math.min(1, flight.current.transfer / sampleHold(current));
  return <>
    {terrain.heightfield
      ? <RescueEnvironment terrain={terrain} field={terrain.heightfield} flight={flight} />
      : <LegacySurface spawn={spawn} />}
    {stations.map(({position:{x,z},kind,radius},i) => {
      const floor = terrain.surfaceAt(x, z);
      return <group key={i} position={[x,floor + .034,z]}>
      {(!terrain.heightfield || kind !== 'return_and_land' || i === stage) &&
        <ObjectiveRing terrain={terrain} x={x} z={z} floor={floor} radius={radius} />}
      {kind==='collect_sample' && <group position={[2.2,0.28,0]}><mesh><sphereGeometry args={[0.55,20,12]}/><meshStandardMaterial color="#f17929"/></mesh><mesh position-y={0.8}><cylinderGeometry args={[0.05,0.05,1.3]}/><meshStandardMaterial color="#fdf3d8"/></mesh></group>}
      {kind==='pick_up' && <RoundedBox position={[3,0.4,0]} args={[1.3,0.8,0.9]} radius={0.06}><meshStandardMaterial color="#697454"/></RoundedBox>}
      {kind==='drop_off' && <group position-x={3}><mesh position-y={0.6}><capsuleGeometry args={[0.27,0.7]}/><meshStandardMaterial color="#e56526"/></mesh><mesh position-y={1.46}><sphereGeometry args={[0.22]}/><meshStandardMaterial color="#bd957a"/></mesh></group>}
      {kind==='pick_up' && stage<=i && <group position={[3,0.93,0]}><MedicalCase/></group>}
      {kind==='drop_off' && stage>i && <group position={[2.5,0.15,0]}>{waterMission?<SampleBottle/>:<MedicalCase/>}</group>}
    </group>;
    })}
    <RescueTerrain terrain={terrain} />
    <FactoryRoads flight={flight.current} />
    <OperationalProps flight={flight.current} />
    {mapAsset && <Suspense fallback={null}><MapModel key={mapId} url={mapAsset}/></Suspense>}
    {current.kind === 'survey_grid' && surveyCells(current).map(({x,z},i) => <mesh key={i}
      position={[x,terrain.surfaceAt(x,z)+.052,z]} rotation-x={-Math.PI/2}>
      <ringGeometry args={[.71,.84,18]} />
      <meshBasicMaterial color={i < flight.current.gridCells.length ? '#8fba83' : '#e3c487'} depthWrite={false}/>
    </mesh>)}
    <group ref={marker}><mesh position-y={4.8}><octahedronGeometry args={[0.65]}/><meshBasicMaterial color="#ffba38"/></mesh></group>
    {!terrain.heightfield && <mesh ref={shadow} rotation-x={-Math.PI/2}><circleGeometry args={[0.68,32]}/><meshBasicMaterial color="#262823" transparent opacity={0.2} depthWrite={false}/></mesh>}
    <group ref={drone}>{flight.current.cable>0 && <mesh position-y={fairleadHeight-flight.current.cable/2}><cylinderGeometry args={[.005,.005,flight.current.cable,6]}/><meshStandardMaterial color="#ddd4bb"/></mesh>}<Suspense fallback={null}><RescueDrone flight={flight}/></Suspense>
    {waterMission && (flight.current.carrying || flight.current.bottleDown && flight.current.transfer>0) && <group position-y={flight.current.carrying?fairleadHeight-.15-flight.current.cable:-cableLength + .17}>
      <SampleBottle/>
      {!flight.current.carrying && <mesh position-y={cableLength / 2}><cylinderGeometry args={[.009,.009,Math.max(.02,cableLength),5]}/><meshStandardMaterial color="#cec5ab"/></mesh>}
    </group>}
    {!waterMission && flight.current.carrying && <group position={[0,fairleadHeight-caseHeight/2-flight.current.cable,0]}><MedicalCase/></group>}</group>
  </>;
}
export default function RescueFlightScene(props:{flight:RefObject<RescueFlight>;report:()=>void;capturePhone?:RefObject<CapturePhoneFrame|null>}) {
  return <Canvas shadows="percentage" camera={{position:[0,2.8,5],near:0.05,far:500,fov:55}} dpr={[1,1.6]} fallback={<p>ต้องเปิด WebGL เพื่อแสดงสนามบิน</p>}><World {...props}/>
    {props.capturePhone && <PhoneSceneCamera capture={props.capturePhone} scale={3} aircraftLayer={AIRCRAFT_LAYER} pose={() => {
      const f = props.flight.current;
      return { x: f.x, y: f.h + .52, z: f.z, yaw: f.yaw, pitch: f.gimbalPitch - 7, roll: f.dynamics.roll * 180 / Math.PI };
    }} />}
  </Canvas>;
}
