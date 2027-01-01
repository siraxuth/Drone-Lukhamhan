'use client';

import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, RoundedBox } from '@react-three/drei';
import { useRef, useState } from 'react';
import { DoubleSide, MathUtils, type Group } from 'three';
import { defaultGates, type GatePair } from '@/flight/servo-gates';
import { useStudioLocale } from '@/studio/studio-locale';
import { Button } from '@/components/ui/button';

function Block({ at, size, color }: { at: [number, number, number]; size: [number, number, number]; color: string }) {
  return (
    <RoundedBox position={at} args={size} radius={0.045} smoothness={2}>
      <meshStandardMaterial color={color} metalness={0.28} roughness={0.38} />
    </RoundedBox>
  );
}

function Bay({
  side,
  opening,
  count,
  angle,
  preview,
}: {
  side: number;
  opening: number;
  count: number;
  angle: number;
  preview: boolean;
}) {
  const latch = useRef<Group>(null);
  const balls = useRef<Group>(null);
  const elapsed = useRef(0);
  const last = useRef(count);
  const trim = side < 0 ? '#11b8d1' : '#ff8d38';
  useFrame(({ invalidate }, dt) => {
    if (!latch.current || !balls.current) return;
    const step = Math.min(dt, 0.04);
    const target = side * MathUtils.degToRad(Math.min(150, angle)) * opening;
    const current = latch.current.rotation.z;
    latch.current.rotation.z = MathUtils.damp(current, target, 10, step);
    const moving = Math.abs(current - target) > 0.001;
    if (!moving) latch.current.rotation.z = target;
    if (preview) {
      elapsed.current =
        opening >= 1 && Math.abs(latch.current.rotation.z) > 0.65 ? Math.min(0.72, elapsed.current + step) : 0;
      balls.current.position.y = -26 * elapsed.current ** 2;
      balls.current.visible = elapsed.current < 0.72;
    } else {
      if (last.current !== count) {
        balls.current.position.y = Math.min(3, Math.max(0, last.current - count) * 0.43);
        last.current = count;
      }
      balls.current.position.y = MathUtils.damp(balls.current.position.y, 0, 14, step);
    }
    if (moving || (preview ? elapsed.current > 0 && elapsed.current < 0.72 : balls.current.position.y > 0.001))
      invalidate();
  });
  return (
    <group position={[side * 1.68, 0, 0]}>
      <Block at={[0, 0, -0.66]} size={[2.45, 4.85, 0.17]} color="#263a51" />
      <Block at={[0, 2.22, -0.1]} size={[2.45, 0.22, 1.32]} color="#182c40" />
      <Block at={[0, 2.3, 0.58]} size={[2.18, 0.08, 0.07]} color={trim} />
      {[-0.53, 0.53].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh>
            <cylinderGeometry args={[0.492, 0.492, 4.5, 40, 1, true]} />
            <meshStandardMaterial color="#a4ddeb" side={DoubleSide} transparent opacity={0.2} depthWrite={false} />
          </mesh>
          {[-2.22, 0, 2.13].map((y) => (
            <mesh key={y} rotation-x={Math.PI / 2} position={[0, y, 0]}>
              <torusGeometry args={[0.484, 0.052, 10, 40]} />
              <meshStandardMaterial color={y === 0 ? '#56677a' : trim} metalness={0.38} />
            </mesh>
          ))}
          {[-1, 1].map((d) => (
            <Block key={d} at={[d * 0.47, 0, 0.19]} size={[0.046, 4.48, 0.055]} color="#a2bdce" />
          ))}
        </group>
      ))}
      <group ref={balls}>
        {Array.from({ length: count }, (_, i) => (
          <mesh key={i} position={[i % 2 ? 0.53 : -0.53, -1.86 + Math.floor(i / 2) * 0.87, 0]}>
            <sphereGeometry args={[0.424, 24, 18]} />
            <meshStandardMaterial color="#ffcb43" roughness={0.33} />
          </mesh>
        ))}
      </group>
      <Block at={[side * 1.38, -1.68, -0.33]} size={[0.78, 1.57, 0.94]} color="#1851b5" />
      <Block at={[side * 1.38, -1.65, 0.16]} size={[0.63, 0.65, 0.07]} color="#162b4a" />
      <Block at={[side * 1.38, -1.65, 0.21]} size={[0.45, 0.1, 0.04]} color={trim} />
      {[-1, 1].map((d) => (
        <mesh key={d} position={[side * 1.38, -1.65 + d * 0.52, 0.19]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.075, 0.075, 0.13, 16]} />
          <meshStandardMaterial color="#c0cede" metalness={0.65} />
        </mesh>
      ))}
      <group ref={latch} position={[side * 1.38, -2.38, 0]}>
        <Block at={[-side * 1.22, 0, 0]} size={[2.65, 0.15, 1.08]} color={opening >= 1 ? '#1ca978' : trim} />
        <Block at={[-side * 0.52, 0, 0.56]} size={[1.18, 0.19, 0.11]} color="#f1f5ff" />
        {Array.from({ length: 4 }, (_, i) => (
          <mesh key={i} position={[-side * (0.32 + i * 0.2), 0, 0.625]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.045, 0.045, 0.015, 12]} />
            <meshStandardMaterial color="#233044" />
          </mesh>
        ))}
      </group>
      <mesh position={[side * 1.38, -2.38, 0.23]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.19, 0.19, 0.86, 24]} />
        <meshStandardMaterial color="#d4e2e9" metalness={0.55} />
      </mesh>
    </group>
  );
}

export default function GateAssembly({
  pair = defaultGates,
  open,
  counts,
  onPreview,
}: {
  pair?: GatePair;
  open: [number, number];
  counts?: [number, number];
  onPreview?: (value: [number, number]) => void;
}) {
  const t = useStudioLocale();
  const [below, setBelow] = useState(false);
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 squircle-2xl border border-line bg-surface-2 p-2">
      <div className="flex flex-wrap items-center justify-between gap-1 px-1 text-xs font-semibold">
        <span>
          {onPreview
            ? t('จำลองชุดปล่อย · ไม่ส่งไปบอร์ด', 'Preview only · no USB output')
            : t('ชุดปล่อย · ตามเที่ยวบิน', 'Gates · flight playback')}
        </span>
        <Button variant="outline" size="sm" onClick={() => setBelow(!below)}>
          {below ? t('ดูด้านหน้า', 'Front') : t('ดูใต้ช่อง', 'Underside')}
        </Button>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden squircle-xl bg-[#112133]">
        <Canvas
          key={String(below)}
          frameloop="demand"
          camera={{ position: below ? [0, -13, 8] : [0, -3.7, 15], fov: 36 }}
          dpr={[1, 2]}
          fallback={<p className="p-3 text-white">WebGL unavailable</p>}
        >
          <hemisphereLight intensity={2.1} groundColor="#91adcb" />
          <directionalLight position={[3, 5, 6]} intensity={2.3} />
          <directionalLight position={[-4, -4, 2]} intensity={1.4} />
          <Block at={[0, 1.7, -0.94]} size={[6.45, 0.38, 0.45]} color="#59718c" />
          <Block at={[0, -1.4, -0.94]} size={[6.45, 0.38, 0.45]} color="#59718c" />
          {[pair.left, pair.right].map((g, i) => (
            <Bay
              key={i}
              side={i ? 1 : -1}
              count={counts?.[i] ?? 10}
              opening={open[i]}
              angle={Math.abs(g.open - g.closed) || 0}
              preview={!!onPreview}
            />
          ))}
          <OrbitControls
            enablePan={false}
            target={[0, -1.24, 0]}
            minDistance={7}
            maxDistance={26}
            minAzimuthAngle={-1.25}
            maxAzimuthAngle={1.25}
          />
        </Canvas>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {[pair.left, pair.right].map((gate, i) => {
          const angle = Math.round(gate.closed + (gate.open - gate.closed) * open[i]);
          const label = i ? t('ขวา', 'Right') : t('ซ้าย', 'Left');
          const state =
            open[i] >= 1 && Math.abs(gate.open - gate.closed) < 38 && onPreview
              ? t('ตรวจระยะก้าน', 'Check travel')
              : open[i] >= 1
                ? t('เปิด', 'Open')
                : open[i] <= 0
                  ? t('ปิด', 'Closed')
                  : t('เปิดบางส่วน', 'Partial');
          return (
            <div key={i} className="grid gap-1 squircle-xl border border-line bg-canvas p-2 text-xs">
              <span className="font-semibold">
                {label} · PORT{gate.port} · {state} {Number.isFinite(angle) ? angle : '—'}°
              </span>
              {onPreview ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onPreview(i ? [open[0], 1 - open[1]] : [1 - open[0], open[1]])}
                >
                  {open[i] ? t('ปิด', 'Close') : t('เปิด', 'Open')} {label}
                </Button>
              ) : (
                <span>
                  {counts?.[i]} / 10 {t('ลูก', 'balls')}
                </span>
              )}
            </div>
          );
        })}
      </div>
      {onPreview && (
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" onClick={() => onPreview([1, 1])}>
            {t('เปิดคู่', 'Open both')}
          </Button>
          <Button size="sm" variant="outline" onClick={() => onPreview([0, 0])}>
            {t('ปิดคู่และเติมบอล', 'Close and refill')}
          </Button>
        </div>
      )}
    </div>
  );
}
