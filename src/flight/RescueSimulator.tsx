'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRef, useState } from 'react';
import { RescueMotorSound } from './RescueMotorSound';
import { EMPTY_PHONE_READOUT, RemotePanel } from './RemotePanel';
import { PhoneRemoteHost } from './PhoneRemoteHost';
import { useTouchControls } from '@/hooks/use-touch-controls';
import type { CapturePhoneFrame } from './phone-remote';
import type { RescueScenario } from '@/rescue/content';
import { applyStick, disconnectRemote, LAND_HEIGHT, prepareFlight } from '@/rescue/flight';
import { keyActions } from '@/rescue/keys';
import { approach, currentObjective, expectedKey, objectiveIndex, pressMissionKey } from '@/rescue/mission-engine';
import { CAMERA_PITCHES, objectiveHint } from '@/rescue/objectives';
import { failureReasons, missionResult } from '@/rescue/result';
import { Button } from '@/components/ui/button';
import type { ManualStick } from './environment';

const Scene = dynamic(()=>import('./RescueFlightScene'),{ssr:false});
const noop=()=>{};
export function RescueSimulator({ scenarios }: { scenarios: RescueScenario[] }) {
  const touchControls = useTouchControls();
  const [flight] = useState(() => ({ current: prepareFlight(scenarios[0]) }));
  const [usbConnected, setUsbConnected] = useState(false);
  const [phoneConnected, setPhoneConnected] = useState(false);
  const phoneLinked = useRef(false);
  const phoneReadout = useRef(EMPTY_PHONE_READOUT);
  const capturePhone = useRef<CapturePhoneFrame | null>(null);
  const connected = usbConnected || phoneConnected;
  const [message,setMessage]=useState('');
  const [,refresh]=useState(0);
  const f=flight.current;
  const { map, mission, objectives } = f.scenario;
  const maps = [...new Map(scenarios.map(scenario => [scenario.map.id, scenario.map])).values()];
  const mapMissions = scenarios.filter(scenario => scenario.map.id === map.id);
  const station = currentObjective(f);
  const stage = objectiveIndex(f);
  const { distance, turn, steady, requiresSteady, altitude } = approach(f);
  const [minAltitude, maxAltitude] = station.altitude;
  const done = f.mission.status === 'success';
  const failure = f.mission.status === 'fail' ? failureReasons[f.mission.reason] : '';
  const failed = Boolean(failure);
  const result = done || failed ? missionResult(f) : null;
  const cameraTask = station.kind === 'find_target' || station.kind === 'inspect_photo';
  const conditionLabel = { clear: 'ทัศนวิสัยปกติ', mist: 'หมอกจำกัดระยะมอง', morning: 'แสงเช้าชายฝั่ง', 'industrial-alert': 'สัญญาณเตือนในนิคม' }[mission.conditions];
  function selectScenario(scenario: RescueScenario) {
    Object.assign(f, prepareFlight(scenario));
    setMessage('');
    setFeedback({ text: '', until: 0 });
    refresh(n => n + 1);
  }
  const key = expectedKey(f);
  const [feedback,setFeedback]=useState({text:'',until:0});
  function missionButton(button:number){
    if(!connected || !f.controlsReleased)return;
    if (button === 1 && cameraTask) {
      const index = CAMERA_PITCHES.findIndex(angle => angle === f.gimbalPitch);
      f.gimbalPitch = CAMERA_PITCHES[(index + 1) % CAMERA_PITCHES.length];
      f.surveyCamera = true;
      refresh(n => n + 1);
      return;
    }
    const text=pressMissionKey(f,button);
    if(text)setFeedback({text,until:performance.now()+1800});
  }
  const guide = distance > station.radius
    ? (Math.abs(turn)<12 ? 'ดันก้านขวาไปข้างหน้า' : 'โยกก้านซ้ายไปทาง'+(turn>0?'ขวา':'ซ้าย')+' เพื่อหันเข้าหาจุดหมาย')
    : station.kind==='return_and_land' ? 'ดึงก้านซ้ายลงสุดค้างไว้เพื่อจอดที่ฐาน'
    : altitude>maxAltitude ? `ลดความสูงลงมาอยู่ที่ ${minAltitude}–${maxAltitude} ม.`
    : altitude<minAltitude ? `ไต่ขึ้นให้อยู่ที่ ${minAltitude}–${maxAltitude} ม.`
    : requiresSteady && !steady ? 'ปล่อยก้านกลับกลางให้โดรนหยุดนิ่ง'
    : objectiveHint(f, station) ?? (key ? `กด K${key} · ${keyActions[key]}` : '');
  function sample(stick: ManualStick) {
    const result = applyStick(f, stick, performance.now());
    if (result === 'launch') {
      setMessage('');
      setFeedback({ text: '', until: 0 });
    } else if (result === 'over_water') {
      setMessage('ยังอยู่เหนือน้ำ บินกลับเข้าฝั่งเพื่อลงจอด');
    } else if (result === 'blocked_landing') {
      setMessage('มีสิ่งกีดขวางด้านล่าง ให้หาพื้นที่โล่งเพื่อลงจอด');
    }
  }
  function lost() {
    if (disconnectRemote(f)) setMessage('สัญญาณขาด กำลังลงจอด');
  }
  const connectionHint = touchControls === false ? 'เชื่อมมือถือหรือเสียบรีโมทเพื่อเริ่มบิน' : 'เชื่อมรีโมทมือถือเพื่อเริ่มบิน';
  const status=f.phase==='ground'?(connected?'ดึงก้านซ้าย ↘ และก้านขวา ↙ ค้างพร้อมกัน':connectionHint):f.phase==='launch'?'กำลังขึ้นบิน ปล่อยก้านทั้งสองกลับตรงกลาง':f.phase==='landing'?'กำลังลงจอด':!f.controlsReleased?'ปล่อยก้านกลับตรงกลางก่อนบังคับ':f.landingSince?'ดึงก้านซ้ายลงสุดค้างไว้เพื่อจอด':f.contact>0?'แนวบินติดสิ่งกีดขวาง ถอยออกแล้วบินอ้อม หรือไต่เหนือยอด':f.terrain.wet(f.x,f.z)&&altitude<=LAND_HEIGHT?'เหนือน้ำ ลงจอดบนฝั่งเท่านั้น':guide;
  const flightHint = f.phase === 'flight' && feedback.until > performance.now() ? feedback.text : status;
  return <main className="mx-auto grid max-w-[1600px] gap-4 p-4 text-foreground">
    <header className="flex items-center justify-between"><h1 className="text-xl font-bold">ฝึกบินกู้ภัย</h1><Link href="/simulator/remote" className="text-sm underline">หน้ารีโมทเดิม</Link></header>
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <section className="relative h-[64svh] min-h-96 overflow-hidden squircle-3xl border border-line lg:h-[82svh]" aria-label="สนามบินกู้ภัย">
        <Scene flight={flight} capturePhone={capturePhone} report={()=>refresh(n=>n+1)}/>
        <RescueMotorSound flight={flight}/>
        {f.surveyCamera && <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 grid size-7 -translate-x-1/2 -translate-y-1/2 place-items-center squircle-xl border border-line bg-surface/20 text-xs text-foreground">+</div>}
        <div className="pointer-events-none absolute left-3 right-32 top-3 w-fit grid gap-1 squircle-xl bg-surface/95 px-3 py-2 text-sm">
          <b>{done?'จบภารกิจ · กลับถึงฐานแล้ว':failed?'ภารกิจไม่สำเร็จ':station.label}</b>
          <span>{!done && !failed && (distance<=station.radius?'ถึงจุดหมาย':Math.abs(turn)<12?'↑ ตรงไป':turn>0?'↱ เลี้ยวขวา':'↰ เลี้ยวซ้าย')} · {distance.toFixed(0)} ม. · สูง {altitude.toFixed(1)} ม.</span>
          <span className="text-xs tabular-nums">แบต {f.batteryPct.toFixed(0)}% · {(Math.hypot(f.vx, f.vz) * 5).toFixed(1)} ม./วิ · {((f.yaw % 360 + 360) % 360).toFixed(0)}°</span>
        </div>
        <p className="absolute inset-x-3 bottom-3 squircle-xl bg-surface/95 px-3 py-2 text-sm">{flightHint}</p>
      </section>
      <aside className="grid min-w-0 content-start gap-3">
        <section className="grid gap-2 squircle-2xl border border-line bg-surface p-4">
          <label className="grid gap-1 text-sm font-semibold">แผนที่
            <select className="min-h-10 min-w-0 squircle-xl border border-line bg-surface px-2" value={map.id}
              disabled={f.phase !== 'ground'} onChange={event => {
                const scenario = scenarios.find(entry => entry.map.id === event.target.value);
                if (scenario) selectScenario(scenario);
              }}>
              {maps.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">ภารกิจ ({mapMissions.length} งาน)
            <select className="min-h-10 squircle-xl border border-line bg-surface px-2" value={mission.id} disabled={f.phase !== 'ground'} onChange={event => {
              const scenario = scenarios.find(entry => entry.mission.id === event.target.value);
              if (scenario) selectScenario(scenario);
            }}>{mapMissions.map(({ mission }) => <option key={mission.id} value={mission.id}>{mission.title}</option>)}</select>
          </label>
          <p className="text-sm text-muted-foreground">{map.flightHint} · {conditionLabel}</p>
          {cameraTask && !done && !failed && <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" type="button" aria-pressed={f.surveyCamera} onClick={() => {
              f.surveyCamera = !f.surveyCamera;
              refresh(n => n + 1);
            }}>{f.surveyCamera ? 'กลับมุมกล้องตาม' : 'เปิดกล้องสำรวจ'}</Button>
            <label className="flex items-center gap-2 text-xs">มุมกล้อง
              <select className="min-h-8 squircle-xl border border-line bg-surface px-2" value={f.gimbalPitch}
                onChange={event => { f.gimbalPitch = Number(event.target.value); refresh(n => n + 1); }}>
                {CAMERA_PITCHES.map(angle => <option value={angle} key={angle}>{angle}°</option>)}
              </select>
            </label>
            <p className="w-full text-xs text-muted-foreground">กด K1 บนรีโมทเพื่อสลับมุมกล้อง</p>
          </div>}
          {f.mission.status === 'briefing' && <div className="grid gap-1 border-y border-line py-2 text-sm">
            <h2 className="font-semibold">ก่อนขึ้นบิน</h2>
            <p>{mission.briefing}</p>
            <p className="text-muted-foreground">เกณฑ์จบภารกิจคือทำครบทุกจุดแล้วกลับลงจอดที่ฐาน</p>
            {mission.constraints && <p className="text-muted-foreground">เวลาจำกัด {mission.constraints.timeLimit} วิ · แบตเตอรี่ต้องเหลืออย่างน้อย {mission.constraints.minBatteryPct}%</p>}
            {map.noFlyZones.length > 0 && <p className="text-muted-foreground">หลบเขตห้ามบินที่ทำเครื่องหมายสีส้มในฉาก</p>}
            {mission.failConditions?.includes('signal_lost') && <p className="text-muted-foreground">ภารกิจสิ้นสุดหากชน เข้าเขตห้ามบิน หรือสัญญาณรีโมทขาด</p>}
          </div>}
          <h2 className="font-bold">เส้นทางกู้ภัย · {stage}/{objectives.length}</h2>
          <ol className="grid gap-2 text-sm">{objectives.map((s, i) => <li key={i} className={i === stage ? 'font-bold' : 'text-muted-foreground'}>{i < stage ? '✓ ' : ''}{s.label}{s.key && <small> · {s.kind === 'collect_sample' ? 'K8 → K9' : s.kind === 'mark_hazard' ? 'K6 / K7 / K8' : `K${s.key}`}</small>}</li>)}</ol>
          <p className="text-sm">{failed ? 'ภารกิจไม่สำเร็จ · ' + failure : f.carrying ? 'มีสัมภาระอยู่ใต้โดรน' : done ? 'เสร็จครบทุกจุดแล้ว' : station.label}</p>
          <p className="text-xs text-muted-foreground">{!failed && station.kind !== 'return_and_land' && `เข้าในวง ${station.radius} ม. ที่ความสูง ${minAltitude}–${maxAltitude} ม. ${station.kind === 'mark_hazard' ? 'ระบุสิ่งกีดขวางด้วย K6/K7/K8' : key ? 'กด K' + key + ' ' + keyActions[key] : ''} · `}หากต้องการจอดระหว่างทาง ให้ลดความสูงลงถึง {LAND_HEIGHT} ม. แล้วดึงก้านซ้ายลงสุดค้างไว้</p>
          {f.report && <p className="text-sm">{f.report}</p>}
          {f.readings.length > 0 && <details><summary className="cursor-pointer text-sm">ค่าที่อ่าน ({f.readings.length})</summary>
            <ul className="grid gap-1 text-xs">{f.readings.map((reading, i) => <li key={i}>{reading.label} · {reading.value.toFixed(2)} {reading.unit}</li>)}</ul>
          </details>}
          {result && f.phase === 'ground' && <section className="grid gap-2 border-t border-line pt-3 text-sm" aria-label="ผลการบิน">
            <h2 className="font-bold">{done ? 'ผลการบิน' : failure}</h2>
            {done && <p>{result.score}/100 · {'★'.repeat(result.stars)}{'☆'.repeat(3 - result.stars)}</p>}
            <p>เวลา {result.seconds} วิ · แบตเตอรี่ {result.battery}% · ความแม่นยำ {result.accuracy}%</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => selectScenario(f.scenario)}>ลองใหม่</Button>
              {done && <Button type="button" size="sm" onClick={() => selectScenario(scenarios[(scenarios.indexOf(f.scenario) + 1) % scenarios.length])}>ภารกิจถัดไป</Button>}
            </div>
          </section>}
          {f.photos.length>0 && <details><summary className="cursor-pointer text-sm">ภาพสำรวจ ({f.photos.length})</summary>
            {f.photos.map(photo=><figure key={photo.label} className="mt-2"><img src={photo.image} alt={photo.label} className="w-full squircle-xl"/><figcaption className="text-xs">{photo.label}</figcaption></figure>)}
          </details>}
          <p className="text-sm" role="status">{message}</p>
        </section>
        <PhoneRemoteHost capture={capturePhone}
          display={{ mode: 'rescue', hint: flightHint }}
          locked={f.phase !== 'ground'}
          onConnection={value => {
            phoneLinked.current = value;
            phoneReadout.current = EMPTY_PHONE_READOUT;
            setPhoneConnected(value);
            if (!value) lost();
          }}
          onStick={stick => {
            phoneReadout.current = { ...phoneReadout.current, axes: stick };
            sample(stick);
          }}
          onKey={key => {
            phoneReadout.current = { ...phoneReadout.current, lastKey: key };
            missionButton(key);
          }}
        />
        {(touchControls === false || phoneConnected) && <RemotePanel phoneReadout={phoneConnected ? phoneReadout : undefined} active={!phoneConnected} locked={f.phase !== 'ground'} calibration="idle" calibrated rescueMode autoConnect={touchControls === false}
          onStick={stick => { if (!phoneLinked.current) sample(stick); }}
          onKey={key => { if (!phoneLinked.current) missionButton(key); }}
          onLost={() => { if (!phoneLinked.current) lost(); }}
          onConnectionChange={setUsbConnected} onCalibrationComplete={noop}
        />}
        <details className="squircle-xl border border-line bg-surface px-3 py-2 text-xs text-muted-foreground">
          <summary className="cursor-pointer font-medium text-foreground">เครดิตฉาก</summary>
          {map.riverside || map.region ? <p className="mt-2">
            วัสดุพื้นและภาพท้องฟ้า CC0 จาก Poly Haven · <a className="underline" href="https://polyhaven.com/a/grass_path_2">Grass Path 2</a>,{' '}
            <a className="underline" href="https://polyhaven.com/a/forest_floor">Forest Floor</a>,{' '}
            <a className="underline" href="https://polyhaven.com/a/coast_sand_01">Coast Sand 01</a> และ{' '}
            <a className="underline" href="https://polyhaven.com/a/kloofendal_48d_partly_cloudy">Kloofendal 48d Partly Cloudy</a> · โมเดลภารกิจกู้ภัยสร้างสำหรับโปรเจกต์นี้
          </p> : <p className="mt-2">
            พื้นผิวจาก Poly Haven · <a className="underline" href="https://polyhaven.com/a/grass_path_2">Grass Path 2</a> และ{' '}
            <a className="underline" href="https://polyhaven.com/a/gravel_floor">Gravel Floor</a> ·{' '}
            <a className="underline" href="https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer">ภาพถ่ายทางอากาศ USGS The National Map</a>
          </p>}
        </details>
      </aside>
    </div>
  </main>;
}
