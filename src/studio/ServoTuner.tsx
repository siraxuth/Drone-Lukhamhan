'use client';

import { Canvas, useLoader } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Download } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import type { BufferGeometry } from 'three';
import { Button } from '@/components/ui/button';
import { openServoTuning, type Port, type ServoTuningSession } from './serial';
import { defaultConfig, type StudioConfig } from './catalog';
import { servoPortNumber, servoPorts, type ServoPortName } from './servo-ports';

const input = 'min-h-11 w-full squircle-xl border border-line bg-canvas px-3 text-sm text-foreground';
const armModels = [
  { id: 'A1', label: 'ก้านกากบาท A1', path: '/studio/servo/microservoArmA1.STL' },
  { id: 'A2', label: 'ก้านตรง A2', path: '/studio/servo/microservoArmA2.STL' },
  { id: 'A3', label: 'ก้านสั้น A3', path: '/studio/servo/microservoArmA3.STL' },
] as const;
const outputs = servoPorts.map(item => ({
  port: item.name,
  label: `${item.name} · ${item.pin}`,
}));
// The servo spline center measured in the supplied SG90 STL (millimeters).
const servoPivotMm = [11.05, 29.8, 6.25] as const;
// CAD spline centers per supplied STL. A3's long neck shifts its bounding-box
// center away from the horn hole, so it must rotate around the local hub.
const armPivotMm = {
  A1: [17.2, 1.95, 8.35],
  A2: [17.2, 1.95, 3.5],
  A3: [3.5, 1.95, 3.5],
} as const;
const mm = 0.0017;
export type ServoTuneSettings = {
  armId: (typeof armModels)[number]['id'];
  port: ServoPortName;
  minimum: number;
  maximum: number;
  pulse: number;
  savedValues: Array<{ armId: (typeof armModels)[number]['id']; port: ServoPortName; angle: number; pulse: number; minimum: number; maximum: number }>;
};
export const defaultServoTuneSettings: ServoTuneSettings = {
  armId: 'A1', port: 'PORT3', minimum: 490, maximum: 2550, pulse: 1520, savedValues: [],
};

export function readServoTuneSettings(value: unknown): ServoTuneSettings {
  if (!value || typeof value !== 'object') return defaultServoTuneSettings;
  const item = value as Partial<ServoTuneSettings>;
  const armId = armModels.some(arm => arm.id === item.armId) ? item.armId! : defaultServoTuneSettings.armId;
  const port = outputs.some(output => output.port === item.port) ? item.port! : defaultServoTuneSettings.port;
  const minimum = Number.isInteger(item.minimum) && item.minimum! >= 300 && item.minimum! < (item.maximum ?? 0) ? item.minimum! : defaultServoTuneSettings.minimum;
  const maximum = Number.isInteger(item.maximum) && item.maximum! > minimum && item.maximum! <= 3000 ? item.maximum! : defaultServoTuneSettings.maximum;
  const pulse = Number.isInteger(item.pulse) ? Math.max(minimum, Math.min(maximum, item.pulse!)) : defaultServoTuneSettings.pulse;
  const savedValues = Array.isArray(item.savedValues) ? item.savedValues.flatMap(value => {
    if (!value || !Number.isInteger(value.pulse) || value.pulse < 300 || value.pulse > 3000 || !Number.isInteger(value.angle) || value.angle < 0 || value.angle > 180) return [];
    const savedMinimum = Number.isInteger(value.minimum) && value.minimum >= 300 && value.minimum < value.pulse ? value.minimum : minimum;
    const savedMaximum = Number.isInteger(value.maximum) && value.maximum > value.pulse && value.maximum <= 3000 ? value.maximum : maximum;
    return [{ armId: armModels.some(arm => arm.id === value.armId) ? value.armId : armId, port: outputs.some(output => output.port === value.port) ? value.port : port, angle: value.angle, pulse: value.pulse, minimum: savedMinimum, maximum: savedMaximum }];
  }) : [];
  return { armId, port, minimum, maximum, pulse, savedValues };
}

function armAtServoPivot(geometry: BufferGeometry, armId: typeof armModels[number]['id']) {
  const copy = geometry.clone();
  const pivot = armPivotMm[armId];
  copy.translate(-pivot[0], -pivot[1], -pivot[2]);
  copy.computeVertexNormals();
  return copy;
}

function bodyAtServoPivot(geometry: BufferGeometry) {
  const copy = geometry.clone();
  copy.translate(-servoPivotMm[0], -servoPivotMm[1], -servoPivotMm[2]);
  copy.computeVertexNormals();
  return copy;
}

function ServoModel({ arm, angle }: { arm: typeof armModels[number]; angle: number }) {
  const [bodyGeometry, armGeometry] = useLoader(STLLoader, ['/studio/servo/microservoSG90.STL', arm.path]);
  const [body, horn] = useMemo(() => [bodyAtServoPivot(bodyGeometry), armAtServoPivot(armGeometry, arm.id)], [bodyGeometry, armGeometry, arm.id]);
  return <group>
    <mesh geometry={body} scale={mm} castShadow receiveShadow>
      <meshStandardMaterial color="#244ca8" roughness={0.38} metalness={0.12} />
    </mesh>
    <mesh position={[0, 1.95 * mm, 0]} rotation={[0, -((angle - 90) * Math.PI) / 180, 0]} geometry={horn} scale={mm} castShadow>
      <meshStandardMaterial color="#e4e8ed" roughness={0.45} metalness={0.08} />
    </mesh>
    <mesh position={[0, 4.65 * mm, 0]}>
      <cylinderGeometry args={[0.003, 0.003, 0.0015, 24]} />
      <meshStandardMaterial color="#aeb8c2" metalness={0.7} roughness={0.25} />
    </mesh>
  </group>;
}

export function ServoTuner({ settings, onChange, onApply, device, config = defaultConfig, onUploadFirmware, onSessionChange }: {
  settings: ServoTuneSettings;
  onChange: (settings: ServoTuneSettings) => void;
  onApply: () => void;
  device: Port | null;
  config?: StudioConfig;
  onUploadFirmware: () => Promise<boolean>;
  onSessionChange: (session: ServoTuningSession | null) => void;
}) {
  const [session, setSession] = useState<ServoTuningSession | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [saveCurrent, setSaveCurrent] = useState(false);
  const sessionRef = useRef<ServoTuningSession | null>(null);
  const [connectedDevice, setConnectedDevice] = useState<Port | null>(null);
  const [liveStatus, setLiveStatus] = useState('ยังไม่ได้เชื่อมต่อกับเซอร์โวจริง');
  const { armId, port, minimum, maximum, pulse } = settings;
  const update = (patch: Partial<ServoTuneSettings>) => {
    const next = { ...settings, ...patch };
    if (saveCurrent && next.savedValues.length) {
      const currentAngle = Math.round((next.pulse - next.minimum) * 180 / Math.max(1, next.maximum - next.minimum));
      next.savedValues = [...next.savedValues.slice(0, -1), { armId: next.armId, port: next.port, angle: currentAngle, pulse: next.pulse, minimum: next.minimum, maximum: next.maximum }];
    }
    onChange(next);
  };
  const arm = armModels.find(item => item.id === armId) ?? armModels[0];
  const angle = Math.round((pulse - minimum) * 180 / Math.max(1, maximum - minimum));
  const saveTuneValue = (checked: boolean) => {
    setSaveCurrent(checked);
    if (!checked) return;
    update({ savedValues: [...settings.savedValues, { armId, port, angle, pulse, minimum, maximum }] });
  };
  const code = `#include "DroneEasy.hpp"\n\n// SG90 servo setup · ปรับพัลส์ให้ตรงกับกลไกที่ติดตั้ง\n// ค่าปัจจุบัน: ${pulse} µs · ประมาณ ${angle}°\nvoid servoTuneExample() {\n  drone.servoRelease(${port}, ${pulse});\n}\n\nvoid setup() {\n  drone.beginDefault();\n  drone.onKey1(servoTuneExample);\n}\n\nvoid loop() {\n  drone.poll();\n}\n\n// ถ้าต้องการขยับสองช่องพร้อมกัน:\n// drone.servoReleaseDual(PORT3, ${pulse}, PORT6, ${pulse});\n`;

  const downloadCode = () => {
    const url = URL.createObjectURL(new Blob([code], { type: 'text/x-c++src;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'servo-tune-example.ino'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  useEffect(() => () => { void sessionRef.current?.close(); onSessionChange(null); }, [onSessionChange]);
  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(() => {
      const output = servoPortNumber(port);
      if (output === null) return;
      void session.sendPosition(output, pulse)
        .then(() => setLiveStatus(`เซอร์โวจริง · ${port} · ${pulse} µs`))
        .catch(error => setLiveStatus((error as Error).message));
    }, 140);
    return () => clearTimeout(timer);
  }, [session, port, pulse]);
  useEffect(() => {
    if (!session || device === connectedDevice) return;
    void session.close().finally(() => {
      sessionRef.current = null;
      setSession(null); setConnectedDevice(null); onSessionChange(null);
      setLiveStatus('พอร์ต USB เปลี่ยนแล้ว · ยกเลิกการเชื่อมต่อเซอร์โวจริง');
    });
  }, [device, connectedDevice, session, onSessionChange]);
  const connectLive = async () => {
    if (connecting) return;
    if (!device) { setLiveStatus('เลือกพอร์ตบอร์ดก่อนเชื่อมต่อ'); return; }
    setConnecting(true);
    setLiveStatus('กำลังตรวจโค้ดบนบอร์ดจูนสด…');
    try {
      let connected: ServoTuningSession | null = null;
      try {
        connected = await openServoTuning(device);
      } catch (error) {
        if (!(error instanceof Error) || !error.message.includes('ไม่พบส่วนจูนสดในโค้ดบนบอร์ด')) throw error;
        setLiveStatus('ไม่พบส่วนจูนสด · กำลังคอมไพล์และอัปโหลดโค้ด Studio สำหรับจูนให้บอร์ด…');
        const uploaded = await onUploadFirmware();
        if (!uploaded) throw new Error('อัปโหลดโค้ด Studio ไม่สำเร็จ · ดูข้อความจากคอมไพเลอร์ด้านล่าง');
        let reconnectError: Error | null = null;
        for (let attempt = 1; attempt <= 3; attempt++) {
          setLiveStatus(attempt === 1
            ? 'อัปโหลดเสร็จ · กำลังเชื่อมต่อบอร์ดอัตโนมัติ…'
            : `บอร์ดกำลังเริ่มใหม่ · เชื่อมต่ออัตโนมัติครั้งที่ ${attempt}/3…`);
          try {
            connected = await openServoTuning(device);
            reconnectError = null;
            break;
          } catch (error) {
            reconnectError = error as Error;
            if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 500));
          }
        }
        if (reconnectError || !connected) throw new Error(`อัปโหลดแล้ว แต่เชื่อมต่อจูนสดไม่สำเร็จ: ${reconnectError?.message ?? 'บอร์ดยังไม่ตอบกลับ'}`);
      }
      if (!connected) throw new Error('เชื่อมต่อจูนสดไม่สำเร็จ · ลองเลือกพอร์ตอีกครั้ง');
      sessionRef.current = connected;
      setConnectedDevice(device);
      setSession(connected);
      onSessionChange(connected);
      setLiveStatus('เชื่อมต่อแล้ว · ขยับ slider เพื่อสั่งเซอร์โวจริง');
    } catch (error) { setLiveStatus((error as Error).message); }
    finally { setConnecting(false); }
  };
  const disconnectLive = async () => {
    await session?.close();
    sessionRef.current = null;
    setConnectedDevice(null);
    setSession(null); onSessionChange(null);
    setLiveStatus('ยกเลิกการเชื่อมต่อเซอร์โวจริงแล้ว');
  };

  return <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto overscroll-contain p-4 [scrollbar-gutter:stable] [scrollbar-width:thin]">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><h3 className="text-lg font-bold">Servo tuning · โหมดจูนเซอร์โว</h3><p className="text-sm text-muted-foreground">ปรับพัลส์และดูมุมก้านบนโมเดล SG90 จากไฟล์ CAD ของคุณ</p></div>
      <span className="squircle-xl border border-line bg-surface-2 px-3 py-1 text-xs font-semibold">ตัวอย่าง 3D · STL</span>
    </div>

    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(16rem,0.8fr)]">
      <div className="relative h-[22rem] overflow-hidden squircle-2xl border border-line bg-surface-2 xl:h-[34rem]" aria-label="โมเดล SG90 และก้านเซอร์โวสามมิติ">
        <Canvas camera={{ position: [0.09, 0.06, 0.12], fov: 36, near: 0.001, far: 2 }} dpr={[1, 1.5]} fallback={<div className="grid h-full min-h-[18rem] place-items-center p-4 text-center text-sm text-muted-foreground">อุปกรณ์นี้ไม่รองรับการแสดงผล WebGL</div>}>
          <color attach="background" args={['#edf3f8']} />
          <hemisphereLight args={['#ffffff', '#68778b', 2.1]} />
          <directionalLight position={[0.12, 0.18, 0.1]} intensity={2.3} castShadow />
          <directionalLight position={[-0.1, 0.05, -0.12]} intensity={1.1} />
          <gridHelper args={[0.18, 18, '#a9bac8', '#d6e0e8']} position={[0, -0.055, 0]} />
          <ServoModel arm={arm} angle={angle} />
          <OrbitControls enablePan={false} minDistance={0.075} maxDistance={0.3} target={[0, -0.023, 0]} />
        </Canvas>
        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 grid gap-2">
          <label className="pointer-events-auto flex w-fit cursor-pointer items-center gap-2 squircle-xl border border-line bg-canvas/95 px-3 py-2 text-xs font-semibold shadow-lg backdrop-blur">
            <input type="checkbox" checked={saveCurrent} onChange={event => saveTuneValue(event.target.checked)} />
            {saveCurrent ? `กำลังบันทึก · ครั้งที่ ${settings.savedValues.length}` : `บันทึกค่าปัจจุบัน · ครั้งที่ ${settings.savedValues.length + 1}`}
          </label>
          {saveCurrent && <span className="pointer-events-none w-fit rounded-lg bg-canvas/90 px-2 py-1 text-[10px] text-muted-foreground shadow">เลื่อนก้านเพื่อปรับการ์ดนี้ · เอาติ๊กออกเพื่อเก็บค่า</span>}
          {settings.savedValues.length > 0 && <div className="pointer-events-auto flex gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">
            {settings.savedValues.map((value, index) => <div key={`${index}-${value.port}-${value.pulse}`} className="min-w-36 shrink-0 squircle-xl border border-line bg-canvas/95 p-2.5 shadow-lg backdrop-blur">
              <div className="flex items-center justify-between gap-1"><span className="text-[11px] font-bold">ครั้งที่ {index + 1}</span><button type="button" aria-label={`ลบค่าครั้งที่ ${index + 1}`} className="text-muted-foreground hover:text-foreground" onClick={() => { const savedValues = settings.savedValues.filter((_, itemIndex) => itemIndex !== index); if (saveCurrent && index === settings.savedValues.length - 1) { setSaveCurrent(false); onChange({ ...settings, savedValues }); } else update({ savedValues }); }}>×</button></div>
              <div className="mt-1 font-mono text-xs">{value.angle}° · {value.pulse} µs</div>
              <div className="text-[10px] text-muted-foreground">{value.port} · ก้าน {value.armId}</div>
              <button type="button" className="mt-2 w-full squircle-lg border border-line px-2 py-1 text-[10px] font-semibold hover:bg-surface-2" onClick={() => { setSaveCurrent(false); onChange({ ...settings, armId: value.armId, port: value.port, minimum: value.minimum, maximum: value.maximum, pulse: value.pulse }); }}>ใช้ค่านี้ในโค้ด</button>
            </div>)}
          </div>}
        </div>
      </div>

      <div className="grid min-h-0 max-h-[min(76dvh,34rem)] content-start gap-3 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] [scrollbar-width:thin] squircle-3xl border border-line bg-surface p-4">
        <label className="grid gap-1.5 text-sm font-semibold">เลือกก้านเซอร์โว
          <select className={input} value={armId} onChange={event => update({ armId: event.target.value as typeof armId })}>{armModels.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">ช่องต่อบนบอร์ด
          <select className={input} value={port} onChange={event => update({ port: event.target.value as ServoPortName })}>{outputs.map(item => <option key={item.port} value={item.port}>{item.label}</option>)}</select>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1 text-xs font-semibold text-muted-foreground">พัลส์ต่ำสุด (µs)<input className={input} type="number" min={300} max={1500} step={10} value={minimum} onChange={event => { const value = event.target.valueAsNumber; if (Number.isFinite(value) && value >= 300 && value < maximum) update({ minimum: value, pulse: Math.max(value, pulse) }); }} /></label>
          <label className="grid gap-1 text-xs font-semibold text-muted-foreground">พัลส์สูงสุด (µs)<input className={input} type="number" min={1500} max={3000} step={10} value={maximum} onChange={event => { const value = event.target.valueAsNumber; if (Number.isFinite(value) && value > minimum && value <= 3000) update({ maximum: value, pulse: Math.min(value, pulse) }); }} /></label>
        </div>
        <label className="grid gap-1.5 text-sm font-semibold">ตำแหน่งเซอร์โว <span className="flex items-center justify-between font-mono text-xs font-normal text-muted-foreground"><span>{angle}°</span><span>{pulse} µs</span></span>
          <input aria-label="ตำแหน่งเซอร์โวเป็นไมโครวินาที" type="range" min={minimum} max={maximum} step={5} value={pulse} onChange={event => update({ pulse: Number(event.target.value) })} className="w-full accent-blue-600" />
        </label>
        <div className="grid gap-2 squircle-2xl border border-line bg-surface-2 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold">จูนกับฮาร์ดแวร์จริง</span>
            {session
              ? <Button variant="outline" onClick={disconnectLive}>ตัดการเชื่อมต่อ</Button>
              : <Button variant="outline" disabled={!device || connecting} onClick={() => void connectLive()}>{connecting ? 'กำลังติดตั้ง / เชื่อมต่อ…' : 'เชื่อมต่อบอร์ด'}</Button>}
          </div>
          <p role="status" className="text-xs leading-relaxed text-muted-foreground">{liveStatus}</p>
          <p className="text-xs leading-relaxed text-muted-foreground">เมื่อเชื่อมต่อแล้ว slider ส่งตำแหน่งไปยัง PORT ที่เลือกทันที ไม่ต้องกดปุ่มภารกิจหรือรีโมท</p>
          {!session && <p className="text-xs leading-relaxed text-muted-foreground">ถ้าโค้ดบนบอร์ดยังไม่มีส่วนจูนสด Studio จะคอมไพล์โค้ดภารกิจปัจจุบันพร้อมส่วนจูน แล้วอัปโหลดให้พอร์ตที่เลือกโดยอัตโนมัติ</p>}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {[minimum, Math.round((minimum + maximum) / 2), maximum].map((value, index) => <Button key={index} variant="outline" className="min-h-10 px-2 text-xs" onClick={() => update({ pulse: value })}>{['ต่ำสุด', 'กึ่งกลาง', 'สูงสุด'][index]}</Button>)}
        </div>
        <p className="squircle-2xl bg-surface-2 p-3 text-xs leading-relaxed text-muted-foreground">กด “ใส่ค่าจูนในภารกิจ” เพื่อเขียนคำสั่ง `drone.servoRelease(PORTx, pulse)` ลงในโค้ดจริง คำสั่งนี้จะเข้า compile/upload และ export Arduino พร้อมภารกิจ</p>
        <Button className="min-h-12 text-base" onClick={onApply}>ใส่ค่าจูนในภารกิจ</Button>
        <Button className="min-h-11" onClick={downloadCode}><Download aria-hidden /> ดาวน์โหลดตัวอย่าง .ino</Button>
      </div>
    </div>

    <details className="max-h-72 overflow-y-auto overscroll-contain squircle-2xl border border-line bg-surface [scrollbar-width:thin]">
      <summary className="cursor-pointer select-none p-3 text-sm font-semibold">ดูโค้ด C++ สำหรับค่าปัจจุบัน</summary>
      <pre className="max-h-52 overflow-auto border-t border-line bg-[#10131a] p-4 font-mono text-xs leading-5 text-emerald-200">{code}</pre>
    </details>
  </div>;
}
