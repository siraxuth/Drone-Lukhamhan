'use client';
import { lazy, Suspense, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Eye,
  FolderOpen,
  Redo2,
  Undo2,
  Box,
  Map as MapIcon,
  SlidersHorizontal,
  Layers,
  Maximize2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { GLBoundary, useWebGL } from '@/parts/webgl';
import { SCENE_OBJECT_DRAG } from '@/app/admin/challenges/scene-drag';
import { BaseStartLayer, ScenePlanLayer, ScenePreview } from '@/field/ScenePlan';
import { matRect } from '@/field/practice';
import { type SceneObject, type ScenarioConfig, baseAt, startOf } from '@/lib/scenarios';
import { readMission, surfaces, surfaceMat, templates, type StudentMission } from './mission-files';
import { kitPayload } from '@/flight/practice-kit';
import { items, newItem, missingEquipment, place, moveObject, type Kind, type Point } from './mission-design';
import { CustomMissionEditor } from './CustomMissionEditor';
import { MissionInspector } from './MissionInspector';
import { PracticeEquipment } from './PracticeEquipment';

const Viewport = lazy(() => import('@/app/admin/challenges/ScenarioViewport'));
const tabs = [
  ['วางของ', Box],
  ['แบบฝึก', Layers],
  ['พื้นสนาม', MapIcon],
  ['ปรับแต่ง', SlidersHorizontal],
  ['ลำดับและคะแนน', Layers],
] as const;
const modes = [
  ['mission', 'ปล่อยบอล'],
  ['aviation', 'เจาะลูกโป่ง'],
  ['innovation', 'ยิงเป้า'],
] as const;

export function MissionBuilder({
  current,
  save,
}: {
  current?: StudentMission;
  save: (m: StudentMission) => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirm, ask] = useState(false);
  const dirty = useRef(false);
  function exit() {
    if (dirty.current) ask(true);
    else setOpen(false);
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) exit();
      }}
    >
      <Button
        size="sm"
        variant="outline"
        className="mb-2 mr-2"
        onClick={() => {
          dirty.current = false;
          setOpen(true);
        }}
      >
        {current ? 'ปรับแต่ง / แชร์ภารกิจ' : 'สร้าง / แชร์ภารกิจ'}
      </Button>
      {open && (
        <DialogContent
          showCloseButton={false}
          className="flex! h-dvh w-screen max-w-none! flex-col gap-0 overflow-hidden rounded-none! bg-canvas p-0"
        >
          <DialogTitle className="sr-only">สร้างสนามฝึกบิน</DialogTitle>
          <DialogDescription className="sr-only">
            เลือกแบบฝึกหรือวางของลงในสนาม แล้วบันทึกเพื่อซ้อมบิน
          </DialogDescription>
          <Editor
            initial={current ?? templates[5]}
            close={exit}
            dirty={(v) => {
              dirty.current = v;
            }}
            save={(m) => {
              save(m);
              setOpen(false);
            }}
          />
          {confirm && (
            <Dialog open onOpenChange={ask}>
              <DialogContent>
                <DialogTitle>ออกจากสนามนี้?</DialogTitle>
                <DialogDescription>สิ่งที่ยังไม่ได้บันทึกจะหายไป</DialogDescription>
                <Button
                  onClick={() => {
                    ask(false);
                    setOpen(false);
                  }}
                >
                  ออกโดยไม่บันทึก
                </Button>
                <Button variant="outline" onClick={() => ask(false)}>
                  แก้ไขต่อ
                </Button>
              </DialogContent>
            </Dialog>
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}
function Editor({
  initial,
  close,
  save,
  dirty,
}: {
  dirty: (v: boolean) => void;
  initial: StudentMission;
  close: () => void;
  save: (m: StudentMission) => void;
}) {
  const [draft, set] = useState(initial);
  const [filter, setFilter] = useState('');
  const [team,setTeam] = useState('all');
  const [past, history] = useState<StudentMission[]>([]);
  const [future, redo] = useState<StudentMission[]>([]);
  const [selected, select] = useState<string | null>(null);
  const [moving, move] = useState(false);
  const [tab, panel] = useState(0);
  const [preview, focus] = useState(false);
  const [top, angle] = useState(false);
  const [flat, fallback] = useState(false);
  const [reset, recenter] = useState(0);
  const [error, report] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const gl = useWebGL();
  const cfg = draft.config,
    standard = cfg.pattern === 'standard';
  const mat = surfaceMat(draft.surface),
    rect = mat && matRect(mat);
  const missing = missingEquipment(cfg, draft.kit);
  const isPlan = gl === 'none' || flat;
  function choose(id: string | null) {
    select(id);
    move(false);
    if (id && !window.matchMedia('(min-width: 1024px)').matches) panel(3);
  }
  function update(next: StudentMission) {
    dirty(true);
    history((old) => [...old.slice(-49), draft]);
    redo([]);
    set(next);
    report('');
  }
  function change(config: ScenarioConfig) {
    update({ ...draft, config });
  }
  function step(back: boolean) {
    const from = back ? past : future;
    if (!from.length) return;
    (back ? history : redo)(from.slice(0, -1));
    (back ? redo : history)((list) => [...list, draft]);
    dirty(from[from.length - 1] !== initial);
    set(from[from.length - 1]);
    choose(null);
    report('');
  }
  function load(m: StudentMission) {
    update(m);
    choose(null);
    angle(false);
    recenter((n) => n + 1);
  }
  function add(type: Kind, p?: Point, copy?: SceneObject) {
    if (cfg.objects.length >= 60 || (standard && !['hoop', 'waypoint'].includes(type))) return;
    const obj = newItem(cfg, type, p, copy);
    change({ ...cfg, objects: [...cfg.objects, obj] });
    choose(obj.id);
  }
  function relocate(id: string, p: Point) {
    change(moveObject(cfg, id, p));
    move(false);
    return place(p);
  }
  function finish(share: boolean) {
    try {
      const m = readMission({
        ...draft,
        slug:
          draft.slug === initial.slug && !initial.slug.startsWith('local-template-')
            ? draft.slug
            : 'local-' + crypto.randomUUID(),
      });
      if (share) {
        const url = URL.createObjectURL(new Blob([JSON.stringify(m)], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = m.title + '.mission.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      } else {
        save(m);
      }
      report('');
    } catch (e) {
      report((e as Error).message);
    }
  }
  const plan = (
    <svg
      className="size-full"
      viewBox="-6.6 -6.6 13.2 13.2"
      aria-label="สนามมุมบน"
      onClick={(e) => {
        const matrix = e.currentTarget.getScreenCTM();
        if (!matrix || preview) return;
        const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
        if (selected && moving) {
          relocate(selected, { x: p.x, y: -p.y });
          return;
        }
        const base = baseAt(cfg);
        const points = [
          ...cfg.objects,
          { ...startOf(cfg), id: '__start' },
          ...(base && cfg.base?.mode === 'custom' ? [{ ...base, id: '__base' }] : []),
        ];
        choose(points.find((o) => Math.hypot(o.x - p.x, o.y + p.y) < 0.55)?.id ?? null);
      }}
    >
      <rect x="-5" y="-5" width="10" height="10" fill="#222e42" stroke="#61718c" strokeWidth=".02" />
      {mat && rect && (
        <image
          href={mat.url}
          x={rect.x}
          y={rect.y}
          width={rect.width}
          height={rect.length}
          preserveAspectRatio="none"
        />
      )}
      {standard && <image href={'/field/' + cfg.event + '-top.webp'} x="-5" y="-5" width="10" height="10" />}
      <g transform="scale(1,-1)">
        <ScenePlanLayer printed={draft.surface==='duel'} objects={cfg.objects} pattern={cfg.pattern} selected={preview ? null : selected} />
        <BaseStartLayer cfg={cfg} />
      </g>
    </svg>
  );
  const inspector = (
    <MissionInspector
      cfg={cfg}
      id={selected}
      change={change}
      choose={choose}
      duplicate={(o) => add(o.type, undefined, o)}
      moving={moving}
      toggle={() => move(!moving)}
    />
  );
  const choices=[...templates].reverse().filter(m=>(team==='all'||team===m.config.duel?.side)&&(m.title+' '+surfaces[m.surface]).includes(filter.trim()));
  const tiles = 'grid grid-cols-2 gap-2 max-lg:grid-cols-[repeat(auto-fit,minmax(94px,1fr))]';
  const tile =
    'group overflow-hidden squircle-xl border border-line bg-surface text-left text-xs hover:border-primary focus-visible:ring-2 ring-primary aria-pressed:border-primary aria-pressed:ring-1 disabled:opacity-40';
  const library = (
    <>
      {tab === 4 && <>
        <CustomMissionEditor config={cfg} change={change} />
        <Button variant="ghost" onClick={() => load({ ...draft, surface: 'plain', config: { event: 'mission', pattern: 'blank', objects: [] } })}>เริ่มสนามว่าง</Button>
      </>}
      {(tab === 0 || tab === 3) && (
        <>
          <p className="text-xs text-muted-foreground">
            {standard ? 'สนามแข่งเพิ่มห่วงและจุดเช็กพอยต์ได้' : 'แตะเพื่อเพิ่ม หรือลากไปวางในสนาม'}
          </p>
          <div className={tiles}>
            {items.map(([key, label], i) => {
              const enabled = cfg.objects.length < 60 && (!standard || key === 'hoop' || key === 'waypoint');
              return (
                <button
                  key={key}
                  className={tile}
                  draggable={enabled}
                  disabled={!enabled}
                  onDragStart={(e) => e.dataTransfer.setData(SCENE_OBJECT_DRAG, key)}
                  onClick={() => add(key)}
                >
                  <img
                    draggable={false}
                    alt=""
                    src={key === 'pad' ? '/field/pad.svg' : '/field/item' + i + '.webp'}
                    className="h-18 w-full object-contain bg-[#172132] transition-transform group-hover:scale-105"
                  />
                  <span className="block p-2 text-center font-medium">{label}</span>
                </button>
              );
            })}
          </div>
          {!cfg.duel && <PracticeEquipment kit={draft.kit} apply={(kit) => update({ ...draft, kit })} />}
        </>
      )}
      {tab === 1 && (
        <>
          <Input aria-label="ค้นหาแม่แบบ" placeholder="ค้นหาด่านหรือลายสนาม" value={filter} onChange={e=>setFilter(e.target.value)}/>
          <div className="flex flex-wrap gap-1">{[['all','ทั้งหมด'],['red','แดง'],['blue','น้ำเงิน']].map(([id,title])=><Button size="sm" key={id} variant={team===id?'default':'outline'} aria-pressed={team===id} onClick={()=>setTeam(id)}>{title}</Button>)}</div>
          <p className="text-xs text-muted-foreground">เลือกแม่แบบเพื่อดูสนามและแก้ไขสำเนา กดย้อนกลับเพื่อคืนแบบเดิม</p>
          <div className={tiles}>
            {!choices.length&&<p className="col-span-full text-sm">ไม่พบแม่แบบ ลองล้างคำค้นหรือเลือกทุกทีม</p>}
            {choices.map(m => (
              <button
                className={tile}
                key={m.slug}
                aria-pressed={draft.slug === m.slug}
                onClick={() => load(m)}
              >
                {m.surface === 'relay' || m.config.duel ? <ScenePreview matOverride={surfaceMat(m.surface)} config={m.config} className="w-full" /> :
                  <img src={'/field/course' + templates.indexOf(m) + '.webp'} alt="" className="w-full" />}
                <span className="block p-2">{m.title}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {tab === 2 && (
        <>
          <p className="font-semibold">เลือกพื้นสนาม</p>
          <div className={tiles}>
            {(Object.keys(surfaces) as (keyof typeof surfaces)[]).map((key) => (
              <button
                key={key}
                className={tile}
                aria-pressed={cfg.pattern === 'blank' && draft.surface === key}
                onClick={() => update({ ...draft, surface: key, config: { ...cfg, pattern: 'blank' } })}
              >
                <img
                  alt=""
                  className="h-16 w-full object-cover"
                  src={surfaceMat(key)?.url ?? '/field/course6.webp'}
                />
                <span className="block p-2">{key === 'plain' ? 'พื้นเรียบ' : surfaces[key]}</span>
              </button>
            ))}
            <button
              className={tile}
              aria-pressed={cfg.pattern === 'grid5'}
              onClick={() => update({ ...draft, surface: 'plain', config: { ...cfg, duel:undefined, pattern: 'grid5' } })}
            >
              <span className="grid h-16 place-items-center bg-[#223655] text-xl text-white">A1 – E5</span>
              <span className="block p-2">ตาราง 5 × 5 ม.</span>
            </button>
          </div>
          <p className="font-semibold">สนามแข่งสำเร็จรูป</p>
          <p className="text-xs text-muted-foreground">
            เปลี่ยนฐานรับบอล เป้า และลูกโป่งเป็นชุดแข่งขัน กดย้อนกลับเพื่อคืนของเดิม
          </p>
          {modes.map(([event, label]) => (
            <button
              key={event}
              className={tile + ' flex items-center gap-3'}
              aria-pressed={standard && cfg.event === event}
              onClick={() =>
                update({
                  ...draft,
                  surface: 'plain',
                  config: {
                    ...cfg,
                    event, duel:undefined, missionRules:undefined,
                    pattern: 'standard',
                    objects: cfg.objects.filter((o) => o.type === 'hoop' || o.type === 'waypoint'),
                  },
                })
              }
            >
              <img className="h-14 w-22 object-cover" alt="" src={'/field/' + event + '-3d.webp'} />
              {label}
            </button>
          ))}
        </>
      )}
    </>
  );
  return (
    <>
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-surface p-2 sm:px-4">
        <Button variant="ghost" size="icon" aria-label="กลับไป Studio" onClick={close}>
          <ArrowLeft />
        </Button>
        <Input
          aria-label="ชื่อภารกิจ"
          value={draft.title}
          maxLength={80}
          onChange={(e) => update({ ...draft, title: e.target.value })}
          className="min-w-24 flex-1 font-semibold sm:max-w-xs"
        />
        <div className="flex items-center gap-1 sm:ml-auto">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="ย้อนกลับ"
            title="ย้อนกลับ"
            disabled={!past.length}
            onClick={() => step(true)}
          >
            <Undo2 />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="ทำซ้ำ"
            title="ทำซ้ำ"
            disabled={!future.length}
            onClick={() => step(false)}
          >
            <Redo2 />
          </Button>
        </div>
        <div className="flex flex-wrap gap-1 max-sm:w-full">
          <input
            type="file"
            accept=".json"
            hidden
            ref={file}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                if (f.size > 256000) throw Error();
                load({ ...readMission(JSON.parse(await f.text())), slug: 'local-' + crypto.randomUUID() });
              } catch {
                report('เปิดไม่ได้ เลือกไฟล์ .mission.json จาก Studio ที่ไม่เกิน 250 KB');
              }
            }}
          />
          <Button variant="outline" size="sm" onClick={() => file.current?.click()}>
            <FolderOpen />
            เปิดไฟล์
          </Button>
          <Button variant="outline" size="sm" onClick={() => finish(true)}>
            <Download />
            ส่งให้เพื่อน
          </Button>
          <Button size="sm" className="max-sm:ml-auto" onClick={() => finish(false)}>
            บันทึกและฝึกบิน
          </Button>
        </div>
      </header>
      {error && (
        <p role="alert" className="bg-surface p-2 text-center text-destructive">
          {error}
        </p>
      )}
      <div className="flex min-h-0 flex-1 flex-col bg-surface lg:flex-row">
        <section className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-[#121820]">
          {isPlan ? (
            plan
          ) : (
            <GLBoundary fallback={plan} onFail={() => fallback(true)}>
              <Suspense
                fallback={<p className="grid size-full place-items-center text-white">กำลังเปิดสนาม 3D…</p>}
              >
                <Viewport
                  key={reset}
                  studio={{ top, moving: moving && !preview, payload: kitPayload(draft.kit) }}
                  cfg={cfg}
                  mat={standard ? undefined : mat}
                  selected={preview ? null : selected}
                  snap={0}
                  onSelect={(v) => {
                    if (!preview) choose(v);
                  }}
                  onMove={relocate}
                  onAdd={add}
                  onRotate={() => {}}
                  onFallback={() => fallback(true)}
                />
              </Suspense>
            </GLBoundary>
          )}
          <div className="absolute inset-x-3 top-3 z-20 flex justify-between gap-1">
            <div className="flex gap-1">
              {!isPlan && (
                <>
                  <Button size="sm" variant="secondary" onClick={() => angle(!top)}>
                    {top ? 'มุม 3D' : 'มองจากบน'}
                  </Button>
                  <Button
                    aria-label="จัดกล้องให้เห็นทั้งสนาม"
                    title="จัดกล้องให้เห็นทั้งสนาม"
                    size="icon-sm"
                    variant="secondary"
                    onClick={() => recenter((n) => n + 1)}
                  >
                    <Maximize2 />
                  </Button>
                </>
              )}
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                focus(!preview);
                move(false);
              }}
            >
              <Eye />
              {preview ? 'กลับไปแก้ไข' : 'ดูตัวอย่าง'}
            </Button>
          </div>
          {!preview && (missing.names.length > 0 || missing.limit) && (
            <div className="absolute inset-x-0 bottom-12 z-20 flex flex-wrap justify-center gap-2">
              {missing.names.length > 0 && (
                <Button size="sm" variant="secondary" onClick={() => update({ ...draft, kit: missing.next })}>
                  เพิ่ม{missing.names.join(' และ ')}ให้โดรน
                </Button>
              )}
              {missing.limit && (
                <span className="rounded-xl bg-black/80 px-2 py-1 text-xs text-white">
                  เกินความจุหนึ่งเที่ยว · บอล 80 ลูก ลูกดอก 8 ลูก
                </span>
              )}
            </div>
          )}
          <div className="pointer-events-none absolute inset-x-2 bottom-3 z-20 text-center">
            <span className="inline-block squircle-xl bg-black/70 px-3 py-1.5 text-xs text-white">
              {moving && !preview
                ? 'แตะตำแหน่งใหม่ในสนาม'
                : isPlan
                  ? 'มุมบน 2D · แตะเพื่อเลือกของ'
                  : preview
                    ? 'ลากหมุนดูสนาม · เลื่อนเพื่อซูม'
                    : selected
                      ? 'ลากลูกศรเพื่อย้าย หรือกด “ย้ายตำแหน่ง”'
                      : '10 × 10 ม. · ลากเพื่อหมุนสนาม เลื่อนเพื่อซูม'}
            </span>
          </div>
        </section>
        {!preview && (
          <>
            <aside className={`flex h-[40dvh] min-h-0 flex-col border-line max-lg:border-t lg:order-first lg:h-full lg:border-r ${tab === 4 ? "lg:w-84" : "lg:w-65"}`}>
              <div className="flex flex-wrap gap-1 border-b border-line p-2">
                {tabs.map(([name, Icon], i) => (
                  <Button
                    key={name}
                    className={'flex-1 px-1 text-xs ' + (i === 3 ? 'lg:hidden' : '')}
                    variant={
                      tab === i ||
                      (tab === 3 && i === 0 && typeof window !== 'undefined' && window.innerWidth >= 1024)
                        ? 'secondary'
                        : 'ghost'
                    }
                    size="sm"
                    onClick={() => panel(i)}
                  >
                    <Icon />
                    {name}
                  </Button>
                ))}
              </div>
              <div className="grid min-h-0 content-start gap-3 overflow-y-auto p-3">
                {tab === 3 ? (
                  <>
                    <div className="lg:hidden">{inspector}</div>
                    <div className="hidden lg:grid gap-3">{library}</div>
                  </>
                ) : (
                  library
                )}
              </div>
            </aside>
            <aside className="hidden w-65 overflow-y-auto border-l border-line p-4 lg:block">
              <h2 className="mb-4 font-semibold">ปรับแต่งสนาม</h2>
              {inspector}
            </aside>
          </>
        )}
      </div>
    </>
  );
}
