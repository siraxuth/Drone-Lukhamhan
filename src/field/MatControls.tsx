'use client';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { amberGrid, amberMat, matRect, type MatSpec } from './practice';
import type { SceneSpec } from './SceneObjects';
import { baseAt } from '@/lib/scenarios';

export function MatControls({
  scene,
  disabled,
  onApply,
}: {
  scene?: Omit<SceneSpec, 'visits'>;
  disabled: boolean;
  onApply: (mat?: MatSpec) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<MatSpec>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const revision = useRef(0);
  const rect = draft && matRect(draft);
  const fixed = !scene || scene.pattern === 'standard';
  const base = scene && baseAt(scene);
  const fits =
    !draft ||
    (draft.width >= 3 &&
      draft.length >= 3 &&
      draft.width <= 10 &&
      draft.length <= 10 &&
      draft.inset >= 0 &&
      draft.inset <= 30 &&
      (!base ||
        (Math.abs(base.x) + 0.75 <= draft.width / 2 && Math.abs(base.y) + 0.75 <= draft.length / 2)) &&
      !scene?.objects.some((o) => {
        const radius =
          o.type === 'pad' ? 0.75 : o.type === 'platform'
            ? (o.r ?? 0.5)
            : o.type === 'waypoint' || o.type === 'target'
              ? (o.r ?? 50) / 100
              : 0.21;
        const halfSpan = o.type === 'hoop' ? (o.size ?? 1) / 2 + 0.025 : 0;
        const yaw = o.type === 'hoop' ? ((o.yaw ?? 0) * Math.PI) / 180 : 0;
        return (
          Math.abs(o.x) + radius + halfSpan * Math.abs(Math.cos(yaw)) > draft.width / 2 ||
          Math.abs(o.y) + radius + halfSpan * Math.abs(Math.sin(yaw)) > draft.length / 2
        );
      }));
  useEffect(
    () => () => {
      revision.current++;
    },
    [],
  );
  function select(mat?: MatSpec) {
    revision.current++;
    setBusy(false);
    setError('');
    setDraft(mat);
  }
  async function upload(file: File) {
    const id = ++revision.current;
    setBusy(true);
    setError('');
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024)
        throw new Error('เลือกไฟล์ PNG, JPG หรือ WebP ขนาดไม่เกิน 8 MB');
      const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const image = new Image();
      image.src = url;
      await image.decode();
      if (image.naturalWidth * image.naturalHeight > 16777216)
        throw new Error('ภาพใหญ่เกินไป เลือกภาพไม่เกิน 16 ล้านพิกเซล');
      if (id === revision.current) select({ ...(draft ?? amberMat), url, inset: 0 });
    } catch (err) {
      if (id === revision.current)
        setError(err instanceof Error ? err.message : 'อ่านรูปไม่ได้ ลองเลือกไฟล์ใหม่');
    } finally {
      if (id === revision.current) setBusy(false);
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        select(scene?.mat);
        setOpen(value);
      }}
    >
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={disabled}
        onClick={() => {
          select(scene?.mat);
          setOpen(true);
        }}
      >
        ปรับสนาม · {scene?.mat?.width ?? 10} × {scene?.mat?.length ?? 10} ม.
      </Button>
      <DialogContent data-mat-dialog="" className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>ปรับสนามฝึก</DialogTitle>
          <DialogDescription>
            ใช้ภาพถ่ายจากด้านบน ด้านบนของภาพคือทิศเหนือ รูปที่เลือกใช้เฉพาะในเครื่องระหว่างฝึก
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant={!draft ? 'default' : 'outline'} onClick={() => select()}>
            พื้นเดิม
          </Button>
          <Button
            type="button"
            variant={draft?.url === amberGrid ? 'default' : 'outline'}
            onClick={() => select(amberMat)}
          >
            กริดสีส้ม 10 × 10
          </Button>
        </div>
        <label className="grid gap-1 text-sm font-semibold">
          ภาพสนามของฉัน
          <input
            type="file"
            accept="image/png,image/webp,image/jpeg"
            className="min-w-0 max-w-full squircle-xl border border-line p-2 text-xs"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void upload(file);
            }}
          />
        </label>
        {draft && rect && (
          <>
            <svg
              viewBox={[-draft.width / 2 - 1, -draft.length / 2 - 1, draft.width + 2, draft.length + 2].join(
                ' ',
              )}
              className="h-52 w-full squircle-xl bg-surface-2"
              aria-label="ตัวอย่างพื้นที่บิน"
            >
              <image
                href={draft.url}
                x={rect.x}
                y={rect.y}
                width={rect.width}
                height={rect.length}
                preserveAspectRatio="none"
              />
              <rect
                x={-draft.width / 2}
                y={-draft.length / 2}
                width={draft.width}
                height={draft.length}
                fill="none"
                stroke="white"
                strokeDasharray=".16 .12"
                strokeWidth=".035"
              />
              {scene?.objects.map((o) => (
                <circle
                  key={o.id}
                  cx={o.x}
                  cy={-o.y}
                  r=".12"
                  fill="var(--brand-blue)"
                  stroke="white"
                  strokeWidth=".04"
                />
              ))}
            </svg>
            <div className="grid grid-cols-2 gap-3">
              {(['width', 'length'] as const).map((axis) => (
                <label key={axis} className="grid gap-1 text-sm">
                  {axis === 'width' ? 'กว้าง' : 'ยาว'} (เมตร)
                  <input
                    className="w-full squircle-xl border border-line bg-canvas p-2"
                    type="number"
                    disabled={fixed}
                    min={3}
                    max={10}
                    step={0.1}
                    value={draft[axis] || ''}
                    onChange={(e) => setDraft({ ...draft, [axis]: Number(e.target.value) })}
                  />
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              {fixed
                ? 'สนามแข่งใช้ขนาดจริง 10 × 10 เมตร เลือกด่านฝึกเพื่อปรับขนาด'
                : 'กำหนดพื้นที่บิน 3–10 เมตรต่อด้าน เส้นประคือขอบเขตที่ใช้วัดระยะ'}
            </p>
            {draft.url !== amberGrid && (
              <label className="grid gap-1 text-sm">
                เว้นขอบภาพด้านละ {draft.inset}%
                <input
                  type="range"
                  min="0"
                  max="30"
                  step=".5"
                  value={draft.inset}
                  onChange={(e) => setDraft({ ...draft, inset: Number(e.target.value) })}
                />
              </label>
            )}
          </>
        )}
        {(error || !fits) && (
          <p role="alert" className="text-sm text-destructive">
            {error || 'ตรวจขนาดอีกครั้ง พื้นที่บินต้องครอบคลุมฐานและจุดภารกิจทุกจุด'}
          </p>
        )}
        <Button
          type="button"
          disabled={busy || !fits || !!error || disabled}
          onClick={() => {
            onApply(draft);
            setOpen(false);
          }}
        >
          {busy ? 'กำลังอ่านภาพ…' : 'ใช้สนามนี้'}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
