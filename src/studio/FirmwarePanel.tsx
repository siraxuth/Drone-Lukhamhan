'use client';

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
  const [message, setMessage] = useState('');
  const [progress, setProgress] = useState(0);

  const run = async (job: (port: Port) => Promise<string>) => {
    if (!port) { setMessage('เลือกพอร์ต USB ด้านบนก่อน'); return; }
    onBusy(true); setProgress(0);
    try { setMessage(await job(port)); }
    catch (error) { setMessage((error as Error).message); }
    finally { onBusy(false); }
  };

  const remote = (action: 'install' | 'restore') => run(async selected => {
    const { backup, state } = await flashE01(selected, action, (percent, step) => { setProgress(percent); setMessage(step); });
    save(`e01-before-${action}-${stamp()}.bin`, backup);
    const was = state === 'stock' ? 'เฟิร์มแวร์เดิม' : 'เฟิร์มแวร์ Drone Studio';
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
  const fcName = (state: 'stock' | 'studio' | null) => state === 'studio' ? 'เฟิร์มแวร์ Studio (ล้างสถานะล็อกตำแหน่งหลัง calibrate)' : state === 'stock' ? 'เฟิร์มแวร์โรงงาน' : 'เฟิร์มแวร์ที่ไม่รู้จัก';
  const checkFc = () => fc(async () => {
    setMessage('กำลังตรวจ Flight Controller…');
    const { serial, state } = await window.droneStudioDesktop!.fcStatus!();
    return `ลำ ${serial} ใช้${fcName(state)}`;
  });
  const flashFc = (action: 'install' | 'restore') => fc(async () => {
    const { state, changed, backup } = await window.droneStudioDesktop!.fcFlash!(action);
    return changed ? `เขียนและตรวจหลังบูตแล้ว: ตอนนี้ใช้${fcName(state)} · สำรองของเดิมไว้ที่ ${backup}` : `ลำนี้ใช้${fcName(state)}อยู่แล้ว ไม่ได้เขียนอะไร`;
  });

  const lowAlt = (action: 'check' | 'patch' | 'restore') => fc(async () => {
    setMessage('กำลังคุยกับ Flight Controller…');
    const { state, persistent } = await window.droneStudioDesktop!.fcLowAlt!(action);
    if (state === 'low') return persistent
      ? 'FC บันทึกขีดต่ำสุด 25 ซม. ไว้ในเฟิร์มแวร์แล้ว · ค่านี้อยู่หลังรีบูต'
      : 'ตอนนี้ FC ยอมบินต่ำได้ถึง 25 ซม. · เป็นค่าใน RAM รีบูตแล้วกลับเป็นค่าเดิม';
    if (state === 'stock' && persistent) return 'RAM กลับไปใช้ขั้นต่ำ 50 ซม. ชั่วคราว · เฟิร์มแวร์ยังบันทึก 25 ซม. และจะกลับมาใช้หลังรีบูต';
    return state === 'stock' ? 'ตอนนี้ FC ใช้ค่าเดิม: ต่ำสุด 50 ซม.' : 'แพตช์ค้างครึ่งเดียว · ถอดแบตแล้วเปิดใหม่';
  });

  const backupNano = () => run(async selected => {
    setMessage('กำลังอ่านเฟิร์มแวร์บนบอร์ด…');
    const image = await readNano(selected, 57600, setProgress);
    localStorage.setItem(NANO_BACKUP, JSON.stringify(Array.from(image)));
    save(`nano-backup-${stamp()}.bin`, image);
    return `สำรองแล้ว ${image.length} ไบต์ · เก็บไฟล์ที่ดาวน์โหลดไว้แยกตามบอร์ด`;
  });

  const writeNano = (load: () => Promise<Uint8Array>) => run(async selected => {
    const image = await load();
    setMessage('กำลังเขียนเฟิร์มแวร์กลับลงบอร์ด…');
    await flashNano(selected, image, 57600, setProgress);
    return 'คืนเฟิร์มแวร์บอร์ดแล้ว';
  });

  const stored = async () => {
    const data: unknown = JSON.parse(localStorage.getItem(NANO_BACKUP) ?? 'null');
    if (!Array.isArray(data)) throw new Error('ยังไม่มีไฟล์สำรองในเครื่องนี้ · กด “สำรองบอร์ด” ก่อน หรือเลือกไฟล์ .bin / .hex');
    return Uint8Array.from(data as number[]);
  };

  const fromFile = async (file: File) => {
    if (/\.hex$/i.test(file.name)) return readHex(await file.text());
    return new Uint8Array(await file.arrayBuffer());
  };

  return <div className="grid gap-4 text-sm">
    <section className="grid gap-2">
      <h3 className="font-bold">รีโมต RCSA E01-RC-V2.0</h3>
      <p className="text-xs text-muted-foreground">ปิดสวิตช์รีโมต เสียบ USB ค้างไว้ และเลือกพอร์ตของรีโมต · ใช้ได้กับรีโมตรุ่นเดียวกันทุกตัว ถ้าไม่ตรงรุ่นจะไม่เขียนอะไร · เฟิร์มแวร์ใหม่ส่งค่าก้านและโหมดออก USB และยกเลิกโค้ดเมื่อโดรนพลิก</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={busy || !port} onClick={() => void remote('install')}><Cable aria-hidden /> ลงเฟิร์มแวร์ใหม่</Button>
        <Button type="button" variant="outline" disabled={busy || !port} onClick={() => void remote('restore')}><RotateCcw aria-hidden /> คืนเฟิร์มแวร์เดิม</Button>
      </div>
    </section>
    <section className="grid gap-2 border-t border-line pt-3">
      <h3 className="font-bold">บอร์ด Arduino Nano บนโดรน</h3>
      <p className="text-xs text-muted-foreground">เฟิร์มแวร์ใหม่ลงด้วยปุ่ม “คอมไพล์และอัปโหลด” ตามปกติ · สำรองของเดิมไว้ก่อนเพื่อคืนได้</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" disabled={busy || !port} onClick={() => void backupNano()}><Download aria-hidden /> สำรองบอร์ด</Button>
        <Button type="button" variant="outline" disabled={busy || !port} onClick={() => void writeNano(stored)}><RotateCcw aria-hidden /> คืนจากที่สำรองล่าสุด</Button>
        <label className="text-xs text-muted-foreground">คืนจากไฟล์ <input type="file" accept=".bin,.hex" disabled={busy || !port} onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void writeNano(() => fromFile(file));
        }} /></label>
      </div>
    </section>
    <section className="grid gap-2 border-t border-line pt-3">
      <h3 className="font-bold">Flight Controller บนโดรน</h3>
      {desktop ? <>
        <p className="text-xs text-muted-foreground">หลัง FC พลิก (roll/pitch ≥ 60° ต่อเนื่อง 0.2 วินาที) หรือ calibrate สำเร็จ ระบบจะรอให้ FC disarmed ตั้งตรง และนิ่ง 2.5 วินาที แล้วล้างสถานะ POSHOLD · ใช้ได้กับ RCSA EDU รุ่นเดียวกัน ถ้ารุ่นไม่ตรงจะไม่เขียน · การแก้ runtime ของ Nano ต้องกด “คอมไพล์และอัปโหลด” แยกจากปุ่มนี้ · แอปสำรองอิมเมจเดิมก่อนเขียนและมีปุ่มคืนเฟิร์มแวร์โรงงาน · ระหว่างเขียนให้ถอดใบพัด เปิดแบตให้เต็ม และห้ามถอดสาย</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={() => void checkFc()}>ตรวจเฟิร์มแวร์</Button>
          <Button type="button" disabled={busy} onClick={() => setConfirmFc('install')}><Cable aria-hidden /> ลงเฟิร์มแวร์ใหม่</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmFc('restore')}><RotateCcw aria-hidden /> คืนเฟิร์มแวร์เดิม</Button>
        </div>
        {confirmFc && <div role="alert" className="grid gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
          <p className="font-medium">ยืนยันอีกครั้งก่อนเขียน Flight Controller</p>
          <p className="text-xs text-muted-foreground">ให้โดรนต่อ USB และมีแบตพร้อมตลอดการเขียน · ห้ามถอดสายหรือปิดเครื่อง</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={() => void flashFc(confirmFc)}>เริ่มเขียน FC</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setConfirmFc(null)}>ยกเลิก</Button>
          </div>
        </div>}
        <h4 className="mt-2 font-semibold">บินต่ำกว่า 50 ซม.</h4>
        <p className="text-xs text-muted-foreground">Studio firmware รุ่นนี้บันทึกขั้นต่ำ 25 ซม. ไว้ใน FC และคงอยู่หลังรีบูต · “เปิดบินต่ำ” ใช้แพตช์ RAM กับ FC รุ่นเดิมชั่วคราว · ต้องทำตอนโดรนจอดนิ่งและถอดใบพัด</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={() => void lowAlt('check')}>ตรวจ</Button>
          <Button type="button" disabled={busy} onClick={() => void lowAlt('patch')}>เปิดบินต่ำ</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => void lowAlt('restore')}>กลับค่าเดิม</Button>
        </div>
      </> : <p className="text-xs text-muted-foreground">ลงเฟิร์มแวร์ FC ได้จากแอปเดสก์ท็อปเท่านั้น (ต้องมี adb ในเครื่อง)</p>}
    </section>
    {busy && <progress aria-label="ความคืบหน้า" value={progress} max={100} className="w-full" />}
    {message && <p role="status" className="border-t border-line pt-2">{message}</p>}
  </div>;
}
