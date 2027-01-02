'use client';

import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, RoundedBox } from '@react-three/drei';
import { useMemo, useRef, useState } from 'react';
import { DoubleSide, MathUtils, Shape, type Group } from 'three';
import { Button } from '@/components/ui/button';
import { servoPorts, type ServoPortName } from './servo-ports';
import { fanLayout, defaultFan, type FanTune, pulseAt, type ServoCurve } from '@/flight/servo-gates';

function Chute({ x, z, clear, count }: { x: number; z: number; clear: boolean; count: number }) {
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
    <group position={[x, 0, z]}>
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
        {[0, 1, 2, 3, 4].slice(0, count).map((i) => (
          <mesh key={i} position-y={11 + i * 20}>
            <sphereGeometry args={[10, 24, 16]} />
            <meshStandardMaterial color="#ffcd48" />
          </mesh>
        ))}
      </group>
    </group>
  );
}
function Arm({ angle, radius }: { angle: number; radius: number }) {
  const blade = useMemo(() => {
    const shape = new Shape(),
      a = (38 * Math.PI) / 180,
      r = radius + 13;
    shape.moveTo(-5, 0);
    shape.lineTo(-(r - 5) * Math.sin(a), (r - 5) * Math.cos(a));
    shape.quadraticCurveTo(-r * Math.sin(a), r * Math.cos(a), -r * Math.sin(a - 5 / r), r * Math.cos(a - 5 / r));
    shape.absarc(0, 0, r, Math.PI / 2 + a - 5 / r, Math.PI / 2 - a + 5 / r, true);
    shape.quadraticCurveTo(r * Math.sin(a), r * Math.cos(a), (r - 5) * Math.sin(a), (r - 5) * Math.cos(a));
    shape.lineTo(5, 0);
    shape.quadraticCurveTo(0, -6, -5, 0);
    return shape;
  }, [radius]);
  const arm = useRef<Group>(null);
  useFrame(({ invalidate }, dt) => {
    if (!arm.current) return;
    const target = MathUtils.degToRad(angle);
    arm.current.rotation.y = MathUtils.damp(arm.current.rotation.y, target, 32, Math.min(dt, 0.05));
    if (Math.abs(target - arm.current.rotation.y) > 0.001) invalidate();
  });
  return (
    <group ref={arm}>
      <mesh rotation-x={Math.PI / 2} position-y={0.7}>
        <extrudeGeometry
          args={[
            blade,
            {
              depth: 1.4,
              bevelEnabled: true,
              bevelSize: 0.3,
              bevelThickness: 0.3,
              bevelSegments: 3,
              curveSegments: 36,
            },
          ]}
        />
        <meshStandardMaterial color="#18a59d" metalness={0.3} transparent opacity={0.72} depthWrite={false} />
      </mesh>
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
  const { radius, tubes, sweep } = fanLayout(angle, fan);
  const [bottom, setBottom] = useState(true);
  const output = servoPorts.find((p) => p.name === port)!;
  const pulse = curves ? pulseAt(angle, curves[output.number]) : null;
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>
          ก้านเดียว · {fan.capacity} ลูก · {port} · {angle}° · {pulse ?? '—'} µs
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
            position: bottom ? [0, -radius * 1.95 - 80, radius * 0.65 + 25] : [15, -32, radius + 215],
            fov: 37,
            near: 0.1,
            far: 1000,
          }}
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
          <Arm angle={sweep} radius={radius} />
          {tubes.map(({ x, z, clear }, i) => (
            <Chute
              key={i}
              x={x}
              z={z}
              clear={clear}
              count={stock?.[i] ?? (playback && fan.capacity === 30 ? 3 + (i % 3 === 2 ? 1 : 0) : 5)}
            />
          ))}
          <OrbitControls
            target={bottom ? [0, 0, radius * 0.55] : [0, 40, radius * 0.65]}
            enablePan={false}
            minDistance={80}
            maxDistance={470}
          />
        </Canvas>
      </div>
      <div className="flex flex-wrap justify-center gap-2 text-center text-xs font-semibold">
        {tubes.map(({ x, z, clear }, i) => (
          <span key={x}>
            {x < 0 ? 'ซ้าย' : 'ขวา'} {i + 1} · {clear ? 'เปิด' : 'ปิด'}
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
                {['เปิดหมด', 'ขวา', 'ปิด', 'ซ้าย', 'เปิดหมด'][index]} {a}°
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
