'use client';
import { useCallback, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  ArrowLeft,
  Copy,
  Download,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Plus,
  RotateCcw,
  Undo2,
  Redo2,
  Upload,
  Trash2,
  Gamepad2,
  CodeXml,
  Layers,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  blueprintMass,
  blueprintIssues,
  createModule,
  moduleKinds,
  moduleLabels,
  rcsaBlueprint,
  type DroneBlueprint,
  type DroneModule,
  type ModuleKind,
  type Vec3,
} from './blueprint';
import { importAsset } from './assets';
import { packWorkspace, unpackWorkspace, downloadArchive } from './archive';
import { mountPoints, transformGroup, snapToMount } from './transforms';
import { accessorySize, isAccessory, mountedAt, navigationLightSpots, rcsaPlacements, type AccessoryKind } from './accessories';
import { useBlueprint } from './useBlueprint';
import { ProjectSync } from './ProjectSync';
const Scene = dynamic(
  () => import('./DesignerScene').then((m) => m.DesignerScene),
  {
    ssr: false,
    loading: () => (
      <div className="grid h-full place-items-center">กำลังเปิดโต๊ะ 3D…</div>
    ),
  },
);
const field =
  'min-h-9 min-w-0 w-full squircle-xl border border-line bg-canvas px-2 text-sm';
export function DroneDesigner({ onBack }: { onBack: () => void }) {
  const { blueprint, update, ready } = useBlueprint();
  const [selected, setSelected] = useState('frame');
  const [mode, setMode] = useState<'translate' | 'rotate' | 'scale'>(
    'translate',
  );
  const [snap, setSnap] = useState(true);
  const [xray, setXray] = useState(false);
  const [explode, setExplode] = useState(false);
  const [center, setCenter] = useState(true);
  const [message, setMessage] = useState('');
  const [view, setView] = useState<'free' | 'top' | 'front' | 'side'>('free');
  const past = useRef<DroneBlueprint[]>([]);
  const future = useRef<DroneBlueprint[]>([]);
  const file = useRef<HTMLInputElement>(null);
  const projectFile = useRef<HTMLInputElement>(null);
  const commit = useCallback(
    (next: DroneBlueprint) => {
      try {
        past.current.push(structuredClone(blueprint));
        past.current = past.current.slice(-100);
        future.current = [];
        update(next);
        setMessage('บันทึกในเครื่องแล้ว');
      } catch (error) {
        setMessage(String(error));
      }
    },
    [blueprint, update],
  );
  const patch = (change: Partial<DroneModule>) =>
    commit({
      ...blueprint,
      modules: blueprint.modules.map((m) =>
        m.id === selected
          ? {
              ...m,
              ...change,
              ...(change.capacity !== undefined
                ? { loaded: Math.min(m.loaded, change.capacity) }
                : {}),
            }
          : m,
      ),
    });
  const item = blueprint.modules.find((m) => m.id === selected);
  const mass = blueprintMass(blueprint);
  const issues = blueprintIssues(blueprint);
  const mounts = mountPoints(blueprint, selected);
  const add = (kind: ModuleKind) => {
    const m = createModule(kind);
    // ชิ้นเสริมไปอยู่ตรงจุดยึดจริงบนลำ ชิ้นอื่นวางใต้ลำให้เลื่อนเอง
    const spot = isAccessory(kind) ? rcsaPlacements[kind] : null;
    m.position = spot ? mountedAt(kind as AccessoryKind, spot.origin, spot.rotation) : [0, -0.045, 0];
    if (spot) m.rotation = spot.rotation;
    commit({ ...blueprint, modules: [...blueprint.modules, m] });
    setSelected(m.id);
  };
  const undo = () => {
    const previous = past.current.pop();
    if (previous) {
      future.current.push(blueprint);
      update(previous);
    }
  };
  const redo = () => {
    const next = future.current.pop();
    if (next) {
      past.current.push(blueprint);
      update(next);
    }
  };
  const preset = (kind: 'cargo' | 'shooter' | 'needle') => {
    // ตำแหน่งและพอร์ตตามลำจริง: บอลใช้ PORT3/PORT6 ห้อยสองข้าง · ลูกดอก PORT4 ยิงหน้า PORT5 ยิงหลัง
    const spots = kind === 'cargo'
      ? [{ ...rcsaPlacements.cargoLeft, port: 3, name: 'ชุดปล่อยบอล ช่อง 1-2' }, { ...rcsaPlacements.cargoRight, port: 6, name: 'ชุดปล่อยบอล ช่อง 3-4' }]
      : kind === 'shooter'
        ? [{ ...rcsaPlacements.shooterFront, port: 4, name: 'ปืนลูกดอกหน้า' }, { ...rcsaPlacements.shooterBack, port: 5, name: 'ปืนลูกดอกหลัง' }]
        : [{ ...rcsaPlacements.needle, port: 0, name: 'เข็มเจาะลูกโป่ง' }];
    const added = spots.map((spot) => ({
      ...createModule(kind),
      name: spot.name,
      port: spot.port,
      rotation: spot.rotation,
      position: mountedAt(kind, spot.origin, spot.rotation),
    }));
    const a = added[0];
    const modules = [...blueprint.modules, ...added];
    commit({ ...blueprint, modules });
    setSelected(a.id);
  };
  /** ไฟนำทางแบบอากาศยาน: หน้าซ้ายแดง หน้าขวาเขียว ท้ายขาว */
  const navigationLights = () => {
    const lamps = navigationLightSpots.map(({ name, color, origin, yaw }) => {
      const rotation: Vec3 = [Math.PI, yaw, 0];
      return {
        ...createModule('led'), name, color, ledCount: 3, massKg: 0.003,
        size: accessorySize('led', 3), rotation, position: mountedAt('led', origin, rotation),
      };
    });
    commit({ ...blueprint, modules: [...blueprint.modules, ...lamps] });
    setSelected(lamps[0].id);
  };
  const lightShade = () => {
    const shade = { ...createModule('shade'), position: mountedAt('shade', rcsaPlacements.shade.origin), massKg: 0.008 };
    commit({ ...blueprint, modules: [...blueprint.modules, shade] });
    setSelected(shade.id);
  };
  const numeric = (
    key: keyof DroneModule,
    label: string,
    step = 0.01,
    factor = 1,
  ) => (
    <label className="grid gap-1 text-xs" key={key}>
      {label}
      <input
        className={field}
        type="number"
        step={step}
        value={Number(item?.[key]) * factor}
        onChange={(e) => {
          const n = e.currentTarget.valueAsNumber;
          if (Number.isFinite(n)) patch({ [key]: n / factor });
        }}
        disabled={item?.locked}
      />
    </label>
  );
  const vector = (
    key: 'position' | 'rotation' | 'size' | 'pivot',
    label: string,
    factor = 1000,
  ) => (
    <fieldset className="grid gap-1">
      <legend className="mb-1 text-xs font-semibold">{label}</legend>
      <div className="grid grid-cols-3 gap-1">
        {['X', 'Y', 'Z'].map((axis, i) => (
          <label
            key={axis}
            className="min-w-0 text-[10px] text-muted-foreground"
          >
            {axis}
            <input
              aria-label={`${label} ${axis}`}
              type="number"
              className={field}
              step={key === 'rotation' ? 5 : 1}
              value={Number(((item?.[key][i] ?? 0) * factor).toFixed(2))}
              disabled={item?.locked}
              onChange={(e) => {
                if (!item || !Number.isFinite(e.currentTarget.valueAsNumber))
                  return;
                const value = [...item[key]] as Vec3;
                value[i] = e.currentTarget.valueAsNumber / factor;
                patch({ [key]: value });
              }}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
  return (
    <main
      className="fixed inset-0 z-40 flex h-dvh flex-col overflow-hidden bg-canvas"
      data-drone-designer
    >
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft />
          สำรวจ/ฝึกประกอบ
        </Button>
        <input
          aria-label="ชื่อโดรน"
          className={`${field} max-w-64 font-semibold`}
          value={blueprint.name}
          onChange={(e) =>
            commit({ ...blueprint, name: e.target.value || 'โดรนของฉัน' })
          }
        />
        <Button
          size="icon-sm"
          variant="ghost"
          title="Undo"
          onClick={undo}
          disabled={!past.current.length}
        >
          <Undo2 />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          title="Redo"
          onClick={redo}
          disabled={!future.current.length}
        >
          <Redo2 />
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => projectFile.current?.click()}
        >
          <Upload />
          เปิดลำ
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void packWorkspace(blueprint)
              .then((bytes) => downloadArchive(blueprint.name, bytes))
              .catch((error) => setMessage(String(error)))
          }
        >
          <Download />
          บันทึก .droneproj
        </Button>
        <Link
          href="/studio"
          className="ml-auto inline-flex min-h-9 items-center gap-1 squircle-xl border border-line px-3 text-sm"
        >
          <CodeXml className="size-4" />
          ใช้ใน Studio
        </Link>
        <Link
          href="/simulator?custom=1&notour=1"
          className="inline-flex min-h-9 items-center gap-1 squircle-xl bg-emphasis px-3 text-sm text-emphasis-foreground"
        >
          <Gamepad2 className="size-4" />
          ทดลองบิน
        </Link>
      </header>
      <div className="grid min-h-0 flex-1 auto-rows-max grid-cols-1 overflow-y-auto lg:auto-rows-auto lg:grid-cols-[14rem_minmax(0,1fr)_20rem] lg:overflow-hidden">
        <aside className="min-h-0 space-y-3 overflow-y-auto border-r border-line p-3">
          <h2 className="font-bold">คลังชิ้นส่วน</h2>
          <div className="grid grid-cols-2 gap-1 lg:grid-cols-1">
            {moduleKinds.map((kind) => (
              <Button
                key={kind}
                variant="outline"
                size="sm"
                className="justify-start"
                onClick={() => add(kind)}
                disabled={!ready || blueprint.modules.length >= 100}
              >
                <Plus />
                {moduleLabels[kind]}
              </Button>
            ))}
          </div>
          <h3 className="pt-3 text-sm font-semibold">ติดตั้งเป็นชุด</h3>
          {(['cargo', 'shooter', 'needle'] as const).map((kind) => (
            <Button
              key={kind}
              variant="outline"
              size="sm"
              className="mr-1 mt-1"
              onClick={() => preset(kind)}
            >
              {moduleLabels[kind]}
            </Button>
          ))}
          <Button variant="outline" size="sm" className="mr-1 mt-1" onClick={navigationLights}>
            ไฟ LED นำทาง
          </Button>
          <Button variant="outline" size="sm" className="mr-1 mt-1" onClick={lightShade}>
            ฝาครอบบังแสง
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => file.current?.click()}
          >
            <Upload />
            นำเข้า GLB / STL
          </Button>
          <p className="text-xs text-muted-foreground">
            ไม่เกิน 20 MB ต่อโมเดล · ปรับขนาดเป็นมิลลิเมตรใน Inspector
          </p>
          <h3 className="pt-3 font-semibold">
            ชิ้นส่วนในลำ ({blueprint.modules.length})
          </h3>
          {blueprint.modules.map((m) => (
            <button
              key={m.id}
              className={`flex min-h-9 w-full items-center gap-2 squircle-xl px-2 text-left text-xs ${selected === m.id ? 'bg-emphasis text-emphasis-foreground' : 'hover:bg-surface-2'}`}
              onClick={() => setSelected(m.id)}
            >
              <span className="min-w-0 flex-1 truncate">{m.name}</span>
              {m.port > 0 && <span>P{m.port}</span>}
              {m.locked && <Lock className="size-3" />}
              {!m.visible && <EyeOff className="size-3" />}
            </button>
          ))}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => commit(rcsaBlueprint(crypto.randomUUID()))}
          >
            <RotateCcw />
            ใช้แม่แบบ RCSA EDU
          </Button>
        </aside>
        <section
          className="flex min-h-[28rem] min-w-0 flex-col lg:min-h-0"
          aria-label="พื้นที่แต่งโดรนสามมิติ"
        >
          <div className="flex shrink-0 flex-wrap gap-1 border-b border-line p-2">
            {(
              [
                ['translate', 'ย้าย'],
                ['rotate', 'หมุน'],
                ['scale', 'ขนาด'],
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                size="sm"
                variant={mode === value ? 'default' : 'ghost'}
                onClick={() => setMode(value)}
              >
                {label}
              </Button>
            ))}
            <label className="flex items-center gap-1 px-2 text-xs">
              <input
                type="checkbox"
                checked={snap}
                onChange={(e) => setSnap(e.target.checked)}
              />
              Snap 5 มม.
            </label>
            <Button
              size="sm"
              variant={xray ? 'default' : 'ghost'}
              onClick={() => setXray(!xray)}
            >
              X-ray
            </Button>
            <Button
              size="sm"
              variant={explode ? 'default' : 'ghost'}
              onClick={() => setExplode(!explode)}
            >
              <Layers />
              แยกชิ้น
            </Button>
            <Button
              size="sm"
              variant={center ? 'default' : 'ghost'}
              onClick={() => setCenter(!center)}
            >
              จุดศูนย์ถ่วง
            </Button>
          </div>
          <div className="flex shrink-0 flex-wrap gap-1 border-b border-line px-2 py-1">
            {(['free', 'top', 'front', 'side'] as const).map((v) => (
              <Button
                key={v}
                size="sm"
                variant={view === v ? 'default' : 'ghost'}
                onClick={() => setView(v)}
              >
                {
                  {
                    free: 'อิสระ',
                    top: 'ด้านบน',
                    front: 'ด้านหน้า',
                    side: 'ด้านข้าง',
                  }[v]
                }
              </Button>
            ))}
          </div>
          <div className="min-h-[24rem] flex-1 lg:min-h-0">
            <Scene
              blueprint={blueprint}
              selected={selected}
              mode={mode}
              snap={snap}
              xray={xray}
              explode={explode ? 0.8 : 0}
              center={center}
              view={view}
              onSelect={setSelected}
              onTransform={(change) => {
                if (item) commit(transformGroup(blueprint, item.id, change));
              }}
            />
          </div>
          <div className="grid shrink-0 grid-cols-3 gap-2 border-t border-line bg-surface p-3 text-xs">
            <span>
              น้ำหนักรวม <b>{(mass.massKg * 1000).toFixed(1)} g</b>
            </span>
            <span>
              แรงยก/น้ำหนัก <b>{mass.thrustRatio.toFixed(2)}×</b>
            </span>
            <span>
              CG{' '}
              <b>
                {mass.center.map((n) => (n * 1000).toFixed(1)).join(', ')} mm
              </b>
            </span>
          </div>
        </section>
        <aside
          className="min-h-0 space-y-4 overflow-y-auto border-l border-line p-3"
          aria-label="คุณสมบัติชิ้นส่วน"
        >
          {ready && <ProjectSync blueprint={blueprint} onLoad={commit} />}
          {item ? (
            <>
              <div className="flex items-center justify-between">
                <h2 className="font-bold">Inspector</h2>
                <span className="text-xs text-muted-foreground">
                  {item.measured ? 'วัดจริง' : 'ค่าประมาณ'}
                </span>
              </div>
              <input
                aria-label="ชื่อชิ้นส่วน"
                className={field}
                value={item.name}
                onChange={(e) =>
                  patch({ name: e.target.value || moduleLabels[item.kind] })
                }
              />
              <div className="flex gap-1">
                <Button
                  size="icon-sm"
                  variant="outline"
                  title="ทำซ้ำ"
                  onClick={() => {
                    const copy = {
                      ...structuredClone(item),
                      id: crypto.randomUUID(),
                      name: item.name + ' สำเนา',
                      position: [
                        item.position[0] + 0.01,
                        item.position[1],
                        item.position[2],
                      ] as Vec3,
                    };
                    commit({
                      ...blueprint,
                      modules: [...blueprint.modules, copy],
                    });
                    setSelected(copy.id);
                  }}
                >
                  <Copy />
                </Button>
                <Button
                  size="icon-sm"
                  variant="outline"
                  title="แสดง/ซ่อน"
                  onClick={() => patch({ visible: !item.visible })}
                >
                  {item.visible ? <Eye /> : <EyeOff />}
                </Button>
                <Button
                  size="icon-sm"
                  variant="outline"
                  title="ล็อกชิ้นส่วน"
                  onClick={() => patch({ locked: !item.locked })}
                >
                  {item.locked ? <Lock /> : <Unlock />}
                </Button>
                <Button
                  size="icon-sm"
                  variant="outline"
                  title="สะท้อนซ้าย/ขวา"
                  onClick={() =>
                    patch({
                      position: [
                        -item.position[0],
                        item.position[1],
                        item.position[2],
                      ],
                    })
                  }
                >
                  ↔
                </Button>
                <Button
                  size="icon-sm"
                  variant="outline"
                  title="ลบชิ้นส่วน"
                  disabled={item.locked}
                  onClick={() => {
                    commit({
                      ...blueprint,
                      modules: blueprint.modules.filter(
                        (m) => m.id !== item.id,
                      ),
                    });
                    setSelected('');
                  }}
                >
                  <Trash2 />
                </Button>
              </div>
              <label className="grid gap-1 text-xs">
                หน้าที่
                <select
                  className={field}
                  value={item.kind}
                  onChange={(e) =>
                    patch({ kind: e.target.value as ModuleKind })
                  }
                >
                  {moduleKinds.map((kind) => (
                    <option key={kind} value={kind}>
                      {moduleLabels[kind]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-xs">
                ชื่อกลุ่ม (ลาก gizmo เพื่อย้ายพร้อมกัน)
                <input
                  className={field}
                  value={item.group}
                  onChange={(e) => patch({ group: e.target.value })}
                />
              </label>
              <label className="grid gap-1 text-xs">
                ยึดตรงจุดติดตั้ง
                <select
                  className={field}
                  value=""
                  onChange={(e) => {
                    const mount = mounts[Number(e.target.value)];
                    if (mount) patch({ position: snapToMount(item, mount) });
                  }}
                >
                  <option value="">เลือกจุดยึดบนชิ้นอื่น…</option>
                  {mounts.map((m, i) => (
                    <option key={i} value={i}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
              {vector('position', 'ตำแหน่ง (มม.)')}
              {vector('rotation', 'มุมติดตั้ง (องศา)', 180 / Math.PI)}
              {vector('size', 'ขนาด (มม.)')}
              {numeric('massKg', 'น้ำหนักชิ้นส่วน (กรัม)', 1, 1000)}
              <label className="grid gap-1 text-xs">
                สี
                <input
                  type="color"
                  className={field}
                  value={item.color}
                  onChange={(e) => patch({ color: e.target.value })}
                />
              </label>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={item.measured}
                  onChange={(e) => patch({ measured: e.target.checked })}
                />
                ใช้ค่าที่วัดจากลำจริงแล้ว
              </label>
              <label className="grid gap-1 text-xs">
                PORT ที่ควบคุม
                <select
                  className={field}
                  value={item.port}
                  onChange={(e) => patch({ port: Number(e.target.value) })}
                >
                  <option value={0}>ไม่ต่อ / โครงสร้าง</option>
                  {[1, 2, 3, 4, 5, 6].map((port) => (
                    <option key={port} value={port}>
                      PORT{port}
                    </option>
                  ))}
                </select>
              </label>
              {['servo', 'cargo', 'shooter'].includes(item.kind) && (
                <section className="space-y-2 border-t border-line pt-3">
                  <h3 className="font-semibold">ทดสอบกลไก 3D บนโต๊ะ</h3>
                  {vector('pivot', 'จุดหมุน (มม.)')}
                  <select
                    className={field}
                    aria-label="แกนหมุน"
                    value={item.axis}
                    onChange={(e) =>
                      patch({ axis: e.target.value as 'x' | 'y' | 'z' })
                    }
                  >
                    {['x', 'y', 'z'].map((a) => (
                      <option key={a}>{a}</option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    {numeric('minPulse', 'พัลส์ต่ำสุด (µs)', 10)}
                    {numeric('maxPulse', 'พัลส์สูงสุด (µs)', 10)}
                    {numeric('minAngle', 'มุมต่ำสุด (°)', 1)}
                    {numeric('maxAngle', 'มุมสูงสุด (°)', 1)}
                    {numeric('speedDegSec', 'ความเร็ว (°/s)', 1)}
                  </div>
                  <label className="grid gap-1 text-xs">
                    พัลส์ {item.pulse} µs
                    <input
                      type="range"
                      min={item.minPulse}
                      max={item.maxPulse}
                      step={5}
                      value={item.pulse}
                      onChange={(e) => patch({ pulse: Number(e.target.value) })}
                    />
                  </label>
                  <code className="block break-all squircle-xl bg-surface-2 p-2 text-xs">
                    drone.servoRelease(PORT{item.port || 'x'}, {item.pulse});
                  </code>
                </section>
              )}
              {['cargo', 'shooter'].includes(item.kind) && (
                <div className="grid grid-cols-2 gap-2">
                  {numeric('capacity', 'ความจุ', 1)}
                  {numeric('loaded', 'บรรจุแล้ว', 1)}
                  {numeric('itemMassKg', 'น้ำหนักต่อลูก (g)', 0.1, 1000)}
                  {numeric('itemRadiusM', 'รัศมีลูก (mm)', 1, 1000)}
                  {item.kind === 'shooter' && (
                    <>
                      {numeric('muzzleVelocity', 'ความเร็วกระสุน (m/s)', 0.1)}
                      {numeric('reloadMs', 'บรรจุใหม่ (ms)', 10)}
                    </>
                  )}
                </div>
              )}
              {item.kind === 'motor' && (
                <>
                  {numeric('thrustN', 'แรงยกสูงสุด (N)', 0.1)}
                  <select
                    aria-label="ทิศหมุน"
                    className={field}
                    value={item.spin}
                    onChange={(e) =>
                      patch({ spin: e.target.value as 'cw' | 'ccw' })
                    }
                  >
                    <option value="cw">CW</option>
                    <option value="ccw">CCW</option>
                  </select>
                </>
              )}
              {item.kind === 'led' && numeric('ledCount', 'จำนวน LED', 1)}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              เลือกชิ้นส่วนในลำหรือในรายการเพื่อปรับแต่ง
            </p>
          )}
          <section className="space-y-2 border-t border-line pt-3">
            <h3 className="font-semibold">การตอบสนองของลำ</h3>
            <label className="grid gap-1 text-xs">
              แรงต้าน (kg/m)
              <input
                type="number"
                min="0"
                max="10"
                step="0.01"
                className={field}
                value={blueprint.drag}
                onChange={(e) => {
                  if (Number.isFinite(e.currentTarget.valueAsNumber))
                    commit({
                      ...blueprint,
                      drag: e.currentTarget.valueAsNumber,
                    });
                }}
              />
            </label>
            <label className="grid gap-1 text-xs">
              มอเตอร์ตอบสนอง (ms)
              <input
                type="number"
                min="1"
                max="2000"
                className={field}
                value={blueprint.motorResponseMs}
                onChange={(e) => {
                  if (Number.isFinite(e.currentTarget.valueAsNumber))
                    commit({
                      ...blueprint,
                      motorResponseMs: e.currentTarget.valueAsNumber,
                    });
                }}
              />
            </label>
            <p className="text-xs text-muted-foreground">
              ใช้ค่าจากการชั่งและวัดแรงยกของลำจริง · ค่าตั้งต้นเป็นค่าประมาณสำหรับทดลอง
            </p>
          </section>
          <section className="space-y-2 border-t border-line pt-3">
            <h3 className="font-semibold">การต่อ PORT</h3>
            {blueprint.modules
              .filter((m) => m.port)
              .map((m) => (
                <button
                  key={m.id}
                  className="block w-full text-left text-xs"
                  onClick={() => setSelected(m.id)}
                >
                  PORT{m.port} → {m.name}
                </button>
              ))}
            {issues.map((issue, i) => (
              <p key={i} className="text-xs text-destructive">
                {issue}
              </p>
            ))}
          </section>
        </aside>
      </div>
      <p
        role="status"
        className="shrink-0 border-t border-line px-3 py-1 text-xs text-muted-foreground"
      >
        {message ||
          'บันทึกอัตโนมัติ · ลากเพื่อหมุนมุมมอง · คลิกชิ้นส่วนเพื่อเลือก · หน่วยขนาดใน Inspector เป็นมิลลิเมตร'}
      </p>
      <input
        ref={file}
        type="file"
        accept=".glb,.stl"
        className="sr-only"
        onChange={async (e) => {
          const selectedFile = e.target.files?.[0];
          e.target.value = '';
          if (!selectedFile) return;
          try {
            const asset = await importAsset(selectedFile);
            const m = {
              ...createModule('decoration'),
              asset: asset.hash,
              name: asset.name,
            };
            commit({ ...blueprint, modules: [...blueprint.modules, m] });
            setSelected(m.id);
          } catch (error) {
            setMessage(String(error));
          }
        }}
      />
      <input
        ref={projectFile}
        type="file"
        accept=".droneproj,.json"
        className="sr-only"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try {
            if (f.size > 100 * 1024 * 1024) throw new Error('ไฟล์ใหญ่เกิน 100 MB');
            const archive = await unpackWorkspace(
              new Uint8Array(await f.arrayBuffer()),
            );
            commit(archive.blueprint);
          } catch (error) {
            setMessage(String(error));
          }
        }}
      />
    </main>
  );
}
