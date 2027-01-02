'use client';

import {SingleGate} from './SingleGate';
import GateAssembly from '@/field/GateAssembly';
import {defaultGates, pulseAt} from '@/flight/servo-gates';
import { GateTuner } from './GateTuner';
import type { ServoCurve } from '@/flight/servo-gates';
import { StudioSelect, StudioOption } from '@/studio/StudioSelect';
import { useStudioLocale } from './studio-locale';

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
import { streamServoPositions } from './servo-stream';
import { servoExampleCode } from './servo-example';

const input = 'min-h-11 w-full squircle-xl border border-line bg-canvas px-3 text-sm text-foreground';
const armModels = [
  { id: 'A1', label: ['ก้านกากบาท A1', 'A1 cross horn'], path: '/studio/servo/microservoArmA1.STL' },
  { id: 'A2', label: ['ก้านตรง A2', 'A2 straight horn'], path: '/studio/servo/microservoArmA2.STL' },
  { id: 'A3', label: ['ก้านสั้น A3', 'A3 short horn'], path: '/studio/servo/microservoArmA3.STL' },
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
export {defaultServoTuneSettings,readServoTuneSettings,type ServoTuneSettings} from './servo-settings';
import {defaultServoTuneSettings,readServoTuneSettings,type ServoTuneSettings} from './servo-settings';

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

export function ServoTuner({ curves, settings, onChange, onApply, onDownloadExample, device, config = defaultConfig, onUploadFirmware, onSessionChange }: {
  curves: Record<number,ServoCurve>|null;
  settings: ServoTuneSettings;
  onChange: (settings: ServoTuneSettings) => void;
  onApply: (target?:ServoPortName, pulse?:number, angle?:number) => void;
  onDownloadExample: (source: string) => Promise<void>;
  device: Port | null;
  config?: StudioConfig;
  onUploadFirmware: () => Promise<boolean>;
  onSessionChange: (session: ServoTuningSession | null) => void;
}) {
  const t = useStudioLocale();
  const [single,setSingle]=useState(!settings.gates || !!settings.singleGate);
  const [singleAngle,setSingleAngle]=useState(90);
  const [showGates,setShowGates]=useState(true);
  const [pair,setPair]=useState(settings.gates??defaultGates);
  const [opening,setOpening]=useState<[number,number]>([0,0]);
  const [session, setSession] = useState<ServoTuningSession | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [saveCurrent, setSaveCurrent] = useState(false);
  const sessionRef = useRef<ServoTuningSession | null>(null);
  const streamRef = useRef<ReturnType<typeof streamServoPositions> | null>(null);
  const [connectedDevice, setConnectedDevice] = useState<Port | null>(null);
  const [liveStatus, setLiveStatus] = useState(t("ยังไม่ได้เชื่อมต่อกับเซอร์โวจริง", "Servo hardware disconnected."));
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
  const code = servoExampleCode(settings);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  useEffect(() => () => {
    const connected = sessionRef.current;
    sessionRef.current = null;
    streamRef.current?.stop();
    void connected?.close();
    onSessionChange(null);
  }, [onSessionChange]);
  useEffect(() => {
    if (!session) return;
    const stream = streamServoPositions(session,
      position => {
        if (sessionRef.current === session) setLiveStatus(`Nano รับค่าจูนแล้ว · PORT${position.port} · ${position.pulse} µs`);
      },
      error => {
        if (sessionRef.current !== session) return;
        sessionRef.current = null;
        setSession(null); setConnectedDevice(null); onSessionChange(null);
        setLiveStatus(`การจูนสดหยุด: ${error.message} · เชื่อมต่อบอร์ดอีกครั้ง`);
        void session.close();
      });
    streamRef.current = stream;
    return () => { stream.stop(); if (streamRef.current === stream) streamRef.current = null; };
  }, [session, onSessionChange]);
  // Connecting or selecting a port must not move hardware before a deliberate test.
  const changePulse = (value:number) => {
    update({pulse:value});
    const output=servoPortNumber(port);
    if(output!==null) streamRef.current?.setTarget(output,value,true);
  };
  useEffect(() => {
    if (!session || device === connectedDevice) return;
    void session.close().finally(() => {
      sessionRef.current = null;
      setSession(null); setConnectedDevice(null); onSessionChange(null);
      setLiveStatus(t("พอร์ต USB เปลี่ยนแล้ว · ยกเลิกการเชื่อมต่อเซอร์โวจริง", "USB port changed. The servo was disconnected."));
    });
  }, [device, connectedDevice, session, onSessionChange]);
  const connectLive = async () => {
    if (connecting) return;
    if (!device) { setLiveStatus(t("เลือกพอร์ตบอร์ดก่อนเชื่อมต่อ", "Select a board port before connecting.")); return; }
    setConnecting(true);
    setLiveStatus(t("กำลังตรวจโค้ดบนบอร์ดจูนสด…", "Checking live tuning support on the board…"));
    try {
      let connected: ServoTuningSession | null = null;
      try {
        connected = await openServoTuning(device);
      } catch (error) {
        if (!(error instanceof Error) || !error.message.includes(t("ไม่พบส่วนจูนสดในโค้ดบนบอร์ด", "Live tuning was not detected on the board."))) throw error;
        setLiveStatus(t("ไม่พบส่วนจูนสด · กำลังคอมไพล์และอัปโหลดโค้ด Studio สำหรับจูนให้บอร์ด…", "Compiling and uploading the live tuning code…"));
        const uploaded = await onUploadFirmware();
        if (!uploaded) throw new Error(t("อัปโหลดโค้ด Studio ไม่สำเร็จ · ดูข้อความจากคอมไพเลอร์ด้านล่าง", "Upload failed. See the compiler output."));
        let reconnectError: Error | null = null;
        for (let attempt = 1; attempt <= 5; attempt++) {
          setLiveStatus(attempt === 1
            ? t("อัปโหลดเสร็จ · กำลังเชื่อมต่อบอร์ดอัตโนมัติ…", "Upload complete. Reconnecting to the board…")
            : `บอร์ดกำลังเริ่มใหม่ · เชื่อมต่ออัตโนมัติครั้งที่ ${attempt}/5…`);
          try {
            connected = await openServoTuning(device);
            reconnectError = null;
            break;
          } catch (error) {
            reconnectError = error as Error;
            if (attempt < 5) await new Promise(resolve => setTimeout(resolve, 500 + attempt * 400));
          }
        }
        if (reconnectError || !connected) throw new Error(`อัปโหลดแล้ว แต่เชื่อมต่อจูนสดไม่สำเร็จ: ${reconnectError?.message ?? 'บอร์ดยังไม่ตอบกลับ'}`);
      }
      if (!connected) throw new Error(t("เชื่อมต่อจูนสดไม่สำเร็จ · ลองเลือกพอร์ตอีกครั้ง", "Could not connect for live tuning. Try selecting the port again."));
      sessionRef.current = connected;
      setConnectedDevice(device);
      setSession(connected);
      onSessionChange(connected);
      setLiveStatus(t("เชื่อมต่อแล้ว · กดลองเพื่อสั่งช่องปล่อย หรือเลื่อนแถบ SG90 เพื่อจูนก้านเดี่ยว", "Connected. Move the slider to control the servo."));
    } catch (error) { setLiveStatus((error as Error).message); }
    finally { setConnecting(false); }
  };
  const disconnectLive = async () => {
    sessionRef.current = null;
    streamRef.current?.stop();
    await session?.close();
    setConnectedDevice(null);
    setSession(null); onSessionChange(null);
    setLiveStatus(t("ยกเลิกการเชื่อมต่อเซอร์โวจริงแล้ว", "Servo hardware disconnected."));
  };

  return <div className="h-full flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto overscroll-contain p-4 [scrollbar-gutter:stable] [scrollbar-width:thin]">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <h3 className="text-lg font-bold">{t("จูนเซอร์โว","Servo tuning")}</h3>
      <div className="flex gap-1">
        <Button size="sm" variant={single?'default':'outline'} onClick={()=>setSingle(true)}>ก้านเดียว 3D</Button>
        <Button size="sm" variant={!single&&showGates?'default':'outline'} onClick={()=>{setSingle(false);setShowGates(true)}}>{t('ชุดปล่อย 3D','3D ball gates')}</Button>
        <Button size="sm" variant={!single&&!showGates?'default':'outline'} onClick={()=>{setSingle(false);setShowGates(false)}}>SG90 · STL</Button>
      </div>
    </div>

    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(16rem,0.8fr)]">
      {single?<SingleGate port={port} angle={singleAngle} curves={curves} live={!!session} change={(p,a)=>{setSingleAngle(a);if(p!==port)update({port:p,singleGate:settings.singleGate?p:undefined})}} test={value=>streamRef.current?.setTarget(servoPortNumber(port)!,value,true)}/>:showGates?<div className="h-[29rem] min-w-0 xl:h-[34rem]"><GateAssembly pair={pair} open={opening} onPreview={setOpening}/></div>:
      <div className="relative h-[22rem] overflow-hidden squircle-2xl border border-line bg-surface-2 xl:h-[34rem]" aria-label={t("โมเดล SG90 และก้านเซอร์โวสามมิติ", "3D model of the SG90 servo and horn")}>
        <Canvas frameloop="demand" camera={{ position: [0.09, 0.06, 0.12], fov: 36, near: 0.001, far: 2 }} dpr={[1, 1.5]} fallback={<div className="grid h-full min-h-[18rem] place-items-center p-4 text-center text-sm text-muted-foreground">{t("อุปกรณ์นี้ไม่รองรับการแสดงผล WebGL", "WebGL is unavailable on this device.")}</div>}>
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
          {saveCurrent && <span className="pointer-events-none w-fit rounded-lg bg-canvas/90 px-2 py-1 text-[10px] text-muted-foreground shadow">{t("เลื่อนก้านเพื่อปรับการ์ดนี้ · เอาติ๊กออกเพื่อเก็บค่า", "Move the slider to adjust this card. Clear the checkbox to keep the value.")}</span>}
          {settings.savedValues.length > 0 && <div className="pointer-events-auto flex gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">
            {settings.savedValues.map((value, index) => <div key={`${index}-${value.port}-${value.pulse}`} className="min-w-36 shrink-0 squircle-xl border border-line bg-canvas/95 p-2.5 shadow-lg backdrop-blur">
              <div className="flex items-center justify-between gap-1"><span className="text-[11px] font-bold">{t("ครั้งที่", "Preset")} {index + 1}</span><button type="button" aria-label={t(`ลบค่าครั้งที่ ${index + 1}`, `Delete preset ${index + 1}`)} className="text-muted-foreground hover:text-foreground" onClick={() => { const savedValues = settings.savedValues.filter((_, itemIndex) => itemIndex !== index); if (saveCurrent && index === settings.savedValues.length - 1) { setSaveCurrent(false); onChange({ ...settings, savedValues }); } else update({ savedValues }); }}>×</button></div>
              <div className="mt-1 font-mono text-xs">{value.angle}° · {value.pulse} µs</div>
              <div className="text-[10px] text-muted-foreground">{value.port} {t("· ก้าน", "· Horn")} {value.armId}</div>
              <button type="button" className="mt-2 w-full squircle-lg border border-line px-2 py-1 text-[10px] font-semibold hover:bg-surface-2" onClick={() => { setSaveCurrent(false); onChange({ ...settings, armId: value.armId, port: value.port, minimum: value.minimum, maximum: value.maximum, pulse: value.pulse }); }}>{t("ใช้ค่านี้ในโค้ด", "Use this value in code")}</button>
            </div>)}
          </div>}
        </div>
      </div>}

      <div className="grid min-h-0 max-h-[min(76dvh,34rem)] content-start gap-3 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] [scrollbar-width:thin] squircle-3xl border border-line bg-surface p-4">
        <div className="grid gap-2 squircle-2xl border border-line bg-surface-2 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold">{t("จูนกับฮาร์ดแวร์จริง", "Tune the connected servo")}</span>
            {session
              ? <Button variant="outline" onClick={disconnectLive}>{t("ตัดการเชื่อมต่อ", "Disconnect")}</Button>
              : <Button variant="outline" disabled={!device || connecting} onClick={() => void connectLive()}>{connecting ? t("กำลังติดตั้ง / เชื่อมต่อ…", "Installing or connecting…") : showGates ? t('เชื่อมต่อ Nano','Connect Nano') : `เชื่อมต่อ ${port}`}</Button>}
          </div>
          <p role="status" className="text-xs leading-relaxed text-muted-foreground">{liveStatus}</p>
          <p className="text-xs leading-relaxed text-muted-foreground">{t("ชุดปล่อยคู่ส่งค่าจริงเฉพาะเมื่อกดลอง ส่วนแถบเลื่อน SG90 ส่งค่าทันที", "Use Test for paired gates. The SG90 slider sends live pulses.")}</p>
          {!session && <p className="text-xs leading-relaxed text-muted-foreground">{t("ถ้าโค้ดบนบอร์ดยังไม่มีส่วนจูนสด Studio จะคอมไพล์โค้ดภารกิจปัจจุบันพร้อมส่วนจูน แล้วอัปโหลดให้พอร์ตที่เลือกโดยอัตโนมัติ", "If live tuning is missing, Studio compiles and uploads the current sketch with live tuning enabled.")}</p>}
        </div>
        {single?<div className="grid gap-3 text-sm"><h3 className="font-bold">แผ่นหมุนร่วมสองปล่อง</h3>
        <p>เลือกมุมแล้วดูใต้ปล่อง สีส้มคือปิด สีเขียวคือเปิด แผ่นหมุนในแนวราบ ใช้เซอร์โวเพียงตัวเดียว</p>
        <p>90° ปิดทั้งคู่ · 55° และ 125° สลับปล่อง · 0° หรือ 180° เปิดทั้งคู่</p>
        <p className="text-xs text-muted-foreground">ใช้มุมตัวอย่างตรวจทิศทางก่อน จูนตามระยะก้านจริงของแต่ละเครื่อง</p>
        <label className="flex items-center gap-2"><input type="checkbox" checked={settings.singleGate===port} onChange={e=>onChange({...settings,singleGate:e.target.checked?port:undefined})}/>ใช้ก้านเดียว {port} ในสนามสองสีและโค้ด KEY 1</label>
        <p className="text-xs">เปิดโค้ด KEY 1 ใหม่หลังเปลี่ยนชุดปล่อย</p>
        <Button disabled={!curves} onClick={()=>{if(curves){const value=pulseAt(singleAngle,curves[servoPortNumber(port)!]);onApply(port,value,singleAngle)}}}>ใส่ค่าก้านเดียวในภารกิจ</Button></div>:showGates?<GateTuner draft={pair} setDraft={setPair} preview={(side,value)=>setOpening(prev=>side==='left'?[value,prev[1]]:[prev[0],value])} curves={curves} saved={settings.gates} live={!!session} save={gates=>onChange({...settings,gates,singleGate:undefined})}
          test={(output,value)=>{setLiveStatus(`กำลังส่ง PORT${output} · ${value} µs`);streamRef.current?.setTarget(output,value,true);}} />:<>
        <label className="grid gap-1.5 text-sm font-semibold">{t("เลือกก้านเซอร์โว", "Servo horn")}<StudioSelect className={input} value={armId} onChange={event => update({ armId: event.target.value as typeof armId })}>{armModels.map(item => <StudioOption key={item.id} value={item.id}>{t(item.label[0], item.label[1])}</StudioOption>)}</StudioSelect>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">{t("ช่องต่อบนบอร์ด", "Board port")}<StudioSelect className={input} value={port} onChange={event => update({ port: event.target.value as ServoPortName })}>{outputs.map(item => <StudioOption key={item.port} value={item.port}>{item.label}</StudioOption>)}</StudioSelect>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1 text-xs font-semibold text-muted-foreground">{t("พัลส์ต่ำสุด (µs)", "Minimum pulse (µs)")}<input className={input} type="number" min={300} max={1500} step={10} value={minimum} onChange={event => { const value = event.target.valueAsNumber; if (Number.isFinite(value) && value >= 300 && value < maximum) update({ minimum: value, pulse: Math.max(value, pulse) }); }} /></label>
          <label className="grid gap-1 text-xs font-semibold text-muted-foreground">{t("พัลส์สูงสุด (µs)", "Maximum pulse (µs)")}<input className={input} type="number" min={1500} max={3000} step={10} value={maximum} onChange={event => { const value = event.target.valueAsNumber; if (Number.isFinite(value) && value > minimum && value <= 3000) update({ maximum: value, pulse: Math.min(value, pulse) }); }} /></label>
        </div>
        <label className="grid gap-1.5 text-sm font-semibold">{session ? `สั่งเซอร์โวจริง · ${port}` : t("ตำแหน่งภาพจำลอง · ยังไม่ส่งไป Nano", "Preview position")} <span className="flex items-center justify-between font-mono text-xs font-normal text-muted-foreground"><span>{angle}°</span><span>{pulse} µs</span></span>
          <input aria-label={t("ตำแหน่งเซอร์โวเป็นไมโครวินาที", "Servo position in microseconds")} type="range" min={minimum} max={maximum} step={5} value={pulse} onChange={event => changePulse(Number(event.target.value))} className="w-full accent-blue-600" />
        </label>
        <div className="grid grid-cols-3 gap-2">
          {[minimum, Math.round((minimum + maximum) / 2), maximum].map((value, index) => <Button key={index} variant="outline" className="min-h-10 px-2 text-xs" onClick={() => changePulse(value)}>{[t("ต่ำสุด", "Minimum"), t("กึ่งกลาง", "Center"), t("สูงสุด", "Maximum")][index]}</Button>)}
        </div>
        <p className="squircle-2xl bg-surface-2 p-3 text-xs leading-relaxed text-muted-foreground">กด “ใส่ค่าจูนในภารกิจ” เพื่อเขียนคำสั่ง `drone.servoRelease(PORTx, pulse)` ลงในโค้ดจริง คำสั่งนี้จะเข้า compile/upload และ export Arduino พร้อมภารกิจ</p>
        <Button className="min-h-12 text-base" onClick={()=>onApply()}>{t("ใส่ค่าจูนในภารกิจ", "Insert position in sketch")}</Button>
        <Button className="min-h-11" onClick={() => void onDownloadExample(code)}><Download aria-hidden />{t("ดาวน์โหลดโปรเจกต์ตัวอย่าง Arduino (ZIP)", "Download Arduino example project (ZIP)")}</Button></>}
      </div>
    </div>

    {!single&&!showGates&&<details className="max-h-72 overflow-y-auto overscroll-contain squircle-2xl border border-line bg-surface [scrollbar-width:thin]">
      <summary className="cursor-pointer select-none p-3 text-sm font-semibold">{t("ดูโค้ด C++ สำหรับค่าปัจจุบัน", "View C++ for this position")}</summary>
      <pre className="max-h-52 overflow-auto border-t border-line bg-[#10131a] p-4 font-mono text-xs leading-5 text-emerald-200">{code}</pre>
    </details>}
  </div>;
}
