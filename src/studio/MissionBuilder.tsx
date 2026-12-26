'use client';
import { useState } from 'react';
import { ScenarioEditor } from '@/app/admin/challenges/ScenarioEditor';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { StudioSelect, StudioOption } from './StudioSelect';
import { readMission, surfaces, surfaceMat, templates, type StudentMission } from './mission-files';

export function MissionBuilder({
  current,
  save,
}: {
  current?: StudentMission;
  save: (m: StudentMission) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, set] = useState(templates[0]);
  const [version, refresh] = useState(0);
  const [error, report] = useState('');
  function load(m: StudentMission) {
    set(m);
    refresh((v) => v + 1);
    report('');
  }
  function finish(share: boolean) {
    try {
      const m = readMission({
        ...draft,
        slug: draft.slug === current?.slug ? draft.slug : 'local-' + crypto.randomUUID(),
      });
      if (share) {
        const url = URL.createObjectURL(new Blob([JSON.stringify(m)], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = m.title + '.mission.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      } else {
        save(m);
        setOpen(false);
      }
      report('');
    } catch (e) {
      report((e as Error).message);
    }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        size="sm"
        variant="outline"
        className="mb-2 mr-2"
        onClick={() => {
          load(current ?? templates[0]);
          setOpen(true);
        }}
      >
        สร้าง / แชร์ภารกิจ
      </Button>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-6xl">
        <DialogHeader>
          <DialogTitle>ออกแบบภารกิจ</DialogTitle>
          <DialogDescription>
            เลือกแบบฝึกแล้วลากจุดบนสนาม บันทึกบนเครื่อง หรือส่งไฟล์ให้เพื่อนเปิดใน Studio ไฟล์มีเฉพาะสนาม
            กติกา และอุปกรณ์
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          {templates.map((m) => (
            <Button key={m.slug} variant="outline" size="sm" onClick={() => load(m)}>
              {m.title}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Input
            aria-label="ชื่อภารกิจ"
            className="max-w-xs"
            value={draft.title}
            maxLength={80}
            onChange={(e) => set({ ...draft, title: e.target.value })}
          />
          <StudioSelect
            aria-label="ลายสนาม"
            value={draft.surface}
            onChange={(e) => set({ ...draft, surface: e.target.value as StudentMission['surface'] })}
          >
            {Object.entries(surfaces).map(([k, v]) => (
              <StudioOption key={k} value={k}>
                {v}
              </StudioOption>
            ))}
          </StudioSelect>
          <label className="flex gap-2 text-sm">
            <Switch
              checked={draft.config.pattern === 'standard' || !!draft.config.takeoffHoop}
              disabled={draft.config.pattern === 'standard'}
              onCheckedChange={(checked) =>
                set({ ...draft, config: { ...draft.config, takeoffHoop: checked } })
              }
            />
            ต้องลอดห่วงตอนขึ้นบิน
          </label>
        </div>
        <ScenarioEditor
          key={version}
          initial={draft.config}
          mat={surfaceMat(draft.surface)}
          onEdit={(config) =>
            set((old) => ({ ...old, config: { ...config, takeoffHoop: old.config.takeoffHoop } }))
          }
        />
        <div className="sticky bottom-0 flex flex-wrap items-center gap-2 bg-surface py-2">
          <label className="grid min-w-0 text-xs">
            เปิดไฟล์จากเพื่อน
            <input
              type="file"
              accept=".json"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                try {
                  if (file.size > 256000) throw Error();
                  load({
                    ...readMission(JSON.parse(await file.text())),
                    slug: 'local-' + crypto.randomUUID(),
                  });
                } catch {
                  report('เปิดไม่ได้ เลือกไฟล์ .mission.json จาก Studio ที่ไม่เกิน 250 KB');
                }
              }}
            />
          </label>
          <Button variant="outline" onClick={() => finish(true)}>
            ส่งออกให้เพื่อน
          </Button>
          <Button onClick={() => finish(false)}>บันทึกและฝึกบิน</Button>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
