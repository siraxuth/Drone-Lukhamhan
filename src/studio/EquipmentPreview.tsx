'use client';

import { lazy, Suspense } from 'react';
import { GLBoundary, useWebGL } from '@/parts/webgl';
import { kitPayload, type PracticeKit } from '@/flight/practice-kit';

const View = lazy(() => import('@/field/Field3D').then((m) => ({ default: m.EquipmentView })));

export function EquipmentPreview({ kit }: { kit: PracticeKit }) {
  const gl = useWebGL();
  const payload = kitPayload(kit);
  const { front, back } = payload.equipment!;
  const width = { none: 0, A: 108, B: 134, C: 120, D: 146, E: 162 }[kit.frame];
  const plan = (
    <svg viewBox="0 0 340 230" className="size-full" aria-label="มองจากด้านบน">
      <text x="170" y="15" fontSize="12" textAnchor="middle" fill="currentColor">
        ด้านหน้า
      </text>
      <g transform="translate(170 118)">
        {[-1, 1].flatMap((x) =>
          [-1, 1].map((y) => (
            <g key={x + ',' + y}>
              <path d={`M0 0 L${x * 95} ${y * 61}`} stroke="#64748b" strokeWidth="14" />
              <g transform={`translate(${x * 95} ${y * 61})`}>
                <circle r="43" fill="#8094a5" fillOpacity=".15" stroke="#8296a5" strokeWidth="3" />
                <ellipse rx="38" ry="7" transform={`rotate(${x * y * 36})`} fill="#7791a5" />
                <circle r="8" fill="#344155" />
              </g>
            </g>
          )),
        )}
        {width > 0 && (
          <rect
            x={-width / 2}
            y="-24"
            width={width}
            height="48"
            rx="6"
            fill="#354356"
            stroke="#f59e0b"
            strokeWidth={kit.frame === 'A' || kit.frame === 'B' ? 2 : 5}
          />
        )}
        <rect
          x="-32"
          y="-46"
          width="64"
          height="92"
          rx="18"
          fill="#2563ab"
          stroke="#77b5ee"
          strokeWidth="3"
        />
        <path d="M-10 -22 L0 -34 L10 -22" stroke="white" strokeWidth="4" fill="none" />
        {kit.loads.slice(0, kit.bays).map((n, i) => (
          <g key={i} transform={`translate(${i % 2 ? 49 : -49} ${i < 2 ? -19 : 19})`}>
            <circle r="16" fill="#047c75" stroke="#5eead4" strokeWidth="2" />
            <text y="5" fill="white" fontSize="14" textAnchor="middle">
              {n}
            </text>
          </g>
        ))}
        {[front, back].map((n, row) => (
          <g key={row} transform={`scale(1 ${row ? -1 : 1})`}>
            {Array.from({ length: n }, (_, i) => (
              <path
                key={i}
                transform={`translate(${(i - (n - 1) / 2) * 11} -49)`}
                d="M-4 0V-19L0 -26L4 -19V0Z"
                fill="#fb923c"
                stroke="#92400e"
              />
            ))}
          </g>
        ))}
        {kit.needle && <path d="M-3 -49L0 -94L3 -49Z" fill="#ef4444" />}
      </g>
    </svg>
  );
  return (
    <div className="grid gap-1 text-center text-xs text-muted-foreground">
      <div className="h-48 overflow-hidden squircle-xl bg-radial from-zinc-100 to-zinc-300 text-zinc-900 sm:h-64">
        {gl === 'ok' ? (
          <GLBoundary fallback={plan}>
            <Suspense fallback={plan}>
              <View payload={payload} />
            </Suspense>
          </GLBoundary>
        ) : (
          plan
        )}
      </div>
      <span>{gl === 'ok' ? 'ลากเพื่อหมุนดูรอบลำ' : 'ภาพจากด้านบน · ตัวเลขคือจำนวนบอล'}</span>
      <p aria-live="polite" className="text-sm text-foreground">
        {[
          kit.bays && `บอล ${kit.loads.slice(0, kit.bays).reduce((a, b) => a + b, 0)} ลูก`,
          front && `ลูกดอกหน้า ${front}`,
          back && `ลูกดอกหลัง ${back}`,
          kit.needle && 'เข็มเจาะลูกโป่ง',
        ]
          .filter(Boolean)
          .join(' · ') || (width ? 'ติดโครงแล้ว เลือกอุปกรณ์เพิ่มได้' : 'โดรนเปล่า')}
      </p>
    </div>
  );
}
