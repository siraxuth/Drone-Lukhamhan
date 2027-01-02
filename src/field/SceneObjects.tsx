'use client';

import { rcsa2027Mat } from './rcsa-2027';
import { DuelObject } from './DuelObject';
import { duelCourses, duelMat, teamColors, type Duel } from './duel';
import { useFrame, useThree } from '@react-three/fiber';
import { matRect, type MatSpec } from './practice';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { padLabels, cellName, type BaseSpec, type SceneObject, type ScenarioPattern, type StartPoint } from '@/lib/scenarios';

/** ข้อมูลที่ส่งเข้า 3D/2D: ลายสนาม + วัตถุ + เวลาที่แต่ละจุด/ห่วงถูกทำสำเร็จ (มิลลิวินาที จากผลจำลอง) */
export type SceneSpec = { duel?:Duel; takeoffHoop?:boolean; mat?: MatSpec; pattern: ScenarioPattern; objects: SceneObject[]; visits: Record<string, number>; start?: StartPoint; base?: BaseSpec };

export function ImageMat({ mat }: { mat: MatSpec }) {
  const invalidate = useThree(state => state.invalidate);
  const mesh = useRef<THREE.MeshBasicMaterial>(null);
  const rect = matRect(mat);
  useEffect(() => {
    let disposed = false;
    const texture = new THREE.TextureLoader().load(mat.url, map => {
      if (!mesh.current || disposed) return;
      if(mat.url===duelMat.url){
        // The printed outlines stay on the mat. The equipment faces move with their meshes.
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=960;
        const ctx=canvas.getContext('2d')!;
        ctx.drawImage(map.image,0,0,960,960);
        ctx.fillStyle='#192027';
        for(const o of duelCourses[0].config.objects){
          const x=480+96*o.x,y=480-96*o.y;
          if(o.type==='hoop')ctx.fillRect(x-o.size!*48-4,y-26,o.size!*96+8,52);
          else ctx.fillRect(x-42,y-42,84,84);
        }
        for(const [x,color] of [[235,'rgba(255,64,93,.22)'],[725,'rgba(52,183,255,.22)']] as const){
          const light=ctx.createRadialGradient(x,450,10,x,450,470);
          light.addColorStop(0,color);light.addColorStop(1,'transparent');
          ctx.fillStyle=light;ctx.fillRect(0,0,960,960);
        }
        (map as THREE.Texture).image=canvas;
      }
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 8;
      mesh.current.map = map;
      mesh.current.needsUpdate = true;
      invalidate();
    });
    return () => { disposed = true; texture.dispose(); };
  }, [mat.url, invalidate]);
  return <mesh rotation={[-Math.PI / 2, 0, 0]} position={[rect.x + rect.width / 2, 0.002, rect.y + rect.length / 2]}>
    <planeGeometry args={[rect.width, rect.length]} />
    <meshBasicMaterial ref={mesh} toneMapped={false} />
  </mesh>;
}

const p3 = (x: number, y: number, z = 0): [number, number, number] => [x, z, -y];
const BLUE = '#3b82f6', GREEN = '#22c55e', ORANGE = '#f59e0b';

/** พื้นสนามสำหรับลายกริด/พื้นว่าง วาดด้วย canvas: เส้นทุก 1 ม. และกริด 5×5 ม. ตรงกลางพร้อมชื่อช่อง A1–E5 */
export function PlainMat({ pattern, low }: { pattern: ScenarioPattern; low: boolean }) {
  const tex = useMemo(() => {
    const S = low ? 1024 : 2048, k = S / 10; // พิกเซลต่อเมตร
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d')!;
    g.fillStyle = '#212839'; g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(255,255,255,0.11)'; g.lineWidth = Math.max(1, k * 0.012);
    for (let i = 0; i <= 10; i++) { g.beginPath(); g.moveTo(i * k, 0); g.lineTo(i * k, S); g.stroke(); g.beginPath(); g.moveTo(0, i * k); g.lineTo(S, i * k); g.stroke(); }
    if (pattern === 'grid5') {
      // กริด 5×5 ม. กึ่งกลางสนาม (ช่องกลางคือแท่นฐาน): พิกัด -2.5…2.5 ม.
      const o = 2.5 * k, cx = S / 2, cy = S / 2;
      g.fillStyle = 'rgba(59,130,246,0.16)'; g.fillRect(cx - o, cy - o, o * 2, o * 2);
      g.strokeStyle = 'rgba(147,197,253,1)'; g.lineWidth = Math.max(3, k * 0.035);
      for (let i = 0; i <= 5; i++) {
        g.beginPath(); g.moveTo(cx - o + i * k, cy - o); g.lineTo(cx - o + i * k, cy + o); g.stroke();
        g.beginPath(); g.moveTo(cx - o, cy - o + i * k); g.lineTo(cx + o, cy - o + i * k); g.stroke();
      }
      g.fillStyle = 'rgba(219,234,254,0.8)'; g.font = `bold ${Math.round(k * 0.34)}px ui-monospace, monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let xi = -2; xi <= 2; xi++) for (let yi = -2; yi <= 2; yi++) {
        if (xi === 0 && yi === 0) continue;
        g.fillText(cellName(xi, yi), cx + xi * k, cy - yi * k);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = low ? 2 : 8;
    return t;
  }, [pattern, low]);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 0]}>
      <planeGeometry args={[10, 10]} />
      <meshStandardMaterial map={tex} roughness={0.95} metalness={0} />
    </mesh>
  );
}

/** ป้ายตัวเลข/ข้อความเล็กๆ เป็นสไปรต์ (ใช้บอกลำดับจุดผ่าน) */
function useLabel(text: string, color = '#ffffff') {
  return useMemo(() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = 'rgba(15,23,42,0.85)'; g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill();
    g.strokeStyle = color; g.lineWidth = 6; g.stroke();
    g.fillStyle = color; g.font = 'bold 64px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 68);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }, [text, color]);
}

/** ดูเวลาเล่น แล้วเปลี่ยนสีเป็นเขียวเมื่อทำสำเร็จ (ไม่ผ่าน React state เพื่อไม่ให้ render ทุกเฟรม) */
function useVisited(id: string, spec: SceneSpec, playheadRef?: React.RefObject<number>) {
  const mats = useRef<THREE.MeshBasicMaterial[]>([]);
  const state = useRef(false);
  useFrame(() => {
    const t = spec.visits[id];
    const done = t !== undefined && (playheadRef?.current ?? 0) >= t;
    if (done === state.current) return;
    state.current = done;
    mats.current.forEach((m) => m.color.set(done ? GREEN : (m.userData.base as string)));
  });
  return (m: THREE.MeshBasicMaterial | null, base: string) => { if (m) { m.userData.base = base; if (!mats.current.includes(m)) mats.current.push(m); } };
}

function Waypoint({ o, spec, playheadRef }: { o: Extract<SceneObject, { type: 'waypoint' }>; spec: SceneSpec; playheadRef?: React.RefObject<number> }) {
  const reg = useVisited(o.id, spec, playheadRef);
  const r = (o.r ?? 45) / 100;
  const label = useLabel(o.order ? String(o.order) : '●');
  const top = (o.zMax ?? 250) > 200 ? 1.8 : (o.zMax ?? 250) / 100;
  return (
    <group position={p3(o.x, o.y)}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 0]}>
        <ringGeometry args={[r * 0.82, r, 48]} />
        <meshBasicMaterial ref={(m) => reg(m, BLUE)} color={BLUE} transparent opacity={0.95} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
        <circleGeometry args={[r * 0.82, 48]} />
        <meshBasicMaterial ref={(m) => reg(m, BLUE)} color={BLUE} transparent opacity={0.18} />
      </mesh>
      <mesh position={[0, top / 2, 0]}>
        <cylinderGeometry args={[r, r, top, 32, 1, true]} />
        <meshBasicMaterial ref={(m) => reg(m, BLUE)} color={BLUE} transparent opacity={0.08} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <sprite position={[0, Math.min(top, 1.5) + 0.12, 0]} scale={[0.34, 0.34, 1]}>
        <spriteMaterial map={label} depthWrite={false} />
      </sprite>
    </group>
  );
}

function Hoop({ o, spec, playheadRef }: { o: Extract<SceneObject, { type: 'hoop' }>; spec: SceneSpec; playheadRef?: React.RefObject<number> }) {
  const reg = useVisited(o.id, spec, playheadRef);
  // โครงห่วงตามที่เอนจินใช้ชน: เสา 2 ข้างตั้งจากพื้น คานล่าง/คานบนห่างจากช่องลอด 12 ซม. ฐานถ่วงรองใต้เสาทั้งสองข้าง
  const w = o.size ?? 1, bottom = Math.max(0, ((o.zMin ?? 55) - 12) / 100), top = ((o.zMax ?? 150) + 12) / 100, t = 0.045;
  const foot = 0.42, footH = 0.035;
  return (
    <group position={p3(o.x, o.y)} rotation={[0, -((o.yaw ?? 0) * Math.PI) / 180, 0]}>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * (w / 2 + t / 2), (top + t) / 2, 0]}>
            <boxGeometry args={[t, top + t, t]} />
            <meshBasicMaterial ref={(m) => reg(m, ORANGE)} color={ORANGE} />
          </mesh>
          <mesh position={[side * (w / 2 + t / 2), footH / 2, 0]}>
            <boxGeometry args={[0.13, footH, foot]} />
            <meshStandardMaterial color="#2a2f3a" roughness={0.7} />
          </mesh>
          <mesh position={[side * (w / 2 + t / 2), footH + 0.012, 0]}>
            <boxGeometry args={[0.1, 0.024, 0.1]} />
            <meshStandardMaterial color="#454c5c" roughness={0.6} metalness={0.3} />
          </mesh>
        </group>
      ))}
      {(bottom ? [bottom - t / 2, top + t / 2] : [top + t / 2]).map((y, i) => (
        <mesh key={i} position={[0, y, 0]}>
          <boxGeometry args={[w + t * 2, t, t]} />
          <meshBasicMaterial ref={(m) => reg(m, ORANGE)} color={ORANGE} />
        </mesh>
      ))}
    </group>
  );
}

function SquarePad({ o, spec, playheadRef }: { o: Extract<SceneObject, { type: 'pad' }>; spec: SceneSpec; playheadRef?: React.RefObject<number> }) {
  const register = useVisited(o.id, spec, playheadRef);
  const h = (o.height ?? 20) / 100;
  const accent = o.role === 'takeoff' ? '#49ff9b' : o.role === 'reload' ? '#31edff' : '#ffcb45';
  const map = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#0b1b2c';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 7;
    ctx.strokeRect(10, 10, 492, 492);
    ctx.setLineDash([52, 12]);
    ctx.strokeRect(26, 26, 460, 460);
    ctx.beginPath();
    ctx.arc(256, 256, 198, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.textAlign = 'center';
    ctx.font = 'bold 190px sans-serif';
    ctx.fillText(o.role === 'reload' ? '+' : o.role === 'takeoff' ? '↑' : '◎', 256, 260);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 49px sans-serif';
    ctx.fillText(padLabels[o.role].toUpperCase(), 256, 343);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
  }, [accent, o.role]);
  useEffect(() => () => map.dispose(), [map]);
  return <group position={p3(o.x, o.y)}>
    <mesh position={[0, h / 2, 0]}><boxGeometry args={[1.5, h, 1.5]} /><meshStandardMaterial color="#26394c" /></mesh>
    <mesh position={[0, h - 0.02, 0]}><boxGeometry args={[1.504, 0.024, 1.504]} /><meshBasicMaterial ref={m => register(m, accent)} color={accent} /></mesh>
    <mesh position={[0, h + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[1.5, 1.5]} /><meshBasicMaterial map={map} />
    </mesh>
  </group>;
}

type Pad = Extract<SceneObject, { type: 'platform' }>;

function padTexture(skin: Pad['skin'], reload: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const accent = reload ? '#31edff' : '#ff873e';
  ctx.translate(256, 256);
  ctx.fillStyle = '#0c182a';
  ctx.fillRect(-256, -256, 512, 512);
  ctx.strokeStyle = accent;
  const ring = (radius: number, width: number) => {
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();
  };
  ring(244, 8);
  ring(146, 3);
  const count = skin === 'pulse' ? 48 : skin === 'sector' ? 6 : 4;
  for (let i = 0; i < count; i++) {
    const step = 2 * Math.PI / count;
    ctx.rotate(step);
    ctx.beginPath();
    ctx.arc(0, 0, 203, 0.012, step * 0.83);
    ctx.lineWidth = skin === 'sector' ? 43 : skin === 'pulse' ? 28 : 12;
    ctx.stroke();
    ctx.fillStyle = '#e1f6ff';
    ctx.fillRect(162, -3, 17, 6);
  }
  ctx.fillStyle = accent;
  if (reload) {
    ctx.fillRect(-72, -43, 144, 32);
    ctx.fillRect(-16, -99, 32, 144);
  } else {
    ctx.translate(0, -27);
    ring(64, 10);
    ring(18, 26);
    ctx.translate(0, 27);
  }
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(reload ? 'RELOAD' : 'DROP', 0, 94);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

function Platform({ o }: { o: Pad }) {
  const r = o.r ?? 0.5, h = (o.height ?? 20) / 100;
  const map = useMemo(() => o.skin || o.reload ? padTexture(o.skin, !!o.reload) : null, [o.skin, o.reload]);
  useEffect(() => () => map?.dispose(), [map]);
  return (
    <group position={p3(o.x, o.y)}>
      <mesh position={[0, h / 2, 0]}>
        <cylinderGeometry args={[r, r, h, 64]} />
        <meshStandardMaterial color={map ? '#21324a' : '#1d3fae'} roughness={0.55} />
      </mesh>
      {map && <mesh position={[0, h + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[r, 64]} /><meshBasicMaterial map={map} />
      </mesh>}
      <mesh position={[0, h - 0.022, 0]}>
        <cylinderGeometry args={[r + 0.001, r + 0.001, 0.024, 64, 1, true]} />
        <meshBasicMaterial color={o.reload ? '#31edff' : map ? '#ff873e' : '#ffffff'} />
      </mesh>
      {!map && <mesh position={[0, h + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[r * 0.92, r * 0.96, 64]} /><meshBasicMaterial color="#ffffff" /></mesh>}
    </group>
  );
}

function Balloon({ o, popped }: { o: Extract<SceneObject, { type: 'balloon' }>; popped: boolean }) {
  const z = (o.z ?? 145) / 100;
  return (
    <group position={p3(o.x, o.y)}>
      <mesh position={[0, (z - 0.17) / 2, 0]}><boxGeometry args={[0.04, z - 0.17, 0.04]} /><meshStandardMaterial color="#c2641a" /></mesh>
      {!popped && <mesh position={[0, z, 0]}><sphereGeometry args={[0.16, 24, 18]} /><meshStandardMaterial color="#ef4466" roughness={0.35} /></mesh>}
    </group>
  );
}

function useBoardTexture() {
  return useMemo(() => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d')!;
    const order = ['#1b2f9c', '#1f6feb', '#2a9d3a', '#e6c200', '#f28c00', '#d62828'];
    g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(128, 128, 125 - i * (125 / 6), 0, Math.PI * 2); g.fillStyle = order[i]; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }, []);
}

function Target({ o }: { o: Extract<SceneObject, { type: 'target' }> }) {
  const tex = useBoardTexture();
  const cz = (o.cz ?? 140) / 100, r = (o.r ?? 50) / 100;
  // หันหน้าเข้าหากลางสนาม (โดรนยิงจากฐานมาทางเป้า)
  const facing = o.y > 0 ? 0 : Math.PI;
  return (
    <group position={p3(o.x, o.y)} rotation={[0, facing, 0]}>
      <mesh position={[0, cz, 0.01]}><circleGeometry args={[r, 64]} /><meshStandardMaterial map={tex} roughness={0.8} side={THREE.DoubleSide} /></mesh>
      <mesh position={[0, cz / 2, -0.03]}><boxGeometry args={[0.05, cz, 0.05]} /><meshStandardMaterial color="#c2641a" /></mesh>
    </group>
  );
}

function MeasuredFootprint({ object, color }: { object: Extract<SceneObject, { type: 'pad' | 'hoop' | 'platform' }>; color: string }) {
  const depth = object.type === 'hoop' ? 0.5 : 1;
  const geometry = useMemo(() => {
    const positions: number[] = [];
    for (let i = 0; i < 6; i++) {
      const x = -0.45 + i * 0.18;
      for (const side of [-1, 1]) {
        positions.push(x - 0.05, 0, side * depth / 2, x + 0.05, 0, side * depth / 2);
        positions.push(side * 0.5, 0, (x - 0.05) * depth, side * 0.5, 0, (x + 0.05) * depth);
      }
    }
    return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  }, [depth]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <lineSegments geometry={geometry} position={p3(object.x, object.y, 0.004)}
    rotation-y={object.type === 'hoop' ? -(object.yaw ?? 0) * Math.PI / 180 : 0}>
    <lineBasicMaterial color={color} transparent opacity={0.6} />
  </lineSegments>;
}

function TeamEquipment({ o, spec, playheadRef }: { o: Extract<SceneObject, {type: 'pad' | 'hoop' | 'platform'}>; spec: SceneSpec; playheadRef?: React.RefObject<number> }) {
  const register = useVisited(o.id, spec, playheadRef);
  const color = teamColors[o.team!];
  const label = useLabel(String(o.lane), color);
  const measured = spec.mat?.url === rcsa2027Mat.url;
  return <>
    <DuelObject printed={spec.mat?.url === duelMat.url} measured={measured} o={o} register={register} />
    {measured && <MeasuredFootprint object={o} color={color} />}
    {o.lane && !(measured && o.type === 'platform') && <sprite position={p3(o.x, o.y, o.type === 'hoop' ? (o.zMax ?? 160) / 100 + 0.2 : measured ? 0.51 : 0.34)} scale={[0.22, 0.22, 1]}>
      <spriteMaterial map={label} />
    </sprite>}
  </>;
}

/** วาดวัตถุของโจทย์ฝึกทั้งหมด (จุดผ่าน ห่วง แท่น ลูกโป่ง เป้า) · ถ้าเป็นสนามแข่งจริง วาดเฉพาะจุดผ่านและห่วงที่เพิ่ม */
export function SceneLayer3D({ spec, popped, playheadRef }: { spec: SceneSpec; popped: string[]; playheadRef?: React.RefObject<number> }) {
  const custom = spec.pattern !== 'standard';
  return (
    <>
      {spec.objects.map((o) => {
        if(o.team&&(o.type==='hoop'||o.type==='pad'||o.type==='platform')) return <TeamEquipment key={o.id} o={o} spec={spec} playheadRef={playheadRef}/>;
        if (o.type === 'waypoint') return <Waypoint key={o.id} o={o} spec={spec} playheadRef={playheadRef} />;
        if (o.type === 'hoop') return <Hoop key={o.id} o={o} spec={spec} playheadRef={playheadRef} />;
        if (!custom) return null;
        if (o.type === 'pad') return <SquarePad key={o.id} o={o} spec={spec} playheadRef={playheadRef} />;
        if (o.type === 'platform') return <Platform key={o.id} o={o} />;
        if (o.type === 'balloon') return <Balloon key={o.id} o={o} popped={popped.includes(o.id)} />;
        return <Target key={o.id} o={o} />;
      })}
    </>
  );
}
