'use client';

import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption as Option } from '@/components/ui/native-select';
import { fitsMissionAction, missionActionLabels, missionActions, type MissionRules, type MissionStep } from '@/lib/mission-rules';
import type { ScenarioConfig } from '@/lib/scenarios';

function suggest(cfg: ScenarioConfig): MissionRules {
  const side = cfg.duel?.side;
  const objects = cfg.objects.filter(object => !side || !object.team || object.team === side || object.team === 'green');
  const arch = objects.filter(object => object.type === 'hoop' && object.shape === 'arch');
  const rings = objects.filter(object => object.type === 'hoop' && object.shape !== 'arch');
  const checkpoint = objects.find(object => object.type === 'pad' && object.role === 'checkpoint');
  const reload = objects.find(object => fitsMissionAction(object, 'reload'));
  const home = objects.find(object => object.type === 'pad' && object.role === 'takeoff');
  const baskets = objects.filter(object => fitsMissionAction(object, 'deliver'));
  const steps: MissionStep[] = [
    ...arch.map(object => ({ key: 1, action: 'pass' as const, objectId: object.id, weight: 10 })),
    ...objects.filter(object => object.type === 'waypoint').map(object => ({ key: 1, action: 'pass' as const, objectId: object.id, weight: 10 })),
    ...(checkpoint ? [{ key: 1, action: 'land' as const, objectId: checkpoint.id, weight: 10 }] : []),
    ...rings.map(object => ({ key: 2, action: 'pass' as const, objectId: object.id, weight: 10 })),
    ...(reload ? [{ key: 2, action: 'reload' as const, objectId: reload.id, weight: 0 }] : []),
  ];
  let key = 3;
  let remaining = 40;
  for (const basket of baskets) {
    const count = basket.type === 'platform' ? basket.requiredBalls ?? 20 : 20;
    if (reload && remaining < count && key < 12) {
      steps.push({ key, action: 'reload', objectId: reload.id, weight: 0 });
      key++;
      remaining = 40;
    }
    steps.push({ key, action: 'deliver', objectId: basket.id, weight: 20 });
    remaining -= count;
  }
  if (home) steps.push({ key, action: 'land', objectId: home.id, weight: 10 });
  return { seconds: cfg.duel?.seconds ?? 180, left: 20, right: 20, startLoaded: !reload, excessPenalty: 0, steps };
}

export function CustomMissionEditor({ config, change }: { config: ScenarioConfig; change: (cfg: ScenarioConfig) => void }) {
  const rules = config.missionRules;
  if (!rules) return <div className="grid gap-2">
    <p className="text-sm text-muted-foreground">สร้างลำดับ K จากวัตถุที่วางในสนาม กำหนดจุดเติมบอลและคิดคะแนนเต็ม 100 จากน้ำหนักแต่ละขั้น</p>
    <Button onClick={() => change({ ...config, pattern: config.pattern === 'standard' ? 'blank' : config.pattern,
      duel: undefined, takeoffHoop: false, missionRules: suggest(config) })}>ใช้ภารกิจกำหนดเอง</Button>
  </div>;
  function update(next: MissionRules) { change({ ...config, missionRules: next }); }
  function edit(index: number, step: MissionStep) {
    update({ ...rules!, steps: rules!.steps.map((item, i) => i === index ? step : item) });
  }
  function move(index: number, offset: number) {
    const steps = [...rules!.steps];
    [steps[index], steps[index + offset]] = [steps[index + offset], steps[index]];
    update({ ...rules!, steps });
  }
  const available = config.objects.flatMap(object => missionActions.filter(action => fitsMissionAction(object, action)).map(action => ({ object, action })));
  const weight = rules.steps.reduce((sum, step) => sum + (step.action === 'reload' ? 0 : step.weight), 0);
  const totals = [0];
  for (const step of rules.steps) totals.push(totals.at(-1)! + (step.action === 'reload' ? 0 : step.weight));
  return <div className="grid gap-3">
    <div className="grid grid-cols-2 gap-2">
      <NumberField label="เวลาทั้งภารกิจ (วินาที)" value={rules.seconds} min={30} max={900} change={seconds => update({ ...rules, seconds })} />
      <NumberField label="หักต่อลูกผิดหรือเกิน" value={rules.excessPenalty} min={0} max={10} change={excessPenalty => update({ ...rules, excessPenalty })} />
      <NumberField label="บอลฝั่งซ้าย" value={rules.left} min={0} max={20} change={left => update({ ...rules, left })} />
      <NumberField label="บอลฝั่งขวา" value={rules.right} min={0} max={20} change={right => update({ ...rules, right })} />
    </div>
    <Field orientation="horizontal">
      <Checkbox id="mission-start-loaded" checked={rules.startLoaded} onCheckedChange={startLoaded => update({ ...rules, startLoaded: startLoaded === true })} />
      <FieldLabel htmlFor="mission-start-loaded">บรรจุบอลก่อนขึ้นบินครั้งแรก</FieldLabel>
    </Field>
    <p className="text-sm text-muted-foreground">คะแนนเต็ม 100 คิดตามน้ำหนักรวมของขั้นที่ได้คะแนน ปรับจำนวนบอลที่ต้องส่งในรายละเอียดของบ่อแต่ละใบ</p>
    {rules.steps.map((step, index) => {
      const targets = config.objects.filter(object => fitsMissionAction(object, step.action));
      const valid = targets.some(object => object.id === step.objectId);
      const object = targets.find(item => item.id === step.objectId);
      const newKey = index === 0 || rules.steps[index - 1]?.key !== step.key;
      return <Card key={index} size="sm">
        <CardContent className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold">ขั้น {index + 1}{newKey && ` · เริ่ม K${step.key}`}</span>
            <div className="flex">
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`เลื่อนขั้น ${index + 1} ขึ้น`} disabled={!index} onClick={() => move(index, -1)}><ArrowUp /></Button>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`เลื่อนขั้น ${index + 1} ลง`} disabled={index === rules.steps.length - 1} onClick={() => move(index, 1)}><ArrowDown /></Button>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`ลบขั้น ${index + 1}`} onClick={() => update({ ...rules, steps: rules.steps.filter((_, i) => i !== index) })}><X /></Button>
            </div>
          </div>
          <div className="grid grid-cols-[4.5rem_1fr] gap-2">
            <Field>
              <FieldLabel htmlFor={`mission-key-${index}`}>ปุ่ม</FieldLabel>
              <NativeSelect id={`mission-key-${index}`} value={step.key} onChange={event => edit(index, { ...step, key: Number(event.target.value) })}>
                {Array.from({ length: 12 }, (_, i) => <Option key={i + 1} value={i + 1}>K{i + 1}</Option>)}
              </NativeSelect>
            </Field>
            <Field>
              <FieldLabel htmlFor={`mission-action-${index}`}>การกระทำ</FieldLabel>
              <NativeSelect id={`mission-action-${index}`} value={step.action} onChange={event => {
                const action = event.target.value as MissionStep['action'];
                const candidates = config.objects.filter(item => fitsMissionAction(item, action));
                edit(index, { ...step, action, objectId: candidates.find(item => item.id === step.objectId)?.id ?? candidates[0]?.id ?? '' });
              }}>
                {missionActions.map(action => <Option key={action} value={action}>{missionActionLabels[action]}</Option>)}
              </NativeSelect>
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor={`mission-object-${index}`}>วัตถุในสนาม</FieldLabel>
            <NativeSelect id={`mission-object-${index}`} value={valid ? step.objectId : ''} aria-invalid={!valid} onChange={event => edit(index, { ...step, objectId: event.target.value })}>
              {!valid && <Option value="">เลือกวัตถุ</Option>}
              {targets.map(item => <Option key={item.id} value={item.id}>{item.id}</Option>)}
            </NativeSelect>
          </Field>
          {step.action === 'deliver' && object?.type === 'platform' && <NumberField label="จำนวนบอลที่ต้องส่ง" value={object.requiredBalls ?? 20} min={1} max={40} change={requiredBalls => change({ ...config, objects: config.objects.map(item => item.id === object.id ? { ...object, requiredBalls } : item) })} />}
          <div className="grid grid-cols-2 gap-2">
            {step.action !== 'reload' && <NumberField label={`น้ำหนักคะแนน${weight ? ` (+${Math.floor(totals[index + 1] * 100 / weight) - Math.floor(totals[index] * 100 / weight)} คะแนน)` : ''}`} value={step.weight} min={0} max={100} change={weight => edit(index, { ...step, weight })} />}
            <NumberField label="สูง (ซม. · 0 = ตามสนาม)" value={step.height ?? 0} min={0} max={250} change={height => edit(index, { ...step, height })} />
          </div>
          {step.action === 'pass' && object?.type === 'hoop' && <Field orientation="horizontal">
            <Checkbox id={`mission-reverse-${index}`} checked={step.reverse ?? false} onCheckedChange={reverse => edit(index, { ...step, reverse: reverse === true })} />
            <FieldLabel htmlFor={`mission-reverse-${index}`}>ให้โค้ดเข้าห่วงจากอีกด้าน</FieldLabel>
          </Field>}
        </CardContent>
      </Card>;
    })}
    {!available.length && <Alert><AlertDescription>วางห่วง แท่น หรือบ่อในสนามก่อน แล้วกลับมาเพิ่มขั้นภารกิจ</AlertDescription></Alert>}
    <Button variant="outline" disabled={!available.length || rules.steps.length >= 60} onClick={() => {
      const item = available[0];
      if (item) update({ ...rules, steps: [...rules.steps, { key: rules.steps.at(-1)?.key ?? 1, action: item.action, objectId: item.object.id, weight: 10 }] });
    }}><Plus /> เพิ่มขั้นภารกิจ</Button>
    <Button variant="ghost" onClick={() => change({ ...config, missionRules: undefined })}>ปิดกติกาภารกิจนี้</Button>
  </div>;
}

function NumberField({ label, value, min, max, change }: { label: string; value: number; min: number; max: number; change: (value: number) => void }) {
  return <Field>
    <FieldLabel>
      <span>{label}</span>
      <Input type="number" min={min} max={max} key={value} defaultValue={value} onBlur={event => {
        if (event.target.value !== '' && event.target.validity.valid) change(event.target.valueAsNumber);
        else event.target.value = String(value);
      }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
    </FieldLabel>
  </Field>;
}
