'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  defaultGates,
  dualCommand,
  pulseAt,
  validGates,
  type Gate,
  type GatePair,
  type GatePort,
  type ServoCurve,
} from '@/flight/servo-gates';
import { servoPorts } from './servo-ports';
import { useStudioLocale } from './studio-locale';

function DropCalibration({ label, gate, curve, change }: {
  label: string;
  gate: Gate;
  curve?: ServoCurve;
  change: (drops: Gate['drops']) => void;
}) {
  const [angle, setAngle] = useState('');
  const [count, setCount] = useState('');
  const degree = Number(angle);
  const balls = Number(count);
  const valid = angle !== '' && Number.isInteger(degree) && degree >= 0 && degree <= 180 &&
    degree !== gate.closed && Number.isInteger(balls) && balls >= 1 && balls <= 20;
  return (
    <div className="grid gap-2 border-t border-line pt-2">
      <p className="font-semibold">มุมเปิดและจำนวนลูก · {label}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1">มุมเปิด (°)
          <input className="w-24 squircle-lg border border-line bg-surface px-2 py-1"
            type="number" min={0} max={180} placeholder="68" value={angle} onChange={e => setAngle(e.target.value)} />
        </label>
        <label className="grid gap-1">จำนวนลูก
          <input className="w-24 squircle-lg border border-line bg-surface px-2 py-1"
            type="number" min={1} max={20} placeholder="5" value={count} onChange={e => setCount(e.target.value)} />
        </label>
        <Button size="sm" type="button" variant="outline" disabled={!valid} onClick={() => {
          change({ ...gate.drops, [degree]: balls });
          setAngle('');
          setCount('');
        }}>{gate.drops?.[degree] !== undefined ? 'แก้ค่า' : 'เพิ่มค่า'}</Button>
      </div>
      {angle !== '' && degree === gate.closed && <p role="status">เลือกมุมที่ต่างจากมุมปิด {gate.closed}°</p>}
      {Object.entries(gate.drops ?? {}).map(([key, number]) =>
        <div key={key} className="flex flex-wrap items-center justify-between gap-1">
          <span>{key}° · {number} ลูก{curve && ` · ${pulseAt(Number(key), curve)} µs`}</span>
          <Button size="sm" type="button" variant="ghost" aria-label={`ลบค่า ${label} ${key} องศา`} onClick={() => {
            const next = { ...gate.drops };
            delete next[Number(key)];
            change(Object.keys(next).length ? next : undefined);
          }}>ลบ</Button>
        </div>,
      )}
    </div>
  );
}

export function GateTuner({
  draft,
  setDraft,
  preview,
  switching,
  saved = defaultGates,
  curves,
  live,
  test,
  save,
}: {
  draft: GatePair;
  setDraft: (pair: GatePair) => void;
  preview: (side: keyof GatePair, value: number) => void;
  switching?: boolean;
  saved?: GatePair;
  curves: Record<number, ServoCurve> | null;
  live: boolean;
  test: (port: GatePort, pulse: number) => void;
  save: (pair: GatePair) => void;
}) {
  const t = useStudioLocale();

  const [linked, setLinked] = useState(false);
  const [selected, setSelected] = useState('');
  const valid =
    validGates(draft) &&
    curves &&
    [draft.left, draft.right].every((g) => {
      const a = pulseAt(g.open, curves[g.port]),
        b = pulseAt(g.closed, curves[g.port]);
      return a !== b && Math.min(a, b) >= 300 && Math.max(a, b) <= 3000;
    });
  const changed = switching || JSON.stringify(draft) !== JSON.stringify(saved);
  return (
    <details open className="squircle-2xl border border-line bg-canvas p-3">
      <summary className="cursor-pointer text-sm font-semibold">
        {t('ช่องปล่อยบอลคู่', 'Dual ball gates')} · PORT{draft.left.port} + PORT{draft.right.port}
      </summary>
      <div className="mt-3 grid gap-3 text-xs">
        <p>
          {t(
            'ถอดใบพัดและเอาบอลออกก่อนทดสอบ กดปุ่มลองเพื่อสั่งทีละช่องผ่าน USB แล้วดูว่ากลไกเปิดจริงหรือไม่',
            'Remove propellers and balls before testing. Test one port at a time over USB and check the mechanism.',
          )}
        </p>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={linked}
            onChange={(e) => {
              setLinked(e.target.checked);
              if (e.target.checked) setDraft({ ...draft, right: { ...draft.right, closed: draft.left.closed, open: draft.left.open } });
            }}
          />
          ใช้มุมเปิดและปิดเดียวกันทั้งสองพอร์ต
        </label>
        {(['left', 'right'] as const).map((side) => {
          const gate = draft[side];
          const label = side === 'left' ? t('ซ้าย', 'Left') : t('ขวา', 'Right');
          const update = (patch: Partial<typeof gate>) => {
            const next = { ...draft, [side]: { ...gate, ...patch } };
            if (linked && (patch.open !== undefined || patch.closed !== undefined)) {
              const other = side === 'left' ? 'right' : 'left';
              next[other] = { ...next[other], ...patch };
            }
            setDraft(next);
            preview(side, patch.open !== undefined ? 1 : 0);
            setSelected('');
          };
          const conflicts = gate.drops?.[gate.closed] !== undefined;
          return (
            <fieldset key={side} className="grid gap-2 border-t border-line pt-2">
              <label className="flex items-center justify-between font-semibold">
                {label}
                <select
                  className="squircle-lg border border-line bg-surface p-2"
                  value={gate.port}
                  onChange={(e) => update({ port: Number(e.target.value) as GatePort })}
                >
                  {servoPorts.map((p) => (
                    <option key={p.number} value={p.number}>
                      {p.name} · {p.pin}
                    </option>
                  ))}
                </select>
              </label>
              {(['closed', 'open'] as const).map((state) => {
                const name = state === 'open' ? t('เปิด', 'Open') : t('ปิด', 'Close');
                const angle = gate[state];
                const pulse = curves ? pulseAt(angle, curves[gate.port]) : null;
                return (
                  <div key={state} className="grid gap-1">
                    <div className="flex items-center justify-between gap-1">
                      <label>
                        {name}{' '}
                        <input
                          aria-label={label + ' ' + name}
                          type="number"
                          min={0}
                          max={180}
                          className="w-16 squircle-lg border border-line bg-surface p-1"
                          value={Number.isNaN(angle) ? '' : angle}
                          onChange={(e) => update({ [state]: e.target.valueAsNumber })}
                        />
                        °
                      </label>
                      <span className="font-mono">{Number.isFinite(pulse) ? pulse : '—'} µs</span>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!valid || !live}
                        onClick={() => {
                          if (pulse === null) return;
                          setSelected(`${label} · PORT${gate.port} · ${name} ${angle}° · ${pulse} µs`);
                          preview(side, state === 'open' ? 1 : 0);
                          test(gate.port, pulse);
                        }}
                      >
                        {t('ลอง', 'Test')} {name}
                      </Button>
                    </div>
                    <input
                      aria-label={label + ' ' + name + ' °'}
                      type="range"
                      min={0}
                      max={180}
                      value={Number.isFinite(angle) ? angle : 0}
                      onChange={(e) => update({ [state]: e.target.valueAsNumber })}
                    />
                  </div>
                );
              })}
              <DropCalibration label={label} gate={gate} curve={curves?.[gate.port]}
                change={drops => setDraft({ ...draft, [side]: { ...gate, drops } })} />
              {conflicts && <p role="alert">ลบค่าจำนวนลูกที่ซ้ำกับมุมปิดก่อนบันทึก</p>}
            </fieldset>
          );
        })}
        {!live ? (
          <p className="text-muted-foreground">
            {t('เชื่อมต่อ Nano ด้านบนเพื่อเปิดปุ่มลอง', 'Connect a Nano above to enable testing.')}
          </p>
        ) : (
          selected && (
            <p role="status">
              {t('ค่าที่สั่ง', 'Requested')} · {selected}
            </p>
          )
        )}
        {!valid ? (
          <p role="alert">
            {!curves
              ? t('ตรวจโปรไฟล์เซอร์โวใน Firmware Studio', 'Check your firmware profile')
              : t(
                  'เลือกพอร์ตต่างกัน ใช้มุม 0–180° และให้พัลส์เปิดกับปิดต่างกัน',
                  'Use distinct ports, 0–180° angles and different open and closed pulses.',
                )}
          </p>
        ) : (
          <div className="grid gap-1 break-all bg-surface-2 p-2 squircle-lg">
            <span>{t('เปิดคู่', 'Open both')}</span>
            <code>{dualCommand(draft, 'open')}</code>
            <span>{t('ปิดคู่', 'Close both')}</span>
            <code>{dualCommand(draft, 'closed')}</code>
          </div>
        )}
        <p className="text-muted-foreground">สนามจำลองใช้จำนวนที่บันทึกตามบอลที่เหลือ ค่าของชุดจริงให้วัดจากการปล่อยที่โต๊ะทดสอบ</p>
        <Button disabled={!valid || !changed} onClick={() => save(draft)}>
          {changed ? t('บันทึกช่องปล่อยบอล', 'Save gates') : t('ใช้ค่านี้กับโค้ด KEY 1', 'Saved for KEY 1')}
        </Button>
        <p className="text-muted-foreground">
          {t(
            'หลังบันทึก ให้เปิด “โค้ดบิน KEY 1” ใหม่เพื่อใช้ค่าจูนใน Main.ino โค้ดเดิมจะไม่เปลี่ยนเอง',
            'Reopen KEY 1 flight code to apply these settings. Existing sketches are unchanged.',
          )}
        </p>
      </div>
    </details>
  );
}
