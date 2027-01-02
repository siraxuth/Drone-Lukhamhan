import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Switch } from '@/components/ui/switch';
import { PAD_ROLES, padLabels, baseAt, startOf, type ScenarioConfig, type SceneObject } from '@/lib/scenarios';
import { Copy, Move, Trash2 } from 'lucide-react';
import { items, moveObject, type Point } from './mission-design';
import { StudioSelect, StudioOption } from './StudioSelect';

function Adjust({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="grid gap-1">
      <label className="flex items-center justify-between gap-2 text-xs">
        {label}
        <Input
          key={value}
          aria-label={label}
          type="number"
          min={min}
          max={max}
          step={step}
          className="h-8 w-21 text-right tabular-nums"
          defaultValue={value}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const el = e.currentTarget;
            const n = el.valueAsNumber;
            if (el.validity.valid && Number.isFinite(n) && n !== value) onChange(n);
            else el.value = String(value);
          }}
        />
      </label>
      <input
        type="range"
        aria-label={'เลื่อนปรับ' + label}
        value={value}
        min={min}
        max={max}
        step={step}
        className="w-full accent-primary"
        onChange={(e) => onChange(+e.target.value)}
      />
    </div>
  );
}
export function MissionInspector({
  cfg,
  id,
  change,
  choose,
  duplicate,
  moving,
  toggle,
}: {
  cfg: ScenarioConfig;
  id: string | null;
  change: (c: ScenarioConfig) => void;
  choose: (v: string | null) => void;
  duplicate: (o: SceneObject) => void;
  moving: boolean;
  toggle: () => void;
}) {
  const o = cfg.objects.find((v) => v.id === id);
  const start = startOf(cfg),
    base = baseAt(cfg);
  const position = id === '__start' ? start : id === '__base' ? base : o;
  const rules=cfg.duel;
  const rule=(key:'seconds'|'holdMs'|'radius'|'ceiling'|'gatePoints'|'landingPoints',label:string,value:number,min:number,max:number,step=1)=>rules&&<Adjust {...{label,value:rules[key]??value,min,max,step}} onChange={n=>change({...cfg,duel:{...rules,[key]:n}})}/>;
  const standard = cfg.pattern === 'standard';
  const patch = (values: Partial<SceneObject>) =>
    change({ ...cfg, objects: cfg.objects.map((v) => (v === o ? ({ ...v, ...values } as SceneObject) : v)) });
  const adjust = (key: string, label: string, value: number, min: number, max: number, step = 1) => (
    <Adjust {...{ label, value, min, max, step }} onChange={(n) => patch({ [key]: n })} />
  );
  const coord = (key: keyof Point, label: string) =>
    position &&
    id && (
      <Adjust
        label={label}
        min={-4.8}
        max={4.8}
        value={position[key]}
        step={0.01}
        onChange={(n) => change(moveObject(cfg, id, { ...position, [key]: n }))}
      />
    );
  return (
    <div className="grid gap-4">
      <StudioSelect
        aria-label="เลือกของในสนาม"
        value={id ?? 'all'}
        onChange={(e) => choose(e.target.value === 'all' ? null : e.target.value)}
      >
        <StudioOption value="all">ทั้งสนาม · {cfg.objects.length} ชิ้น</StudioOption>
        <StudioOption value="__start">จุดขึ้นบิน</StudioOption>
        {!standard && cfg.base?.mode === 'custom' && <StudioOption value="__base">ฐานลงจอด</StudioOption>}
        {cfg.objects.map((v) => (
          <StudioOption key={v.id} value={v.id}>
            {v.id}{v.type === 'pad' && ' · ' + padLabels[v.role]}
          </StudioOption>
        ))}
      </StudioSelect>
      {position && id ? (
        <>
          {o && (
            <div className="flex items-center gap-3">
              <img
                alt=""
                className="w-16 squircle-lg"
                src={o.type === 'pad' ? '/field/pad.svg' : '/field/item' + items.findIndex(([t]) => t === o.type) + '.webp'}
              />
              <label className="grid min-w-0 flex-1 gap-1 text-sm">
                ชื่อวัตถุ
                <Input key={o.id} defaultValue={o.id} maxLength={40} onBlur={event => {
                  const name = event.target.value.trim();
                  if (!name || cfg.objects.some(item => item !== o && item.id === name)) {
                    event.target.value = o.id;
                    return;
                  }
                  if (o.id === name) return;
                  change({ ...cfg, objects: cfg.objects.map(item => item === o ? { ...o, id: name } : item),
                    missionRules: cfg.missionRules && { ...cfg.missionRules, steps: cfg.missionRules.steps.map(step =>
                      step.objectId === o.id ? { ...step, objectId: name } : step) } });
                  choose(name);
                }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
              </label>
            </div>
          )}
          <div className="flex gap-1">
            <Button size="sm" className="flex-1" variant={moving ? 'default' : 'outline'} onClick={toggle}>
              <Move />
              {moving ? 'ยกเลิกย้าย' : 'ย้ายตำแหน่ง'}
            </Button>
            {o && (
              <>
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label="ทำสำเนา"
                  title="ทำสำเนา"
                  disabled={cfg.objects.length >= 60}
                  onClick={() => duplicate(o)}
                >
                  <Copy />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="ลบชิ้นนี้"
                  title="ลบชิ้นนี้"
                  onClick={() => {
                    change({ ...cfg, objects: cfg.objects.filter((v) => v !== o) });
                    choose(null);
                  }}
                >
                  <Trash2 className="text-destructive" />
                </Button>
              </>
            )}
          </div>
          {o?.team && !rules && <StudioSelect aria-label="สีอุปกรณ์" value={o.team} onChange={e=>patch({team:e.target.value as typeof o.team})}><StudioOption value="red">แดง</StudioOption><StudioOption value="blue">น้ำเงิน</StudioOption><StudioOption value="green">เขียว</StudioOption></StudioSelect>}
          {o?.type === 'pad' && <>
            <label className="grid gap-1 text-sm">หน้าที่ของฐาน
              <StudioSelect aria-label="หน้าที่ของฐาน" value={o.role} onChange={e => patch({ role: e.target.value as typeof o.role })}>
                {PAD_ROLES.map(role => <StudioOption key={role} value={role}>{padLabels[role]}</StudioOption>)}
              </StudioSelect>
            </label>
            {o.team && adjust('size','ความกว้างฐาน (ม.)',o.size??.85,.3,3,.05)}
            <p className="text-xs text-muted-foreground">{o.team && o.role!=='takeoff' ? (o.role==='checkpoint'?'อยู่เหนือฐาน 20–60 ซม. ตามเวลาที่ตั้งไว้':'อยู่เหนือฐานไม่เกิน 40 ซม. ตามเวลาที่ตั้งไว้') : o.role === 'takeoff'
              ? 'เลือกฐานนี้ก่อนขึ้นบิน หรือลงจอดที่นี่เพื่อจบภารกิจ'
              : o.role === 'checkpoint' ? 'บินเหนือผิวฐาน 10–100 ซม. เพื่อรับคะแนนครั้งเดียว'
              : 'บินเหนือผิวฐานไม่เกิน 100 ซม. เพื่อเติมบอลทุกช่องที่ติดตั้ง'}</p>
            {adjust('height', 'ความสูงฐาน (ซม.)', o.height ?? 20, 5, 150)}
            {!rules && o.role === 'checkpoint' && adjust('points', 'คะแนนเมื่อผ่าน', o.points ?? 10, 0, 100)}
          </>}
          {o?.type === 'platform' && (
            <>
              {!rules && <><label className="flex items-center justify-between gap-2">จุดเติมบอล
                <Switch checked={!!o.reload} onCheckedChange={reload => patch({ reload })} />
              </label>
              {o.reload ? <p className="text-xs text-muted-foreground">{cfg.missionRules ? 'ลงจอดบนแท่นนี้เพื่อกดเติมบอล' : 'บินเหนือฐานไม่เกิน 100 ซม. เพื่อเติมบอลทุกช่องที่ติดตั้ง'}</p> : adjust('requiredBalls', 'ต้องลงกี่ลูก', o.requiredBalls ?? 20, 1, 40)}</>}
              {adjust('height', 'ความสูงฐาน (ซม.)', o.height ?? 20, 5, 150)}
              {!o.team && <StudioSelect aria-label="ลายฐาน" value={o.skin ?? 'orbit'} onChange={e => patch({ skin: e.target.value as typeof o.skin })}>
                <StudioOption value="orbit">วงแหวน</StudioOption>
                <StudioOption value="pulse">เส้นรัศมี</StudioOption>
                <StudioOption value="sector">วงแบ่งส่วน</StudioOption>
              </StudioSelect>}
              {adjust('r', 'รัศมีฐาน (ม.)', o.r ?? 0.5, 0.2, 2, o.team ? 0.005 : 0.05)}
            </>
          )}
          {o?.type === 'balloon' && adjust('z', 'ความสูงลูกโป่ง (ซม.)', o.z ?? 145, 30, 250)}
          {o?.type === 'target' && (
            <>
              {adjust('cz', 'ความสูงกลางเป้า (ซม.)', o.cz ?? 140, 30, 250)}
              {adjust('r', 'รัศมีเป้า (ซม.)', o.r ?? 50, 10, 100)}
            </>
          )}
          {o?.type==='hoop' && !rules && <StudioSelect aria-label="รูปทรงห่วง" value={o.shape??'box'} onChange={e=>{
            const shape=e.target.value;
            if(shape==='box')patch({shape:undefined,team:undefined,zMin:55,zMax:150});
            else if(shape==='circle')patch({shape:'circle',team:o.team??'blue',size:.9,zMin:70,zMax:160});
            else patch({shape:'arch',team:o.team??'blue',size:1,zMin:0,zMax:80});
          }}><StudioOption value="box">สี่เหลี่ยม</StudioOption><StudioOption value="circle">วงกลม</StudioOption><StudioOption value="arch">ซุ้มโค้ง</StudioOption></StudioSelect>}
          {o?.type === 'hoop' && (
            <>
              {!o.shape && <Button variant="outline" onClick={() => patch({ zMin: 12, zMax: 100 })}>วางห่วงติดพื้น</Button>}
              {adjust('size', 'ความกว้างช่องลอด (ม.)', o.size ?? 1, 0.3, 3, 0.05)}
              {adjust('yaw', 'หมุนห่วง (°)', o.yaw ?? 0, -360, 360)}
            </>
          )}
          {o?.type === 'waypoint' && (
            <>
              {adjust('order', 'ลำดับที่ต้องผ่าน', o.order ?? 1, 1, 99)}
              {adjust('r', 'รัศมีจุดตรวจ (ซม.)', o.r ?? 45, 10, 200)}
            </>
          )}
          {o?.type==='hoop' && !rules && o.shape && adjust('points','คะแนนเมื่อลอด',o.points??15,0,100)}
          {o?.type==='hoop' && o.shape==='arch' && adjust('zMax','ความสูงซุ้ม (ซม.)',o.zMax??80,30,250)}
          {o?.type==='hoop' && o.shape==='circle' && <Adjust label="ความสูงกลางห่วง (ซม.)" value={((o.zMax??160)+(o.zMin??70))/2} min={Math.ceil((o.size??.9)*50)} max={300-Math.ceil((o.size??.9)*50)} step={1} onChange={n=>patch({zMin:n-(o.size??.9)*50,zMax:n+(o.size??.9)*50})}/>}
          {((o?.type === 'hoop' && !o.shape) || o?.type === 'waypoint') && (
            <>
              {adjust(
                'zMin',
                'บินสูงอย่างน้อย (ซม.)',
                o.zMin ?? (o.type === 'hoop' ? 55 : 45),
                0,
                o.zMax ?? (o.type === 'hoop' ? 150 : 250),
              )}
              {adjust(
                'zMax',
                'บินสูงไม่เกิน (ซม.)',
                o.zMax ?? (o.type === 'hoop' ? 150 : 250),
                o.zMin ?? (o.type === 'hoop' ? 55 : 45),
                300,
              )}
              {adjust('points', 'คะแนนเมื่อผ่าน', o.points ?? (o.type === 'hoop' ? 15 : 10), 0, 100)}
            </>
          )}
          {id === '__start' && (
            <Adjust
              label="หันหัวโดรน (°)"
              min={0}
              max={359}
              value={start.yaw}
              onChange={(yaw) => change({ ...cfg, start: { ...start, yaw } })}
            />
          )}
          {cfg.missionRules && o && (o.type === 'pad' || o.type === 'platform' || o.type === 'hoop') && (
            <label className="grid gap-1 text-sm">
              สีวัตถุ
              <NativeSelect value={o.team ?? ''} onChange={event => {
                const team = event.target.value as 'red' | 'blue' | 'green' | '';
                change({ ...cfg, objects: cfg.objects.map(item => item.id === o.id ? { ...item, team: team || undefined } : item) });
              }}>
                <NativeSelectOption value="">ค่าเริ่มต้น</NativeSelectOption>
                <NativeSelectOption value="blue">น้ำเงิน</NativeSelectOption>
                <NativeSelectOption value="red">แดง</NativeSelectOption>
                <NativeSelectOption value="green">เขียว</NativeSelectOption>
              </NativeSelect>
            </label>
          )}
          {coord('x', 'ซ้าย / ขวา (ม.)')}
          {coord('y', 'หลัง / หน้า (ม.)')}
          <Button variant="outline" onClick={() => choose(null)}>
            เสร็จแล้ว
          </Button>
        </>
      ) : (
        <>
          {rules&&<>
            <p className="font-semibold">กติกาฝึกสองสี</p>
            {rule('seconds','เวลาบิน (วินาที)',180,30,300)}
            {rule('holdMs','เวลาค้างจุดตรวจและเติมบอล (ms)',1000,200,5000,100)}
            {rule('radius','รัศมีจุดตรวจและเติมบอล (ซม.)',30,10,60)}
            {rule('ceiling','เพดานบิน (ซม.)',200,80,300)}
            {rule('gatePoints','คะแนนต่อซุ้มและห่วง',5,0,20)}
            {rules.stage===8&&rule('landingPoints','คะแนนลงจอด',10,0,50)}
            <Button variant="outline" onClick={()=>change({...cfg,duel:undefined,base:{mode:'none'}})}>เปลี่ยนเป็นสนามอิสระ</Button>
            <p className="text-xs text-muted-foreground">โหมดอิสระเก็บตำแหน่งเดิมไว้ ลบหรือเพิ่มของได้ทุกชิ้น และคิดคะแนนแยกตามอุปกรณ์ กดย้อนกลับเพื่อคืนกติกาทีม</p>
          </>}
          <p className="font-semibold">เริ่มบินและลงจอด</p>
          <Button variant="outline" onClick={() => choose('__start')}>
            ย้ายจุดขึ้นบิน
          </Button>
          {!standard && !rules && (
            <StudioSelect
              aria-label="ฐานลงจอด"
              value={cfg.base?.mode ?? 'start'}
              onChange={(e) => {
                const mode = e.target.value as 'start' | 'none' | 'custom';
                change({
                  ...cfg,
                  base: mode === 'custom' ? { mode, x: 2, y: -2 } : { mode },
                  takeoffHoop: mode === 'none' ? false : cfg.takeoffHoop,
                });
                if (mode === 'custom') choose('__base');
              }}
            >
              <StudioOption value="start">ลงที่เดิม</StudioOption>
              <StudioOption value="custom">ลงอีกตำแหน่ง</StudioOption>
              <StudioOption value="none">ไม่ใช้ฐานลงจอด</StudioOption>
            </StudioSelect>
          )}
          <label className="flex items-center justify-between gap-2">
            ต้องลอดห่วงตอนขึ้นบิน
            <Switch
              checked={standard || !!cfg.takeoffHoop}
              disabled={standard || !!rules || !base}
              onCheckedChange={(takeoffHoop) => change({ ...cfg, takeoffHoop })}
            />
          </label>
          <hr className="border-line" />
          <p className="font-semibold">ของในสนาม · {cfg.objects.length}/60</p>
          {cfg.objects.length === 0 && (
            <p className="text-muted-foreground">แตะรูปของที่อยากวาง แล้วเลือกตำแหน่งบนสนาม</p>
          )}
          <div className="grid gap-1">
            {cfg.objects.map((v) => (
              <Button key={v.id} className="justify-start" variant="ghost" onClick={() => choose(v.id)}>
                <img
                  className="h-7 w-9 squircle-md object-cover"
                  src={v.type === 'pad' ? '/field/pad.svg' : '/field/item' + items.findIndex(([t]) => t === v.type) + '.webp'}
                  alt=""
                />
                <span className="truncate">{v.id}{v.type === "pad" && " · " + padLabels[v.role]}</span>
              </Button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
