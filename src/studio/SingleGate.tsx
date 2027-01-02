'use client';

import { Canvas, useFrame, useLoader } from '@react-three/fiber';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OrbitControls } from '@react-three/drei';
import { useRef, useState } from 'react';
import { DoubleSide, MathUtils, type Group } from 'three';
import { Button } from '@/components/ui/button';
import { servoPorts, type ServoPortName } from './servo-ports';
import { fanLayout, defaultFan, type FanTune, pulseAt, type ServoCurve } from '@/flight/servo-gates';

function Chute({ x, z, clear, count, animate }: { x: number; z: number; clear: boolean; count: number; animate: boolean }) {
  const balls = useRef<Group>(null);
  const elapsed = useRef(0);
  useFrame(({ invalidate }, dt) => {
    if (!balls.current || !animate) return;
    elapsed.current = clear ? Math.min(0.25, elapsed.current + Math.min(dt, 0.03)) : 0;
    balls.current.position.y = -4905 * Math.max(0, elapsed.current - 0.055) ** 2;
    balls.current.visible = elapsed.current < 0.25;
    if (clear && elapsed.current < 0.25) invalidate();
  });
  return (
    <group position={[x, 0, z]}>
      {[2, 98].map((y) => (
        <mesh key={y} position-y={y} rotation-x={Math.PI / 2}>
          <torusGeometry args={[11, 1, 10, 36]} />
          <meshStandardMaterial color={clear ? '#3becab' : '#ff992e'} />
        </mesh>
      ))}
      <group ref={balls}>
        {[0, 1, 2, 3, 4].slice(0, count).map((i) => (
          <mesh key={i} position-y={7.4 + i * 20}>
            <sphereGeometry args={[10, 24, 16]} />
            <meshStandardMaterial color="#ffcd48" />
          </mesh>
        ))}
      </group>
    </group>
  );
}
function Mechanism({ angle, color }: { angle: number; color?: string }) {
  const [holder, servo, blade] = useLoader(STLLoader, [
    '/studio/servo/Holder-2x2.stl', '/studio/servo/Mounted-SG90.stl', '/studio/servo/Teal-I2.stl',
  ]);
  const arm = useRef<Group>(null);
  useFrame(({ invalidate }, dt) => {
    if (!arm.current) return;
    const target = MathUtils.degToRad(-angle);
    arm.current.rotation.y = MathUtils.damp(arm.current.rotation.y, target, 32, Math.min(dt, 0.05));
    if (Math.abs(target - arm.current.rotation.y) > 0.001) invalidate();
  });
  return (
    <group>
      <mesh geometry={holder} rotation-x={-Math.PI / 2}>
        <meshStandardMaterial transparent opacity={0.42} depthWrite={false} side={DoubleSide} color={color ?? '#98dbff'} />
      </mesh>
      <mesh geometry={servo} rotation-x={-Math.PI / 2}>
        <meshStandardMaterial color={color ?? '#2056c9'} />
      </mesh>
      <group ref={arm} position-z={38.5}>
        <mesh geometry={blade} rotation-x={-Math.PI / 2} position-z={-38.5}>
          <meshStandardMaterial color={color ?? '#18a59d'} />
        </mesh>
      </group>
    </group>
  );
}
export function I2AssemblyModel({
  angle, fan = defaultFan, stock, animate = true, color,
}: { angle: number; fan?: FanTune; stock?: number[]; animate?: boolean; color?: string }) {
  const { tubes, sweep } = fanLayout(angle, fan);
  return <>
    <Mechanism angle={sweep} color={color} />
    {tubes.map(({ x, z, clear }, i) => (
      <Chute key={i} x={x} z={z} clear={clear} animate={animate}
        count={stock?.[i] ?? (fan.capacity === 10 ? 2 + i % 2 : 5)} />
    ))}
  </>;
}

export function SingleGate({
  port,
  angle,
  curves,
  live,
  change,
  test,
  playback = false,
  fan = defaultFan,
  stock,
}: {
  playback?: boolean;
  fan?: FanTune;
  stock?: number[];
  port: ServoPortName;
  angle: number;
  curves: Record<number, ServoCurve> | null;
  live: boolean;
  change: (port: ServoPortName, angle: number) => void;
  test: (pulse: number) => void;
}) {
  const { tubes } = fanLayout(angle, fan);
  const [bottom, setBottom] = useState(true);
  const output = servoPorts.find((p) => p.name === port)!;
  const pulse = curves ? pulseAt(angle, curves[output.number]) : null;
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>
          I2 · 2×2 · {fan.capacity} ลูก · {port} · {angle}° · {pulse ?? '—'} µs
        </span>
        <Button size="sm" variant="outline" onClick={() => setBottom(!bottom)}>
          {bottom ? 'ดูด้านหน้า' : 'ดูใต้ปล่อง'}
        </Button>
      </div>
      <div className="h-64 overflow-hidden squircle-xl bg-[#112133] xl:h-80">
        <Canvas
          key={String(bottom) + fan.capacity}
          frameloop="demand"
          camera={{
            position: bottom ? [0, -170, 12] : [90, 35, 195],
            fov: 37,
            near: 0.1,
            far: 1000,
          }}
          dpr={[1, 2]}
        >
          <hemisphereLight intensity={2.4} groundColor="#c5deff" />
          <directionalLight position={[45, -60, 50]} intensity={2} />
          <I2AssemblyModel angle={angle} fan={fan} stock={stock} animate={!playback} />
          <OrbitControls
            target={bottom ? [0, 0, 0] : [0, 48, 0]}
            enablePan={false}
            minDistance={80}
            maxDistance={470}
          />
        </Canvas>
      </div>
      <div className="flex flex-wrap justify-center gap-2 text-center text-xs font-semibold">
        {tubes.map(({ x, z, clear }, i) => (
          <span key={i}>
            {x < 0 ? 'ซ้าย' : 'ขวา'} {z > 0 ? 'ใกล้เซอร์โว' : 'ไกลเซอร์โว'} · {clear ? 'เปิด' : 'ปิด'}
          </span>
        ))}
      </div>
      {!playback && (
        <>
          <input
            aria-label="มุมก้านเดี่ยว"
            type="range"
            min={0}
            max={180}
            value={angle}
            onChange={(e) => change(port, e.target.valueAsNumber)}
          />
          <div className="flex flex-wrap gap-1">
            {[fan.open, fan.right, fan.closed, fan.left, 180].map((a, index) => (
              <Button
                size="sm"
                key={index}
                variant={a === angle ? 'default' : 'outline'}
                onClick={() => change(port, a)}
              >
                {['เปิดหมด', 'เปิดขวา', 'ปิด', 'เปิดซ้าย', 'เปิดหมด'][index]} {a}°
              </Button>
            ))}
            <select
              aria-label="พอร์ตก้านเดี่ยว"
              className="squircle-lg bg-surface px-2 text-sm"
              value={port}
              onChange={(e) => change(e.target.value as ServoPortName, angle)}
            >
              {servoPorts.map((p) => (
                <option key={p.name}>{p.name}</option>
              ))}
            </select>
            <Button size="sm" disabled={!live || !pulse} onClick={() => pulse && test(pulse)}>
              ลองกับ Nano
            </Button>
          </div>
          <code className="text-xs">
            drone.servoAngle({port}, {angle});
          </code>
          <p className="text-xs text-muted-foreground">
            มุมตัวอย่างสำหรับจำลอง กด “ลองกับ Nano” เท่านั้นเพื่อส่งค่าจริง ถอดใบพัดและนำบอลออกก่อนจูน
          </p>
        </>
      )}
    </div>
  );
}
