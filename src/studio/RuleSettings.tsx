'use client';

import { SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { effectiveRules, ruleSwitches, type RuleSwitch } from './flight-rules';
import type { RuleKey } from './rule-blocks';
import type { StudioConfig } from './catalog';

type Props = { config: StudioConfig; language: 'th' | 'en'; change: (key: RuleKey, value: number) => void };
export function RuleDialog(props: Props) {
  const th = props.language === 'th';
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" size="sm" className="h-7 text-xs" />}>
        <SlidersHorizontal />
        {th ? 'เปิด/ปิดกฎ' : 'Flight rules'}
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-auto">
        <DialogTitle>{th ? 'ปรับกฎการบิน' : 'Flight rules'}</DialogTitle>
        <DialogDescription>
          {th
            ? 'ใช้กับทุกภารกิจในโปรเจกต์นี้ ปรับแล้วอัปโหลดใหม่เพื่อใช้กับบอร์ดจริง'
            : 'Applies to this project. Upload again to update the board.'}
        </DialogDescription>
        <RuleSettings {...props} />
      </DialogContent>
    </Dialog>
  );
}
export function RuleSettings({ config: c, language, change }: Props) {
  const th = language === 'th',
    plan = effectiveRules(c);
  const toggle = (key: RuleSwitch, disabled = false) => (
    <label className="flex items-center justify-between gap-3 font-medium has-disabled:opacity-50">
      {ruleSwitches[key][th ? 0 : 1]}
      <Switch disabled={disabled} checked={!!c[key]} onCheckedChange={(v) => change(key, Number(v))} />
    </label>
  );
  const field = (key: RuleKey, title: string, max: number, disabled = false) => (
    <label className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
      {title}
      <Input
        className="h-8 w-24 tabular-nums"
        disabled={disabled}
        type="number"
        min="0"
        max={max}
        step="1"
        value={c[key]}
        onChange={(e) => {
          const n = e.target.valueAsNumber;
          if (Number.isInteger(n) && n >= 0 && n <= max) change(key, n);
        }}
      />
    </label>
  );
  return (
    <section className="grid gap-3 text-sm">
      <div className="grid gap-3 squircle-xl border border-line bg-surface p-4">
        {toggle('LAND_ASSIST_ENABLED')}
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {!c.LAND_ASSIST_ENABLED
            ? th
              ? 'autoLand จะสั่งลงจอดทันที ค่าที่ตั้งไว้ยังอยู่'
              : 'autoLand lands directly. Your settings are saved.'
            : [
                plan.first && (th ? 'ค้าง ' + plan.firstMs + ' ms' : 'Hold ' + plan.firstMs + ' ms'),
                plan.approach &&
                  (th ? 'ลดมาที่ ' + plan.approachCm + ' ซม.' : 'Descend to ' + plan.approachCm + ' cm'),
                plan.last && (th ? 'ค้าง ' + plan.finalMs + ' ms' : 'Hold ' + plan.finalMs + ' ms'),
                th ? 'ลงจอด' : 'Land',
              ]
                .filter(Boolean)
                .join(' → ')}
        </p>
        {!!c.LAND_ASSIST_ENABLED && (
          <>
            <hr className="border-line" />
            {toggle('LAND_FIRST_ENABLED')}
            {!!c.LAND_FIRST_ENABLED && field('AUTO_LAND_HOLD_MS', th ? 'ค้างไว้ (ms)' : 'Hold (ms)', 30000)}
            {toggle('LAND_APPROACH_ENABLED')}
            {!!c.LAND_APPROACH_ENABLED && (
              <>
                {field('LAND_APPROACH_CM', th ? 'ความสูง (ซม.) · 0 ข้าม' : 'Height (cm) · 0 skips', 255)}
                {field(
                  'LAND_DESCEND_MS',
                  th ? 'รอให้ลดระดับ (ms)' : 'Wait for descent (ms)',
                  30000,
                  !plan.approach,
                )}
                {toggle('LAND_FINAL_ENABLED', !plan.approach)}
                {plan.last &&
                  field('LAND_FINAL_HOLD_MS', th ? 'ค้างหลังลดระดับ (ms)' : 'Final hold (ms)', 30000)}
                <p className="text-xs text-muted-foreground">
                  {th
                    ? 'โดรนลดระดับเมื่อบินสูงกว่าค่าที่ตั้งไว้เท่านั้น'
                    : 'The approach only runs above the selected height.'}
                </p>
              </>
            )}
          </>
        )}
      </div>
      {toggle('LOW_BRAKE_ENABLED')}
      {toggle('YAW_EXTRA_ENABLED')}
      {toggle('SERVO_DELAY_ENABLED')}
    </section>
  );
}
