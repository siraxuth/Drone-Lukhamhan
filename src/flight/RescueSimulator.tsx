'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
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
import { flightFailure, missionResult } from '@/rescue/result';
import { Button } from '@/components/ui/button';
import type { ManualStick } from './environment';

import { useRescueCareer } from './use-rescue-career';
import { RescueBenchSkeleton } from './RescueBenchLayout';
import { Skeleton } from '@/components/ui/skeleton';
import { RescueWorkshop } from './RescueWorkshop';
import { RescuePhoto } from './RescuePhoto';
import { firmwareComplete } from '@/rescue/career';
import { proximity } from './rescue-landscape';
import { NEUTRAL_STICK } from './radio-physics';

const Scene = dynamic(()=>import('./RescueFlightScene'),{ssr:false,loading:()=> <Skeleton className="size-full motion-reduce:animate-none"/>});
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
  const {state:career,record,ready,notice}=useRescueCareer();
  const inWorkshop=career.step<firmwareComplete;
  const [menu,setMenu]=useState<'main'|'missions'|'confirm'|null>(null);
  const [cursor,setCursor]=useState(0);
  const menuChoice=useRef<HTMLElement|null>(null);
  useEffect(()=>{menuChoice.current?.scrollIntoView({block:'nearest'});},[cursor,menu]);
  const [candidate,setCandidate]=useState<RescueScenario|null>(null);
  const stickLatch=useRef(false);
  const centerRequired=useRef(false);
  const workshopAxes=useRef<ManualStick>(NEUTRAL_STICK);
  const field=useRef<HTMLElement>(null);
  const [expanded,setExpanded]=useState(false);
  const [nativeFull,setNativeFull]=useState(false);
  useEffect(()=>{
    const change=()=>setNativeFull(document.fullscreenElement===field.current);
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')setExpanded(false);};
    document.addEventListener('fullscreenchange',change); window.addEventListener('keydown',escape);
    return ()=>{document.removeEventListener('fullscreenchange',change);window.removeEventListener('keydown',escape);};
  },[]);
  async function fullscreen() {
    if (document.fullscreenElement) {await document.exitFullscreen();return;}
    if(expanded){setExpanded(false);return;}
    try {await field.current!.requestFullscreen();} catch {setExpanded(true);}
  }
  function resume() {
    f.paused=false; f.stick=NEUTRAL_STICK; f.armSince=null; f.landingSince=null;
    centerRequired.current=true;
    setMenu(null); setCursor(0); f.previewImage=''; f.previewResult='';
    refresh(n=>n+1);
  }
  function openMenu(page:'main'|'missions'|'confirm') {
    f.paused=true; f.stick=NEUTRAL_STICK; setMenu(page);setCursor(0);
  }
  function report() {
    refresh(n => n + 1);
  }
  const { map, mission, objectives } = f.scenario;
  const maps = [...new Map(scenarios.map(scenario => [scenario.map.id, scenario.map])).values()];
  const mapMissions = scenarios.filter(scenario => scenario.map.id === map.id);
  const station = currentObjective(f);
  const stage = objectiveIndex(f);
  const { distance, turn, steady, requiresSteady, altitude } = approach(f);
  const [minAltitude, maxAltitude] = station.altitude;
  const done = f.mission.status === 'success';
  const failure = flightFailure(f);
  const failed = Boolean(failure);
  const result = done || failed ? missionResult(f) : null;
  const cameraTask = station.kind === 'find_target' || station.kind === 'inspect_photo';
  const conditionLabel = { clear: 'ทัศนวิสัยปกติ', mist: 'หมอกจำกัดระยะมอง', morning: 'แสงเช้าชายฝั่ง', 'industrial-alert': 'สัญญาณเตือนในนิคม' }[mission.conditions];
  function selectScenario(scenario: RescueScenario) {
    report(); resume(); Object.assign(f, prepareFlight(scenario));
    setMessage('');
    setFeedback({ text: '', until: 0 });
    refresh(n => n + 1);
  }
  const key = expectedKey(f);
  const [feedback,setFeedback]=useState({text:'',until:0});
  function perform(button:number){
    const snapshot=key===4 && button===4 && f.phase==='flight' && f.mission.status==='active';
    const text=pressMissionKey(f,button);
    if(snapshot){
      f.pendingPhoto=station.label; f.paused=true;
      f.previewAccepted=objectiveIndex(f)>stage;
      f.previewResult=f.previewAccepted ? (currentObjective(f).kind==='return_and_land' ?
        (mission.id==='river-missing-boat'?'ยืนยันตำแหน่งเรือแล้ว กลับฐานได้':'บันทึกภาพแล้ว กลับฐานได้') : 'บันทึกภาพแล้ว · '+currentObjective(f).label) : text;
    }
    if(text)setFeedback({text,until:performance.now()+2400});
    refresh(n=>n+1);
  }
  const options:{label:string;choose:()=>void}[]=menu==='missions'?scenarios.map(scenario=>({
    label:(scenario.mission.type==='multi-stage'?'หลายงาน · ':'')+scenario.mission.title,choose:()=>{if(f.mission.status==='active'){setCandidate(scenario);openMenu('confirm');}else selectScenario(scenario);}
  })):menu==='confirm'?[
    {label:'บินภารกิจเดิมต่อ',choose:resume},
    {label:'ออกจากเที่ยวบินและเปลี่ยนภารกิจ',choose:()=>{if(candidate)selectScenario(candidate);}},
  ]:[
    {label:'เลือกภารกิจ',choose:()=>openMenu('missions')},
    {label:'ก้มกล้อง · '+f.gimbalPitch+'°',choose:()=>{f.gimbalPitch=CAMERA_PITCHES[(CAMERA_PITCHES.findIndex(a=>a===f.gimbalPitch)+1)%CAMERA_PITCHES.length];f.surveyCamera=true;resume();}},
    ...(key===10?[{label:keyActions[10],choose:()=>{resume();perform(10);}}]:[]),
    {label:'เต็มจอ',choose:()=>{resume();void fullscreen();}},
    {label:'กลับสนาม',choose:resume},
  ];
  function missionButton(button:number){
    if(!ready || inWorkshop)return;
    if(f.previewImage || f.pendingPhoto){if (button===8 && f.previewImage)resume();return;}
    if(menu){
      if(button===8 || button===1)resume();
      else if(button===4)options[cursor]?.choose();
      return;
    }
    if(button===1){openMenu('main');return;}
    if(button===10){f.surveyCamera=!f.surveyCamera;refresh(n=>n+1);return;}
    if(!connected || centerRequired.current || (!f.controlsReleased && f.phase!=='ground'))return;
    perform(button);
  }
  const guide = distance > station.radius
    ? (Math.abs(turn)<12 ? 'ดันก้านขวาไปข้างหน้า' : 'โยกก้านซ้ายไปทาง'+(turn>0?'ขวา':'ซ้าย')+' เพื่อหันเข้าหาจุดหมาย')
    : station.kind==='drop_off' && station.delivery==='land' ? objectiveHint(f,station)
    : station.kind==='return_and_land' ? 'ดึงก้านซ้ายลงสุดค้างไว้เพื่อจอดที่ฐาน'
    : altitude>maxAltitude ? `ลดความสูงลงมาอยู่ที่ ${minAltitude}–${maxAltitude} ม.`
    : altitude<minAltitude ? `ไต่ขึ้นให้อยู่ที่ ${minAltitude}–${maxAltitude} ม.`
    : requiresSteady && !steady ? 'ปล่อยก้านกลับกลางให้โดรนหยุดนิ่ง'
    : key===10?'K1 → ส่งพิกัดให้ทีม':objectiveHint(f, station) ?? (key ? `กด K${key} · ${keyActions[key]}` : '');
  function sample(stick: ManualStick) {
    const centered=Object.values(stick).every(v=>Math.abs(v)<.28);
    if(!ready)return;
    if(inWorkshop){
      workshopAxes.current=stick;
      return;
    }
    if(menu){
      const axis=Math.abs(stick.forward)>Math.abs(stick.up)?stick.forward:stick.up;
      if(Math.abs(axis)<.3)stickLatch.current=false;
      if(Math.abs(axis)>.6 && !stickLatch.current){stickLatch.current=true;setCursor(n=>(n+(axis>0?-1:1)+options.length)%options.length);}
      return;
    }
    if(f.paused)return;
    if(centerRequired.current){if(centered)centerRequired.current=false;return;}
    if(f.phase==='ground'){
      if(f.mission.status==='success' || f.mission.status==='fail')return;
    }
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
    if (disconnectRemote(f)) {resume(); f.pendingPhoto='';setMessage('สัญญาณขาด กำลังลงจอด');}
  }
  const connectionHint = touchControls === false ? 'เชื่อมมือถือหรือเสียบรีโมทเพื่อเริ่มบิน' : 'เชื่อมรีโมทมือถือเพื่อเริ่มบิน';
  const status=f.phase==='ground'?(station.kind==='drop_off' && station.delivery==='land'?'มอเตอร์หยุดแล้ว · กด K3 ส่งของ':connected?'ดึงก้านซ้าย ↘ และก้านขวา ↙ ค้างพร้อมกัน':connectionHint):f.phase==='launch'?'กำลังขึ้นบิน ปล่อยก้านทั้งสองกลับตรงกลาง':f.phase==='landing'?'กำลังลงจอด':!f.controlsReleased?'ปล่อยก้านกลับตรงกลางก่อนบังคับ':f.landingSince?'ดึงก้านซ้ายลงสุดค้างไว้เพื่อจอด':f.contact>0?f.contactReason:f.terrain.wet(f.x,f.z)&&altitude<=LAND_HEIGHT?'เหนือน้ำ ลงจอดบนฝั่งเท่านั้น':guide;
  const warning=f.phase==='flight'?proximity(f.terrain,f.x,f.z,f.h,f.yaw,f.vx,f.vz):undefined;
  const forcedLanding = f.phase === 'landing' && f.mission.status === 'fail' && f.mission.reason !== 'crash';
  const failureHint = forcedLanding ? failure + ' · ระบบกำลังลดระดับลงจอด' : failure;
  const flightHint = f.previewResult ? 'K8 ปิดภาพ · ' + f.previewResult
    : menu ? 'จอยเลื่อน · K4 เลือก · K8 กลับ · ' + options[cursor]?.label
    : inWorkshop ? 'เตรียมเครื่องในโรงประกอบ'
    : failed ? failureHint
    : f.phase === 'flight' && feedback.until > performance.now() ? feedback.text : status;
  return <main className="mx-auto grid w-full max-w-[1600px] grid-cols-[minmax(0,1fr)] gap-4 p-4 text-foreground">
    <header className="flex items-center justify-between"><h1 className="text-xl font-bold">ฝึกบินกู้ภัย</h1><Link href="/simulator/remote" className="text-sm underline">หน้ารีโมทเดิม</Link></header>
    {ready && inWorkshop && <RescueWorkshop career={career} record={record} connected={connected} axes={workshopAxes}/>}
    {!ready && <section className="min-w-0"><h2 className="font-bold">ประกอบโดรนกู้ภัยก่อนบิน</h2><RescueBenchSkeleton/></section>}
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <section ref={field} hidden={!ready || inWorkshop} className={(expanded?'fixed inset-0 z-50 h-dvh':nativeFull?'relative h-dvh':'relative h-[64svh] lg:h-[82svh]')+' min-h-96 overflow-hidden squircle-3xl border border-line bg-canvas [&_canvas]:squircle-3xl sm:squircle-panel sm:[&_canvas]:squircle-panel'} aria-label="สนามบินกู้ภัย">
        {ready && !inWorkshop && <Scene flight={flight} capturePhone={capturePhone} report={report}/>}
        <div className="absolute right-3 top-3 grid gap-1"><Button size="sm" onClick={()=>void fullscreen()}>{expanded||nativeFull?'ออกเต็มจอ':'เต็มจอ'}</Button><Button size="sm" variant="outline" onClick={()=>missionButton(1)}>เมนู · K1</Button></div>
        {menu && <div aria-label="เมนูรีโมต" className="absolute inset-2 z-10 m-auto flex h-fit max-h-[85%] w-[min(95%,24rem)] flex-col gap-1 overflow-auto squircle-2xl border border-line bg-surface p-3">
          <p>จอยเลื่อน · K4 เลือก · K8 กลับ</p>
          {options.map((o,i)=><Button key={o.label} ref={node=>{if(i===cursor)menuChoice.current=node;}} variant={cursor===i?'default':'outline'} onClick={o.choose}>{o.label}</Button>)}
          <Button variant="outline" onClick={resume}>ปิดเมนู</Button>
        </div>}
        {f.previewImage && <RescuePhoto image={f.previewImage} title={mission.title} result={f.previewResult} close={resume}/>}
        <RescueMotorSound flight={flight}/>
        {f.surveyCamera && <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 grid size-7 -translate-x-1/2 -translate-y-1/2 place-items-center squircle-xl border border-line bg-surface/20 text-xs text-foreground">+</div>}
        <div className="pointer-events-none absolute left-3 right-32 top-3 w-fit grid gap-1 squircle-xl bg-surface/95 px-3 py-2 text-sm">
          {warning && <strong role="status" className={warning.danger?'bg-destructive/15 text-destructive px-2':'bg-flight-caution text-flight-ink px-2'}>{warning.danger?'เสี่ยงชน':'ระวัง'} · {warning.text}</strong>}
          <b>{done?'จบภารกิจ · กลับถึงฐานแล้ว':failed?'ภารกิจไม่สำเร็จ':station.label}</b>
          <span>{!done && !failed && (distance<=station.radius?'ถึงจุดหมาย':Math.abs(turn)<12?'↑ ตรงไป':turn>0?'↱ เลี้ยวขวา':'↰ เลี้ยวซ้าย')} · {distance.toFixed(0)} ม. · สูง {altitude.toFixed(1)} ม.</span>
          {f.mission.status === 'active' && mission.constraints && <span className="text-xs tabular-nums">
            เหลือเวลา {Math.max(0, Math.ceil(mission.constraints.timeLimit - f.missionTime))} วิ · ลงจอดเมื่อแบตต่ำกว่า {mission.constraints.minBatteryPct}%
          </span>}
          <span className="text-xs tabular-nums">บรรทุก {f.payloadKg.toLocaleString('th-TH')} / 15 กก. · แบต {f.batteryPct.toFixed(0)}% · {(Math.hypot(f.vx, f.vz) * 5).toFixed(1)} ม./วิ · {((f.yaw % 360 + 360) % 360).toFixed(0)}°</span>
        </div>
        <p className="absolute inset-x-3 bottom-3 squircle-xl bg-surface/95 px-3 py-2 text-sm">{flightHint}</p>
      </section>
      <aside className={"grid min-w-0 content-start gap-3 "+(inWorkshop?"lg:col-span-2":"")}>
        {ready && notice && <small role="status" className="text-muted-foreground">{notice}</small>}
        <section hidden={inWorkshop || !ready} className="grid gap-2 squircle-2xl border border-line bg-surface p-4">
          <label className="grid gap-1 text-sm font-semibold">แผนที่
            <select className="min-h-10 min-w-0 squircle-xl border border-line bg-surface px-2" value={map.id}
              disabled={f.phase !== 'ground' || f.mission.status==='active'} onChange={event => {
                const scenario = scenarios.find(entry => entry.map.id === event.target.value);
                if (scenario) selectScenario(scenario);
              }}>
              {maps.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">ภารกิจ ({mapMissions.length} งาน)
            <select className="min-h-10 squircle-xl border border-line bg-surface px-2" value={mission.id} disabled={f.phase !== 'ground' || f.mission.status==='active'} onChange={event => {
              const scenario = scenarios.find(entry => entry.mission.id === event.target.value);
              if (scenario) selectScenario(scenario);
            }}>
              {(['multi-stage', 'single'] as const).map(group => {
                const choices = mapMissions.filter(({ mission }) => (mission.type === 'multi-stage') === (group === 'multi-stage'));
                return choices.length > 0 && <optgroup key={group} label={group === 'multi-stage' ? 'หลายงานในเที่ยวเดียว' : 'ภารกิจทั่วไป'}>
                  {choices.map(({ mission }) => <option key={mission.id} value={mission.id}>{mission.title}</option>)}
                </optgroup>;
              })}
            </select>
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
            <p className="w-full text-xs text-muted-foreground">K10 สลับมุมกล้อง · K1 เปิดเมนูปรับมุมก้ม</p>
          </div>}
          {f.mission.status === 'briefing' && <div className="grid gap-1 border-y border-line py-2 text-sm">
            <h2 className="font-semibold">ก่อนขึ้นบิน</h2>
            <p>{mission.briefing}</p>
            <p className="text-muted-foreground">เกณฑ์จบภารกิจคือทำครบทุกจุดแล้วกลับลงจอดที่ฐาน</p>
            {mission.constraints && <p className="text-muted-foreground">เวลาจำกัด {mission.constraints.timeLimit} วิ · แบตเตอรี่ต้องเหลืออย่างน้อย {mission.constraints.minBatteryPct}%</p>}
            {map.noFlyZones.length > 0 && <p className="text-muted-foreground">หลบเขตห้ามบินที่ทำเครื่องหมายสีส้มในฉาก</p>}
            {mission.failConditions?.includes('signal_lost') && <p className="text-muted-foreground">ชนแรงอาจทำให้โดรนตก ส่วนเข้าเขตห้ามบินหรือรีโมตขาด ซิมจะสั่งลดระดับ</p>}
          </div>}
          <h2 className="font-bold">เส้นทางกู้ภัย · {stage}/{objectives.length}</h2>
          <ol className="grid gap-2 text-sm">{objectives.map((s, i) => <li key={i} className={i === stage ? 'font-bold' : 'text-muted-foreground'}>{i < stage ? '✓ ' : ''}{s.label}{s.key && <small> · {s.kind === 'collect_sample' ? 'K8 → K9' : s.kind === 'mark_hazard' ? 'K6 / K7 / K8' : s.key === 10 ? 'K1 → ส่งพิกัด' : `K${s.key}`}</small>}</li>)}</ol>
          <p className="text-sm">{failed ? 'ภารกิจไม่สำเร็จ · ' + failure : f.carrying ? 'มีสัมภาระอยู่ใต้โดรน' : done ? 'เสร็จครบทุกจุดแล้ว' : station.label}</p>
          <p className="text-xs text-muted-foreground">{!failed && station.kind !== 'return_and_land' && `เข้าในวง ${station.radius} ม. ที่ความสูง ${minAltitude}–${maxAltitude} ม. ${station.kind === 'mark_hazard' ? 'ระบุสิ่งกีดขวางด้วย K6/K7/K8' : key===10?'เปิดเมนู K1 เพื่อส่งพิกัด':key ? 'กด K' + key + ' ' + keyActions[key] : ''} · `}หากต้องการจอดระหว่างทาง ให้ลดความสูงลงถึง {LAND_HEIGHT} ม. แล้วดึงก้านซ้ายลงสุดค้างไว้</p>
          {f.lastImpact && !failed && <p className="text-xs text-muted-foreground">
            ชนล่าสุด · {f.lastImpact.obstacle} ที่ {f.lastImpact.speed.toFixed(1)} ม./วิ
          </p>}
          {f.report && <p className="text-sm">{f.report}</p>}
          {f.readings.length > 0 && <details><summary className="cursor-pointer text-sm">ค่าที่อ่าน ({f.readings.length})</summary>
            <ul className="grid gap-1 text-xs">{f.readings.map((reading, i) => <li key={i}>{reading.label} · {reading.value.toFixed(2)} {reading.unit}</li>)}</ul>
          </details>}
          {result && f.phase === 'ground' && <section className="grid gap-2 border-t border-line pt-3 text-sm" aria-label="ผลการบิน">
            <h2 className="font-bold">{done ? 'ผลการบิน' : failure}</h2>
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
        <div id="rescue-radio" className="grid min-w-0 gap-3 scroll-mt-20">
        <PhoneRemoteHost capture={capturePhone}
          display={{ mode: 'rescue', hint: (flightHint || '').slice(0,180), context: inWorkshop?'workshop':f.previewResult?'photo':menu?'menu':station.kind==='mark_hazard'?'hazard':undefined }}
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
        </div>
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
