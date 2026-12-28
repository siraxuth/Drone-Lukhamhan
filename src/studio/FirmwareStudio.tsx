'use client';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  Archive,
  ArrowDownToLine,
  Check,
  ChevronRight,
  CircuitBoard,
  Cpu,
  FileJson,
  Gamepad2,
  History,
  LoaderCircle,
  Redo2,
  RotateCcw,
  Search,
  Undo2,
  Upload,
  Wrench,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Dialog, DialogTitle, DialogDescription, DialogContent } from '@/components/ui/dialog';
import { EquipmentPreview } from './EquipmentPreview';
import type { PracticeKit } from '@/flight/practice-kit';
import { defaultConfig, type StudioConfig } from './catalog';
import { useStudioLocale } from './studio-locale';
import { fcFields, nanoFields } from './firmware-fields';
import {
  fcFlashPlan,
  flightSamples,
  initialExtra,
  readExtra,
  readProfile,
  stable,
  tuneFiles,
  type FcStatus,
  type FcFlashPlan,
  type Field,
  type Profile,
} from './firmware-profiles';
import { flashNanoAuto, readHex, readNanoAuto, type Port } from './serial';
import { flashE01 } from './e01-flash';

type Props = {
  chrome: 'light' | 'dark' | 'custom';
  quick: boolean;
  setQuick: (quick: boolean) => void;
  config: StudioConfig;
  files: Record<string, string>;
  apply: (config: StudioConfig, files: Record<string, string>) => void;
  view: (file: string, line: string) => void;
  insert: (statement: string) => Promise<void>;
  storage: string;
  kit: PracticeKit;
  port: Port | null;
  ports: ReactNode;
  busy: boolean;
  setBusy: (value: boolean) => void;
  upload: () => Promise<boolean>;
  notice: string;
  progress: number;
};
const input = 'h-9 min-w-0 squircle-xl border border-line bg-surface px-2 text-sm';
const label = 'text-xs font-medium text-muted-foreground';
const devices = [
  ['fc', 'Flight Controller', Cpu],
  ['nano', 'Arduino Nano', CircuitBoard],
  ['remote', 'E01 Remote', Gamepad2],
] as const;
type Device = (typeof devices)[number][0];
const presets = [
  'Studio Stable',
  'Factory',
  'Training',
  'Precision',
  'Low Altitude',
  'Servo Mission',
  'Competition',
  'Custom',
];
function download(name: string, data: Uint8Array | string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([data as BlobPart]));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}
const now = () => new Date().toISOString().replace(/[:.]/g, '-');
function Setting({
  field: f,
  value,
  set,
  advanced,
}: {
  field: Field;
  value: number;
  set: (n: number) => void;
  advanced: boolean;
}) {
  const t = useStudioLocale(),
    title = t(f.th, f.en);
  const [draft, write] = useState(String(value));
  useEffect(() => write(String(value)), [value]);
  const toggle = f.max === 1 && f.min === 0;
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-line py-3">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        {advanced && <code className="break-all text-xs text-muted-foreground">{f.key}</code>}
      </div>
      <div className="flex items-center gap-2">
        {toggle ? (
          <Switch aria-label={title} checked={!!value} onCheckedChange={(v) => set(Number(v))} />
        ) : (
          <>
            <input
              className="hidden w-24 accent-current xl:block"
              aria-label={title + ' slider'}
              type="range"
              min={f.min}
              max={f.max}
              step={f.step}
              value={value}
              onChange={(e) => set(e.target.valueAsNumber)}
            />
            <Input
              className="h-8 w-24 text-right tabular-nums"
              aria-label={title}
              type="number"
              value={draft}
              min={f.min}
              max={f.max}
              step={f.step}
              onChange={(e) => {
                write(e.target.value);
                if (e.target.value && e.target.validity.valid) set(e.target.valueAsNumber);
              }}
              onBlur={() => write(String(value))}
            />
            <span className="w-10 text-xs text-muted-foreground">{f.unit}</span>
          </>
        )}
        <Button
          size="icon-sm"
          variant="ghost"
          disabled={value === f.initial}
          aria-label={t('คืนค่า ', 'Reset ') + title}
          onClick={() => set(f.initial)}
        >
          <RotateCcw />
        </Button>
      </div>
    </div>
  );
}

export function FirmwareStudio(props: Props) {
  const { config, files, apply, port, busy, setBusy, storage, quick, setQuick } = props;
  const t = useStudioLocale(),
    bridge = typeof window !== 'undefined' ? window.droneStudioDesktop : undefined;
  const [device, setDevice] = useState<Device>(bridge ? 'fc' : 'nano');
  const [group, setGroup] = useState('all'),
    [advanced, setAdvanced] = useState(false),
    [search, filter] = useState('');
  const [fc, setFc] = useState<FcStatus>(),
    [progress, setProgress] = useState(0),
    [message, say] = useState(''),
    [error, fail] = useState('');
  const [rows, setRows] = useState<number[][]>([]),
    [channel, setChannel] = useState(10);
  const [confirm, ask] = useState<{ label: string; job: () => Promise<string> }>();
  const [saved, setSaved] = useState<string[]>([]),
    [history, setHistory] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [done, finish] = useState<Partial<Record<Device, string>>>({});
  const [uploading, setUploading] = useState(false);
  const logKey = storage + ':firmware-log',
    profileKey = storage + ':firmware-profile:';
  const active = useRef(false);
  const [initial] = useState(() => ({ files, config }));
  const [profile, change] = useState<Profile>(() => {
    const first: Profile = {
      version: 1,
      mode: 'install',
      fc: stable,
      nano: config,
      extra: initialExtra,
      remote: 'keep',
    };
    try {
      return readProfile({
        ...first,
        extra: readExtra(files),
        ...JSON.parse(localStorage.getItem(storage + ':fc-draft') ?? '{}'),
        nano: config,
      });
    } catch {
      return first;
    }
  });
  const [preset, setPreset] = useState(() =>
    profile.mode === 'install' &&
    profile.remote === 'keep' &&
    JSON.stringify(profile.nano) === JSON.stringify(defaultConfig) &&
    JSON.stringify(profile.extra) === JSON.stringify(initialExtra)
      ? 'Studio Stable'
      : 'Custom',
  );
  const [undo, past] = useState<Profile[]>([]),
    [redo, future] = useState<Profile[]>([]);
  const [serialFile, setSerialFile] = useState<File>();
  const fields = device === 'fc' ? fcFields : nanoFields;
  const names: Record<string, string> = {
    all: t('ทั้งหมด', 'All settings'),
    height: t('ความสูง', 'Altitude'),
    xy: 'Position Hold',
    sound: t('เสียงและบันทึก', 'Sound & logs'),
    motion: t('การเคลื่อนที่', 'Motion'),
    yaw: t('การหมุน', 'Yaw'),
    land: t('ลงจอด', 'Landing'),
    servo: 'Servo',
    outputs: 'LED · Buzzer · Serial',
    keys: t('ปุ่มรีโมต', 'Remote keys'),
    logs: 'Flight Log',
    backups: t('สำรองและกู้คืน', 'Backups'),
    history: t('ประวัติ', 'History'),
    profiles: t('โปรไฟล์', 'Profiles'),
  };
  const categories =
    device === 'fc'
      ? ['all', 'height', 'xy', 'sound', 'logs', 'backups']
      : device === 'nano'
        ? ['all', 'motion', 'yaw', 'land', 'servo', 'outputs', 'keys', 'backups']
        : ['all'];
  const [servo, setServo] = useState(1);
  const [sequence, queue] = useState<string[]>([]);
  const shown = fields.filter((f) =>
    search
      ? [f.key, f.th, f.en].join(' ').toLowerCase().includes(search.toLowerCase())
      : group === 'all'
        ? (advanced ||
            f.max === 1 ||
            ['LOW_BRAKE_MS', 'MIN_HEIGHT_CM', 'speed', 'settle', 'stableMs'].includes(f.key)) &&
          !f.group.startsWith('port') &&
          f.group !== 'keys'
        : f.group === group || (group === 'servo' && f.group === 'port' + servo),
  );
  const fileDiff = useMemo(
    () =>
      Object.keys(files)
        .filter((k) => initial.files[k] !== files[k])
        .map((file) => {
          const before = (initial.files[file] ?? '').split('\n'),
            after = files[file].split('\n');
          const added = after
            .filter((l) => l.trim() && !before.includes(l) && !l.startsWith('// Studio tuning'))
            .slice(0, 30);
          return {
            file,
            added,
            removed: before
              .filter((l) => l.trim() && !after.includes(l) && !l.startsWith('// Studio tuning'))
              .slice(0, 30),
          };
        }),
    [initial, files],
  );
  const [diff, showDiff] = useState(false);
  const fcChanges = fcFields.filter(
    (f) => profile.fc[f.key as keyof typeof stable] !== stable[f.key as keyof typeof stable],
  );
  const updateSaved = () =>
    setSaved(
      Object.keys(localStorage)
        .filter((k) => k.startsWith(profileKey))
        .map((k) => k.slice(profileKey.length)),
    );
  useEffect(() => {
    updateSaved();
    try {
      setHistory(JSON.parse(localStorage.getItem(logKey) ?? '[]'));
    } catch {}
  }, [storage]);
  function record(text: string) {
    const list = [new Date().toLocaleString() + ' · ' + text, ...history].slice(0, 80);
    setHistory(list);
    try {
      localStorage.setItem(logKey, JSON.stringify(list));
    } catch {
      fail(t('บันทึกประวัติไม่ได้', 'Could not save history'));
    }
  }
  function commit(next: Profile, direction: 'edit' | 'undo' | 'redo' = 'edit', title = 'Custom') {
    try {
      const p = readProfile(next);
      if (p.mode !== 'custom') p.fc = { ...stable };
      const nanoChanged = JSON.stringify([p.nano, p.extra]) !== JSON.stringify([profile.nano, profile.extra]);
      if (nanoChanged && !files['config.hpp'])
        throw Error(t('โหลดซอร์ส Nano ไม่สำเร็จ', 'Nano source unavailable'));
      if (nanoChanged) {
        const out = tuneFiles(files, p.nano, p.extra);
        apply(p.nano, out);
      }
      if (direction === 'undo') {
        past(undo.slice(0, -1));
        future([...redo, profile]);
      } else {
        past([...undo.slice(-49), profile]);
        future(direction === 'redo' ? redo.slice(0, -1) : []);
      }
      change(p);
      setPreset(title);
      finish({});
      fail('');
      say('');
      if (
        direction === 'edit' &&
        (title !== 'Custom' || nanoChanged || JSON.stringify(p.fc) !== JSON.stringify(profile.fc))
      ) {
        const diff = [
          ...fcFields.filter(
            (f) => profile.fc[f.key as keyof typeof stable] !== p.fc[f.key as keyof typeof stable],
          ),
          ...nanoFields.filter(
            (f) =>
              (profile.nano[f.key as keyof StudioConfig] ?? profile.extra[f.key]) !==
              (p.nano[f.key as keyof StudioConfig] ?? p.extra[f.key]),
          ),
        ];
        record(
          title +
            ' · ' +
            diff
              .map((f) => t(f.th, f.en))
              .join(', ')
              .slice(0, 250),
        );
      }
      localStorage.setItem(
        storage + ':fc-draft',
        JSON.stringify({ mode: p.mode, fc: p.fc, remote: p.remote }),
      );
    } catch (e) {
      fail(String(e));
    }
  }
  function selectPreset(title: string) {
    if (title === 'Custom') {
      commit({ ...profile, mode: 'custom' });
      return;
    }
    const p: Profile = {
      version: 1,
      mode: title === 'Factory' ? 'restore' : 'install',
      fc: { ...stable },
      nano: { ...defaultConfig },
      extra: { ...initialExtra },
      remote: 'keep',
    };
    if (title === 'Factory') p.remote = 'restore';
    if (title === 'Training') {
      p.extra.speed = 1;
      p.extra.settle = 700;
      p.nano.AUTO_LAND_HOLD_MS = 1000;
    }
    if (title === 'Precision') {
      p.extra.speed = 1;
      p.extra.settle = 600;
      p.nano.YAW_SETTLE_MS = 350;
    }
    if (title === 'Low Altitude') {
      p.mode = 'custom';
      p.nano.MIN_HEIGHT_CM = 25;
      p.nano.LAND_APPROACH_CM = 25;
    }
    if (title === 'Servo Mission') {
      p.nano.SERVO_MOVE_STEPS = 125;
      p.nano.SERVO_HOLD_FRAMES = 20;
    }
    if (title === 'Competition') {
      p.remote = 'install';
      p.extra.debug = 0;
    }
    commit(p, 'edit', title);
  }
  function value(f: Field) {
    return device === 'fc'
      ? Number(profile.fc[f.key as keyof typeof stable])
      : (profile.nano[f.key as keyof StudioConfig] ?? profile.extra[f.key]);
  }
  function update(items: Field[], n?: number) {
    const p = structuredClone(profile);
    for (const f of items) {
      const next = n ?? f.initial;
      if (device === 'nano' && /^key[0-9]+$/.test(f.key) && next) {
        const other = Object.keys(p.extra).find(
          (k) => /^key[0-9]+$/.test(k) && k !== f.key && p.extra[k] === next,
        );
        if (other) p.extra[other] = p.extra[f.key];
      }
      if (device === 'fc') {
        p.mode = 'custom';
        Object.assign(p.fc, { [f.key]: f.max === 1 ? !!next : next });
      } else if (f.key in defaultConfig) p.nano[f.key as keyof StudioConfig] = next;
      else p.extra[f.key] = next;
    }
    commit(p);
  }
  async function run(job: () => Promise<string>) {
    if (active.current || busy) return;
    active.current = true;
    ask(undefined);
    setBusy(true);
    setProgress(0);
    fail('');
    say(t('กำลังตรวจสอบ…', 'Checking…'));
    const stop = bridge?.onFcProgress?.((e) => {
      say(e.step);
      setProgress(e.percent);
    });
    try {
      const result = await job();
      say(result);
      record(result);
    } catch (e) {
      say('');
      fail(String(e));
      record(String(e));
    } finally {
      stop?.();
      setBusy(false);
      active.current = false;
    }
  }
  async function inspect() {
    setFc(undefined);
    setRows([]);
    const result = await bridge!.fcStatus!();
    setFc(result);
    return result;
  }
  async function write(action: FcFlashPlan['action'], backupId?: string) {
    if (!fc) throw Error('ตรวจ FC ก่อน');
    const result = await bridge!.fcFlash!(fcFlashPlan(fc, action, profile.fc, backupId));
    setFc(undefined);
    if (action !== 'backup') finish((v) => ({ ...v, fc: quick ? undefined : result.state }));
    const note =
      action === 'backup'
        ? t('สำรองแล้ว', 'Backed up')
        : result.changed
          ? t('ตรวจหลังรีบูตแล้ว', 'Verified after reboot')
          : t('ค่าเดิมตรงกันแล้ว', 'Already applied');
    try {
      await inspect();
    } catch (e) {
      return note + ' · ' + String(e);
    }
    return note + ' · ' + (result.backup ?? result.state);
  }
  const needPort = () => {
    if (!port) throw Error(t('เลือกพอร์ต USB ก่อน', 'Select a USB port'));
    return port;
  };
  const nanoBackup = async () => {
    const bytes = await readNanoAuto(needPort(), setProgress);
    download('Nano-' + now() + '.bin', bytes);
    localStorage.setItem(storage + ':nano-backup', JSON.stringify([...bytes]));
    return t('สำรอง Nano แล้ว', 'Nano backed up');
  };
  const restoreNano = async () => {
    const data = serialFile
      ? /\.hex$/i.test(serialFile.name)
        ? readHex(await serialFile.text())
        : new Uint8Array(await serialFile.arrayBuffer())
      : Uint8Array.from(
          JSON.parse(
            localStorage.getItem(storage + ':nano-backup') ??
              localStorage.getItem('drone-studio:nano-backup') ??
              '[]',
          ),
        );
    if (!data.length || data.length > 30720 || data.length % 128)
      throw Error(t('เลือกไฟล์สำรอง Nano ที่ถูกต้อง', 'Select a valid Nano backup'));
    await nanoBackup();
    await flashNanoAuto(needPort(), data, setProgress);
    return t('คืนค่า Nano และอ่านกลับตรงแล้ว', 'Nano restored and verified');
  };
  async function flashRemote(action: 'install' | 'restore') {
    await flashE01(
      needPort(),
      action,
      (n, s) => {
        say(s);
        setProgress(n);
      },
      (backup) => {
        localStorage.setItem(storage + ':e01-backup', JSON.stringify([...backup]));
        download('E01-' + now() + '.bin', backup);
      },
    );
    finish((v) => ({ ...v, remote: quick ? undefined : action }));
    return t('อ่านกลับ E01 ตรงแล้ว · เก็บค่าประจำเครื่องไว้', 'E01 verified · device settings preserved');
  }
  const tab = (next: Device) => {
    setDevice(next);
    setGroup('all');
    filter('');
    fail('');
    say('');
  };
  const connected = fc?.capabilities.stable
    ? 'Studio Stable'
    : fc?.state === 'stock'
      ? 'Factory'
      : fc?.state === 'custom'
        ? 'Studio Custom'
        : fc?.state === 'studio'
          ? 'Studio Legacy'
          : t('ไม่รู้จักรุ่น', 'Unknown image');
  const tools = (repair: boolean) => void run(() => bridge!.fcTools!(repair));
  const status = async () => {
    const d = await inspect();
    return d.serial + ' · ' + d.hash.slice(0, 12);
  };
  const saveProfile = () => {
    try {
      const key = name.trim();
      if (new TextEncoder().encode(profileKey + key).length > 180)
        throw Error(t('ชื่อโปรไฟล์ยาวเกินไป', 'Shorten the profile name'));
      if (!key) return;
      localStorage.setItem(profileKey + key, JSON.stringify(profile));
      updateSaved();
      record(t('บันทึกโปรไฟล์ ', 'Saved profile ') + key);
      setName('');
    } catch (e) {
      fail(String(e));
    }
  };
  const nanoBackups = (
    <>
      <Button disabled={!port} onClick={() => void run(nanoBackup)}>
        <Archive />
        {t('สำรอง Nano', 'Back up Nano')}
      </Button>
      <label className="block min-w-0 space-y-2 text-sm">
        {t('เลือกไฟล์ หรือเว้นว่างเพื่อใช้สำเนาล่าสุด', 'Choose file or use latest backup')}{' '}
        <input className="block w-full max-w-xs text-xs" type="file" accept=".bin,.hex" onChange={(e) => setSerialFile(e.target.files?.[0])} />
      </label>
      <Button
        disabled={!port}
        variant="outline"
        onClick={() => ask({ label: 'Restore Nano · ' + (serialFile?.name ?? 'Latest'), job: restoreNano })}
      >
        {t('คืนค่า Nano', 'Restore Nano')}
      </Button>
    </>
  );
  const ramControls = (
    <div className="space-y-2 border-t border-line pt-3">
      <h3 className="font-semibold">{t('ทดลองความสูงชั่วคราว', 'Temporary altitude test')}</h3>
      <p className={label}>{t('มีผลใน RAM จนกว่าจะรีบูต', 'RAM only until reboot')}</p>
      <div className="flex flex-wrap gap-2">
        {(['check', 'patch', 'restore'] as const).map((a, i) => (
          <Button
            key={a}
            variant="outline"
            disabled={!fc?.state}
            onClick={() => {
              const job = async () => {
                const s = await bridge!.fcLowAlt!(a, fc!.serial);
                return (
                  'RAM · ' +
                  (s.state === 'low'
                    ? '25 cm'
                    : s.state === 'stock'
                      ? '50 cm'
                      : t('ค่าไม่ครบ ให้รีบูต', 'Partial · reboot'))
                );
              };
              if (a === 'check') void run(job);
              else ask({ label: 'RAM · ' + (a === 'patch' ? '25 cm' : '50 cm'), job });
            }}
          >
            {[t('ตรวจ RAM', 'Read RAM'), '25 cm', '50 cm'][i]}
          </Button>
        ))}
      </div>
    </div>
  );
  const nanoUpload = (
    <Button
      disabled={!port || busy || !files['config.hpp']}
      onClick={() =>
        ask({
          label: 'Arduino Nano · ' + (port?.getPath?.() ?? 'USB'),
          job: async () => {
            await nanoBackup();
            setUploading(true);
            try {
              const ok = await props.upload();
              if (!ok) throw Error(t('อัปโหลดไม่สำเร็จ ตรวจข้อความใน Terminal', 'Upload failed · see Terminal'));
              finish((v) => ({ ...v, nano: 'Verified' }));
              return t('เขียน Nano และอ่านกลับตรงแล้ว', 'Nano verified');
            } finally {
              setUploading(false);
            }
          },
        })
      }
    >
      <Upload />
      {t('คอมไพล์และอัปโหลด', 'Compile and upload')}
    </Button>
  );
  const fcStatus = (
    <div className="space-y-3 squircle-3xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 font-semibold">
          <Activity className="size-4" />
          {fc
            ? connected
            : bridge
              ? t('ยังไม่ได้ตรวจ FC', 'FC not checked')
              : t('เขียน FC ได้ในแอปเดสก์ท็อป', 'FC writes require desktop')}
        </span>
        <Button variant="outline" size="sm" disabled={!bridge} onClick={() => void run(status)}>
          {t('ตรวจ FC', 'Check FC')}
        </Button>
      </div>
      {fc && (
        <>
          <div className="flex flex-wrap gap-2 text-xs">
            {[
              ['Pilot', fc.diagnostics.pilot],
              ['Flow', fc.diagnostics.flow],
              [t('มอเตอร์หยุดและลำนิ่ง', 'Disarmed & stable'), fc.diagnostics.safe],
            ].map(([k, v]) => (
              <span key={String(k)} className="squircle-xl bg-surface-2 px-2 py-1">
                {v ? '✓ ' : '— '}
                {k}
              </span>
            ))}
          </div>
          <p className="break-all font-mono text-xs text-muted-foreground">SHA-256 · {fc.hash}</p>
          {!quick && fc.profile && (
            <Button variant="outline" onClick={() => commit({ ...profile, mode: 'custom', fc: fc.profile! })}>
              {t('ใช้ค่าจากลำนี้', 'Load from FC')}
            </Button>
          )}
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="ghost" disabled={!bridge} onClick={() => tools(false)}>
          {t('ตรวจ ADB และ USB', 'Check ADB and USB')}
        </Button>
        <Button size="sm" variant="ghost" disabled={!bridge} onClick={() => tools(true)}>
          <Wrench />
          {t('ซ่อม ADB', 'Repair ADB')}
        </Button>
      </div>
    </div>
  );
  function switchView(next: boolean) {
    setQuick(next);
    fail('');
    say('');
    setSerialFile(undefined);
  }
  const quickView = (
    <main className="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-7">
      <fieldset disabled={busy} className="mx-auto grid min-w-0 max-w-6xl grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="space-y-4 squircle-3xl border border-line bg-surface p-4 md:p-6">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Cpu />
            Flight Controller
          </h2>
          <p className="text-sm">
            {t(
              'Studio Stable เป็นรุ่นสำเร็จรูปเดิม บินต่ำได้ 25 ซม. และจับตำแหน่ง X/Y ใหม่ตอนขึ้นบินและเปลี่ยนความสูง',
              'Studio Stable is the original preset with a 25 cm minimum and X/Y capture on takeoff and height changes.',
            )}
          </p>
          {fcStatus}
          <div className="flex flex-wrap gap-2">
            {(['install', 'restore'] as const).map((action) => (
              <Button
                key={action}
                variant={action === 'install' ? 'default' : 'outline'}
                disabled={!fc?.state || !fc.diagnostics.safe || !fc.capabilities.factoryBackup}
                onClick={() =>
                  fc &&
                  ask({
                    label: (action === 'install' ? 'Studio Stable' : 'Factory') + ' · ' + fc.serial,
                    job: () => write(action),
                  })
                }
              >
                {action === 'install'
                  ? t('ติดตั้ง Studio Stable', 'Install Studio Stable')
                  : t('คืนค่าโรงงาน', 'Restore factory firmware')}
              </Button>
            ))}
          </div>
          {fc?.state && !fc.capabilities.factoryBackup && (
            <Button
              variant="outline"
              onClick={() => {
                switchView(false);
                tab('fc');
                setGroup('backups');
              }}
            >
              {t('นำเข้าสำเนาโรงงาน', 'Import factory backup')}
            </Button>
          )}
          <p className={label}>
            {t(
              'ตรวจ FC ก่อนเขียน ระบบจะสำรองให้และเก็บชุด Custom ที่กำลังแก้ไว้',
              'Check the FC before writing. Studio backs it up and keeps your Custom draft.',
            )}
          </p>
          {ramControls}
        </section>
        <div className="space-y-5">
          <section className="space-y-3 squircle-3xl border border-line bg-surface p-4 md:p-6">
            <h2 className="flex items-center gap-2 font-semibold">
              <CircuitBoard />
              {t('พอร์ต USB สำหรับ Nano และรีโมต', 'Nano and remote USB port')}
            </h2>
            {props.ports}
            <p className={label}>
              {t(
                'เลือกพอร์ตให้ตรงกับอุปกรณ์ก่อนเขียน ทั้งสองบอร์ดใช้ชิป USB รุ่นเดียวกัน',
                'Check the port before writing. Both devices use the same USB chip.',
              )}
            </p>
          </section>
          <section className="space-y-3 squircle-3xl border border-line bg-surface p-4 md:p-6">
            <h2 className="flex items-center gap-2 font-semibold">
              <Gamepad2 />
              RCSA E01-RC-V2.0
            </h2>
            <p className={label}>
              {t(
                'ปิดสวิตช์รีโมตแล้วต่อ USB ระบบเก็บค่าคาลิเบรตเดิมไว้',
                'Turn off the remote and connect USB. Calibration is preserved.',
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              {(['install', 'restore'] as const).map((action) => (
                <Button
                  key={action}
                  disabled={!port}
                  variant={action === 'install' ? 'default' : 'outline'}
                  onClick={() =>
                    ask({
                      label:
                        'E01 · ' +
                        (action === 'install' ? 'Studio USB' : 'Factory') +
                        ' · ' +
                        (port?.getPath?.() ?? 'USB'),
                      job: () => flashRemote(action),
                    })
                  }
                >
                  {action === 'install'
                    ? t('ติดตั้ง Studio USB', 'Install Studio USB')
                    : t('คืนเฟิร์มแวร์เดิม', 'Restore original firmware')}
                </Button>
              ))}
            </div>
          </section>
          <section className="space-y-3 squircle-3xl border border-line bg-surface p-4 md:p-6">
            <h2 className="flex items-center gap-2 font-semibold">
              <CircuitBoard />
              Arduino Nano
            </h2>
            <p className={label}>
              {t(
                'อัปโหลดโค้ดและค่าของโปรเจกต์ปัจจุบัน หรือคืนจากไฟล์สำรองเดิม',
                'Upload the current project with its settings or restore a previous backup.',
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              {nanoUpload}
              {nanoBackups}
            </div>
          </section>
        </div>
      </fieldset>
    </main>
  );
  const meta =
    profile.mode === 'install' ? 'Studio Stable' : profile.mode === 'restore' ? 'Factory' : 'Studio Custom';
  return (
    <div className="flex h-full min-h-0 flex-col bg-canvas text-foreground">
      <header className="flex flex-wrap items-center gap-1.5 border-b border-line bg-surface px-3 py-2 md:gap-3 md:px-5 md:py-3 md:pr-14">
        <div className="mr-auto flex w-full items-center gap-3 md:w-auto">
          <div className="grid size-10 place-items-center squircle-2xl bg-emphasis text-emphasis-foreground">
            <Cpu className="size-5" />
          </div>
          <div>
            <DialogTitle className="text-lg font-bold tracking-tight">Firmware Studio</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              RCSA EDU · Ghost II {fc ? ' / ' + fc.serial : ''}
            </DialogDescription>
          </div>
        </div>
        <div
          role="group"
          aria-label={t('รูปแบบเฟิร์มแวร์', 'Firmware view')}
          className="flex gap-1 squircle-2xl bg-surface-2 p-1"
        >
          {[true, false].map((value) => (
            <Button
              key={String(value)}
              disabled={busy}
              aria-pressed={quick === value}
              variant={quick === value ? 'default' : 'ghost'}
              size="sm"
              onClick={() => switchView(value)}
            >
              {value ? t('สำเร็จรูป', 'Ready-made') : t('ปรับแต่ง', 'Customize')}
            </Button>
          ))}
        </div>
        {!quick && (
          <>
            <select
              aria-label="Preset"
              disabled={busy}
              className={input}
              value={preset}
              onChange={(e) => selectPreset(e.target.value)}
            >
              {presets.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setGroup('profiles');
                filter('');
              }}
            >
              <FileJson />
              {t('โปรไฟล์', 'Profiles')}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Undo"
              disabled={busy || !undo.length}
              onClick={() => commit(undo.at(-1)!, 'undo')}
            >
              <Undo2 />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Redo"
              disabled={busy || !redo.length}
              onClick={() => commit(redo.at(-1)!, 'redo')}
            >
              <Redo2 />
            </Button>
          </>
        )}
      </header>
      {quick ? (
        quickView
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-auto md:grid-cols-[196px_minmax(0,1fr)] md:overflow-hidden xl:grid-cols-[212px_minmax(0,1fr)_290px]">
          <div className="grid grid-cols-2 gap-2 px-4 pt-3 md:hidden">
            <select
              aria-label={t('อุปกรณ์', 'Device')}
              disabled={busy}
              className={input}
              value={device}
              onChange={(e) => tab(e.target.value as Device)}
            >
              {devices.map(([key, title]) => (
                <option key={key} value={key}>
                  {title}
                </option>
              ))}
            </select>
            <select
              aria-label={t('หมวด', 'Section')}
              className={input}
              value={group}
              onChange={(e) => {
                setGroup(e.target.value);
                filter('');
              }}
            >
              {[...categories, 'history', 'profiles'].map((k) => (
                <option key={k} value={k}>
                  {names[k]}
                </option>
              ))}
            </select>
          </div>
          <aside className="hidden space-y-4 border-r border-line bg-surface px-3 py-4 md:block md:overflow-auto">
            <p className={label + ' px-2'}>{t('อุปกรณ์', 'Devices')}</p>
            <div className="flex flex-wrap gap-1 md:grid">
              {devices.map(([id, title, Icon]) => (
                <button
                  key={id}
                  disabled={busy}
                  aria-pressed={device === id}
                  onClick={() => tab(id)}
                  className={
                    'flex items-center gap-2 squircle-2xl px-3 py-2.5 text-left text-sm font-medium ' +
                    (device === id ? 'bg-emphasis text-emphasis-foreground' : 'hover:bg-surface-2')
                  }
                >
                  <Icon className="size-4" />
                  {title}
                  {done[id] && <Check className="ml-auto size-4" />}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1 border-t border-line pt-3 md:grid">
              {[...categories, 'history'].map((id) => (
                <button
                  key={id}
                  className={
                    'flex items-center justify-between squircle-xl px-3 py-2 text-left text-sm ' +
                    (group === id && !search
                      ? 'bg-surface-2 font-semibold'
                      : 'text-muted-foreground hover:bg-surface-2')
                  }
                  onClick={() => {
                    setGroup(id);
                    filter('');
                  }}
                >
                  {names[id]}
                  {group === id && <ChevronRight className="size-4" />}
                </button>
              ))}
            </div>
          </aside>
          <main className="min-w-0 space-y-4 px-4 py-5 md:overflow-y-auto lg:px-7" key={device}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold">
                {group === 'all' ? devices.find((v) => v[0] === device)?.[1] : names[group]}
              </h2>
              {device !== 'remote' && (
                <label className="flex items-center gap-2 text-xs font-medium">
                  Advanced
                  <Switch checked={advanced} onCheckedChange={setAdvanced} />
                </label>
              )}
            </div>
            {device !== 'remote' && (
              <div className="relative">
                <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                <Input
                  className="pl-10!"
                  value={search}
                  placeholder={t('ค้นหาค่าตั้งหรือชื่อคำสั่ง', 'Search settings and commands')}
                  onChange={(e) => {
                    filter(e.target.value);
                    if (group !== 'all') setGroup('all');
                  }}
                />
              </div>
            )}
            <fieldset disabled={busy} className="min-w-0 space-y-4">
              {group === 'profiles' ? (
                <>
                  <p>
                    {t(
                      'โปรไฟล์เดียวเก็บทั้ง FC, Nano และรีโมต เลือกเขียนทีละอุปกรณ์',
                      'One profile covers all three devices. Apply each device separately.',
                    )}
                  </p>
                  <div className="flex gap-2">
                    <Input
                      value={name}
                      maxLength={60}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={t('ชื่อโปรไฟล์', 'Profile name')}
                    />
                    <Button onClick={saveProfile} disabled={!name.trim() || saved.includes(name.trim())}>
                      {t('บันทึก', 'Save')}
                    </Button>
                  </div>
                  {saved.map((k) => (
                    <Button
                      key={k}
                      variant="outline"
                      onClick={() => {
                        try {
                          commit(readProfile(JSON.parse(localStorage.getItem(profileKey + k)!)));
                        } catch (e) {
                          fail(String(e));
                        }
                      }}
                    >
                      {k}
                    </Button>
                  ))}
                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      variant="outline"
                      onClick={() => download('Drone-Studio.json', JSON.stringify(profile, null, 2))}
                    >
                      <ArrowDownToLine />
                      Export JSON
                    </Button>
                    <label>
                      {t('นำเข้า', 'Import')}{' '}
                      <input
                        className="max-w-56"
                        type="file"
                        accept=".json"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file)
                            try {
                              if (file.size > 64000) throw Error('Maximum 64 KB');
                              commit(readProfile(JSON.parse(await file.text())));
                            } catch (err) {
                              fail(String(err));
                            }
                        }}
                      />
                    </label>
                  </div>
                  <p className={label}>
                    {t(
                      'ตรวจค่าก่อนใช้งานทุกครั้ง โปรไฟล์ตัวอย่างยังไม่ผ่านการรับรองการบิน',
                      'Review before use. Presets have not been flight validated.',
                    )}
                  </p>
                  {devices.map(([id, title]) => (
                    <button
                      className="flex w-full items-center justify-between border-b border-line py-2"
                      key={id}
                      onClick={() => tab(id)}
                    >
                      {title} · {id === 'fc' ? meta : id === 'remote' ? profile.remote : 'Nano'}{' '}
                      <span>{done[id] ?? t('ยังไม่ได้เขียน', 'Not applied')} ›</span>
                    </button>
                  ))}
                </>
              ) : group === 'history' ? (
                <>
                  {history.length === 0 && <p>{t('ยังไม่มีประวัติ', 'No history yet')}</p>}
                  {history.map((line, i) => (
                    <p key={i} className="break-all border-b border-line py-2 text-xs">
                      {line}
                    </p>
                  ))}
                </>
              ) : (
                <>
                  {device === 'nano' && !files['config.hpp'] && (
                    <p role="alert">
                      {t('โหลดซอร์ส Nano ไม่สำเร็จ ปิดแล้วลองใหม่', 'Nano source unavailable. Close and retry.')}
                    </p>
                  )}
                  {device !== 'fc' && (
                    <div className="space-y-2 squircle-2xl border border-line bg-surface p-4">
                      {props.ports}
                      <p className={label}>
                        {t(
                          'Nano กับรีโมตใช้ชิป USB เดียวกัน ตรวจพอร์ตให้ตรงอุปกรณ์',
                          'Nano and E01 use the same USB chip. Check the port before writing.',
                        )}
                      </p>
                    </div>
                  )}
                  {device === 'fc' && (
                    <>
                      {fcStatus}
                      {group === 'logs' ? (
                        <>
                          <Button
                            variant="outline"
                            disabled={!fc}
                            onClick={() =>
                              void run(async () => {
                                const data = new Uint8Array(await bridge!.fcLog!(fc!.serial));
                                download('FC-' + now() + '.bin', data);
                                const samples = flightSamples(data);
                                setRows(samples);
                                return samples.length + ' RCI frames';
                              })
                            }
                          >
                            <ArrowDownToLine />
                            Flight Log
                          </Button>
                          <pre className="whitespace-pre-wrap break-all text-xs">
                            {fc?.diagnostics.events}
                          </pre>
                          {!!rows.length && (
                            <>
                              <select
                                className={input}
                                value={channel}
                                onChange={(e) => setChannel(+e.target.value)}
                              >
                                {[
                                  'R1',
                                  'R2',
                                  'R3',
                                  'R4',
                                  'R5',
                                  'L1',
                                  'L2',
                                  'L3',
                                  'L4',
                                  'Roll',
                                  'Pitch',
                                  'Yaw',
                                  'Throttle',
                                ].map((k, i) => (
                                  <option key={k} value={i + 1}>
                                    {k}
                                  </option>
                                ))}
                              </select>
                              <svg
                                viewBox="0 0 600 200"
                                className="w-full bg-surface"
                                role="img"
                                aria-label="RCI"
                              >
                                <path d="M0 100H600" stroke="currentColor" opacity=".25" />
                                <polyline
                                  fill="none"
                                  stroke="currentColor"
                                  points={rows
                                    .filter((_, i) => i % Math.ceil(rows.length / 1200) === 0)
                                    .map((r, i, a) =>
                                      [
                                        (600 * i) / Math.max(1, a.length - 1),
                                        100 - Math.max(-1, Math.min(1, r[channel])) * 90,
                                      ].join(','),
                                    )
                                    .join(' ')}
                                />
                              </svg>
                              <Button
                                variant="outline"
                                onClick={() =>
                                  download(
                                    'flight.csv',
                                    'time,r1,r2,r3,r4,r5,l1,l2,l3,l4,roll,pitch,yaw,throttle\n' +
                                      rows.map((r) => r.join(',')).join('\n'),
                                  )
                                }
                              >
                                Export CSV
                              </Button>
                            </>
                          )}
                        </>
                      ) : group === 'backups' ? (
                        <>
                          <Button disabled={!fc?.state} onClick={() => void run(() => write('backup'))}>
                            <Archive />
                            {t('สำรองลำนี้', 'Back up FC')}
                          </Button>
                          <label className="block">
                            {t('นำเข้าสำเนาโรงงาน', 'Import factory backup')}{' '}
                            <input
                              type="file"
                              disabled={!fc}
                              accept=".bin"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (file)
                                  void run(async () => {
                                    if (file.size !== 0x25c000) throw Error('Invalid image size');
                                    await bridge!.fcImportStock!(
                                      fc!.serial,
                                      new Uint8Array(await file.arrayBuffer()),
                                    );
                                    return status();
                                  });
                              }}
                            />
                          </label>
                          {fc?.backups.map((id) => (
                            <button
                              key={id}
                              className="flex w-full flex-wrap items-center justify-between border-b border-line py-3"
                              onClick={() => {
                                ask({ label: 'Restore · ' + id, job: () => write('rollback', id) });
                              }}
                            >
                              {new Date(+id.split('-')[0]).toLocaleString()} · {id.split('-')[1]}{' '}
                              <RotateCcw className="size-4" />
                            </button>
                          ))}
                        </>
                      ) : (
                        <>
                          <div className="flex flex-wrap gap-1 squircle-2xl bg-surface-2 p-1">
                            {(['restore', 'install', 'custom'] as const).map((mode, i) => (
                              <Button
                                className="flex-1"
                                size="sm"
                                key={mode}
                                variant={profile.mode === mode ? 'default' : 'ghost'}
                                onClick={() =>
                                  commit(
                                    { ...profile, mode, fc: mode === 'custom' ? profile.fc : stable },
                                    'edit',
                                    i === 0 ? 'Factory' : i === 1 ? 'Studio Stable' : 'Custom',
                                  )
                                }
                              >
                                {['Factory', 'Studio Stable', 'Custom'][i]}
                              </Button>
                            ))}
                          </div>
                          <p className={label}>
                            {profile.mode === 'restore'
                              ? t(
                                  'ค่าโรงงานของรุ่นนี้ แก้สวิตช์เพื่อเปลี่ยนเป็น Custom',
                                  'Factory image. Editing switches selects Custom.',
                                )
                              : t(
                                  'ค่าถาวรบน FC · เปลี่ยนสวิตช์เพื่อสร้าง Custom · ต้องรีบูต',
                                  'Stored on FC · Edit to create Custom · Reboot required',
                                )}
                          </p>
                          {profile.mode === 'restore' && !search ? (
                            <Button variant="outline" onClick={() => commit({ ...profile, mode: 'custom' })}>
                              {t('ปรับแต่งจาก Stable', 'Customize Stable')}
                            </Button>
                          ) : null}
                          {profile.mode === 'custom' && (
                            <p className="text-sm text-destructive">
                              {t(
                                'รุ่นทดลอง ยังไม่ผ่านการทดสอบบินจริง การปิดการจับ X/Y อาจทำให้ลำดึงกลับไปเป้าเดิม',
                                'Experimental. Disabling X/Y capture can restore stale targets. Not flight tested.',
                              )}
                            </p>
                          )}
                        </>
                      )}
                    </>
                  )}
                  {device === 'remote' && (
                    <>
                      <h3 className="font-semibold">RCSA E01-RC-V2.0</h3>
                      <Button
                        variant="outline"
                        onClick={() => {
                          try {
                            const data = Uint8Array.from(
                              JSON.parse(localStorage.getItem(storage + ':e01-backup') ?? '[]'),
                            );
                            if (data.length !== 65536) throw Error(t('ยังไม่มีไฟล์สำรอง', 'No backup yet'));
                            download('E01-backup.bin', data);
                          } catch (error) {
                            fail(String(error));
                          }
                        }}
                      >
                        <Archive />
                        {t('ดาวน์โหลดสำเนาล่าสุด', 'Download latest backup')}
                      </Button>
                      <p>
                        {t(
                          'ปิดสวิตช์รีโมตแล้วต่อ USB ค้างไว้ ระบบตรวจรุ่นก่อนเขียนและเก็บค่าคาลิเบรตเดิม',
                          'Turn the remote off and leave USB connected. Calibration is preserved.',
                        )}
                      </p>
                      <select
                        className={input}
                        aria-label="E01"
                        value={profile.remote}
                        onChange={(e) => commit({ ...profile, remote: e.target.value as Profile['remote'] })}
                      >
                        <option value="keep">{t('คงเฟิร์มแวร์ปัจจุบัน', 'Keep current')}</option>
                        <option value="install">Studio USB</option>
                        <option value="restore">Factory</option>
                      </select>
                      <Button
                        variant="outline"
                        onClick={() => {
                          tab('nano');
                          setGroup('keys');
                        }}
                      >
                        {t('ตั้งค่าปุ่มผ่าน Nano', 'Configure Nano bindings')}
                      </Button>
                    </>
                  )}
                  {device === 'nano' && group === 'backups' && nanoBackups}
                  {device !== 'remote' &&
                    !['logs', 'backups'].includes(group) &&
                    (device !== 'fc' || profile.mode !== 'restore' || !!search) && (
                      <>
                        {device === 'nano' && (
                          <p className={label}>
                            {t(
                              'แก้ซอร์สในโปรเจกต์ทันที · คอมไพล์และอัปโหลดเพื่อใช้บนบอร์ด',
                              'Updates project source immediately · Compile and upload to apply',
                            )}
                          </p>
                        )}
                        {group === 'servo' && (
                          <div className="space-y-3">
                            <select
                              className={input}
                              aria-label="Servo"
                              value={servo}
                              onChange={(e) => setServo(Number(e.target.value))}
                            >
                              {[1, 2, 3, 4, 5, 6].map((n) => (
                                <option value={n} key={n}>
                                  PORT{n}
                                </option>
                              ))}
                            </select>
                            <div className="flex flex-wrap gap-2">
                              {['Grab', 'Release', 'Lift'].map((s, i) => (
                                <Button
                                  key={s}
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    queue([
                                      ...sequence,
                                      `drone.servoAngle(PORT${servo}, ${profile.extra['port' + servo + s]});`,
                                    ])
                                  }
                                >
                                  + {t(['จับ', 'ปล่อย', 'ยก'][i], s)}
                                </Button>
                              ))}
                            </div>
                            {!!sequence.length && (
                              <>
                                <pre className="text-xs">{sequence.join('\n')}</pre>
                                <Button
                                  onClick={() =>
                                    void run(async () => {
                                      await props.insert(sequence.join('\n  '));
                                      queue([]);
                                      return t('เพิ่มในภารกิจปัจจุบันแล้ว', 'Added to active mission');
                                    })
                                  }
                                >
                                  {t('เพิ่มในภารกิจ', 'Insert sequence')}
                                </Button>
                                <Button variant="ghost" onClick={() => queue([])}>
                                  {t('ล้าง', 'Clear')}
                                </Button>
                              </>
                            )}
                          </div>
                        )}
                        {group === 'keys' && (
                          <p className="text-xs">
                            {t(
                              'ถ้าเลือกปุ่มที่ใช้แล้ว ระบบจะสลับปุ่มให้ ตั้ง 0 เพื่อปิด การกดสองครั้งต้องมีฟังก์ชัน Double',
                              'Reusing a key swaps assignments. 0 disables the key. Double tap requires a Double handler.',
                            )}
                          </p>
                        )}
                        {shown.length > 0 ? (
                          <div className="divide-y divide-line squircle-3xl border border-line bg-surface px-4">
                            {shown.map((f) => (
                              <Setting
                                key={f.key}
                                field={f}
                                value={value(f)}
                                set={(n) => update([f], n)}
                                advanced={advanced}
                              />
                            ))}
                          </div>
                        ) : (
                          <p>{t('ไม่พบค่าที่ค้นหา', 'No matching settings')}</p>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={!shown.length}
                          onClick={() => update(shown)}
                        >
                          <RotateCcw />
                          {t('คืนค่ารายการที่แสดง', 'Reset displayed settings')}
                        </Button>
                        {device === 'fc' && ['all', 'height'].includes(group) && ramControls}
                      </>
                    )}
                </>
              )}
            </fieldset>
          </main>
          <aside className="hidden space-y-4 overflow-auto border-l border-line bg-surface p-5 xl:block">
            <div className="h-44 overflow-hidden squircle-3xl bg-surface-2">
              <EquipmentPreview kit={props.kit} />
            </div>
            <p className={label}>{t('อุปกรณ์ที่เลือก', 'Active device')}</p>
            <p className="font-bold">{devices.find((d) => d[0] === device)?.[1]}</p>
            <div className="space-y-3 border-y border-line py-4">
              <p className="flex justify-between">
                <span className={label}>FC</span>
                {meta}
              </p>
              <p className="flex justify-between">
                <span className={label}>Nano</span>
                {fileDiff.length} {t('ไฟล์ที่แก้', 'files changed')}
              </p>
              <p className="flex justify-between">
                <span className={label}>E01</span>
                {profile.remote}
              </p>
            </div>
            <h3 className="font-semibold">{t('ต่างจาก Studio Stable', 'Compared with Studio Stable')}</h3>
            {profile.mode === 'restore' ? (
              'Factory'
            ) : fcChanges.length ? (
              fcChanges.map((f) => (
                <div key={f.key} className="flex justify-between gap-1 text-xs">
                  <span>{t(f.th, f.en)}</span>
                  {String(profile.fc[f.key as keyof typeof stable])}
                </div>
              ))
            ) : (
              <p className={label}>{t('ค่า FC ตรงกับ Stable', 'FC options match Stable')}</p>
            )}
            <Button className="w-full" variant="outline" onClick={() => showDiff(true)}>
              {t('ดูโค้ดที่แก้', 'Review source changes')}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setGroup('history');
                filter('');
              }}
            >
              <History />
              {t('ประวัติ', 'History')}
            </Button>
          </aside>
        </div>
      )}
      {(!quick || busy || error || message) && (
        <footer className="space-y-2 border-t border-line bg-surface px-3 py-2 md:px-5 md:py-3">
          {busy && (
            <progress className="h-1 w-full" max={100} value={uploading ? props.progress : progress} />
          )}
          {(error || message || uploading) && (
            <p
              role={error ? 'alert' : 'status'}
              className={
                'max-h-20 overflow-auto break-words text-sm ' +
                (error ? 'text-destructive' : 'text-muted-foreground')
              }
            >
              {error || (uploading ? props.notice : message)}
            </p>
          )}
          {!quick && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                className="hidden sm:inline-flex"
                disabled={busy}
                variant="outline"
                onClick={() => commit({ ...profile, fc: stable, mode: 'install' }, 'edit', 'Studio Stable')}
              >
                <RotateCcw />
                FC Stable
              </Button>
              <Button variant="ghost" onClick={() => showDiff(true)}>
                {t('ดูความต่าง', 'Compare')} · {fileDiff.length + fcChanges.length}
              </Button>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                {device === 'fc' ? (
                  <Button
                    disabled={
                      busy ||
                      !bridge ||
                      (!!fc &&
                        (!fc.state ||
                          !fc.diagnostics.safe ||
                          (profile.mode === 'custom' && !fc.capabilities.custom) ||
                          (profile.mode !== 'custom' &&
                            !fc.capabilities.factoryBackup &&
                            fc.state !== 'stock')))
                    }
                    onClick={() =>
                      fc
                        ? ask({ label: meta + ' · ' + fc.serial, job: () => write(profile.mode) })
                        : void run(status)
                    }
                  >
                    {busy ? <LoaderCircle className="animate-spin" /> : <Upload />}
                    {fc ? t('เขียน FC', 'Write FC') + ' · ' + meta : t('ตรวจสอบ FC', 'Check FC')}
                  </Button>
                ) : device === 'nano' ? (
                  nanoUpload
                ) : (
                  <Button
                    disabled={!port || busy || profile.remote === 'keep'}
                    onClick={() =>
                      ask({
                        label: 'E01 · ' + profile.remote,
                        job: () => flashRemote(profile.remote === 'install' ? 'install' : 'restore'),
                      })
                    }
                  >
                    <Upload />
                    {t('เขียนรีโมต', 'Write remote')}
                  </Button>
                )}
              </div>
            </div>
          )}
        </footer>
      )}
      <Dialog
        open={!!confirm}
        onOpenChange={(v) => {
          if (!v) ask(undefined);
        }}
      >
        <DialogContent data-studio-chrome={props.chrome}>
          <DialogTitle>{confirm?.label}</DialogTitle>
          <DialogDescription>
            {t(
              'ถอดใบพัด ตรวจรุ่นและพอร์ต ใช้แบตที่ชาร์จเต็มเมื่อเขียน FC ห้ามปิดเครื่องหรือถอด USB ระหว่างเขียน',
              'Remove propellers. Check the device and port. Charge the FC battery. Keep USB and power connected.',
            )}
          </DialogDescription>
          {!quick && device === 'fc' && profile.mode === 'custom' && (
            <p className="text-sm text-destructive">
              {t('Custom ยังไม่ผ่านการทดสอบบินจริง', 'Custom has not been flight tested')}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => ask(undefined)}>
              {t('ยกเลิก', 'Cancel')}
            </Button>
            <Button variant="destructive" disabled={busy} onClick={() => confirm && void run(confirm.job)}>
              {t('ยืนยันและเริ่ม', 'Confirm and start')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={diff} onOpenChange={showDiff}>
        <DialogContent data-studio-chrome={props.chrome} className="max-h-[85dvh] overflow-auto sm:max-w-3xl">
          <DialogTitle>{t('ตรวจสอบการเปลี่ยนแปลง', 'Review changes')}</DialogTitle>
          <DialogDescription>
            {meta} · Nano {fileDiff.length}
          </DialogDescription>
          {fcChanges.map((f) => (
            <p key={f.key}>
              {t(f.th, f.en)} · {String(stable[f.key as keyof typeof stable])} →{' '}
              {String(profile.fc[f.key as keyof typeof stable])}
            </p>
          ))}
          {fileDiff.map((d) => (
            <div key={d.file}>
              <Button
                variant="outline"
                onClick={() => {
                  showDiff(false);
                  props.view(d.file, d.added[0] ?? '');
                }}
              >
                {d.file} ↗
              </Button>
              <pre className="mt-2 max-h-60 overflow-auto squircle-2xl bg-surface-2 p-3 text-xs">
                <span className="text-muted-foreground">{d.removed.map((l) => '- ' + l + '\n')}</span>
                {d.added.map((l) => '+ ' + l + '\n')}
              </pre>
            </div>
          ))}
        </DialogContent>
      </Dialog>
    </div>
  );
}
