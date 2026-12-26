'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { StudioSelect, StudioOption } from './StudioSelect';
import { bayChannels, emptyKit, kitSchema, mounts, type PracticeKit } from '@/flight/practice-kit';

export function usePracticeKit(storage: string) {
  const [kit, setKit] = useState(emptyKit);
  const key = storage + ':practice-kit-v1';
  useEffect(() => {
    try {
      const stored = kitSchema.safeParse(JSON.parse(localStorage.getItem(key) ?? 'null'));
      setKit(stored.success ? stored.data : emptyKit);
    } catch {
      setKit(emptyKit);
    }
  }, [key]);
  return [
    kit,
    (value: PracticeKit) => {
      const next = kitSchema.parse(value);
      setKit(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* Session only. */
      }
    },
  ] as const;
}

export function PracticeEquipment({ kit, apply }: { kit: PracticeKit; apply: (value: PracticeKit) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(kit);
  const update = (patch: Partial<PracticeKit>) => setDraft((old) => ({ ...old, ...patch }));
  const total = (k: PracticeKit) => k.loads.slice(0, k.bays).reduce((sum, n) => sum + n, 0);
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setDraft(kit);
        setOpen(value);
      }}
    >
      <DialogTrigger render={<Button size="sm" variant="outline" className="mb-2" />}>
        อุปกรณ์ ·{' '}
        {kit.frame === 'none'
          ? 'ลำเปล่า'
          : `R7 ${kit.frame} · บอล ${total(kit)} · ลูกดอก ${kit.darts}${kit.needle ? ' · เข็ม' : ''}`}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>อุปกรณ์ประจำชุดภารกิจ</DialogTitle>
          <DialogDescription>
            จำลองชุดยึด R7 ด้วยรูปทรงอย่างง่าย จำนวนอุปกรณ์ใช้สำหรับฝึกบิน การบันทึกจะเริ่มเที่ยวบินใหม่
          </DialogDescription>
        </DialogHeader>
        <label className="grid gap-1 text-sm">
          ชุดยึด
          <StudioSelect
            aria-label="ชุดยึด"
            value={draft.frame}
            onChange={(e) =>
              e.target.value === 'none'
                ? setDraft(emptyKit)
                : update({ frame: e.target.value as PracticeKit['frame'] })
            }
          >
            {Object.entries(mounts).map(([key, label]) => (
              <StudioOption value={key} key={key}>
                {label}
              </StudioOption>
            ))}
          </StudioSelect>
        </label>
        {draft.frame !== 'none' && (
          <>
            <div className="grid gap-2 border-y border-line py-3">
              <label className="flex items-center justify-between text-sm">
                ชุดปล่อยบอล · {total(draft)} / {draft.bays * 20} ลูก
                <StudioSelect
                  aria-label="จำนวนชุดปล่อยบอล"
                  value={draft.bays}
                  onChange={(e) => update({ bays: Number(e.target.value) })}
                >
                  {[0, 1, 2, 3, 4].map((n) => (
                    <StudioOption key={n} value={n}>
                      {n} ชุด
                    </StudioOption>
                  ))}
                </StudioSelect>
              </label>
              {bayChannels.slice(0, draft.bays).map((ch, i) => (
                <label key={ch} className="flex items-center gap-3 text-sm">
                  ช่อง {ch}
                  <input
                    className="min-w-0 flex-1 accent-primary"
                    type="range"
                    min="0"
                    max="20"
                    value={draft.loads[i]}
                    onChange={(e) => {
                      const loads: PracticeKit['loads'] = [...draft.loads];
                      loads[i] = Number(e.target.value);
                      update({ loads });
                    }}
                  />
                  <span className="w-12 text-right tabular-nums">{draft.loads[i]} ลูก</span>
                </label>
              ))}
            </div>
            <div className="flex flex-wrap gap-3">
              <label className="grid gap-1 text-sm">
                เซอร์โวชุดยิง
                <StudioSelect
                  aria-label="เซอร์โวชุดยิง"
                  value={draft.servos}
                  onChange={(e) => {
                    const servos = Number(e.target.value) as 1 | 2;
                    update({
                      servos,
                      darts: Math.min(draft.darts, servos * 4),
                      direction: servos === 1 && draft.direction === 'split' ? 'front' : draft.direction,
                    });
                  }}
                >
                  {[1, 2].map((n) => (
                    <StudioOption key={n} value={n}>
                      {n} ตัว
                    </StudioOption>
                  ))}
                </StudioSelect>
              </label>
              <label className="grid gap-1 text-sm">
                ทิศชุดยิง
                <StudioSelect
                  aria-label="ทิศชุดยิง"
                  value={draft.direction}
                  onChange={(e) => update({ direction: e.target.value as PracticeKit['direction'] })}
                >
                  <StudioOption value="front">ด้านหน้า</StudioOption>
                  <StudioOption value="back">ด้านหลัง</StudioOption>
                  {draft.servos === 2 && <StudioOption value="split">หน้าและหลัง</StudioOption>}
                </StudioSelect>
              </label>
              <label className="grid gap-1 text-sm">
                ลูกดอกยาง
                <StudioSelect
                  aria-label="ลูกดอกยาง"
                  value={draft.darts}
                  onChange={(e) => update({ darts: Number(e.target.value) })}
                >
                  {Array.from({ length: draft.servos * 4 + 1 }, (_, i) => (
                    <StudioOption key={i} value={i}>
                      {i} ลูก
                    </StudioOption>
                  ))}
                </StudioSelect>
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={draft.needle} onCheckedChange={(needle) => update({ needle })} />
              ติดเข็มเจาะลูกโป่ง
            </label>
          </>
        )}
        <Button
          onClick={() => {
            apply(draft);
            setOpen(false);
          }}
        >
          ใช้ชุดนี้
        </Button>
      </DialogContent>
    </Dialog>
  );
}
