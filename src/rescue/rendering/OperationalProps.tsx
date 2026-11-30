import type { ResolvedObjective } from '../content';
import type { RescueFlight } from '../flight';

export function OperationalProps({ flight }: { flight: RescueFlight }) {
  const { map, objectives } = flight.scenario;
  return <>
    {map.noFlyZones.map(zone => {
      const width = zone.maxX - zone.minX, length = zone.maxZ - zone.minZ;
      const x = (zone.minX + zone.maxX) / 2, z = (zone.minZ + zone.maxZ) / 2;
      return <group key={zone.id} position={[x, .03, z]}>
        <mesh rotation-x={-Math.PI / 2}>
          <planeGeometry args={[width, length]} />
          <meshStandardMaterial color="#96532e" emissive="#572710" emissiveIntensity={.35} transparent opacity={.62} depthWrite={false} />
        </mesh>
        {[-1,1].map(side => <mesh key={side} position={[side * width / 2, .03, 0]}>
          <boxGeometry args={[.09, .035, length]} />
          <meshBasicMaterial color="#efab5d" />
        </mesh>)}
      </group>;
    })}
    {objectives.map((step, index) => <ObjectiveProp key={index} step={step} flight={flight} />)}
  </>;
}

function ObjectiveProp({ step, flight }: { step: ResolvedObjective; flight: RescueFlight }) {
  if (step.kind==='drop_off') {
    const {x,z}=step.position;
    const floor=flight.terrain.surfaceAt(x,z);
    const offset=step.radius+2;
    const delivered=flight.accuracy.length>flight.scenario.objectives.indexOf(step) ||
      (flight.winch==='raise' && flight.scenario.objectives[flight.accuracy.length]===step);
    return <group position={[x,floor,z]}>
      <mesh rotation-x={-Math.PI/2} position-y={.04}><ringGeometry args={[step.radius-.14,step.radius,32]}/><meshBasicMaterial color="#ddd4b4"/></mesh>
      <group position={[offset,flight.terrain.surfaceAt(x+offset,z)-floor,0]}>
        <mesh position-y={.82}><capsuleGeometry args={[.23,.8,4,10]}/><meshStandardMaterial color="#d78131"/></mesh>
        <mesh position-y={1.5}><sphereGeometry args={[.17,10,8]}/><meshStandardMaterial color="#bf9575"/></mesh>
      </group>
      {delivered && <mesh position-y={.14}><boxGeometry args={[.4,.28,.32]}/><meshStandardMaterial color="#b47b42"/></mesh>}
    </group>;
  }
  if (step.kind === 'mark_hazard') {
    const { x, z } = step.position;
    const y = flight.terrain.surfaceAt(x,z);
    return <group position={[x,y+.04,z]}>
      {step.hazard === 'flooded' && <mesh rotation-x={-Math.PI/2}>
        <circleGeometry args={[2.1,26]} /><meshStandardMaterial color="#637f86" roughness={.23} metalness={.28} />
      </mesh>}
      {step.hazard === 'dead_end' && <mesh castShadow position-y={.57}>
        <boxGeometry args={[3.1,1.12,.24]} /><meshStandardMaterial color="#9d4f36" roughness={.9} />
      </mesh>}
      {step.hazard === 'clear' && <mesh position-y={.03} rotation-x={-Math.PI/2}>
        <planeGeometry args={[3,4.5]} /><meshStandardMaterial color="#7e8376" roughness={.93} />
      </mesh>}
      {[-1,1].map(side => <mesh key={side} position={[side*1.65,.36,0]}>
        <cylinderGeometry args={[.09,.17,.72,7]} /><meshStandardMaterial color="#e3ad52" roughness={.77} />
      </mesh>)}
    </group>;
  }
  if (step.kind === 'monitor_read' || step.kind === 'relay_hold') {
    const { x, z } = step.position;
    return <group position={[x + .9,flight.terrain.surfaceAt(x+.9,z),z]}>
      <mesh position-y={.65}><cylinderGeometry args={[.05,.08,1.3,8]} /><meshStandardMaterial color="#757e82" metalness={.4}/></mesh>
      <mesh position={[.12,1.06,.02]}><boxGeometry args={[.32,.29,.19]} /><meshStandardMaterial color={step.kind === 'relay_hold' ? '#638f94' : '#d0a047'} roughness={.71} /></mesh>
    </group>;
  }
  if (step.kind !== 'find_target' && step.kind !== 'inspect_photo') return null;
  const { x, z, marker } = flight.scenario.map.poi[step.subject.slice(4)];
  if (marker === 'existing' || !marker) return null;
  const floor = flight.terrain.surfaceAt(x,z);
  if (marker === 'hiker') return <group position={[x,floor,z]}>
    <mesh position-y={.83}><capsuleGeometry args={[.25,.73,4,10]}/><meshStandardMaterial color="#e0803c" roughness={.72} /></mesh>
    <mesh position-y={1.47}><sphereGeometry args={[.18,12,8]}/><meshStandardMaterial color="#f0c79a" roughness={.9} /></mesh>
  </group>;
  if (marker === 'vessel') return <group position={[x,floor,z]} rotation-y={.48}>
    <mesh position-y={.31} scale={[1.02,.44,2.31]}><sphereGeometry args={[1,14,8]}/><meshStandardMaterial color="#b9603a" roughness={.53} /></mesh>
    <mesh position-y={.64}><boxGeometry args={[1.37,.16,2.62]}/><meshStandardMaterial color="#c8bc9c" roughness={.67} /></mesh>
  </group>;
  return <group position={[x,floor,z]}>
    <mesh position-y={.33}><sphereGeometry args={[.44,14,8]}/><meshStandardMaterial color="#c97545" roughness={.55} /></mesh>
    <mesh position-y={.83}><cylinderGeometry args={[.07,.1,.86,9]}/><meshStandardMaterial color="#ecdbab" metalness={.1}/></mesh>
  </group>;
}

export function FactoryRoads({ flight }: { flight: RescueFlight }) {
  const { map, mission } = flight.scenario;
  if (map.region?.style !== 'industrial') return null;
  const alert = mission.conditions === 'industrial-alert';
  const pylons = map.region.structures.filter(s => s.kind === 'tower').sort((a,b) => a.z-b.z || a.x-b.x);
  return <>
    {map.noFlyZones.map(zone => {
      const width = zone.maxX - zone.minX, length = zone.maxZ - zone.minZ;
      return <group key={zone.id} position={[(zone.minX+zone.maxX)/2,.014,(zone.minZ+zone.maxZ)/2]}>
        <mesh rotation-x={-Math.PI/2} receiveShadow>
          <planeGeometry args={[width+3.6,length+4]}/><meshStandardMaterial color="#4d555a" roughness={.95} />
        </mesh>
        {[-1,1].flatMap(side => [-1,1].map(end => <group key={`${side},${end}`} position={[side*width/2,0,end*length/2]}>
          <mesh position-y={.72}><cylinderGeometry args={[.08,.11,1.44,8]} /><meshStandardMaterial color="#595e60" metalness={.3} /></mesh>
          <mesh position-y={1.52}><sphereGeometry args={[.135,10,8]} /><meshStandardMaterial color={alert ? '#e98943' : '#aa7c50'}
            emissive={alert ? '#e36e25' : '#5f401d'} emissiveIntensity={alert ? 1.6 : .35}/></mesh>
        </group>))}
      </group>;
    })}
    {pylons.slice(1).map((end,i) => {
      const start = pylons[i];
      const dx = end.x-start.x, dz = end.z-start.z;
      const length = Math.hypot(dx,dz);
      if (length > 20) return null;
      return <group key={i} position={[(start.x+end.x)/2,Math.min(start.height,end.height)*.83,(start.z+end.z)/2]}
        rotation-y={Math.atan2(dx,dz)}>
        {[-.55,.55].map(side => <mesh key={side} position-x={side}>
          <boxGeometry args={[.04,.04,length]} /><meshStandardMaterial color="#3f4449" metalness={.4} />
        </mesh>)}
      </group>;
    })}
  </>;
}
