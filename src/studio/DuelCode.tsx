'use client';
import { useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { maxScore, type ScenarioConfig } from '@/lib/scenarios';
import type { FlightConfig } from '@/flight/engine';
import { simulate } from '@/flight/engine';
import { blueStage8I2Sketch, blueStage8K3DualSketch } from './blue-stage8-i2';
import { blueStage8Sketch } from './blue-stage8';
import { rcsa2027Sketch, rcsaRouteFields, readRcsaRouteTuning, type RcsaRouteTuning } from './rcsa-2027-code';
import { customMissionCode } from './custom-mission-code';
import { endMissionPreview, searchMissionRoute } from './custom-mission-preview';
import { duelSketch } from './duel-sketch';
import { parseProgram } from './program';
import { simulatorSource } from './simulator-adapter';

export function DuelCode({
  config,
  flight,
  fourKeys = false,
  tuningStorageKey,
  apply,
}: {
  config: ScenarioConfig;
  flight: FlightConfig;
  fourKeys?: boolean;
  tuningStorageKey?: string;
  apply: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [route, setRoute] = useState<RcsaRouteTuning>({});
  const [restoreVersion, setRestoreVersion] = useState(0);
  const canTuneRoute = flight.rcsa2027 && flight.stage8Rig;
  function saveRoute(next: RcsaRouteTuning) {
    setRoute(next);
    if (tuningStorageKey) {
      try { localStorage.setItem(tuningStorageKey, JSON.stringify(next)); } catch { /* Keep edits in this session. */ }
    }
  }
  function openCode() {
    if (canTuneRoute && tuningStorageKey) {
      try { setRoute(readRcsaRouteTuning(JSON.parse(localStorage.getItem(tuningStorageKey) ?? '{}'))); }
      catch { setRoute({}); }
    }
    setSearched(null);
    setCustomPreview(null);
    setOpen(true);
  }
  const [searched, setSearched] = useState<{ original: string; code: string } | null>(null);
  const [customPreview, setCustomPreview] = useState<ReturnType<typeof endMissionPreview>>(null);
  const practiceI2 = flight.stage8Rig === 'i2';
  const practiceKeys = fourKeys ? 'K1–K4' : 'K1–K3';
  const generated = useMemo(
    () => {
      if (flight.missionRules) return customMissionCode(flight);
      if (flight.rcsa2027 && flight.stage8Rig) return rcsa2027Sketch(flight, route);
      if (practiceI2) return blueStage8I2Sketch(flight.fan);
      if (flight.duelK1K4) return fourKeys ? blueStage8Sketch(flight.servoGates) : blueStage8K3DualSketch(flight.servoGates!);
      return duelSketch(config, flight.servoGates, flight.singleGate, flight.fan);
    },
    [config, fourKeys, practiceI2, flight, route],
  );
  const source = searched?.original === generated ? searched.code : generated;
  const score = useMemo(() => {
    if (!source || !open || flight.duelK1K4 || flight.missionRules) return null;
    try {
      const code = simulatorSource(parseProgram(source), 120, 30);
      const result = simulate(code, flight, 0, 1);
      return result.ok ? result.score : null;
    } catch {
      return null;
    }
  }, [flight, source, open]);
  function download() {
    if (!source) return;
    const url = URL.createObjectURL(new Blob([source], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = flight.missionRules ? 'CustomMission.ino' : practiceI2 ? 'Blue-Stage8-K3-I2.ino' : flight.duelK1K4 ? (fourKeys ? 'Blue-Stage8-K1-K4.ino' : 'Blue-Stage8-K3-Dual.ino') : 'Duel_' + config.duel?.side + '_' + config.duel?.stage + '.ino';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        setConfirm(false);
      }}
    >
      <Button size="sm" onClick={openCode}>
        {flight.missionRules ? 'โค้ดภารกิจ' : flight.duelK1K4 ? 'โค้ดบิน ' + practiceKeys : 'โค้ดบิน KEY 1'}
      </Button>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>โค้ดบินตามสนามที่เลือก</DialogTitle>
          <DialogDescription>{flight.missionRules ? 'สร้างจากตำแหน่งและลำดับที่กำหนดในสนาม ทดสอบคะแนนก่อนนำไปใช้' : flight.stage8Rig ? 'K1 ไปจุดตรวจ → K2 ลอด 3 ห่วงแล้วลง Reload → Load 40 ลูก → K3 ส่ง 4 บ่อและกลับฐาน' : 'ใช้ฝึกใน Studio เท่านั้น ระบบจำลองเติมบอลอัตโนมัติ ตรวจเส้นทางอีกครั้งหลังย้ายอุปกรณ์'}</DialogDescription>
        </DialogHeader>
        {source ? (
          <>
            <p className="text-sm">
              {flight.missionRules ? 'จำนวนบอลที่ปล่อยขึ้นกับค่าจูนเซอร์โวและบอลที่เหลือ' : flight.duelK1K4 ? 'เริ่มที่ RCSA หัว 180° กด ' + practiceKeys + ' ตามลำดับ' : score === null
                ? 'บินไม่จบ ลองปรับตำแหน่งหรือความสูงห่วง'
                : 'ผลจำลองเบื้องต้น ' + score + ' / ' + maxScore(config) + ' คะแนน'}
            </p>
            {flight.missionRules && <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => {
                const best = searchMissionRoute(flight);
                if (generated) setSearched({ original: generated, code: best.code });
                setCustomPreview(best.result);
              }}>หาเส้นทางและตรวจคะแนน</Button>
              {customPreview && <p role="status" className="text-sm">
                {customPreview.score}/100 คะแนน
                {customPreview.remaining && ` · ค้างที่ K${customPreview.remaining.key} ${customPreview.remaining.objectId}`}
                {customPreview.problem && ` · ${customPreview.problem}`}
              </p>}
            </div>}
            <p className="text-xs text-muted-foreground">
              {flight.singleGate
                ? 'ก้านเดียว PORT' +
                  flight.singleGate +
                  ' · ปิด ' +
                  (flight.fan?.closed ?? 90) +
                  '° · เปิดซ้าย ' +
                  (flight.fan?.left ?? 131) +
                  '° · เปิดขวา ' +
                  (flight.fan?.right ?? 49) +
                  '°'
                : practiceI2 ? 'I2 ซ้าย PORT3 · ขวา PORT6' : flight.stage8Rig && flight.servoGates
                  ? `ซ้าย PORT${flight.servoGates.left.port} ปิด ${flight.servoGates.left.closed}° เปิด ${flight.servoGates.left.open}° · ขวา PORT${flight.servoGates.right.port} ปิด ${flight.servoGates.right.closed}° เปิด ${flight.servoGates.right.open}°`
                  : 'ตั้งพอร์ตและมุมเปิด–ปิดได้ที่แท็บเซอร์โว → ช่องปล่อยบอลคู่'}
            </p>
            {canTuneRoute && <details className="rounded-xl border border-line p-3 text-sm">
              <summary className="cursor-pointer font-semibold">ปรับโค้ดตัวอย่าง K1–K3</summary>
              <p className="my-2 text-xs text-muted-foreground">ระยะบินและความสูงผ่านห่วงอิงตำแหน่งในสนามที่เลือก เวลาค้างจุดตรวจอิงกติกาสนาม มุมเปิดอิงค่าจูนเซอร์โว ค่าด้านล่างใช้กับโค้ดตัวอย่างและบันทึกในเครื่องนี้</p>
              <div key={restoreVersion} className="grid gap-2 sm:grid-cols-2">
                {(Object.keys(rcsaRouteFields) as (keyof typeof rcsaRouteFields)[]).map(key => {
                  const field = rcsaRouteFields[key];
                  return <label key={key} className="grid gap-1">
                    <span>{field.label}</span>
                    <Input type="number" min={field.min} max={field.max} step={1}
                      defaultValue={route[key] ?? field.value}
                      onBlur={event => {
                        const input = event.currentTarget;
                        if (input.value !== '' && input.validity.valid) {
                          saveRoute({ ...route, [key]: input.valueAsNumber });
                        } else {
                          input.value = String(route[key] ?? field.value);
                        }
                      }}
                      onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
                  </label>;
                })}
              </div>
              <Button size="sm" variant="ghost" className="mt-2" onClick={() => { saveRoute({}); setRestoreVersion(n => n + 1); }}>คืนค่าเริ่มต้น</Button>
            </details>}
            <pre className="max-h-[45dvh] overflow-auto squircle-xl bg-surface-2 p-3 text-xs">{source}</pre>
            {confirm && (
              <p role="alert" className="text-sm">
                โค้ดใน Main.ino จะถูกแทนที่ เก็บไฟล์เดิมก่อนหากต้องการใช้ต่อ
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={download}>
                ดาวน์โหลด .ino
              </Button>
              {confirm && (
                <Button variant="ghost" onClick={() => setConfirm(false)}>
                  ยกเลิก
                </Button>
              )}
              <Button
                onClick={() => {
                  if (!confirm) {
                    setConfirm(true);
                    return;
                  }
                  apply(source);
                  setOpen(false);
                }}
              >
                {confirm ? 'ยืนยันแทนที่ Main.ino' : 'เปิดในตัวแก้ไข'}
              </Button>
            </div>
          </>
        ) : (
          <p>ตั้งทิศหัวโดรนเป็น 180° และวางฐานให้ครบเพื่อสร้างโค้ด</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
