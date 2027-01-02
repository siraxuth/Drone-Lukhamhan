import { useTexture, RoundedBox } from '@react-three/drei';
import { useMemo, useEffect } from 'react';
import * as THREE from 'three';
import { duelCourses, duelMat, teamColors } from './duel';
import { rcsa2027, rcsa2027Course, rcsa2027Mat } from './rcsa-2027';
import type { SceneObject } from '@/lib/scenarios';

const measuredArtwork = rcsa2027Course(duelCourses[0].config).objects;

type Props = {
  o: Extract<SceneObject, { type: 'pad' | 'hoop' | 'platform' }>;
  printed?: boolean;
  measured?: boolean;
  register: (material: THREE.MeshBasicMaterial | null, base: string) => void;
};
function BasketNet({ radius, rimHeight, color }: { radius: number; rimHeight: number; color: string }) {
  const height = rcsa2027.targetNetHeight;
  const geometry = useMemo(() => {
    // Keep the openings narrower than the 20 mm competition balls.
    const meshPitch = 0.018;
    const segments = Math.ceil(Math.PI * 2 * radius / meshPitch);
    const courses = Math.ceil(height / meshPitch);
    const positions: number[] = [];
    const point = (index: number, level: number) => {
      const angle = (index / segments) * Math.PI * 2;
      return [Math.cos(angle) * radius, level * height / courses, Math.sin(angle) * radius];
    };
    for (let level = 0; level < courses; level++) {
      for (let index = 0; index < segments; index++) {
        positions.push(...point(index, level), ...point(index + 1, level + 1));
        positions.push(...point(index + 1, level), ...point(index, level + 1));
      }
    }
    return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  }, [radius, height]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  return <group position-y={rimHeight}>
    <lineSegments geometry={geometry}><lineBasicMaterial color={color} transparent opacity={0.27}/></lineSegments>
    <mesh rotation-x={Math.PI / 2} position-y={height}>
      <torusGeometry args={[radius, 0.006, 7, 64]}/><meshStandardMaterial color={color} roughness={0.65}/>
    </mesh>
    {Array.from({ length: 8 }, (_, i) => {
      const angle = i * Math.PI / 4;
      return <mesh key={i} position={[Math.cos(angle) * radius, height / 2, Math.sin(angle) * radius]}>
        <cylinderGeometry args={[0.004, 0.004, height, 6]}/><meshStandardMaterial color={color}/>
      </mesh>;
    })}
  </group>;
}

function basketFace(team: keyof typeof teamColors, lane?: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  const color = teamColors[team];
  ctx.fillStyle = '#101822';
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.translate(512, 512);

  ctx.strokeStyle = color;
  for (const [radius, thickness] of [[476, 28], [423, 6], [302, 3]]) {
    ctx.lineWidth = thickness;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.lineWidth = 8;
  for (let tick = 0; tick < 24; tick++) {
    const angle = tick * Math.PI / 12;
    const inner = tick % 6 === 0 ? 348 : 386;
    ctx.beginPath();
    ctx.moveTo(inner * Math.cos(angle), inner * Math.sin(angle));
    ctx.lineTo(414 * Math.cos(angle), 414 * Math.sin(angle));
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.font = 'bold 52px sans-serif';
  ctx.fillText('RCSA 2027', 0, -187);
  ctx.fillStyle = '#f5f7fa';
  ctx.font = lane === undefined ? 'bold 132px sans-serif' : 'bold 288px sans-serif';
  ctx.fillText(lane === undefined ? 'BONUS' : String(lane), 0, 4);
  ctx.fillStyle = color;
  ctx.font = 'bold 52px sans-serif';
  ctx.fillText({ red: 'RED', blue: 'BLUE', green: 'GREEN' }[team], 0, 190);

  const face = new THREE.CanvasTexture(canvas);
  face.colorSpace = THREE.SRGBColorSpace;
  face.anisotropy = 8;
  return face;
}

function RaisedBasket({ o, team, register }: {
  o: Extract<SceneObject, { type: 'platform' }>;
  team: keyof typeof teamColors;
  register: Props['register'];
}) {
  const { lane } = o;
  const color = teamColors[team];
  const radius = o.r ?? rcsa2027.targetRadius;
  const height = (o.height ?? rcsa2027.deckHeight) / 100;
  const rimWidth = 0.014;
  const map = useMemo(() => basketFace(team, lane), [team, lane]);
  useEffect(() => () => map.dispose(), [map]);

  return <group position={[o.x, 0, -o.y]}>
    <mesh position-y={height / 2}>
      <cylinderGeometry args={[radius, radius, height, 64, 1, true]} />
      <meshStandardMaterial color={color} roughness={0.58} />
    </mesh>
    <mesh rotation-x={-Math.PI / 2} position-y={height}>
      <ringGeometry args={[radius - rimWidth, radius, 64]} />
      <meshBasicMaterial color={color} ref={m => register(m, color)} />
    </mesh>
    <mesh rotation-x={-Math.PI / 2} position-y={height}>
      <circleGeometry args={[radius - rimWidth, 64]} />
      <meshBasicMaterial map={map} toneMapped={false} />
    </mesh>
    <BasketNet radius={radius - rimWidth / 2} rimHeight={height} color={color} />
  </group>;
}

function Deck({ o, register, printed, measured }: Props) {
  const source = useTexture(measured ? rcsa2027Mat.url : duelMat.url);
  const map = useMemo(() => {
    if (!printed && !measured && o.type !== 'hoop') {
      const c = document.createElement('canvas');
      c.width = c.height = 512;
      const g = c.getContext('2d')!;
      const color = teamColors[o.team!],
        round = o.type === 'platform';
      g.fillStyle = '#101827';
      g.fillRect(0, 0, 512, 512);
      g.strokeStyle = color;
      for (const r of [245, 219, 172]) {
        g.lineWidth = r === 245 ? 12 : 4;
        g.setLineDash(r === 219 ? [18, 8] : []);
        g.beginPath();
        if (round) g.arc(256, 256, r, 0, Math.PI * 2);
        else g.roundRect(256 - r, 256 - r, 2 * r, 2 * r, 30);
        g.stroke();
      }
      g.translate(256, 256);
      g.rotate(Math.PI);
      g.fillStyle = '#101827';
      g.fillRect(-220, -54, 440, 108);
      g.fillStyle = 'white';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = round ? 'bold 132px sans-serif' : 'bold 66px sans-serif';
      g.fillText(
        round ? String(o.lane ?? 'S') : o.role === 'takeoff' ? 'RCSA' : o.role === 'checkpoint' ? 'CHECK' : 'RELOAD',
        0,
        4,
      );
      const face = new THREE.CanvasTexture(c);
      face.colorSpace = THREE.SRGBColorSpace;
      face.anisotropy = 8;
      return face;
    }
    const original =
      (measured ? measuredArtwork : duelCourses[0].config.objects).find(
        (v) =>
          v.team === o.team &&
          v.type === o.type &&
          v.lane === o.lane &&
          (v.type !== 'pad' || (o.type === 'pad' && v.role === o.role)),
      ) ?? o;
    const tex = source.clone();
    tex.colorSpace = THREE.SRGBColorSpace;
    if (measured && o.type === 'pad') {
      const width = original.type === 'pad' ? original.size ?? rcsa2027.padSize : rcsa2027.padSize;
      const repeat = width / rcsa2027.field;
      tex.repeat.set(repeat, repeat);
      tex.offset.set(0.5 + original.x / rcsa2027.field - repeat / 2, 0.5 + original.y / rcsa2027.field - repeat / 2);
    } else {
      tex.repeat.set(0.085, 0.085);
      tex.offset.set(0.5 + original.x / 10 - 0.0425, 0.5 + original.y / 10 - 0.0425);
    }
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  }, [source, o, printed, measured]);
  useEffect(() => () => map.dispose(), [map]);
  if (o.type === 'hoop') return null;
  const color = teamColors[o.team!],
    height = (o.height ?? 15) / 100;
  const round = o.type === 'platform',
    size = round ? (o.r ?? 0.425) * 2 : (o.size ?? 0.85);
  if (round && !printed) {
    const radius = size / 2;
    const wall = 0.02;
    return (
      <group position={[o.x, 0, -o.y]}>
        <mesh position-y={wall / 2}><cylinderGeometry args={[radius, radius, wall, 64]}/><meshStandardMaterial color="#202936" /></mesh>
        <mesh rotation-x={-Math.PI / 2} position-y={wall + 0.001}>
          <circleGeometry args={[radius - wall, 64]} />
          <meshStandardMaterial map={map} roughness={0.82} />
        </mesh>
        {[0.81, 0.94].map(scale => <mesh key={scale} rotation-x={-Math.PI / 2} position-y={wall + 0.004}>
          <torusGeometry args={[(radius - wall) * scale, 0.002, 7, 96]} />
          <meshStandardMaterial color={color} roughness={0.57} />
        </mesh>)}
        <mesh position-y={height / 2}>
          <cylinderGeometry args={[radius, radius, height, 64, 1, true]}/>
          <meshStandardMaterial color={color} roughness={0.45} />
        </mesh>
        <mesh position-y={height / 2}>
          <cylinderGeometry args={[radius - wall, radius - wall, height, 64, 1, true]}/>
          <meshStandardMaterial color={color} side={THREE.BackSide} roughness={0.65} />
        </mesh>
        <mesh rotation-x={-Math.PI / 2} position-y={height}>
          <ringGeometry args={[radius - wall, radius, 64]}/><meshBasicMaterial color={color} ref={m => register(m, color)}/>
        </mesh>
        <BasketNet radius={radius - 0.006} rimHeight={height} color={color}/>
      </group>
    );
  }
  return (
    <group position={[o.x, 0, -o.y]}>
      <mesh rotation-x={-Math.PI / 2} position-y={0.005}>
        <circleGeometry args={[size * 0.62, 48]} />
        <meshBasicMaterial
          transparent
          opacity={0.23}
          color={color}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      {[0.08, 0.5, 0.94].map((f, i) => {
        const material =
          i === 1 ? (
            <meshStandardMaterial color="#323746" roughness={0.4} metalness={0.48} />
          ) : (
            <meshBasicMaterial color={color} ref={(m) => register(m, color)} />
          );
        const h = height * (i === 1 ? 0.8 : 0.1);
        return round ? (
          <mesh key={i} position-y={height * f}>
            <cylinderGeometry args={[size / 2, size / 2, h, 64]} />
            {material}
          </mesh>
        ) : (
          <RoundedBox
            key={i}
            position-y={height * f}
            args={[size, h, size]}
            radius={Math.min(h / 3, 0.035)}
            smoothness={2}
          >
            {material}
          </RoundedBox>
        );
      })}
      <mesh rotation-x={-Math.PI / 2} position-y={height + 0.002}>
        {round ? <circleGeometry args={[size / 2, 64]} /> : <planeGeometry args={[size, size]} />}
        <meshBasicMaterial map={map} toneMapped={false} />
      </mesh>
    </group>
  );
}

export function DuelObject({ o, register, printed, measured }: Props) {
  if (measured && o.type === 'platform' && o.team) return <RaisedBasket o={o} team={o.team} register={register} />;
  if (o.type !== 'hoop') return <Deck printed={printed} measured={measured} o={o} register={register} />;
  const color = teamColors[o.team!],
    arch = o.shape === 'arch',
    r = (o.size ?? 0.9) / 2;
  const center = arch ? 0 : ((o.zMax ?? 160) + (o.zMin ?? 70)) / 200;
  if (measured) {
    const tube = rcsa2027.tube / 2;
    const leg = arch ? (o.zMax ?? 100) / 100 - r : center;
    const postRadius = arch ? tube : 0.018;
    return (
      <group position={[o.x, 0, -o.y]} rotation-y={(-(o.yaw ?? 0) * Math.PI) / 180}>
        {[-1, 1].map(side => <group key={side} position-x={side * (r - tube)}>
          <mesh position-y={0.012}><boxGeometry args={[0.03, 0.024, 0.5]} /><meshStandardMaterial color="#383e51" /></mesh>
          <mesh position-y={leg / 2}>
            <cylinderGeometry args={[postRadius, postRadius, leg, 12]} />
            <meshStandardMaterial color={arch ? color : '#434959'} />
          </mesh>
        </group>)}
        <mesh position-y={leg}>
          <torusGeometry args={[r - tube, tube, 10, 84, arch ? Math.PI : 2 * Math.PI]} />
          <meshBasicMaterial color={color} ref={m => register(m, color)} />
        </mesh>
      </group>
    );
  }
  return (
    <group position={[o.x, 0, -o.y]} rotation-y={(-(o.yaw ?? 0) * Math.PI) / 180}>
      {[-1, 1].map((s) => (
        <group key={s} position-x={s * (r + 0.02)}>
          <mesh position-y={0.02}>
            <boxGeometry args={[0.09, 0.04, 0.5]} />
            <meshStandardMaterial color="#383e51" />
          </mesh>
          {!arch && (
            <mesh position-y={center / 2}>
              <boxGeometry args={[0.04, center, 0.04]} />
              <meshStandardMaterial color="#434959" emissive={color} emissiveIntensity={0.18} />
            </mesh>
          )}
          <mesh position-y={0.041}>
            <boxGeometry args={[0.025, 0.003, 0.45]} />
            <meshBasicMaterial color={color} />
          </mesh>
        </group>
      ))}
      <group position-y={center} scale-y={arch ? (o.zMax ?? 80) / 100 / (r + 0.04) : 1}>
        <mesh>
          <torusGeometry args={[r + 0.02, 0.02, 10, 72, arch ? Math.PI : 2 * Math.PI]} />
          <meshStandardMaterial
            color="#282e3c"
            metalness={0.55}
            roughness={0.32}
            emissive={color}
            emissiveIntensity={0.32}
          />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position-z={s * 0.019}>
            <torusGeometry args={[r + 0.02, 0.007, 6, 72, arch ? Math.PI : 2 * Math.PI]} />
            <meshBasicMaterial color={color} ref={(m) => register(m, color)} />
          </mesh>
        ))}
        <mesh>
          <torusGeometry args={[r + 0.02, 0.04, 8, 72, arch ? Math.PI : 2 * Math.PI]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={0.15}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      </group>
      {!arch && (
        <mesh position-y={center - r - 0.035}>
          <boxGeometry args={[r * 2, 0.035, 0.04]} />
          <meshStandardMaterial color="#353c4c" />
        </mesh>
      )}
    </group>
  );
}
