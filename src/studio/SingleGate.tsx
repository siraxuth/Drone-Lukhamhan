'use client';

import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, RoundedBox } from '@react-three/drei';
import { useRef, useState } from 'react';
import { DoubleSide, MathUtils, type Group } from 'three';
import { Button } from '@/components/ui/button';
import { servoPorts, type ServoPortName } from './servo-ports';
import { chuteClear, pulseAt, type ServoCurve } from '@/flight/servo-gates';

function Chute({ x, clear }: { x: number; clear: boolean }) {
  const balls = useRef<Group>(null);
  const elapsed = useRef(0);
  useFrame(({ invalidate }, dt) => {
    if (!balls.current) return;
    elapsed.current = clear ? Math.min(0.25, elapsed.current + Math.min(dt, 0.03)) : 0;
    balls.current.position.y = -4905 * Math.max(0, elapsed.current - 0.055) ** 2;
    balls.current.visible = elapsed.current < 0.25;
    if (clear && elapsed.current < 0.25) invalidate();
  });
  return (
    <group position={[x, 0, 32]}>
      <mesh position-y={51}>
        <cylinderGeometry args={[11, 11, 100, 40, 1, true]} />
        <meshStandardMaterial transparent opacity={0.23} depthWrite={false} side={DoubleSide} color="#98dbff" />
      </mesh>
      {[2, 98].map((y) => (
        <mesh key={y} position-y={y} rotation-x={Math.PI / 2}>
          <torusGeometry args={[11, 1, 10, 36]} />
          <meshStandardMaterial color={clear ? '#3becab' : '#ff992e'} />
        </mesh>
      ))}
      <group ref={balls}>
        {[0, 1, 2, 3, 4].map((i) => (
          <mesh key={i} position-y={11 + i * 20}>
            <sphereGeometry args={[10, 24, 16]} />
            <meshStandardMaterial color="#ffcd48" />
          </mesh>
        ))}
      </group>
    </group>
  );
}
function Arm({ angle }: { angle: number }) {
  const arm = useRef<Group>(null);
  useFrame(({ invalidate }, dt) => {
    if (!arm.current) return;
    const target = MathUtils.degToRad(angle - 90);
    arm.current.rotation.y = MathUtils.damp(arm.current.rotation.y, target, 32, Math.min(dt, 0.05));
    if (Math.abs(target - arm.current.rotation.y) > 0.001) invalidate();
  });
  return (
    <group ref={arm}>
      <RoundedBox args={[36, 2, 49]} radius={0.8} position-z={24.5}>
        <meshStandardMaterial color="#18a59d" metalness={0.3} />
      </RoundedBox>
      <RoundedBox args={[9, 2, 24]} radius={0.9} position={[0, -2, 9]}>
        <meshStandardMaterial color="#fafafa" />
      </RoundedBox>
      {[5, 11, 17].map((z) => (
        <mesh key={z} position={[0, -3, z]}>
          <cylinderGeometry args={[0.85, 0.85, 1, 16]} />
          <meshStandardMaterial color="#18222c" />
        </mesh>
      ))}
    </group>
  );
}
export function SingleGate({
  port,
  angle,
  curves,
  live,
  change,
  test,
  playback = false,
}: {
  playback?: boolean;
  port: ServoPortName;
  angle: number;
  curves: Record<number, ServoCurve> | null;
  live: boolean;
  change: (port: ServoPortName, angle: number) => void;
  test: (pulse: number) => void;
}) {
  const [bottom, setBottom] = useState(true);
  const output = servoPorts.find((p) => p.name === port)!;
  const pulse = curves ? pulseAt(angle, curves[output.number]) : null;
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>
          ก้านเดียว · {port} · {angle}° · {pulse ?? '—'} µs
        </span>
        <Button size="sm" variant="outline" onClick={() => setBottom(!bottom)}>
          {bottom ? 'ดูด้านหน้า' : 'ดูใต้ปล่อง'}
        </Button>
      </div>
      <div className="h-64 overflow-hidden squircle-xl bg-[#112133] xl:h-80">
        <Canvas
          key={String(bottom)}
          frameloop="demand"
          camera={{ position: bottom ? [0, -154, 78] : [15, -32, 238], fov: 37, near: 0.1, far: 1000 }}
          dpr={[1, 2]}
        >
          <hemisphereLight intensity={2.4} groundColor="#c5deff" />
          <directionalLight position={[45, -60, 50]} intensity={2} />
          <RoundedBox args={[25, 24, 13]} radius={1.1} position={[0, 16, 0]}>
            <meshStandardMaterial color="#2056c9" />
          </RoundedBox>
          <mesh position-y={2}>
            <cylinderGeometry args={[4, 4, 9, 24]} />
            <meshStandardMaterial color="#abbfce" />
          </mesh>
          <Arm angle={angle} />
          {[-13, 13].map((x) => (
            <Chute key={x} x={x} clear={chuteClear(x, angle)} />
          ))}
          <OrbitControls
            target={bottom ? [0, 0, 19] : [0, 40, 22]}
            enablePan={false}
            minDistance={80}
            maxDistance={330}
          />
        </Canvas>
      </div>
      <div className="grid grid-cols-2 gap-2 text-center text-sm font-semibold">
        {[-13, 13].map((x) => (
          <span key={x}>
            {x < 0 ? 'ปล่องซ้าย' : 'ปล่องขวา'} · {chuteClear(x, angle) ? 'เปิด' : 'ปิด'}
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
            {[0, 55, 90, 125, 180].map((a) => (
              <Button size="sm" key={a} variant={a === angle ? 'default' : 'outline'} onClick={() => change(port, a)}>
                {a}°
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
