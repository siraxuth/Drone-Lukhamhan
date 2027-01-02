'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { fanLayout, validFan, type FanTune } from '@/flight/servo-gates';

export function FanSettings({
  fan,
  save,
  preview,
}: {
  fan: FanTune;
  save: (f: FanTune) => void;
  preview: (angle: number) => void;
}) {
  const [draft, setDraft] = useState(fan);
  const valid = validFan(draft);
  const layout = fanLayout(fan.closed, fan);
  return (
    <>
      <fieldset className="grid gap-2">
        <legend className="mb-2 font-bold">ความจุชุดปล่อย</legend>
        <div className="grid grid-cols-3 gap-1">
          {([10, 20, 30] as const).map((capacity) => (
            <Button
              key={capacity}
              variant={capacity === fan.capacity ? 'default' : 'outline'}
              aria-pressed={capacity === fan.capacity}
              onClick={() => {
                setDraft({ ...draft, capacity });
                save({ ...fan, capacity });
                preview(fan.closed);
              }}
            >
              {capacity} ลูก
            </Button>
          ))}
        </div>
        <p>
          {layout.tubes.length} ปล่อง × 5 ลูก · รัศมีก้าน {(layout.radius + 13).toFixed(1)} มม.
        </p>
        <p className="text-xs text-muted-foreground">
          แบบจำลองลูก Ø20 มม. สนามสองสีใช้ได้ไม่เกิน 20 ลูกต่อเที่ยว {fan.capacity === 10 ? 'ชุดนี้ต้องบินเติมบอลเพิ่มเพื่อส่งครบ' : ''}
        </p>
      </fieldset>
      <label className="flex gap-2">
        <input
          type="checkbox"
          checked={draft.linked}
          onChange={(e) => {
            const linked = e.target.checked;
            setDraft({ ...draft, linked, right: linked ? 2 * draft.closed - draft.left : draft.right });
          }}
        />
        ใช้ระยะหมุนเท่ากันทั้งสองด้าน
      </label>
      {(
        [
          ['closed', 'ปิดทุกปล่อง'],
          ['left', 'เปิดซ้าย'],
          ['right', 'เปิดขวา'],
          ['open', 'เปิดทั้งหมด'],
        ] as const
      ).map(([k, label]) => (
        <label key={k} className="flex items-center justify-between gap-1">
          {label}
          <input
            className="w-20 squircle-lg border border-line bg-canvas p-1"
            type="number"
            min={0}
            max={180}
            value={Number.isFinite(draft[k]) ? draft[k] : ''}
            onChange={(e) => {
              const a = e.currentTarget.valueAsNumber,
                next = { ...draft, [k]: a };
              if (next.linked) {
                if (k === 'right') next.left = 2 * next.closed - a;
                else if (k === 'closed') {
                  next.left += a - draft.closed;
                  next.right += a - draft.closed;
                } else if (k === 'left') next.right = 2 * next.closed - a;
              }
              setDraft(next);
              if (validFan(next)) {
                save(next);
                preview(a);
              }
            }}
          />
        </label>
      ))}
      {!valid && <p role="alert">ใช้มุม 0–180° เรียงจากน้อยไปมาก เปิดทั้งหมด → ขวา → ปิด → ซ้าย ค่าที่ไม่ครบยังไม่ถูกใช้</p>}
      <p className="text-xs text-muted-foreground">
        เซอร์โวเดียวใช้พอร์ตเดียว เลือกพอร์ตใต้โมเดล ถ้าแยกมอเตอร์ ให้เลือกชุดปล่อยคู่แล้วตั้งพอร์ตซ้ายและขวา
      </p>
    </>
  );
}
