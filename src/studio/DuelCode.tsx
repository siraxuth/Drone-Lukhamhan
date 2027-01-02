'use client';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { maxScore, type ScenarioConfig } from '@/lib/scenarios';
import type { FlightConfig } from '@/flight/engine';
import { simulate } from '@/flight/engine';
import { blueStage8I2Sketch, blueStage8K3DualSketch } from './blue-stage8-i2';
import { blueStage8Sketch } from './blue-stage8';
import { rcsa2027Sketch } from './rcsa-2027-code';
import { duelSketch } from './duel-sketch';
import { parseProgram } from './program';
import { simulatorSource } from './simulator-adapter';

export function DuelCode({
  config,
  flight,
  fourKeys = false,
  apply,
}: {
  config: ScenarioConfig;
  flight: FlightConfig;
  fourKeys?: boolean;
  apply: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const practiceI2 = flight.stage8Rig === 'i2';
  const practiceKeys = fourKeys ? 'K1–K4' : 'K1–K3';
  const source = useMemo(
    () => {
      if (flight.rcsa2027 && flight.stage8Rig) return rcsa2027Sketch(flight);
      if (practiceI2) return blueStage8I2Sketch(flight.fan);
      if (flight.duelK1K4) return fourKeys ? blueStage8Sketch(flight.servoGates) : blueStage8K3DualSketch(flight.servoGates!);
      return duelSketch(config, flight.servoGates, flight.singleGate, flight.fan);
    },
    [config, fourKeys, practiceI2, flight],
  );
  const score = useMemo(() => {
    if (!source || !open || flight.duelK1K4) return null;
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
    link.download = practiceI2 ? 'Blue-Stage8-K3-I2.ino' : flight.duelK1K4 ? (fourKeys ? 'Blue-Stage8-K1-K4.ino' : 'Blue-Stage8-K3-Dual.ino') : 'Duel_' + config.duel?.side + '_' + config.duel?.stage + '.ino';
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
      <Button size="sm" onClick={() => setOpen(true)}>
        {flight.duelK1K4 ? 'โค้ดบิน ' + practiceKeys : 'โค้ดบิน KEY 1'}
      </Button>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>โค้ดบินตามสนามที่เลือก</DialogTitle>
          <DialogDescription>{flight.stage8Rig ? 'K1 ไปจุดตรวจ → K2 ลอด 3 ห่วงแล้วลง Reload → Load 40 ลูก → K3 ส่ง 4 บ่อและกลับฐาน' : 'ใช้ฝึกใน Studio เท่านั้น ระบบจำลองเติมบอลอัตโนมัติ ตรวจเส้นทางอีกครั้งหลังย้ายอุปกรณ์'}</DialogDescription>
        </DialogHeader>
        {source ? (
          <>
            <p className="text-sm">
              {flight.duelK1K4 ? 'เริ่มที่ RCSA หัว 180° กด ' + practiceKeys + ' ตามลำดับ' : score === null
                ? 'บินไม่จบ ลองปรับตำแหน่งหรือความสูงห่วง'
                : 'ผลจำลองเบื้องต้น ' + score + ' / ' + maxScore(config) + ' คะแนน'}
            </p>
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
