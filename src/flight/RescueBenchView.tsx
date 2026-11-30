'use client';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Grid, Html, OrbitControls, useGLTF } from '@react-three/drei';
import { Suspense, useEffect, useMemo, useRef, useCallback, useState, type RefObject } from 'react';
import { Box3, Mesh, MeshStandardMaterial, Plane, Raycaster, Vector2, Vector3 } from 'three';
import type { OrbitControls as Orbit } from 'three-stdlib';
import { Skeleton } from '@/components/ui/skeleton';
import { benchUrl } from '@/rescue/airframe';
import {
  benchParts,
  matchesSocket,
  requiredPart,
  handed,
  partFamily,
  partName,
  screwPoints,
  station,
  rotationMark,
} from '@/rescue/bench';

export type BenchPointer = { x: number; y: number; piece: string };
export type Joint = { id: string; screw: number | null; turns: Record<number, number> };
type Props = {
  fitted: string[];
  piece?: string;
  tool?: string;
  joint?: Joint;
  detail?: string;
  overview?: boolean;
  pointer?: RefObject<BenchPointer | null>;
  dragging?: boolean;
  onSelect?: (id: string) => void;
  onTarget?: (target: string) => void;
};

function Marker({
  id,
  label,
  position,
  activate,
  spreadFrom,
  plus = false,
  tag,
  blocked = false,
}: {
  id: string;
  label: string;
  position: Vector3;
  activate?: Props['onTarget'];
  spreadFrom?: Vector3;
  plus?: boolean;
  tag?: string;
  blocked?: boolean;
}) {
  const badge = useRef<HTMLButtonElement>(null);
  const leader = useRef<HTMLSpanElement>(null);
  const screen = useMemo(() => [new Vector3(), new Vector3()], []);
  useFrame(({ camera, size }) => {
    if (!spreadFrom || !badge.current || !leader.current) return;
    const tip = screen[0].copy(position).project(camera);
    const center = screen[1].copy(spreadFrom).project(camera);
    const angle = Math.atan2((center.y - tip.y) * size.height, (tip.x - center.x) * size.width);
    const x = Math.cos(angle) * 24,
      y = Math.sin(angle) * 24;
    badge.current.style.transform = `translate(${x}px,${y}px)`;
    leader.current.style.transform = `rotate(${angle}rad)`;
  });
  return (
    <Html center style={{ pointerEvents: 'none' }} position={position} zIndexRange={[8, 5]}>
      {spreadFrom && (
        <span
          ref={leader}
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-1/2 h-px w-6 origin-left bg-brand-blue"
        />
      )}
      {spreadFrom && (
        <span
          data-physical-socket={id}
          aria-hidden
          className="pointer-events-auto absolute left-1/2 top-1/2 grid size-4 -translate-x-1/2 -translate-y-1/2 place-items-center"
        >
          <span className="size-1.5 rounded-full bg-brand-blue" />
        </span>
      )}
      <button
        ref={badge}
        type="button"
        data-socket={id}
        aria-label={'จุดติดตั้ง ' + label}
        onClick={(e) => {
          e.stopPropagation();
          activate?.(id);
        }}
        title={label}
        className={
          plus
            ? (blocked ? 'bg-surface text-muted-foreground ' : 'bg-brand-blue text-white ') +
              'pointer-events-auto relative grid size-9 place-items-center rounded-full border-2 border-surface text-xl font-bold leading-none shadow-md focus-visible:outline-2'
            : 'pointer-events-auto grid min-h-9 min-w-9 place-items-center whitespace-nowrap squircle-xl border-2 border-brand-blue bg-surface/95 px-1.5 text-xs font-bold text-brand-blue shadow-sm'
        }
      >
        {plus ? '+' : label}
        {tag && (
          <span className="pointer-events-none absolute top-full left-1/2 mt-0.5 w-max -translate-x-1/2 squircle-xl border border-line bg-surface px-1.5 py-0.5 text-[10px] font-bold text-foreground">
            {tag}
          </span>
        )}
      </button>
    </Html>
  );
}
function Fastener({
  point,
  turn,
  driver = false,
}: {
  point: [number, number, number];
  turn: number;
  driver?: boolean;
}) {
  return (
    <group
      position={[point[0], point[1] + (1 - turn) * 0.013, point[2]]}
      rotation-y={-turn * Math.PI * 2}
    >
      <mesh>
        <cylinderGeometry args={[0.007, 0.007, 0.005, 12]} />
        <meshStandardMaterial color="#657078" metalness={0.65} roughness={0.35} />
      </mesh>
      {driver && (
        <group>
          <mesh position-y={0.028}>
            <cylinderGeometry args={[0.002, 0.002, 0.05, 8]} />
            <meshStandardMaterial color="#99a7af" metalness={0.65} roughness={0.28} />
          </mesh>
          <mesh position-y={0.069}>
            <capsuleGeometry args={[0.009, 0.031, 4, 8]} />
            <meshStandardMaterial color="#b74c28" />
          </mesh>
          <mesh position={[0.008, 0.069, 0]}>
            <boxGeometry args={[0.002, 0.024, 0.003]} />
            <meshStandardMaterial color="#30373b" />
          </mesh>
        </group>
      )}
      <mesh position-y={0.003}>
        <boxGeometry args={[0.008, 0.001, 0.0018]} />
        <meshStandardMaterial color="#252c31" />
      </mesh>
    </group>
  );
}

function Scene({
  fitted,
  piece,
  tool,
  joint,
  detail,
  overview,
  pointer,
  dragging,
  onSelect,
  onTarget,
  onReady,
}: Props & { onReady: () => void }) {
  const { scene } = useGLTF(benchUrl, '/rescue/decoders/draco/');
  useEffect(onReady, [onReady]);
  const orbit = useRef<Orbit>(null);
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  const model = useMemo(() => {
    const root = scene.clone(true);
    const parts = benchParts.map(({ id }) => {
      const node = root.getObjectByName(id);
      if (!node) throw Error('Missing rescue module ' + id);
      return { id, node, center: new Box3().setFromObject(node).getCenter(new Vector3()) };
    });
    return { root, parts };
  }, [scene]);
  const focus = model.parts.find((p) => p.id === (detail ?? joint?.id));
  const holes = useMemo(() => (joint ? screwPoints(joint.id) : []), [joint?.id]);
  const pose = useMemo(() => {
    const center = focus?.center.clone() ?? new Vector3(0, 0.34, 0);
    if (holes.length)
      center.copy(
        holes.reduce((sum, p) => sum.add(new Vector3(...p)), new Vector3()).divideScalar(holes.length),
      );
    const side = center.x < 0 ? -1 : 1,
      front = center.z > 0 ? 1 : -1;
    const offset = holes.length
      ? new Vector3(side * 0.28, 0.72, front * 0.35).multiplyScalar(
          partFamily(joint!.id) === 'SKID' ? 1.2 : 0.48,
        )
      : new Vector3(1.4, 1.55, -1.9).multiplyScalar(
          detail ? (partFamily(detail) === 'MOTOR' ? 0.17 : 0.55) : joint?.id ? 0.49 : 1,
        );
    if (detail === 'SCREW') {
      center.set(0, 0, 0);
      offset.set(0.023, 0.027, -0.043);
    }
    return { center, eye: center.clone().add(offset.multiplyScalar(Math.max(1, 1.4 / aspect))) };
  }, [focus, holes, aspect, detail, joint?.id]);
  const focusTime = useRef(0);
  useEffect(() => {
    focusTime.current = 1;
  }, [pose]);
  useEffect(() => {
    model.parts.forEach(({ id, node }) => {
      node.visible = detail ? id === detail : !!overview || fitted.includes(id) || id === joint?.id;
    });
  }, [model, fitted, joint?.id, detail, overview]);
  useEffect(() => {
    const part = model.parts.find((p) => p.id === piece);
    if (!part || !(fitted.includes(part.id) || part.id === joint?.id)) return;
    const restore: (() => void)[] = [];
    part.node.traverse((node) => {
      if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
      const original = node.material;
      const highlighted = original.clone();
      highlighted.emissive.set('#2266bc');
      highlighted.emissiveIntensity = 0.35;
      node.material = highlighted;
      restore.push(() => {
        node.material = original;
        highlighted.dispose();
      });
    });
    return () => restore.forEach((reset) => reset());
  }, [model, piece, fitted, joint?.id]);
  const held = useMemo(() => {
    const original = model.parts.find((p) => p.id === piece);
    if (!original) return;
    const ghost = original.node.clone(true);
    ghost.visible = true;
    return { ghost, origin: original.node.position.clone(), center: original.center };
  }, [piece, model]);
  const tools = useMemo(
    () => ({
      ray: new Raycaster(),
      plane: new Plane(),
      uv: new Vector2(),
      normal: new Vector3(),
      hit: new Vector3(),
    }),
    [],
  );
  useFrame(({ camera, gl }, dt) => {
    if (orbit.current && focusTime.current > 0 && !dragging) {
      const t = 1 - Math.exp(-dt * 8);
      camera.position.lerp(pose.eye, t);
      orbit.current.target.lerp(pose.center, t);
      orbit.current.update();
      focusTime.current -= dt;
    }
    if (!held) return;
    const pt = pointer?.current,
      rect = gl.domElement.getBoundingClientRect();
    held.ghost.visible =
      !!pt &&
      pt.piece === piece &&
      pt.x >= rect.left &&
      pt.x <= rect.right &&
      pt.y >= rect.top &&
      pt.y <= rect.bottom;
    if (!held.ghost.visible || !pt) return;
    tools.uv.set(((pt.x - rect.left) / rect.width) * 2 - 1, 1 - ((pt.y - rect.top) / rect.height) * 2);
    tools.ray.setFromCamera(tools.uv, camera);
    tools.plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(tools.normal), held.center);
    if (tools.ray.ray.intersectPlane(tools.plane, tools.hit))
      held.ghost.position.copy(held.origin).add(tools.hit).sub(held.center);
  });
  const sockets = model.parts.filter(({ id }) => {
    if (!piece || fitted.includes(piece) || joint || overview || detail || fitted.includes(id))
      return false;
    const prerequisite = requiredPart(id);
    return (
      partFamily(id) === partFamily(piece) &&
      (handed(piece) || (matchesSocket(piece, id) && (!prerequisite || fitted.includes(prerequisite))))
    );
  });
  return (
    <>
      <ambientLight intensity={1.2} />
      <hemisphereLight args={['#fff6e9', '#8b9da9', 1.7]} />
      <directionalLight position={[2, 4, 3]} intensity={3.1} />
      <directionalLight position={[-3, 2, -2]} intensity={1.8} />
      <primitive
        object={model.root}
        dispose={null}
        onClick={(e: { object: Mesh; delta: number; stopPropagation(): void }) => {
          if (e.delta > 4 || dragging || detail) return;
          const part = model.parts.find(
            (p) => p.node.visible && (p.node === e.object || !!p.node.getObjectById(e.object.id)),
          );
          if (part) {
            e.stopPropagation();
            onSelect?.(part.id);
          }
        }}
      />
      {detail === 'SCREW' && (
        <>
          <Fastener point={[0, 0, 0]} turn={1} />
          <mesh position-y={-0.008}>
            <cylinderGeometry args={[0.003, 0.003, 0.014, 12]} />
            <meshStandardMaterial color="#839198" />
          </mesh>
        </>
      )}
      {held && <primitive object={held.ghost} dispose={null} />}
      {sockets.map((p) => (
        <Marker
          key={p.id}
          id={p.id}
          plus
          position={
            partFamily(p.id) === 'ARM'
              ? new Vector3(p.center.x < 0 ? -0.2 : 0.2, 0.59, p.center.z < 0 ? -0.2 : 0.2)
              : p.center
          }
          label={handed(p.id) ? partName(p.id) + ' · ' + rotationMark(p.id) : partName(p.id)}
          tag={handed(p.id) ? `M${station(p.id) + 1} · ${rotationMark(p.id)}` : undefined}
          blocked={
            !!piece &&
            (!matchesSocket(piece, p.id) ||
              (!!requiredPart(p.id) && !fitted.includes(requiredPart(p.id)!)))
          }
          activate={onTarget}
        />
      ))}
      {joint &&
        holes.map((point, i) => {
          const turn = joint.turns[i];
          if (turn !== undefined)
            return (
              <group key={i}>
                <Fastener point={point} driver={joint.screw === i} turn={turn} />
                {turn < 1 && joint.screw !== i && tool !== 'SCREW' && (
                  <Marker
                    id={'tighten-' + i}
                    position={new Vector3(...point)}
                    spreadFrom={pose.center}
                    label={String(i + 1)}
                    activate={onTarget}
                  />
                )}
              </group>
            );
          return (
            tool === 'SCREW' && (
              <Marker
                key={i}
                id={'hole-' + i}
                position={new Vector3(...point)}
                spreadFrom={pose.center}
                label={String(i + 1)}
                activate={onTarget}
              />
            )
          );
        })}
      {!detail &&
        fitted.flatMap((id) =>
          screwPoints(id).map((p, i) => <Fastener key={id + i} point={p} turn={1} />),
        )}
      {!detail && !overview && !(fitted.includes('SKID_0') && fitted.includes('SKID_1')) && (
        <group>
          <mesh position-y={0.015}>
            <boxGeometry args={[0.35, 0.03, 0.42]} />
            <meshStandardMaterial color="#707b81" />
          </mesh>
          {[-1, 1].map((side) => (
            <group key={side}>
              <mesh position={[side * 0.117, 0.228, 0]}>
                <boxGeometry args={[0.034, 0.406, 0.24]} />
                <meshStandardMaterial color="#909b9f" />
              </mesh>
              <mesh position={[side * 0.117, 0.438, 0]}>
                <boxGeometry args={[0.046, 0.018, 0.25]} />
                <meshStandardMaterial color="#363d42" />
              </mesh>
            </group>
          ))}
        </group>
      )}
      {!detail && (
        <Grid
          position-y={-0.026}
          args={[5, 5]}
          cellSize={0.1}
          sectionSize={0.5}
          cellColor="#b9c4c7"
          sectionColor="#87939a"
          fadeDistance={5}
        />
      )}
      <OrbitControls
        ref={orbit}
        makeDefault
        enabled={!dragging}
        enablePan={false}
        minDistance={detail === 'SCREW' ? 0.025 : 0.13}
        maxDistance={6}
        onStart={() => {
          focusTime.current = 0;
        }}
      />
    </>
  );
}
export function RescueBenchView(props: Props) {
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  return (
    <div
      className="relative size-full overflow-hidden squircle-3xl [&_canvas]:squircle-3xl sm:squircle-panel sm:[&_canvas]:squircle-panel"
      aria-busy={!ready}
    >
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: [1.6, 1.6, -2], fov: 41, near: 0.01, far: 20 }}
        fallback={<p>เปิด WebGL เพื่อแสดงจุดประกอบบนลำ</p>}
      >
        <color attach="background" args={['#e5e9e9']} />
        <Suspense fallback={null}>
          <Scene {...props} onReady={onReady} />
        </Suspense>
      </Canvas>
      {!ready && (
        <div className="absolute inset-0 z-10 bg-surface-2">
          <Skeleton className="size-full squircle-xl motion-reduce:animate-none" />
          <span role="status" className="sr-only">
            กำลังโหลดโมเดลโดรน
          </span>
        </div>
      )}
    </div>
  );
}
