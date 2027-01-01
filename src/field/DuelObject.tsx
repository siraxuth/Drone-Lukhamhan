import { useTexture, RoundedBox } from '@react-three/drei';
import { useMemo, useEffect } from 'react';
import * as THREE from 'three';
import { duelCourses, duelMat, teamColors } from './duel';
import type { SceneObject } from '@/lib/scenarios';

type Props = {
  o: Extract<SceneObject, { type: 'pad' | 'hoop' | 'platform' }>;
  printed?: boolean;
  register: (material: THREE.MeshBasicMaterial | null, base: string) => void;
};
function Deck({ o, register, printed }: Props) {
  const source = useTexture(duelMat.url);
  const map = useMemo(() => {
    if (!printed && o.type !== 'hoop') {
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
    const tex = source.clone();
    const original =
      duelCourses[0].config.objects.find(
        (v) =>
          v.team === o.team &&
          v.type === o.type &&
          v.lane === o.lane &&
          (v.type !== 'pad' || (o.type === 'pad' && v.role === o.role)),
      ) ?? o;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.repeat.set(0.085, 0.085);
    tex.offset.set(0.5 + original.x / 10 - 0.0425, 0.5 + original.y / 10 - 0.0425);
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  }, [source, o, printed]);
  useEffect(() => () => map.dispose(), [map]);
  if (o.type === 'hoop') return null;
  const color = teamColors[o.team!],
    height = (o.height ?? 15) / 100;
  const round = o.type === 'platform',
    size = round ? (o.r ?? 0.425) * 2 : (o.size ?? 0.85);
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

export function DuelObject({ o, register, printed }: Props) {
  if (o.type !== 'hoop') return <Deck printed={printed} o={o} register={register} />;
  const color = teamColors[o.team!],
    arch = o.shape === 'arch',
    r = (o.size ?? 0.9) / 2;
  const center = arch ? 0 : ((o.zMax ?? 160) + (o.zMin ?? 70)) / 200;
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
