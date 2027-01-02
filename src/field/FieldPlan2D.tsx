'use client';

import { useRef } from 'react';
import { FIELD } from './layout';
import { heading, type DroneState } from './aim';
import type { RuleEvent } from '@/rules/types';
import { cellName } from '@/lib/scenarios';
import type { BallMark } from './Field3D';
import type { SceneSpec } from './SceneObjects';
import { measureColor, polygonArea, segmentLength, type Measurement } from '@/flight/measurements';
import { rcsa2027Mat } from './rcsa-2027';
import { matRect } from './practice';
import { BaseStartLayer, ScenePlanLayer } from './ScenePlan';

/**
 * แผนผังสนามมองจากด้านบน (SVG) — ใช้เป็นโหมดประหยัดเครื่อง และเป็นภาพประกอบในหน้าแรก
 * พิกัดตรงกับสนามจริง 1 หน่วย = 1 เมตร, y เหนืออยู่ด้านบน
 */
export function FieldPlan2D({
  event, drone, onDrone, interactive = true, className, scene, measurements = [], balls = [], time = 0,
}: { event: RuleEvent; drone?: DroneState; onDrone?: (p: Partial<DroneState>) => void; interactive?: boolean; className?: string; scene?: SceneSpec; measurements?: Measurement[]; balls?: BallMark[]; time?: number }) {
  const svg = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);
  const h = (scene?.mat?.width ?? FIELD.size) / 2;
  const image = scene?.mat && matRect(scene.mat);
  const view = image ? Math.max(5.4, -image.x, -image.y, image.x+image.width, image.y+image.length) : 6.2;

  const toField = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * view * 2 - view;
    const y = -(((e.clientY - r.top) / r.height) * view * 2 - view);
    const lim = h - 0.15;
    return { x: Math.max(-lim, Math.min(lim, x)), y: Math.max(-lim, Math.min(lim, y)) };
  };
  const hd = drone ? heading(drone.yaw) : null;
  const custom = !!scene && scene.pattern !== 'standard'; // โจทย์ฝึกวางวัตถุเอง: ไม่วาดแท่น/ลูกโป่ง/เป้าของสนามแข่ง

  return (
    <svg
      ref={svg}
      viewBox={`${-view} ${-view} ${view * 2} ${view * 2}`}
      className={className}
      role="img"
      aria-label={`แผนผังสนาม ${scene?.mat?.width ?? 10}×${scene?.mat?.length ?? 10} เมตร ประเภท ${event.name}`}
      style={{ touchAction: interactive ? 'none' : undefined, cursor: interactive ? 'crosshair' : undefined }}
      onPointerDown={interactive ? (e) => { dragging.current = true; (e.target as Element).setPointerCapture?.(e.pointerId); onDrone?.(toField(e)); } : undefined}
      onPointerMove={interactive ? (e) => { if (dragging.current) onDrone?.(toField(e)); } : undefined}
      onPointerUp={interactive ? () => { dragging.current = false; } : undefined}
    >
      {/* ตัวสนาม (y กลับด้านเพราะ SVG แกน y ชี้ลง) */}
      <g transform="scale(1,-1)">
        {image && scene?.mat ? <image href={scene.mat.url} transform="scale(1,-1)" x={image.x} y={image.y} width={image.width} height={image.length} preserveAspectRatio="none"/> : <>
        <rect x={-h} y={-h} width={FIELD.size} height={FIELD.size} rx={0.15} fill="var(--surface)" stroke="var(--line)" strokeWidth={0.05} />
        {[-4, -3, -2, -1, 1, 2, 3, 4].map((g) => (
          <g key={g} stroke="var(--line)" strokeWidth={0.015} opacity={0.7}>
            <line x1={g} y1={-h} x2={g} y2={h} />
            <line x1={-h} y1={g} x2={h} y2={g} />
          </g>
        ))}
        <g stroke="var(--line)" strokeWidth={0.03}><line x1={0} y1={-h} x2={0} y2={h} /><line x1={-h} y1={0} x2={h} y2={0} /></g>

        </>}
        {scene && <ScenePlanLayer printed={scene.mat?.url==='/field/duel.png'} measured={scene.mat?.url===rcsa2027Mat.url} pattern={scene.pattern} objects={scene.objects} visits={scene.visits} />}

        {balls.map((ball, index) => {
          const fall = ball.fall;
          if (fall && time < fall.at) return null;
          const u = fall ? Math.min(1, (time - fall.at) / fall.ms) : 1;
          const x = fall ? fall.x + (ball.x - fall.x) * u : ball.x;
          const y = fall ? fall.y + (ball.y - fall.y) * u : ball.y;
          return <circle key={index} cx={x} cy={y} r={0.018} fill="#ffcd48" />;
        })}

        {/* แท่นทิ้ง/Check Point วงกลม */}
        {!custom && event.field.platforms && FIELD.platform.positions.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={FIELD.platform.radius} fill="#1d3fae" stroke="#fff" strokeWidth={0.04} />
        ))}

        {/* เสาลูกโป่ง */}
        {!custom && event.field.balloons && FIELD.balloons.groups.flatMap((g, gi) => [-1, 0, 1].map((k) => {
          const x = g.center[0] + (g.along === 'x' ? k * FIELD.balloons.spacing : 0);
          const y = g.center[1] + (g.along === 'y' ? k * FIELD.balloons.spacing : 0);
          return (
            <g key={`${gi}-${k}`}>
              <rect x={x - 0.125} y={y - 0.125} width={0.25} height={0.25} fill="#c2641a" />
              <circle cx={x} cy={y} r={0.13} fill="#c8202f" />
            </g>
          );
        }))}

        {/* เป้ายิง + วงห้ามยิงในระยะ 1 ม. */}
        {!custom && event.field.targets && FIELD.target.positions.map(([x, y], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r={FIELD.target.minShootDistance} fill="none" stroke="#4aa3ff" strokeWidth={0.03} strokeDasharray="0.12 0.1" />
            <rect x={x - 0.5} y={y - 0.04} width={1} height={0.08} fill="#f28c00" />
            <rect x={x - 0.5} y={y - 0.04} width={0.12} height={0.08} fill="#d62828" />
          </g>
        ))}

        {/* แท่น Takeoff + ห่วง */}
        {scene && scene.pattern !== 'standard' ? (
          <BaseStartLayer cfg={scene} showStart={false} />
        ) : (
          <>
            <rect x={-0.75} y={-0.75} width={1.5} height={1.5} fill={event.field.takeoffColor === 'green' ? '#1f9d3a' : '#c8202f'} />
            <rect x={-0.5} y={-0.5} width={1} height={1} fill="none" stroke="#c2641a" strokeWidth={0.07} />
          </>
        )}

        {/* ทิศหัวโดรน + เส้นเล็ง */}
        {drone && hd && (
          <g>
            <line x1={drone.x} y1={drone.y} x2={drone.x + hd.x * 8} y2={drone.y + hd.y * 8} stroke="var(--brand-red)" strokeWidth={0.03} strokeDasharray="0.12 0.08" opacity={0.8} />
            <g transform={`translate(${drone.x} ${drone.y}) rotate(${-drone.yaw})`}>
              <rect x={-0.2} y={-0.2} width={0.4} height={0.4} rx={0.07} fill="#101216" stroke="var(--brand-blue)" strokeWidth={0.05} />
              <path d="M0 0.32 L0.13 0.08 L-0.13 0.08 Z" fill="var(--brand-red)" />
            </g>
          </g>
        )}
        {measurements.map((item) => {
          const color = measureColor(item.id), points = item.points;
          return <g key={item.id} pointerEvents="none">
            {item.kind === 'area' && points.length >= 3 && <polygon points={points.map((p) => `${p.x},${p.y}`).join(' ')} fill={color} fillOpacity={0.16} />}
            {points.length >= 2 && <polyline points={points.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={color} strokeWidth={0.08} />}
            {item.kind === 'area' && points.length >= 3 && <line x1={points[points.length - 1].x} y1={points[points.length - 1].y} x2={points[0].x} y2={points[0].y} stroke={color} strokeWidth={0.06} strokeDasharray="0.15 0.1" />}
            {points.map((p, index) => <circle key={index} cx={p.x} cy={p.y} r={0.14} fill={color} stroke="#fff" strokeWidth={0.04} />)}
          </g>;
        })}
      </g>
      {measurements.flatMap((item) => item.points.slice(1).map((p, index) => {
        const first = item.points[index];
        return <text key={`${item.id}-${index}`} x={(first.x + p.x) / 2} y={-(first.y + p.y) / 2 - 0.12} textAnchor="middle" fontSize={0.3} fontWeight={700} fill="#fff" stroke="#111827" strokeWidth={0.08} paintOrder="stroke">{index + 1}→{index + 2} · {segmentLength(first, p).toFixed(2)} ม.</text>;
      }))}
      {measurements.filter((item) => item.kind === 'area' && item.points.length >= 3).map((item) => <text key={item.id} x={item.points.reduce((s, p) => s + p.x, 0) / item.points.length} y={-item.points.reduce((s, p) => s + p.y, 0) / item.points.length} textAnchor="middle" fontSize={0.32} fontWeight={800} fill="#fff" stroke="#111827" strokeWidth={0.09} paintOrder="stroke">{polygonArea(item.points).toFixed(2)} ตร.ม.</text>)}
      {/* ป้ายทิศ (ไม่กลับด้าน) */}
      <g fontSize={0.38} fill="var(--muted-foreground)" textAnchor="middle" fontWeight={600}>
        <text x={0} y={-h - 0.35}>เหนือ (ไปข้างหน้า)</text>
        <text x={0} y={h + 0.7}>ใต้ — ที่ผู้แข่งขันยืน</text>
      </g>
      {/* ไม้บรรทัดมาตราส่วน 1 ม. */}
      <g stroke="var(--foreground)" strokeWidth={0.05}><line x1={-h} y1={h + 1.15} x2={-h + 1} y2={h + 1.15} /></g>
      <text x={-h + 0.5} y={h + 1.55} fontSize={0.32} textAnchor="middle" fill="var(--foreground)">1 ม.</text>
    </svg>
  );
}
