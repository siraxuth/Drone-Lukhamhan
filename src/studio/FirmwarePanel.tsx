'use client';

import { useStudioLocale } from '@/studio/studio-locale';

import { Cable, Download, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { flashE01 } from './e01-flash';
import { flashNano, readHex, readNano, type Port } from './serial';

const NANO_BACKUP = 'drone-studio:nano-backup';

function save(name: string, data: Uint8Array) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([data as BlobPart], { type: 'application/octet-stream' }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');

/** Remote add-on install/restore and Nano backup/restore. Uses the port selected in the Studio upload section. */
export function FirmwarePanel({ port, busy, onBusy }: { port: Port | null; busy: boolean; onBusy: (busy: boolean) => void }) {
  const t = useStudioLocale();
  const [message, setMessage] = useState('');
  const [progress, setProgress] = useState(0);

  const run = async (job: (port: Port) => Promise<string>) => {
    if (!port) { setMessage(t("เลือกพอร์ต USB ด้านบนก่อน", "Select a USB port first.")); return; }
    onBusy(true); setProgress(0);
    try { setMessage(await job(port)); }
    catch (error) { setMessage((error as Error).message); }
    finally { onBusy(false); }
  };

  const remote = (action: 'install' | 'restore') => run(async selected => {
    const { backup, state } = await flashE01(selected, action, (percent, step) => { setProgress(percent); setMessage(step); });
    save(`e01-before-${action}-${stamp()}.bin`, backup);
    const was = state === 'stock' ? t("เฟิร์มแวร์เดิม", "Original firmware") : t("เฟิร์มแวร์ Drone Studio", "Drone Studio firmware");
    return action === 'install'
      ? `ลงเฟิร์มแวร์ใหม่แล้วและอ่านกลับตรง (ก่อนหน้าเป็น${was}) · เปิดสวิตช์รีโมต แล้วเชื่อมในสนามจำลองเพื่อดูก้าน`
      : `คืนเฟิร์มแวร์เดิมแล้วและอ่านกลับตรง (ก่อนหน้าเป็น${was}) · เปิดสวิตช์รีโมตได้เลย`;
  });

  const [desktop, setDesktop] = useState(false);
  const [confirmFc, setConfirmFc] = useState<'install' | 'restore' | null>(null);
  useEffect(() => setDesktop(!!window.droneStudioDesktop?.fcFlash), []);

  // The flight controller is reached over ADB by the desktop app, so no serial port is involved.
  const fc = async (job: () => Promise<string>) => {
    setConfirmFc(null); onBusy(true); setProgress(0);
    const stop = window.droneStudioDesktop!.onFcProgress!(({ percent, step }) => { setProgress(percent); setMessage(step); });
    try { setMessage(await job()); }
    catch (error) { setMessage((error as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')); }
    finally { stop(); onBusy(false); }
  };
  const fcName = (state: 'stock' | 'studio' | null) => state === 'studio' ? t("เฟิร์มแวร์ Studio", "Studio firmware") : state === 'stock' ? t("เฟิร์มแวร์โรงงาน", "Factory firmware") : t("เฟิร์มแวร์ที่ไม่รู้จัก", "Unknown firmware");
  const checkFc = () => fc(async () => {
    setMessage(t("กำลังตรวจ Flight Controller…", "Checking flight controller…"));
    const { serial, state } = await window.droneStudioDesktop!.fcStatus!();
    return `ลำ ${serial} ใช้${fcName(state)}`;
  });
  const flashFc = (action: 'install' | 'restore') => fc(async () => {
    const { state, changed, backup } = await window.droneStudioDesktop!.fcFlash!(action);
    return changed ? `เขียนและตรวจหลังบูตแล้ว: ตอนนี้ใช้${fcName(state)} · สำรองของเดิมไว้ที่ ${backup}` : `ลำนี้ใช้${fcName(state)}อยู่แล้ว ไม่ได้เขียนอะไร`;
  });

  const lowAlt = (action: 'check' | 'patch' | 'restore') => fc(async () => {
    setMessage(t("กำลังคุยกับ Flight Controller…", "Connecting to flight controller…"));
    const { state, persistent } = await window.droneStudioDesktop!.fcLowAlt!(action);
    if (state === 'low') return persistent
      ? 'FC บันทึกขีดต่ำสุด 25 ซม. ไว้ในเฟิร์มแวร์แล้ว · ค่านี้อยู่หลังรีบูต'
      : 'ตอนนี้ FC ยอมบินต่ำได้ถึง 25 ซม. · เป็นค่าใน RAM รีบูตแล้วกลับเป็นค่าเดิม';
    if (state === 'stock' && persistent) return 'RAM กลับไปใช้ขั้นต่ำ 50 ซม. ชั่วคราว · เฟิร์มแวร์ยังบันทึก 25 ซม. และจะกลับมาใช้หลังรีบูต';
    return state === 'stock' ? 'ตอนนี้ FC ใช้ค่าเดิม: ต่ำสุด 50 ซม.' : 'แพตช์ค้างครึ่งเดียว · ถอดแบตแล้วเปิดใหม่';
  });

  const backupNano = () => run(async selected => {
    setMessage(t("กำลังอ่านเฟิร์มแวร์บนบอร์ด…", "Reading board firmware…"));
    const image = await readNano(selected, 57600, setProgress);
    localStorage.setItem(NANO_BACKUP, JSON.stringify(Array.from(image)));
    save(`nano-backup-${stamp()}.bin`, image);
    return `สำรองแล้ว ${image.length} ไบต์ · เก็บไฟล์ที่ดาวน์โหลดไว้แยกตามบอร์ด`;
  });

  const writeNano = (load: () => Promise<Uint8Array>) => run(async selected => {
    const image = await load();
    setMessage(t("กำลังเขียนเฟิร์มแวร์กลับลงบอร์ด…", "Restoring board firmware…"));
    await flashNano(selected, image, 57600, setProgress);
    return t("คืนเฟิร์มแวร์บอร์ดแล้ว", "Firmware restored");
  });

  const stored = async () => {
    const data: unknown = JSON.parse(localStorage.getItem(NANO_BACKUP) ?? 'null');
    if (!Array.isArray(data)) throw new Error(t("ยังไม่มีไฟล์สำรองในเครื่องนี้ · กด “สำรองบอร์ด” ก่อน หรือเลือกไฟล์ .bin / .hex", "No local backup. Back up the board or select a .bin or .hex file."));
    return Uint8Array.from(data as number[]);
  };

  const fromFile = async (file: File) => {
    if (/\.hex$/i.test(file.name)) return readHex(await file.text());
    return new Uint8Array(await file.arrayBuffer());
  };

  return <div className="grid gap-4 text-sm">
    <section className="grid gap-2">
      <h3 className="font-bold">{t("รีโมต RCSA E01-RC-V2.0", "RCSA E01-RC-V2.0 remote")}</h3>
      <p className="text-xs text-muted-foreground">ปิดสวิตช์รีโมต เสียบ USB ค้างไว้ และเลือกพอร์ตของรีโมต · ใช้ได้กับรีโมตรุ่นเดียวกันทุกตัว ถ้าไม่ตรงรุ่นจะไม่เขียนอะไร · เฟิร์มแวร์ใหม่ส่งค่าก้านและโหมดออก USB และยกเลิกโค้ดเมื่อโดรนพลิก</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={busy || !port} onClick={() => void remote('install')}><Cable aria-hidden />{t("ลงเฟิร์มแวร์ใหม่", "Install firmware")}</Button>
        <Button type="button" variant="outline" disabled={busy || !port} onClick={() => void remote('restore')}><RotateCcw aria-hidden />{t("คืนเฟิร์มแวร์เดิม", "Restore original firmware")}</Button>
      </div>
    </section>
    <section className="grid gap-2 border-t border-line pt-3">
      <h3 className="font-bold">{t("บอร์ด Arduino Nano บนโดรน", "Onboard Arduino Nano")}</h3>
      <p className="text-xs text-muted-foreground">เฟิร์มแวร์ใหม่ลงด้วยปุ่ม “คอมไพล์และอัปโหลด” ตามปกติ · สำรองของเดิมไว้ก่อนเพื่อคืนได้</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" disabled={busy || !port} onClick={() => void backupNano()}><Download aria-hidden />{t("สำรองบอร์ด", "Back up board")}</Button>
        <Button type="button" variant="outline" disabled={busy || !port} onClick={() => void writeNano(stored)}><RotateCcw aria-hidden />{t("คืนจากที่สำรองล่าสุด", "Restore latest backup")}</Button>
        <label className="text-xs text-muted-foreground">{t("คืนจากไฟล์", "Restore from file")}<input type="file" accept=".bin,.hex" disabled={busy || !port} onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void writeNano(() => fromFile(file));
        }} /></label>
      </div>
    </section>
    <section className="grid gap-2 border-t border-line pt-3">
      <h3 className="font-bold">{t("Flight Controller บนโดรน", "Onboard flight controller")}</h3>
      {desktop ? <>
        <p className="text-xs text-muted-foreground">เฟิร์มแวร์รุ่นนี้จับเป้า X/Y ปัจจุบันตอนเริ่มยกตัวและรับคำสั่งตั้งความสูง เพื่อแก้การดึงลำกลับหาเป้าเก่า · ใช้ calibration แล้วรอ 3000 ms และ takeOff แล้วรอ 3000 ms ได้ตามเดิม · สำหรับ RCSA EDU รุ่นที่รองรับ แอปจะสำรองอิมเมจเดิมก่อนเขียนและตรวจหลังรีบูต · การอัปโหลดโค้ด Nano ใช้ปุ่ม “คอมไพล์และอัปโหลด” · ระหว่างเขียน FC ให้ถอดใบพัด เปิดแบตให้เต็ม และห้ามถอดสาย</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={() => void checkFc()}>{t("ตรวจเฟิร์มแวร์", "Check firmware")}</Button>
          <Button type="button" disabled={busy} onClick={() => setConfirmFc('install')}><Cable aria-hidden />{t("ลงเฟิร์มแวร์ใหม่", "Install firmware")}</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmFc('restore')}><RotateCcw aria-hidden />{t("คืนเฟิร์มแวร์เดิม", "Restore original firmware")}</Button>
        </div>
        {confirmFc && <div role="alert" className="grid gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
          <p className="font-medium">{t("ยืนยันอีกครั้งก่อนเขียน Flight Controller", "Confirm flight controller update")}</p>
          <p className="text-xs text-muted-foreground">{t("ให้โดรนต่อ USB และมีแบตพร้อมตลอดการเขียน · ห้ามถอดสายหรือปิดเครื่อง", "Keep the USB cable and charged battery connected during the update.")}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={() => void flashFc(confirmFc)}>{t("เริ่มเขียน FC", "Start update")}</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setConfirmFc(null)}>{t("ยกเลิก", "Cancel")}</Button>
          </div>
        </div>}
        <h4 className="mt-2 font-semibold">{t("บินต่ำกว่า 50 ซม.", "Minimum altitude")}</h4>
        <p className="text-xs text-muted-foreground">Studio firmware รุ่นนี้บันทึกขั้นต่ำ 25 ซม. ไว้ใน FC และคงอยู่หลังรีบูต · “เปิดบินต่ำ” ใช้แพตช์ RAM กับ FC รุ่นเดิมชั่วคราว · ต้องทำตอนโดรนจอดนิ่งและถอดใบพัด</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={() => void lowAlt('check')}>{t("ตรวจ", "Check")}</Button>
          <Button type="button" disabled={busy} onClick={() => void lowAlt('patch')}>{t("เปิดบินต่ำ", "Enable low altitude")}</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => void lowAlt('restore')}>{t("กลับค่าเดิม", "Restore defaults")}</Button>
        </div>
      </> : <p className="text-xs text-muted-foreground">{t("ลงเฟิร์มแวร์ FC ได้จากแอปเดสก์ท็อปเท่านั้น (ต้องมี adb ในเครื่อง)", "Flight controller updates require the desktop app and adb.")}</p>}
    </section>
    {busy && <progress aria-label={t("ความคืบหน้า", "Progress")} value={progress} max={100} className="w-full" />}
    {message && <p role="status" className="border-t border-line pt-2">{message}</p>}
  </div>;
}
