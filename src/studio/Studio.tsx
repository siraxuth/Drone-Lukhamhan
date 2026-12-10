'use client';

import { ArrowLeft, Archive, BookOpen, Braces, Cable, Check, CodeXml, Copy, Download, FileArchive, FileCode2, FolderOpen, Gamepad2, Home, Layers3, Package, Plus, RotateCcw, Save, Search, RefreshCw, SlidersHorizontal, Settings2, X, FilePlus2, Undo2, Redo2, Eye, Palette } from 'lucide-react';
import { useCallback, useDeferredValue, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DesktopSettingsDialog } from './DesktopSettingsDialog';
import { insertCppStatement } from '@/language/cpp-mutation';
import { useBlueprint } from '@/drone/useBlueprint';
import { blueprintMass } from '@/drone/blueprint';
import { packWorkspace, unpackWorkspace } from '@/drone/archive';
import { validProjectFilename, validateProjectFiles } from '@/language/files';
import { useWorkspaceSettings } from './useWorkspaceSettings';
import './tauri-bridge';
import { CodeSearch, type SearchRequest } from './CodeSearch';
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { Cmd } from '@/flight/commands';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FlightRunner } from '@/flight/FlightRunner';
import { currentSeason } from '@/rules';
import { buildScenarioConfig } from '@/flight/config';
import type { SceneSpec } from '@/field/SceneObjects';
import { FirmwarePanel } from './FirmwarePanel';
import { SerialMonitor } from './SerialMonitor';
import { CppBlockWorkspace } from '@/language/CppBlockWorkspace';
import { StudioBlockEditor, type StudioLanguage } from './StudioBlockEditor';
import { defaultServoTuneSettings, readServoTuneSettings, ServoTuner, type ServoTuneSettings } from './ServoTuner';
import type { ServoTuningSession } from './serial';
import { commandEnglish, commandGroups, commandImplementation, commands, configUnit, defaultConfig, motionConfig, retiredCommands, setupDefaults, type ModelConfig, type StudioConfig } from './catalog';
import { storageNamespace } from './offline';
import { describeSymbol, indexFiles } from './symbols';
import { downloadStudioBundle } from './download';
import { maxSourceLength, missionName, parseProgram, previousStarter, printProgram, printStep, readConfig, starter, type Mission, type Step } from './program';
import { flashNanoAuto, readHex, serialApi, type DesktopUpdateState, type Port } from './serial';
import { servoPortNumber } from './servo-ports';
import { simulatorSource, simulatorUnsupportedSteps } from './simulator-adapter';
// Web only: cloud/project library. A dynamic import keeps it out of what the desktop app loads.
const ProjectSync = dynamic(() => import('@/drone/ProjectSync').then(m => m.ProjectSync), { ssr: false });
import { checkFlightOrder } from './flight-check';
import { createStudioProject, downloadStudioProject, parseStudioProject, encodeStudioProject, decodeStudioProject, studioProjectExtension, studioProjectMime } from './project-file';

const input = 'min-h-12 min-w-0 squircle-xl border border-line bg-canvas px-3 text-base text-foreground';
const panel = 'min-w-0 squircle-panel border border-line bg-surface';
const DesktopCodeEditor = dynamic(() => import('./DesktopCodeEditor').then(module => module.DesktopCodeEditor), { ssr: false, loading: () => <div className="grid h-full place-items-center font-mono text-xs text-muted-foreground">กำลังเปิดตัวแก้ไข C++…</div> });
const simScene: SceneSpec = { pattern: 'blank', objects: [], visits: {} };
const simFlightConfig = { ...buildScenarioConfig({ pattern: 'blank', event: 'mission', objects: [] }), style: 'any' as const };
const simEvent = currentSeason.events.find(event => event.id === 'mission')!;
const motionHelp: Record<keyof typeof motionConfig, string> = {
  MS_PER_CM_FWD: 'เวลาที่ใช้เคลื่อนที่ไปข้างหน้า 1 ซม. · วัดเวลาบินและระยะจริง แล้วหาร ms ด้วย cm',
  MS_PER_CM_BACK: 'เวลาที่ใช้เคลื่อนที่ถอยหลัง 1 ซม. · วัดเวลาบินและระยะจริง แล้วหาร ms ด้วย cm',
  MS_PER_CM_LEFT: 'เวลาที่ใช้เคลื่อนที่ไปซ้าย 1 ซม. · วัดเวลาบินและระยะจริง แล้วหาร ms ด้วย cm',
  MS_PER_CM_RIGHT: 'เวลาที่ใช้เคลื่อนที่ไปขวา 1 ซม. · วัดเวลาบินและระยะจริง แล้วหาร ms ด้วย cm',
  MS_PER_CM_FWD_FAST: 'ตัวคูณระยะไปข้างหน้าในโหมดเร็ว · ปรับจากระยะที่บินได้จริงในโหมดเร็ว',
  MS_PER_CM_BACK_FAST: 'ตัวคูณระยะถอยหลังในโหมดเร็ว · ปรับจากระยะที่บินได้จริงในโหมดเร็ว',
  MS_PER_CM_LEFT_FAST: 'ตัวคูณระยะไปซ้ายในโหมดเร็ว · ปรับจากระยะที่บินได้จริงในโหมดเร็ว',
  MS_PER_CM_RIGHT_FAST: 'ตัวคูณระยะไปขวาในโหมดเร็ว · ปรับจากระยะที่บินได้จริงในโหมดเร็ว',
  AUTO_LAND_HOLD_MS: 'เวลาค้างตำแหน่งก่อนส่งคำสั่งลงจอดอัตโนมัติ · ตั้งจากการสังเกตการเบรกก่อนลงจอด',
  LAND_APPROACH_CM: 'ลงจอดนิ่ง · ลดมาที่ความสูงนี้โดยยังล็อกตำแหน่ง ก่อนส่งคำสั่งลงจอด · ใส่ 0 เพื่อข้าม',
  LAND_DESCEND_MS: 'เวลารอให้ลดถึงความสูงเข้าใกล้พื้น · เพิ่มถ้าบินสูงแล้วยังลดไม่ทัน',
  SERVO_PRE_MOVE_DELAY_MS: 'หน่วงก่อนเซอร์โวเริ่มขยับ',
  SERVO_MOVE_STEPS: 'จำนวนขั้นการเคลื่อน ขั้นละ 20 ms · มาก = นุ่มและช้า',
  SERVO_HOLD_FRAMES: 'ค้างที่ปลายทาง เฟรมละ 20 ms',
  SERVO_DEGREE_MIN_PULSE: 'พัลส์ที่ 0° สำหรับคำสั่งองศา',
  SERVO_DEGREE_MAX_PULSE: 'พัลส์ที่ 180° สำหรับคำสั่งองศา',
  YAW_MS_PER_DEG: 'เวลาหมุนต่อหนึ่งองศา · เทียบมุมที่สั่งกับมุมจริงแล้วคำนวณ ms ต่อองศา',
  YAW_EXTRA_MS: 'เวลาชดเชยเพิ่มเติมหลังสั่งหมุน · หาจากความคลาดเคลื่อนตอนจบการหมุน',
  YAW_SETTLE_MS: 'เวลารอให้โดรนนิ่งหลังหมุน · วัดจากเวลาที่การแกว่งหยุดหลังสั่งค้างตำแหน่ง',
  YAW_TRIM_DEG: 'มุมชดเชยช่วงท้ายของการหมุนแบบนุ่มนวล · ปรับจากมุมที่ขาดหรือเกินจริง',
  MIN_HEIGHT_CM: 'กันความสูงต่ำ · คำสั่งตั้งความสูงจะไม่ต่ำกว่าค่านี้ (ไม่มีผลกับลงจอดอัตโนมัติ) · ใส่ 0 เพื่อปิด',
  LOW_HEIGHT_CM: 'ต่ำกว่าค่านี้ถือว่าบินต่ำ · โดรนจะเบรกก่อนลดระดับและหลังเคลื่อนที่ทุกครั้งเพื่อลดการไถล · ใส่ 0 เพื่อปิด',
  LOW_BRAKE_MS: 'เวลาค้างตำแหน่งตอนเบรกช่วงบินต่ำ · เพิ่มถ้ายังไถล ลดถ้าภารกิจช้าเกินไป',
};
const modelFields: Record<keyof ModelConfig, { label: string; help: string }> = {
  takeoffHeight: { label: 'ความสูงตอนขึ้น (ซม.)', help: 'ระดับความสูงเริ่มต้นที่ใช้ในสนามจำลอง · ค่าเริ่มต้นอยู่ใน setupDefaults ของ catalog.ts; เทียบกับความสูงจริงหลังขึ้นบิน' },
  climbSpeed: { label: 'ความเร็วไต่ (ซม./วินาที)', help: 'ความเร็วขึ้นในแบบจำลอง · เริ่มจากค่า catalog.ts แล้วปรับด้วยความสูงที่วัดได้หารด้วยเวลาจริง' },
  descentSpeed: { label: 'ความเร็วลง (ซม./วินาที)', help: 'ความเร็วลงในแบบจำลอง · เริ่มจากค่า catalog.ts แล้วจับเวลาลงจากความสูงที่ทราบ' },
  yawMsPerDegree: { label: 'เวลาหมุน (ms/°)', help: 'ความเร็วการหมุนในแบบจำลอง · อ้างอิง YAW_MS_PER_DEG ใน config.hpp และเทียบกับมุมที่วัดได้' },
  responseMs: { label: 'เวลาตอบสนอง (ms)', help: 'เวลาหน่วงก่อนการเคลื่อนที่ในแบบจำลอง · ประเมินจากเวลาระหว่างส่งคำสั่งกับเริ่มเคลื่อนที่จริง' },
};
type Artifact = { job: string; hex: string; logs?: string[] };
type StudioEditorHandle = { value(): string; caret(): number; selection(): { start: number; end: number }; focus(): void; undo(): void; redo(): void };
const emptyMission = { key: 1, doubleTap: false, steps: [] };

function matchesShortcut(event: KeyboardEvent, shortcut: string) {
  const parts = shortcut.split('+').map(part => part.trim());
  const key = parts.at(-1)?.replace('↑', 'ArrowUp').replace('↓', 'ArrowDown').toLowerCase();
  const wantsCtrl = parts.slice(0, -1).some(part => part === 'Ctrl' || part === 'Cmd');
  const wantsShift = parts.includes('Shift');
  const wantsAlt = parts.some(part => part === 'Alt' || part === 'Option');
  if ((event.ctrlKey || event.metaKey) !== wantsCtrl || event.shiftKey !== wantsShift || event.altKey !== wantsAlt) return false;
  const actual = event.key.toLowerCase();
  return key === actual || (key === 'space' && event.code === 'Space') || (key === '/' && event.code === 'Slash');
}

const editorCommands: Cmd[] = [...[...commands.values()].map(entry => ({
  name: entry.name,
  owner: 'drone' as const,
  insert: entry.name === 'servoRelease' ? 'drone.servoRelease([[PORT3]], [[1500]]);'
    : entry.name === 'servoReleaseDual' ? 'drone.servoReleaseDual([[PORT3]], [[1500]], [[PORT6]], [[1500]]);'
      : `drone.${entry.name}(${entry.args.filter(arg => !arg.optional).map((arg, index) => index ? arg.value : `[[${arg.value}]]`).join(', ')});`,
  sig: `${commandEnglish(entry.name)} · ${entry.name}(${entry.args.map(arg => arg.label).join(', ')})`,
  desc: entry.description,
  implementation: commandImplementation(entry.name, entry.args.map(arg => `<${arg.label}>`)),
  group: 'ภารกิจ' as const,
})), ...Array.from({ length: 12 }, (_, index) => ({
  name: `onKey${index + 1}`, insert: `drone.onKey${index + 1}([[key${index + 1}]]);`,
  owner: 'drone' as const, sig: `drone.onKey${index + 1}(key${index + 1})`, desc: `เริ่มฟังก์ชัน key${index + 1} เมื่อกดปุ่ม K${index + 1} บนรีโมท`, group: 'ภารกิจ' as const,
})), { name: 'beginDefault', owner: 'drone' as const, insert: 'drone.beginDefault();', sig: 'drone.beginDefault()', desc: 'เริ่มต้นการเชื่อมต่อโดรนด้วยค่ามาตรฐาน', group: 'เริ่มและจบการบิน' as const }];

editorCommands.push(
  { name: 'onKeyTap', owner: 'drone', insert: 'drone.onKeyTap(Arduino::KEY_1, [[key1]], nullptr);', sig: 'drone.onKeyTap(KEY, singleHandler, doubleHandler)', desc: 'ผูกฟังก์ชันกับการกดครั้งเดียวหรือกดสองครั้ง', group: 'ภารกิจ' },
  { name: 'poll', owner: 'drone', insert: 'drone.poll();', sig: 'drone.poll()', desc: 'อ่านข้อมูลและตรวจคำสั่งที่เข้ามาจาก Flight Controller', group: 'ภารกิจ' },
  { name: 'service', owner: 'drone', insert: 'drone.service();', sig: 'drone.service()', desc: 'ให้ระบบสื่อสารกับ Flight Controller ทำงานต่อ', group: 'ภารกิจ' },
);

const memberMethods = [
  ['take_off', 'takeOff'], ['auto_land', 'autoLand'], ['stop_motor', 'stopMotor'], ['calibration', 'calibration'],
  ['calibrateAndDelay', 'calibrateAndDelay'], ['wait', 'wait'], ['settle', 'settle'], ['poshold', 'posHold'],
  ['move_forward_cm', 'moveForward'], ['move_backward_cm', 'moveBackward'], ['move_left_cm', 'moveLeft'], ['move_right_cm', 'moveRight'],
  ['move_forward_fast', 'moveFastForward'], ['move_backward_fast', 'moveFastBackward'], ['move_left_fast', 'moveFastLeft'], ['move_right_fast', 'moveFastRight'],
  ['set_direction', 'direction'], ['move_time_dir', 'moveTimeDir'], ['set_pos', 'setPos'], ['set_yaw', 'setYaw'],
  ['up', 'up'], ['down', 'down'], ['set_height', 'setHeight'], ['poshold_heights', 'holdHeight'],
  ['smooth_set_height', 'smoothSetHeight'], ['rotate', 'rotate'], ['flip', 'flip'], ['circle_360', 'circle360'],
  ['jump', 'jump'], ['jump_end', 'jumpEnd'], ['picture', 'picture'], ['beep', 'beep'], ['video_begin', 'videoBegin'], ['video_end', 'videoEnd'],
  ['motor', 'motor'], ['get_height_cm', 'heightCm'], ['readGroundDistanceCm', 'readGroundDistanceCm'],
  ['readStableGroundDistanceCm', 'readStableGroundDistanceCm'],
] as const;
// Older sketches can use Studio's bare command names as shorthand for board methods.
const legacyBareCommand = new RegExp(`(?:^|[;{}])\\s*(?:${memberMethods.map(([name]) => name).join('|')})\\s*\\(`, 'm');
function memberSuggestions(owner: 'pArduino' | 'bare'): Cmd[] {
  return memberMethods.flatMap(([method, commandName]) => {
    const command = editorCommands.find(item => item.name === commandName);
    if (!command) return [];
    const args = /\(([^()]*)\);$/.exec(command.insert)?.[1] ?? '';
    const prefix = owner === 'pArduino' ? 'pArduino->' : '';
    const signatureArgs = args.replace(/\[\[|\]\]/g, '');
    const sig = `${prefix}${method}(${signatureArgs})`;
    return [{ ...command, name: method, owner, insert: `${prefix}${method}(${args});`, sig }];
  });
}
export const allEditorCommands: Cmd[] = [...editorCommands, ...memberSuggestions('pArduino'), ...memberSuggestions('bare')]
  .filter(command => !retiredCommands[command.name]);
allEditorCommands.push(
  { name: 'begin', owner: 'pArduino', insert: 'pArduino->begin();', sig: 'pArduino->begin()', desc: 'เริ่มต้นการเชื่อมต่อกับบอร์ด', group: 'เริ่มและจบการบิน' },
  { name: 'keyDo', owner: 'pArduino', insert: 'pArduino->keyDo(Arduino::KEY_1, [[key1]]);', sig: 'pArduino->keyDo(KEY, handler)', desc: 'ผูกฟังก์ชันภารกิจกับปุ่มรีโมท', group: 'ภารกิจ' },
  { name: 'keyDoTap', owner: 'pArduino', insert: 'pArduino->keyDoTap(Arduino::KEY_1, [[key1]], nullptr);', sig: 'pArduino->keyDoTap(KEY, singleHandler, doubleHandler)', desc: 'ผูกฟังก์ชันกับการกดครั้งเดียวหรือกดสองครั้ง', group: 'ภารกิจ' },
);

function portLabel(port: Port) {
  const info = port.getInfo?.();
  const path = port.getPath?.();
  const label = path ?? 'USB Serial';
  if (!info?.usbVendorId) return label;
  const hex = (value: number) => value.toString(16).toUpperCase().padStart(4, '0');
  return `${label} · USB ${hex(info.usbVendorId)}:${hex(info.usbProductId ?? 0)}`;
}

type Profile = { id: string; title: string };
const initialProfiles: Profile[] = [{ id: 'default', title: 'ภารกิจหลัก' }];

export function Studio({ user, desktop = false }: { user: string; desktop?: boolean }) {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);
  const catalogKey = `${storageNamespace(user)}:profiles`;
  const [profileId, setProfileId] = useState('default');
  const [profiles, setProfiles] = useState(initialProfiles);
  const [loaded, setLoaded] = useState(false);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<'add' | 'rename' | null>(null);

  useEffect(() => {
    let active = true;
    const loadProfiles = async () => {
      if (desktop) await window.droneStudioDesktop?.restoreStorage().catch(() => {});
      if (!active) return;
      try {
        const saved = JSON.parse(localStorage.getItem(catalogKey) ?? 'null');
        const entries = Array.isArray(saved?.profiles) && saved.profiles.filter((entry: unknown): entry is Profile => {
          if (!entry || typeof entry !== 'object') return false;
          const candidate = entry as Profile;
          return typeof candidate.id === 'string' && /^[\w-]+$/.test(candidate.id) && typeof candidate.title === 'string' && !!candidate.title.trim();
        });
        if (entries && entries.length) {
          setProfiles(entries);
          setProfileId(entries.some((entry: Profile) => entry.id === saved.active) ? saved.active : entries[0].id);
        }
      } catch { /* A missing profile index recovers the previous single-profile draft. */ }
      setLoaded(true);
    };
    void loadProfiles();
    return () => { active = false; };
  }, [catalogKey, desktop]);

  useEffect(() => {
    if (loaded) {
      try { localStorage.setItem(catalogKey, JSON.stringify({ profiles, active: profileId })); }
      catch { /* Profiles remain available in the current tab. */ }
    }
  }, [catalogKey, loaded, profileId, profiles]);

  if (!loaded) return <main data-studio-shell className="px-6 pt-24"><h1 className="text-4xl font-extrabold">Drone Studio</h1></main>;

  const profileControls = <>
    <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface-2 p-3">
      <label className="text-xs font-semibold" htmlFor="studio-profile">ชุดภารกิจ</label>
      <select id="studio-profile" className={`${input} max-w-full`} value={profileId}
        onChange={event => { setProfileId(event.target.value); }}>
        {profiles.map(profile => <option key={profile.id} value={profile.id}>{profile.title}</option>)}
      </select>
      <Button size="sm" variant="outline" disabled={profiles.length >= 20} onClick={() => { setName(''); setEditing('add'); }}><Plus aria-hidden /> เพิ่มชุด</Button>
      <Button size="sm" variant="ghost" onClick={() => { setName(profiles.find(profile => profile.id === profileId)?.title ?? ''); setEditing('rename'); }}>เปลี่ยนชื่อ</Button>
    </div>
    <Dialog open={editing !== null} onOpenChange={open => { if (!open) setEditing(null); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{editing === 'add' ? 'เพิ่มชุดภารกิจ' : 'เปลี่ยนชื่อชุดภารกิจ'}</DialogTitle>
          <DialogDescription>แต่ละชุดมีโค้ดและการตั้งค่าการบินของตัวเอง</DialogDescription>
        </DialogHeader>
        <form className="grid gap-3" onSubmit={event => {
          event.preventDefault();
          const title = name.trim();
          if (!title) return;
          if (editing === 'add') {
            const id = crypto.randomUUID();
            setProfiles(previous => [...previous, { id, title }]);
            setProfileId(id);
          } else {
            setProfiles(previous => previous.map(profile => profile.id === profileId ? { ...profile, title } : profile));
          }
          setEditing(null);
        }}>
          <label className="grid gap-1 text-sm">ชื่อชุดภารกิจ
            <input value={name} onChange={event => setName(event.target.value)} className={input} required maxLength={60} />
          </label>
          <Button type="submit">บันทึก</Button>
        </form>
      </DialogContent>
    </Dialog>
  </>;

  const activeProfileTitle = profiles.find(profile => profile.id === profileId)?.title ?? 'Drone Studio Project';
  return <StudioWorkspace key={profileId} user={user} profileId={profileId} projectTitle={activeProfileTitle} profileControls={profileControls} desktop={desktop} />;
}

function StudioWorkspace({ user, profileId, projectTitle, profileControls, desktop: desktopMode }: { user: string; profileId: string; projectTitle: string; profileControls: React.ReactNode; desktop: boolean }) {
  const router = useRouter();
  const {blueprint, update: updateBlueprint, ready:blueprintReady} = useBlueprint();
  const [fileDialog,setFileDialog] = useState<'create'|'rename'|'delete'|null>(null);
  const [fileName,setFileName] = useState('');
  const [showBlockCode,setShowBlockCode] = useState(true);
  const [blockOffset,setBlockOffset] = useState<number|undefined>();
  const blockSelection=useRef<{start:number;end:number}|null>(null);
  const [source, setSource] = useState(starter);
  const latestSource=useRef(source);latestSource.current=source;
  const [config, setConfig] = useState<StudioConfig>(defaultConfig);
  // On a small window the simulator would leave the editor only a sliver, so it starts hidden.
  const [simShown, setSimShown] = useState(true);
  useEffect(() => { if (window.innerWidth < 1280 || window.innerHeight < 760) setSimShown(false); }, []);
  const [servoTune, setServoTune] = useState<ServoTuneSettings>(defaultServoTuneSettings);
  const [liveServoSession, setLiveServoSession] = useState<ServoTuningSession | null>(null);
  const [model, setModel] = useState<ModelConfig>(setupDefaults);
  const [mode, setMode] = useState<'blocks' | 'cpp' | 'servo'>('cpp');
  const [blockDraft, setBlockDraft] = useState<Mission[]>([]);
  const [blockLanguage, setBlockLanguage] = useState<StudioLanguage>('th');
  const [tab, setTab] = useState<'commands' | 'config'>('commands');
  const [firmwareSource, setFirmwareSource] = useState<Record<string, string> | null>(null);
  const [firmwareOriginal, setFirmwareOriginal] = useState<Record<string, string> | null>(null);
  const [studioCodeFile, setStudioCodeFile] = useState('Main.ino');
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState('');
  const [toolOpen, setToolOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [commandCopy, setCommandCopy] = useState<{ name: string; ok: boolean } | null>(null);
  const [blockNotice, setBlockNotice] = useState(false);
  const [artifact, setArtifact] = useState<Artifact | null>(null);
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(true);
  const [updateState, setUpdateState] = useState<DesktopUpdateState>({ status: 'idle' });
  const [desktopSettings, setDesktopSettings] = useWorkspaceSettings(desktopMode);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [recentProjects, setRecentProjects] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState<'' | 'flash'>('');
  const [firmwareOpen, setFirmwareOpen] = useState(false);
  const [remoteSim, setRemoteSim] = useState(false);
  // The remote view stays as the user left it, so a plugged-in remote connects without choosing again.
  useEffect(() => { setRemoteSim(localStorage.getItem('drone-studio:remote-sim') === '1'); }, []);
  const [usbSupported, setUsbSupported] = useState(false);
  const [ports, setPorts] = useState<Port[]>([]);
  const [portIndex, setPortIndex] = useState('');
  const [progress, setProgress] = useState(0);
  const [terminalLogs, setTerminalLogs] = useState<string[]>([]);
  const [projectName, setProjectName] = useState(projectTitle);
  const lastLogProgress = useRef(0);
  const projectFileInput = useRef<HTMLInputElement>(null);
  const openingNativeProject = useRef(false);
  const loadingBoardFiles = useRef<Promise<Record<string, string>> | null>(null);
  const blockGeneratedSource = useRef<string | null>(null);
  const restoredBlockDraft = useRef(false);
  const storage = profileId === 'default' ? storageNamespace(user) : `${storageNamespace(user)}:profile:${profileId}`;

  useEffect(() => {
    const bridge = window.droneStudioDesktop;
    if (!bridge) return;
    const applyState = (state: DesktopUpdateState) => {
      if (state.status === 'available' && localStorage.getItem('drone-studio:update-dismissed') === state.version) {
        setUpdateState({ status: 'current', version: state.version });
      } else setUpdateState(state);
    };
    void bridge.getUpdateState().then(applyState).catch(() => {});
    return bridge.onUpdateState(applyState);
  }, []);

  const updateDesktopApp = async () => {
    const bridge = window.droneStudioDesktop;
    if (!bridge) {
      window.location.assign('/api/studio/desktop-installer');
      return;
    }
    try {
      if (updateState.status === 'available') setUpdateState(await bridge.downloadUpdate());
      else if (updateState.status === 'downloaded') setUpdateState(await bridge.installUpdate());
      else setUpdateState(await bridge.checkForUpdates());
    } catch (error) {
      setUpdateState({ status: 'error', message: error instanceof Error ? error.message : String(error) });
    }
  };

  const updateActionLabel = updateState.status === 'checking' ? 'กำลังตรวจสอบเวอร์ชัน…'
    : updateState.status === 'available' ? `ดาวน์โหลดเวอร์ชัน ${updateState.version ?? 'ใหม่'}`
      : updateState.status === 'downloading' ? `กำลังดาวน์โหลด ${updateState.percentage ?? 0}%`
        : updateState.status === 'downloaded' ? `ติดตั้งเวอร์ชัน ${updateState.version ?? 'ใหม่'}`
          : updateState.status === 'installing' ? 'กำลังติดตั้งอัปเดต…'
            : updateState.status === 'current' ? 'ตรวจอีกครั้ง · เวอร์ชันล่าสุดแล้ว'
              : updateState.status === 'error' ? 'ลองตรวจสอบอัปเดตอีกครั้ง' : 'ตรวจสอบอัปเดต';

  useEffect(() => {
    if(!blueprintReady)return;
    try { setBlockLanguage((localStorage.getItem('drone-studio:block-language') ?? localStorage.getItem('drone-studio-block-language')) === 'en' ? 'en' : 'th'); }
    catch { /* Keep Thai if browser storage is unavailable. */ }
  }, [blueprintReady]);

  const changeBlockLanguage = (language: StudioLanguage) => {
    setBlockLanguage(language);
    try { localStorage.setItem('drone-studio:block-language', language); }
    catch { /* Keep the selection for this open Studio session. */ }
  };

  useEffect(() => {
    try {
      const draft = JSON.parse(localStorage.getItem(storage) ?? 'null');
      if (draft) {
        if (typeof draft.source === 'string') {
          const restoredSource = draft.source === previousStarter ? starter : draft.source;
          setSource(restoredSource);
          try {
            setBlockDraft(parseProgram(restoredSource));
            if (draft.mode === 'blocks') setMode('blocks');
          } catch {
            if (draft.mode === 'blocks') setMode('cpp');
          }
        }
        const savedBlocks = JSON.parse(localStorage.getItem(`${storage}:blocks`) ?? 'null');
        if (Array.isArray(savedBlocks)) {
          setBlockDraft(savedBlocks as Mission[]);
          restoredBlockDraft.current = true;
        }
        setConfig(readConfig(draft.config));
        setServoTune(readServoTuneSettings(draft.servoTune));
        for (const key of Object.keys(setupDefaults) as (keyof ModelConfig)[]) {
          if (Number.isFinite(draft.model?.[key]) && draft.model[key] > 0 && draft.model[key] <= 2500) {
            setModel(previous => ({ ...previous, [key]: draft.model[key] }));
          }
        }
        if (draft.mode === 'servo') setMode('servo');
      }
      const saved = JSON.parse(localStorage.getItem(`${storage}:hex`) ?? 'null');
      if (typeof saved?.job === 'string' && typeof saved?.hex === 'string') setArtifact(saved);
    } catch { /* A broken or unavailable draft must not prevent Studio from opening. */ }

    const update = () => {
      setOnline(navigator.onLine);
    };
    const serial = serialApi();
    setUsbSupported(Boolean(serial));
    if (serial) {
      const showPortError = (error: unknown) => {
        setPorts([]);
        setPortIndex('');
        setNotice(`อ่านรายการพอร์ตจากระบบไม่สำเร็จ: ${error instanceof Error ? error.message : String(error)}`);
      };
      const refresh = () => {
        void serial.getPorts().then(found => {
          setPorts(found);
          setPortIndex(current => current && Number(current) < found.length ? current : found.length ? '0' : '');
          setNotice(current => current.startsWith('อ่านรายการพอร์ตจากระบบไม่สำเร็จ:') ? '' : current);
        }).catch(showPortError);
      };
      void serial.getPorts().then(found => { setPorts(found); if (found.length) setPortIndex('0'); }).catch(showPortError);
      serial.addEventListener('connect', refresh);
      serial.addEventListener('disconnect', refresh);
      window.addEventListener('focus', refresh);
      window.addEventListener('online', update);
      window.addEventListener('offline', update);
      update(); setReady(true);
      return () => {
        serial.removeEventListener('connect', refresh);
        serial.removeEventListener('disconnect', refresh);
        window.removeEventListener('focus', refresh);
        window.removeEventListener('online', update);
        window.removeEventListener('offline', update);
      };
    }
    update();
    setReady(true);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, [storage, user]);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(storage, JSON.stringify({ source, config, model, mode, servoTune }));
        localStorage.setItem(`${storage}:blocks`, JSON.stringify(blockDraft));
      }
      catch { /* The current tab still holds the draft. */ }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [ready, storage, source, config, model, mode, servoTune, blockDraft]);

  const parseSource = useDeferredValue(source);
  const parsed = useMemo(() => {
    try { return { missions: parseProgram(parseSource), error: '' }; }
    catch (error) { return { missions: [], error: String((error as Error).message) }; }
  }, [parseSource]);
  useEffect(() => {
    if (!ready || parseSource !== source) return;
    if (restoredBlockDraft.current) {
      restoredBlockDraft.current = false;
      return;
    }
    if (blockGeneratedSource.current === source) {
      blockGeneratedSource.current = null;
      return;
    }
    blockGeneratedSource.current = null;
    if (parsed.error) return;
    setBlockDraft(current => JSON.stringify(current) === JSON.stringify(parsed.missions) ? current : parsed.missions);
  }, [ready, source, parseSource, parsed]);
  const configError = useMemo(() => {
    try { readConfig(config); return ''; } catch (error) { return (error as Error).message; }
  }, [config]);
  const orderError = useMemo(() => checkFlightOrder(parsed.missions).join(' · '), [parsed.missions]);
  const mission = parsed.missions.find(item => item.steps.length > 0) ?? parsed.missions[0] ?? emptyMission;
  const previewMissions = useMemo(() => parsed.missions.reduce<Mission[]>((selected, candidate) => {
    const existing = selected.findIndex(item => item.key === candidate.key);
    if (existing < 0) selected.push(candidate);
    else if (!selected[existing].steps.length && candidate.steps.length) selected[existing] = candidate;
    return selected;
  }, []).filter(item => item.steps.length > 0), [parsed.missions]);
  const previewCode = useMemo(() => parsed.error || orderError || !previewMissions.length ? '' : simulatorSource(previewMissions, model.takeoffHeight, config.MIN_HEIGHT_CM), [previewMissions, model.takeoffHeight, config.MIN_HEIGHT_CM, parsed.error, orderError]);
  const sourceKind = source.trim() ? 'cpp' : 'blocks';
  const job = JSON.stringify({ firmwareRevision: 'studio-cpp-v1', sourceKind, source, config, ...(firmwareSource ? { firmwareSource } : {}) });
  const currentHex = artifact?.job === job ? artifact.hex : null;
  const selectedPort = portIndex === '' ? null : ports[Number(portIndex)] ?? null;
  const unsupportedPreview = [...new Set(previewMissions.flatMap(item => simulatorUnsupportedSteps(item, model.takeoffHeight)))];
  const flightConfig = useMemo(() => ({ ...simFlightConfig,
    motionMultipliers: {
      fw: config.MS_PER_CM_FWD, bw: config.MS_PER_CM_BACK, ml: config.MS_PER_CM_LEFT, mr: config.MS_PER_CM_RIGHT,
      fwFast: config.MS_PER_CM_FWD_FAST, bwFast: config.MS_PER_CM_BACK_FAST, mlFast: config.MS_PER_CM_LEFT_FAST, mrFast: config.MS_PER_CM_RIGHT_FAST,
    },
    yawMsPerDegree: config.YAW_MS_PER_DEG,
    yawSettleMs: config.YAW_EXTRA_MS,
    autoLandHoldMs: config.AUTO_LAND_HOLD_MS,
    landApproachCm: config.LAND_APPROACH_CM && Math.max(config.LAND_APPROACH_CM, config.MIN_HEIGHT_CM),
    landDescendMs: config.LAND_DESCEND_MS,
    motionModel: { takeoffHeightCm: model.takeoffHeight, climbSpeedCmPerSec: model.climbSpeed, descentSpeedCmPerSec: model.descentSpeed, responseMs: model.responseMs },
  }), [config, model]);

  function edit(next: string) {
    setSource(next.slice(0, maxSourceLength));
    setBlockNotice(false);
    setTerminalLogs([]);
  }

  function loadCodeSource(): Promise<Record<string, string>> {
    if (firmwareSource) return Promise.resolve(firmwareSource);
    if (loadingBoardFiles.current) return loadingBoardFiles.current;
    setSourceLoading(true);
    setSourceError('');
    loadingBoardFiles.current = fetchBoardFiles().finally(() => {
      loadingBoardFiles.current = null;
      setSourceLoading(false);
    });
    return loadingBoardFiles.current;
  }

  async function fetchBoardFiles(): Promise<Record<string, string>> {
    try {
      const response = await fetch('/api/studio/firmware/source', { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'โหลดซอร์สโค้ดบนบอร์ดไม่สำเร็จ');
      const original = result as Record<string, string>;
      setFirmwareOriginal(original);
      let saved: Record<string, string> = {};
      try {
        const draft = JSON.parse(localStorage.getItem(`${storage}:firmware-source`) ?? 'null');
        if (draft && typeof draft === 'object' && !Array.isArray(draft)) saved = draft;
      } catch { /* Ignore a damaged local source draft. */ }
      const editable = { ...original };
      for (const [name,text] of Object.entries(saved)) if (validProjectFilename(name) && typeof text === 'string') editable[name] = text;
      setFirmwareSource(editable);
      return editable;
    } catch (error) {
      setSourceError((error as Error).message);
      return {};
    }
  }

  function editFirmwareFile(name: string, value: string) {
    if (!firmwareSource || value.length > 256_000) return;
    const updated = { ...firmwareSource, [name]: value };
    if (Object.values(updated).reduce((total, text) => total + text.length, 0) > 500_000) {
      setNotice('ซอร์สรวมใหญ่เกินไป · ลดขนาดให้ต่ำกว่า 500 KB ก่อนคอมไพล์');
      return;
    }
    setFirmwareSource(updated);
    try { localStorage.setItem(`${storage}:firmware-source`, JSON.stringify(updated)); } catch { setNotice('บันทึก source ในเครื่องไม่สำเร็จ · ตรวจพื้นที่จัดเก็บของเบราว์เซอร์'); }
    setArtifact(null);
  }

  function resetFirmwareFile() {
    const original = firmwareOriginal?.[studioCodeFile];
    if (original === undefined) return;
    editFirmwareFile(studioCodeFile, original);
  }

  // Replacing across files has to be saved in one go, or each write would undo the previous one.
  function replaceInFiles(changes: Record<string, string>) {
    const { 'Main.ino': main, ...board } = changes;
    if (main !== undefined) edit(main);
    if (!firmwareSource || !Object.keys(board).length) return;
    const updated = { ...firmwareSource, ...board };
    if (Object.values(updated).some(text => text.length > 256_000) || Object.values(updated).reduce((total, text) => total + text.length, 0) > 500_000) {
      setNotice('ซอร์สรวมใหญ่เกินไป · ยกเลิกการแทนที่ในไฟล์บอร์ด');
      return;
    }
    setFirmwareSource(updated);
    try { localStorage.setItem(`${storage}:firmware-source`, JSON.stringify(updated)); } catch { setNotice('บันทึก source ในเครื่องไม่สำเร็จ · ตรวจพื้นที่จัดเก็บของเบราว์เซอร์'); }
    setArtifact(null);
  }

  const [search, setSearch] = useState<SearchRequest | null>(null);
  const [marks, setMarks] = useState<{ start: number; end: number }[]>([]);
  const [reveal, setReveal] = useState<{ start: number; end: number; nonce: number; focus: boolean } | null>(null);
  const desktopEditorHandle = () => (window as Window & { __droneStudioMonaco?: StudioEditorHandle }).__droneStudioMonaco;
  const editorValue = () => desktopEditorHandle()?.value() ?? visibleCode;
  const editorCaret = () => desktopEditorHandle()?.caret() ?? 0;
  const focusEditor = () => desktopEditorHandle()?.focus();
  const openSearch = useCallback((scope: SearchRequest['scope'] | undefined, replace = false) => {
    const handle = (window as Window & { __droneStudioMonaco?: StudioEditorHandle }).__droneStudioMonaco;
    const area = document.querySelector<HTMLTextAreaElement>('[data-sim-editor] textarea');
    const selection = handle?.selection();
    const value = handle?.value() ?? area?.value ?? '';
    const selected = value.slice(selection?.start ?? area?.selectionStart ?? 0, selection?.end ?? area?.selectionEnd ?? 0);
    setSearch(previous => ({ scope: scope ?? previous?.scope ?? 'file', replace, seed: selected.includes('\n') ? '' : selected, nonce: (previous?.nonce ?? 0) + 1 }));
  }, []);
  const showMatch = useCallback((file: string, start: number, end: number, focus: boolean) => {
    setStudioCodeFile(file);
    setReveal(previous => ({ start, end, focus, nonce: (previous?.nonce ?? 0) + 1 }));
  }, []);
  const closeSearch = () => { setSearch(null); setMarks([]); setReveal(null); requestAnimationFrame(focusEditor); };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      if (matchesShortcut(event, desktopSettings.shortcuts.save)) {
        event.preventDefault();
        event.stopPropagation();
        void saveProjectFile();
        return;
      }
      if (matchesShortcut(event, desktopSettings.shortcuts.openSettings ?? 'Ctrl+,')) {
        event.preventDefault();
        event.stopPropagation();
        setSettingsOpen(true);
        return;
      }
      const find = matchesShortcut(event, desktopSettings.shortcuts.find);
      if (!find && !(event.ctrlKey || event.metaKey) ) return;
      const everywhere = event.code === 'KeyF' && event.shiftKey;
      const inFile = mode === 'cpp' && (find || (!event.shiftKey && event.code === 'KeyH'));
      if (!everywhere && !inFile) return;
      event.preventDefault();
      event.stopPropagation();
      if (everywhere) setMode('cpp');
      openSearch(everywhere ? 'project' : event.code === 'KeyH' ? undefined : 'file', event.code === 'KeyH');
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [mode, openSearch, desktopMode, desktopSettings.shortcuts, saveProjectFile]);

  function updateSteps(steps: Step[]) {
    const missions = parsed.missions.some(item => item.key === mission.key && item.doubleTap === mission.doubleTap)
      ? parsed.missions.map(item => item.key === mission.key && item.doubleTap === mission.doubleTap ? { ...item, steps } : item)
      : [...parsed.missions, { ...mission, steps }];
    edit(printProgram(missions));
  }

  async function applyServoTune() {
    const port=Number(servoTune.port.replace('PORT',''));try{updateBlueprint({...blueprint,modules:blueprint.modules.map(m=>m.port===port?{...m,minPulse:servoTune.minimum,maxPulse:servoTune.maximum,pulse:servoTune.pulse}:m)});}catch(error){setNotice(String(error));return;}
    const selectedPort=servoPortNumber(servoTune.port);if(selectedPort===null)return;
    const before=source;const routine=mission.name&&/^[A-Za-z_]\w*$/.test(mission.name)?mission.name:`key${mission.key}${mission.doubleTap?'Double':''}`;
    setNotice('กำลังใส่ค่าจูนลงใน C++…');
    try{const result=await insertCppStatement(before,routine,printStep({name:'servoRelease',args:[selectedPort,servoTune.pulse]}));if(latestSource.current!==before)throw new Error('โค้ดเปลี่ยนระหว่างอ่าน · กดใส่ค่าจูนอีกครั้ง');edit(result.source);setStudioCodeFile('Main.ino');setMode('cpp');setNotice(`ใส่ค่าจูน ${servoTune.port}, ${servoTune.pulse} µs ใน ${result.routine} แล้ว · พร้อม compile/upload หรือ export Arduino`);}catch(error){setNotice(error instanceof Error?error.message:String(error));}
  }

  function commandStep(name: string) {
    const entry = commands.get(name);
    return entry ? { name, args: entry.args.filter(arg => !arg.optional).map(arg => arg.value) } : null;
  }

  async function copyCommand(name: string, snippet: string) {
    try {
      await navigator.clipboard.writeText(snippet);
      setCommandCopy({ name, ok: true });
    } catch {
      setCommandCopy({ name, ok: false });
    }
  }

  function insert(step: Step) {
    if(mode!=='cpp'&&mode!=='blocks')return;
    const snippet=printStep(step);
    const handle=desktopEditorHandle();
    const current=handle?.value()??visibleCode;
    let start=handle?.selection().start??current.length;
    let end=handle?.selection().end??start;
    let text=snippet;
    if(mode==='blocks'){
      const selection=blockSelection.current;
      if(selection){const selected=current.slice(selection.start,selection.end);start=selection.end;end=start;if(selected.trimEnd().endsWith('}'))start=end=current.lastIndexOf('}',selection.end-1);text='\n  '+snippet+'\n';}
      else {start=end=current.length;text='\nvoid customMission() {\n  '+snippet+'\n}\n';}
    }
    const next=current.slice(0,start)+text+current.slice(end);
    if(studioCodeFile==='Main.ino')edit(next);else editFirmwareFile(studioCodeFile,next);
    showMatch(studioCodeFile,start,start+text.length,true);setToolOpen(false);
  }

  async function choosePort() {
    const serial = serialApi();
    if (!serial) { setNotice('เบราว์เซอร์นี้ไม่รองรับ USB Serial โปรดเปิด Chrome หรือ Edge'); return; }
    try {
      const granted = await serial.requestPort();
      const found = await serial.getPorts();
      const info = granted.getInfo?.();
      const path = granted.getPath?.();
      const index = found.findIndex(port => port === granted || (path && port.getPath?.() === path)
        || (info && port.getInfo?.().usbVendorId === info.usbVendorId && port.getInfo?.().usbProductId === info.usbProductId));
      if (index < 0) {
        setPorts(found);
        setPortIndex('');
        setNotice('พอร์ตนี้ไม่ใช่ USB Serial ที่รองรับสำหรับบอร์ดโดรน');
        return;
      }
      setPorts(found);
      setPortIndex(String(index));
      setNotice('เลือกพอร์ตแล้ว · พร้อมคอมไพล์และอัปโหลด');
    } catch (error) { setNotice((error as Error).name === 'NotFoundError' ? 'ยังไม่ได้เลือกพอร์ต USB' : (error as Error).message); }
  }

  useEffect(() => { void loadCodeSource(); }, [storage]);

  async function upload(servoTuningOnly = false): Promise<boolean> {
    if (liveServoSession) { setNotice('ตัดการเชื่อมต่อจูนเซอร์โวก่อน แล้วจึงอัปโหลดผ่านพอร์ตเดียวกัน'); return false; }
    const serial = serialApi();
    if (!serial || !selectedPort) { setNotice('เลือกพอร์ต USB ของ Arduino Nano ก่อนอัปโหลด'); return false; }
    const uploadJob = servoTuningOnly
      ? JSON.stringify({ firmwareRevision: 'studio-live-servo-auto-flash-v2', servoTuningOnly: true, config, ...(firmwareSource ? { firmwareSource } : {}) })
      : job;
    const matchingArtifact = artifact?.job === uploadJob ? artifact : null;
    setBusy('flash'); setProgress(0); setTerminalLogs([]); setNotice(''); lastLogProgress.current = 0;
    try {
      let hex = matchingArtifact?.hex ?? null;
      if (!hex) {
        setNotice('กำลังคอมไพล์สำหรับ Arduino Nano (ATmega328P)…');
        setTerminalLogs(['Sketch uses Drone Studio · Arduino Nano · ATmega328P', 'กำลังส่งโค้ดให้ Arduino CLI…']);
        const response = await fetch('/api/studio/firmware', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: uploadJob });
        const result = await response.json();
        const compilerLogs: string[] = Array.isArray(result.logs) ? result.logs : [];
        setTerminalLogs([...compilerLogs, ...(response.ok ? ['คอมไพล์สำเร็จ · Arduino Nano · ATmega328P'] : [])]);
        if (!response.ok) throw new Error(result.error || 'คอมไพล์ไม่สำเร็จ');
        if (typeof result.hex !== 'string') throw new Error('เซิร์ฟเวอร์ไม่ส่งไฟล์โค้ดบนบอร์ดกลับมา');
        const compiledHex: string = result.hex;
        hex = compiledHex;
        readHex(compiledHex);
        const record: Artifact = { job: uploadJob, hex: compiledHex, logs: [...compilerLogs, 'คอมไพล์สำเร็จ · Arduino Nano · ATmega328P'] };
        setArtifact(record);
        try { localStorage.setItem(`${storage}:hex`, JSON.stringify(record)); } catch { /* Compiled firmware remains ready in this tab. */ }
      } else setTerminalLogs(matchingArtifact?.logs ?? ['ใช้โค้ดบนบอร์ดที่คอมไพล์ไว้สำหรับโค้ดและ Config ชุดนี้']);
      setTerminalLogs(previous => [...previous, '', `กำลังเชื่อมต่อกับ ${portLabel(selectedPort)}…`, 'กำลังรีเซ็ต Nano และตรวจ Bootloader…']);
      if (typeof hex !== 'string') throw new Error('ไม่พบโค้ดบนบอร์ดสำหรับอัปโหลด');
      const uploadStarted = performance.now();
      await flashNanoAuto(selectedPort, readHex(hex), percent => {
        setProgress(percent);
        const milestone = Math.floor(percent / 10) * 10;
        if (milestone > lastLogProgress.current && milestone < 100) {
          lastLogProgress.current = milestone;
          setTerminalLogs(previous => [...previous, `Writing | ${milestone}%`]);
        }
        if (percent === 100) setTerminalLogs(previous => [...previous, 'Bootloader ยืนยันการเขียนทุกหน้าแล้ว']);
      }, () => {
        setNotice('ไม่ตอบที่ 57600 · กำลังลอง Bootloader 115200…');
        setTerminalLogs(previous => [...previous, 'Bootloader ไม่ตอบที่ 57600 · กำลังลอง 115200']);
      });
      const uploadSeconds = ((performance.now() - uploadStarted) / 1000).toFixed(1);
      setTerminalLogs(previous => [...previous, `อัปโหลดใช้เวลา ${uploadSeconds} วินาที (ไม่รวมคอมไพล์)`]);
      // A saved copy of older board source overrides the bundled one, including the low-altitude protection.
      // A saved copy of a board file replaces the bundled one, so newer features can silently be missing.
      const markers = { 'config.hpp': 'LAND_APPROACH_CM', 'protocol.cpp': 'LAND_APPROACH_CM', 'protocol.hpp': 'heightFresh', 'DroneEasy.cpp': 'heightKnown', 'DroneEasy.hpp': 'heightKnown', 'Servo.ino': 'release_servo_degree' };
      const outdated = Object.entries(markers).filter(([file, marker]) => { const saved = (firmwareSource as Record<string, string> | undefined)?.[file]; return saved !== undefined && !saved.includes(marker); }).map(([file]) => file);
      setNotice(outdated.length
        ? `อัปโหลดสำเร็จ แต่ใช้ไฟล์เก่าที่บันทึกไว้ ฟีเจอร์ใหม่บางอย่างจะไม่มี · เปิดแท็บ ${outdated.join(', ')} กด “คืนไฟล์นี้” แล้วอัปโหลดอีกครั้ง`
        : 'อัปโหลดสำเร็จ · Bootloader ยืนยันการเขียนทุกหน้าแล้ว');
      setTerminalLogs(previous => [...previous, 'avrdude done.  Thank you.']);
      return true;
    } catch (error) {
      const message = (error as Error).message;
      setNotice(message);
      setTerminalLogs(previous => [...previous, `avrdude: error: ${message}`]);
      return false;
    } finally { setBusy(''); }
  }

  const invalid = Boolean(configError);
  const programEmpty = sourceKind === 'cpp' ? !source.trim()
    : !parsed.missions.some(item => item.steps.length || item.setupSteps?.length);
  const projectSnapshot=useMemo(()=>{if(!firmwareSource)return undefined;try{return createStudioProject({name:projectName,workspace:{source,blockDraft,config,model,servoTune,mode,firmwareSource,blueprint}});}catch{return undefined;}},[projectName,source,blockDraft,config,model,servoTune,mode,firmwareSource,blueprint]);
  const studioFiles = ['Main.ino', ...Object.keys(firmwareSource ?? {})];
  const visibleCode = studioCodeFile === 'Main.ino' ? source : firmwareSource?.[studioCodeFile] ?? '';
  const symbolIndex = useMemo(() => indexFiles({ ...firmwareSource, 'Main.ino': source }), [firmwareSource, source]);
  const codeSuggestions = useMemo(() => {
    if (!firmwareSource) return allEditorCommands;
    const declarations: Cmd[] = [];
    for (const [file, text] of Object.entries(firmwareSource)) {
      const className = /\b(?:class|struct)\s+(\w+)/.exec(text)?.[1] ?? file.replace(/\.[^.]+$/, '');
      for (const match of text.matchAll(/\b([A-Za-z_]\w*(?:\s*[*&])?)\s+([A-Za-z_]\w*)\s*\(([^;{}]*)\)\s*(?:const\s*)?;/g)) {
        const [, resultType, name, args] = match;
        if (!name || ['if', 'while', 'switch', 'for'].includes(name)) continue;
        declarations.push({ name, owner: 'any', insert: `${name}(${args.trim() ? '[[ ]]' : ''})`, sig: `${resultType.trim()} ${name}(${args})`, desc: `ประกาศที่พบใน ${file} · ${className}`, group: 'ภารกิจ' });
      }
    }
    const unique = new Map<string, Cmd>();
    for (const command of [...allEditorCommands, ...declarations]) unique.set(`${command.owner}:${command.name}`, command);
    return [...unique.values()];
  }, [firmwareSource]);

  function downloadFiles(code: Record<string, string> = firmwareSource ?? {}) {
    return [
      { name: 'Main.ino', content: source },
      ...Object.entries(code).map(([name, content]) => ({ name, content })),
      { name: 'studio-config.json', content: JSON.stringify({ config, model, servoTune }, null, 2) },
      { name: 'README.txt', content: 'Drone Studio code bundle\n\nMain.ino is the editable mission sketch. Source files and studio-config.json are included for local review and compilation.\n' },
    ];
  }

  async function download(format: 'ino' | 'zip' | 'tar.gz' | 'tar.xz') {
    try {
      const code = firmwareSource ?? await loadCodeSource();
      await downloadStudioBundle(downloadFiles(code), format);
      setNotice(`เตรียมดาวน์โหลด ${format === 'ino' ? 'Main.ino' : `ชุดโค้ด .${format}`} แล้ว`);
    } catch (error) { setNotice(`ดาวน์โหลดไม่สำเร็จ: ${(error as Error).message}`); }
  }

  async function saveProjectFile() {
    try {
      const code = firmwareSource ?? await loadCodeSource();
      if (!Object.keys(code).length) throw new Error('โหลดไฟล์ C++ ไม่สำเร็จ · เชื่อมต่อแอปหรืออินเทอร์เน็ตแล้วลองอีกครั้ง');
      const project = createStudioProject({
        name: projectName,
        workspace: { source, blockDraft, config, model, servoTune, mode, firmwareSource: code, blueprint },
      });
      const bridge = window.droneStudioDesktop;
      if (bridge?.saveProjectBinary) {
        const filename = await bridge.saveProjectBinary(project.name, await encodeStudioProject(project));
        if (filename) setNotice(`บันทึก ${filename} แล้ว`);
      } else {
        await downloadStudioProject(project);
        setNotice(`บันทึก ${projectName}${studioProjectExtension} แล้ว · เปิดต่อได้ทั้งบนเว็บและแอป`);
      }
    } catch (error) {
      setNotice(`บันทึกโปรเจกต์ไม่สำเร็จ: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async function loadProjectText(text: string) {
    try {
      const project = parseStudioProject(text);
      await loadCodeSource();
      for (const retired of ['FcAttitudeFrame.hpp', 'GroundRangeGuard.hpp']) delete project.workspace.firmwareSource[retired];
      setFirmwareSource(project.workspace.firmwareSource);
      try { localStorage.setItem(`${storage}:firmware-source`, JSON.stringify(project.workspace.firmwareSource)); }
      catch { /* Imported sources remain active for this session and can still be saved as a project file. */ }
      setProjectName(project.name);
      setSource(project.workspace.source);
      setBlockNotice(false);
      restoredBlockDraft.current = true;
      setBlockDraft(project.workspace.blockDraft);
      setConfig(project.workspace.config);
      setModel(project.workspace.model);
      if(project.workspace.blueprint)updateBlueprint(project.workspace.blueprint);
      setServoTune(project.workspace.servoTune);
      if (project.workspace.mode === 'blocks') {
        try { parseProgram(project.workspace.source); setMode('blocks'); }
        catch { setMode('cpp'); }
      } else setMode(project.workspace.mode);
      setStudioCodeFile('Main.ino');
      setArtifact(null);
      setNotice(`เปิดโปรเจกต์ “${project.name}” แล้ว · บันทึกอัตโนมัติในเครื่องนี้`);
      return true;
    } catch (error) {
      setNotice(`เปิดโปรเจกต์ไม่สำเร็จ: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }

  async function openProjectFile(file: File) {
    try {
      if (file.size > 100*1024*1024) throw new Error('ไฟล์ใหญ่เกิน 100 MB');
      const decoded=await decodeStudioProject(new Uint8Array(await file.arrayBuffer()));
      updateBlueprint(decoded.blueprint);
      if(decoded.project)await loadProjectText(JSON.stringify(decoded.project));else setNotice('โหลดโดรนที่แต่งไว้แล้ว · โค้ดภารกิจปัจจุบันยังอยู่');
    } catch (error) {
      setNotice(`เปิดโปรเจกต์ไม่สำเร็จ: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  function chooseProjectFile() {
    const bridge = window.droneStudioDesktop;
    if (bridge?.chooseProject) {
      void bridge.chooseProject().catch(error => setNotice(`เปิดโปรเจกต์ไม่สำเร็จ: ${error.message}`));
    } else projectFileInput.current?.click();
  }

  async function loadRecentProjects() {
    const bridge = window.droneStudioDesktop;
    if (!bridge?.getRecentProjects) return;
    try { setRecentProjects(await bridge.getRecentProjects()); }
    catch (error) { setNotice(`อ่านโปรเจกต์ล่าสุดไม่สำเร็จ: ${error instanceof Error ? error.message : String(error)}`); }
  }

  function openRecentProject(path: string) {
    const bridge = window.droneStudioDesktop;
    if (!bridge?.openRecentProject) return;
    void bridge.openRecentProject(path).catch(error => setNotice(`เปิดโปรเจกต์ล่าสุดไม่สำเร็จ: ${error instanceof Error ? error.message : String(error)}`));
  }

  const receiveNativeProject = useEffectEvent(async () => {
    const bridge = window.droneStudioDesktop;
    if (!ready || busy || liveServoSession || openingNativeProject.current || !bridge?.getPendingProject || !bridge.completeProjectOpen) return;
    openingNativeProject.current = true;
    try {
      const pending = await bridge.getPendingProject();
      if (pending) {
        let accepted=false;
        if(pending.bytes){const decoded=await decodeStudioProject(pending.bytes);updateBlueprint(decoded.blueprint);accepted=decoded.project?await loadProjectText(JSON.stringify(decoded.project)):true;}else accepted=await loadProjectText(pending.text);
        await bridge.completeProjectOpen(pending.id, accepted);
      }
    } catch (error) {
      setNotice(`เปิดโปรเจกต์ไม่สำเร็จ: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      openingNativeProject.current = false;
    }
  });

  useEffect(() => {
    const bridge = window.droneStudioDesktop;
    if (!ready || !bridge?.onProjectPending) return;
    const receive = () => { void receiveNativeProject(); };
    const stop = bridge.onProjectPending(receive);
    receive();
    return stop;
  }, [ready, busy, liveServoSession]);

  const renderCodeWorkspace = () => <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
    <div role="tablist" aria-label="ไฟล์ใน Code" className="flex min-h-12 shrink-0 items-center gap-1 overflow-x-auto border-b border-line bg-surface-2 p-2">
      {studioFiles.map(file => <Button key={file} role="tab" aria-selected={studioCodeFile === file} className="shrink-0" size="sm" variant={studioCodeFile === file ? 'default' : 'ghost'} onClick={() => setStudioCodeFile(file)}>
        {file === 'Main.ino' ? <FileCode2 aria-hidden /> : <CodeXml aria-hidden />}{file}
      </Button>)}
      <Button size="sm" variant="outline" onClick={()=>{setFileName('');setFileDialog('create');}}><Plus aria-hidden/>ไฟล์ใหม่</Button>
      <Button size="sm" variant="ghost" disabled={studioCodeFile==='Main.ino'||!!firmwareOriginal?.[studioCodeFile]} onClick={()=>{setFileName(studioCodeFile);setFileDialog('rename');}}>เปลี่ยนชื่อ</Button>
      <Button size="sm" variant="ghost" disabled={studioCodeFile==='Main.ino'||!!firmwareOriginal?.[studioCodeFile]} onClick={()=>setFileDialog('delete')}>ลบไฟล์</Button>
      {sourceLoading && <span role="status" className="px-2 text-xs text-muted-foreground">กำลังโหลดไฟล์ C++…</span>}
      <Button type="button" size="sm" variant="outline" onClick={()=>{setBlockOffset(desktopEditorHandle()?.caret());setMode('blocks');setShowBlockCode(true);}}>แสดงบล็อก</Button>
      <Button type="button" size="sm" variant="outline" className="ml-auto shrink-0" title="ค้นหาในไฟล์ Ctrl+F · ทุกไฟล์ Ctrl+Shift+F" onClick={() => openSearch('file')}>ค้นหา</Button>
      {sourceError && <span role="status" className="px-2 text-xs text-destructive">ไฟล์ C++ โหลดไม่ได้: {sourceError}</span>}
    </div>
    {studioCodeFile !== 'Main.ino' && firmwareSource && <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-1.5">
      <p className="text-xs text-muted-foreground">แก้ไขและบันทึกอัตโนมัติ · คอมไพล์/อัปโหลดจะใช้ไฟล์นี้</p>
      <Button type="button" size="sm" variant="outline" onClick={resetFirmwareFile} disabled={firmwareSource[studioCodeFile] === firmwareOriginal?.[studioCodeFile]}><RotateCcw aria-hidden /> คืนไฟล์นี้</Button>
    </div>}
    {search && <CodeSearch request={search} activeFile={studioCodeFile}
      files={studioFiles.map(name => ({ name, text: name === 'Main.ino' ? source : firmwareSource?.[name] ?? '' }))}
      caret={editorCaret} onScope={scope => openSearch(scope)} onReveal={showMatch}
      onReplace={replaceInFiles} onMarks={setMarks} onClose={closeSearch} />}
    <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-sim-editor>
      <DesktopCodeEditor value={visibleCode}
        onChange={value => studioCodeFile === 'Main.ino' ? edit(value) : editFirmwareFile(studioCodeFile, value)}
        commands={codeSuggestions} settings={desktopSettings} workspace={{config,files:{...firmwareSource,'Main.ino':source},filename:studioCodeFile,onOpenFile:setStudioCodeFile,onFilesChange:files=>{const {'Main.ino':main,...rest}=files;if(main!==undefined)edit(main);setFirmwareSource(rest);try{localStorage.setItem(`${storage}:firmware-source`,JSON.stringify(rest));}catch{setNotice('บันทึกไฟล์เพิ่มเติมไม่ได้ · ส่งออกโปรเจกต์เพื่อเก็บงาน');}}}} reveal={reveal} marks={search ? marks : undefined}
        describe={offset => {
          const info = describeSymbol(symbolIndex, studioCodeFile, visibleCode, offset, config);
          const command = info?.name.startsWith('DroneEasy::') ? commands.get(info.name.slice(11)) : undefined;
          return info && command ? { ...info, doc: [command.description, info.doc].filter(Boolean).join('\n') } : info;
        }} />
      <p className="shrink-0 border-t border-line px-4 py-1.5 text-xs text-muted-foreground">บันทึกอัตโนมัติ · คำแนะนำทำงานในเครื่อง · Alt+คลิก เพิ่ม cursor · Alt+Shift+↑/↓ คัดลอกบรรทัด · Ctrl+D เลือกคำถัดไป</p>
    </div>
  </div>;

  return (
    <main data-studio-shell className="fixed inset-0 z-40 flex h-dvh w-screen flex-col overflow-hidden bg-canvas">
      <Dialog open={!!fileDialog} onOpenChange={open=>{if(!open)setFileDialog(null);}}><DialogContent><DialogHeader><DialogTitle>{fileDialog==='create'?'เพิ่มไฟล์ในโปรเจกต์':fileDialog==='rename'?'เปลี่ยนชื่อไฟล์':'ลบไฟล์จากโปรเจกต์'}</DialogTitle><DialogDescription>ไฟล์ .cpp ในโฟลเดอร์ย่อยให้ใช้ src/ ตามรูปแบบ Arduino · รองรับ .hpp และ .h ด้วย</DialogDescription></DialogHeader>{fileDialog==='delete'?<p>{studioCodeFile}</p>:<input autoFocus aria-label="ชื่อไฟล์หรือพาธ" className={input} value={fileName} onChange={e=>setFileName(e.target.value)} placeholder="src/MyMechanism.cpp"/>}<Button onClick={()=>{try{const files={...firmwareSource};if(fileDialog==='delete'){delete files[studioCodeFile];setStudioCodeFile('Main.ino');}else{if(!validProjectFilename(fileName)||fileName==='Main.ino'||fileName in files)throw new Error('ชื่อไฟล์ไม่ถูกต้องหรือซ้ำ');if(fileName.endsWith('.cpp')&&fileName.includes('/')&&!fileName.startsWith('src/'))throw new Error('Arduino คอมไพล์ .cpp ในโฟลเดอร์ย่อย src/');files[fileName]=fileDialog==='rename'?(files[studioCodeFile]??''):(fileName.endsWith('.hpp')||fileName.endsWith('.h')?'#pragma once\n':'#include "DroneEasy.hpp"\n');if(fileDialog==='rename')delete files[studioCodeFile];setStudioCodeFile(fileName);}validateProjectFiles({...files,'Main.ino':source});setFirmwareSource(files);localStorage.setItem(`${storage}:firmware-source`,JSON.stringify(files));setArtifact(null);setFileDialog(null);}catch(error){setNotice(String(error));}}}>{fileDialog==='delete'?'ลบไฟล์':'บันทึก'}</Button></DialogContent></Dialog>
      <input ref={projectFileInput} className="sr-only" type="file" accept={`${studioProjectExtension},${studioProjectMime},application/json,.json`} aria-label="เปิดไฟล์โปรเจกต์ Drone Studio" onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void openProjectFile(file);
      }} />
      <header className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-1.5">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {desktopMode && <div className="mr-1 flex items-center gap-2 border-r border-line pr-3"><img src="/icon.png" alt="" className="size-6 rounded-md" /><span className="hidden font-semibold sm:inline">Drone Studio</span></div>}
          <DropdownMenu onOpenChange={open => { if (open && desktopMode) void loadRecentProjects(); }}>
            <DropdownMenuTrigger render={<Button size="sm" variant={desktopMode ? 'ghost' : 'outline'} disabled={!!busy} />}>{!desktopMode && <FolderOpen aria-hidden />}{desktopMode ? 'File' : 'ไฟล์'}</DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-56">
              <DropdownMenuGroup>
                <DropdownMenuLabel>โปรเจกต์ · {studioProjectExtension}</DropdownMenuLabel>
                <DropdownMenuItem disabled={!!liveServoSession} onClick={chooseProjectFile}><FolderOpen aria-hidden /> เปิดโปรเจกต์…</DropdownMenuItem>
                <DropdownMenuItem onClick={() => void saveProjectFile()}><Save aria-hidden /> บันทึกโปรเจกต์เป็นไฟล์…</DropdownMenuItem>
              </DropdownMenuGroup>
              {desktopMode && <>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>โปรเจกต์ล่าสุด</DropdownMenuLabel>
                  {recentProjects.length ? recentProjects.slice(0, 8).map(path => {
                    const name = path.split(/[\\/]/).at(-1) || path;
                    return <DropdownMenuItem key={path} title={path} disabled={!!busy || !!liveServoSession} onClick={() => openRecentProject(path)}><FileCode2 aria-hidden /> <span className="max-w-64 truncate">{name}</span></DropdownMenuItem>;
                  }) : <DropdownMenuItem disabled>ยังไม่มีไฟล์ที่เปิดล่าสุด</DropdownMenuItem>}
                </DropdownMenuGroup>
              </>}
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>ส่งออกโค้ด</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => void download('ino')}><FileCode2 aria-hidden /> Arduino <span className="ml-auto text-xs text-muted-foreground">.ino</span></DropdownMenuItem>
                <DropdownMenuItem onClick={() => void download('zip')}><Package aria-hidden /> ZIP <span className="ml-auto text-xs text-muted-foreground">.zip</span></DropdownMenuItem>
                <DropdownMenuItem onClick={() => void download('tar.gz')}><Archive aria-hidden /> TAR gzip <span className="ml-auto text-xs text-muted-foreground">.tar.gz</span></DropdownMenuItem>
                <DropdownMenuItem onClick={() => void download('tar.xz')}><FileArchive aria-hidden /> TAR xz <span className="ml-auto text-xs text-muted-foreground">.tar.xz</span></DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <>
            <DropdownMenu><DropdownMenuTrigger render={<Button size="sm" variant="ghost" />}>Edit</DropdownMenuTrigger><DropdownMenuContent align="start" className="min-w-52">
              <DropdownMenuItem onClick={() => desktopEditorHandle()?.undo()}><Undo2 aria-hidden /> Undo <span className="ml-auto text-xs text-muted-foreground">Ctrl+Z</span></DropdownMenuItem>
              <DropdownMenuItem onClick={() => desktopEditorHandle()?.redo()}><Redo2 aria-hidden /> Redo <span className="ml-auto text-xs text-muted-foreground">Ctrl+Y</span></DropdownMenuItem>
              <DropdownMenuSeparator /><DropdownMenuItem onClick={() => openSearch('file')}><Search aria-hidden /> ค้นหาในไฟล์ <span className="ml-auto text-xs text-muted-foreground">{desktopSettings.shortcuts.find}</span></DropdownMenuItem>
            </DropdownMenuContent></DropdownMenu>
            <DropdownMenu><DropdownMenuTrigger render={<Button size="sm" variant="ghost" />}>View</DropdownMenuTrigger><DropdownMenuContent align="start" className="min-w-56">
              <DropdownMenuGroup><DropdownMenuLabel>ไปยังหน้า</DropdownMenuLabel><DropdownMenuItem onClick={() => router.push('/studio')}><CodeXml aria-hidden /> Studio</DropdownMenuItem><DropdownMenuItem onClick={() => router.push('/simulator')}><Gamepad2 aria-hidden /> Simulator</DropdownMenuItem><DropdownMenuItem onClick={() => router.push('/docs')}><BookOpen aria-hidden /> คู่มือ</DropdownMenuItem>
              <DropdownMenuSeparator /><DropdownMenuLabel>ธีม</DropdownMenuLabel><DropdownMenuItem onClick={() => setDesktopSettings(previous => ({ ...previous, theme: previous.theme === 'dark' ? 'light' : 'dark' }))}><Palette aria-hidden /> สลับ Light / Dark</DropdownMenuItem><DropdownMenuItem onClick={() => setSettingsOpen(true)}><Settings2 aria-hidden /> ธีมและการตั้งค่า…</DropdownMenuItem></DropdownMenuGroup>
            </DropdownMenuContent></DropdownMenu>
            <div className="ml-2 hidden max-w-56 items-center gap-2 rounded-t-lg border border-b-0 border-line bg-surface px-3 py-2 text-xs sm:flex"><FileCode2 className="size-4 text-primary" aria-hidden /><span className="max-w-36 truncate">{projectName || projectTitle || 'Untitled'}</span><span className="text-muted-foreground">· autosaved</span></div>
          </>
          {!desktopMode && <>
            <Button size="sm" variant="ghost" onClick={() => {
              if (window.history.length > 1) window.history.back(); else window.location.assign('/');
            }}><ArrowLeft aria-hidden /> กลับ</Button>
            <Link href="/" aria-label="หน้าแรก" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm hover:bg-surface-2"><Home className="size-4" aria-hidden /><span className="hidden sm:inline">หน้าแรก</span></Link>
            <Link href="/simulator" className="inline-flex min-h-9 items-center rounded-lg px-2 text-sm hover:bg-surface-2">ตัวจำลอง</Link>
            <Link href="/docs" className="hidden min-h-9 items-center rounded-lg px-2 text-sm hover:bg-surface-2 md:inline-flex">คู่มือ</Link>
          </>}
        </div>
        <div className="hidden md:block">
          <div className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
            <CodeXml className="size-4" aria-hidden /> Arduino Nano <span aria-hidden>·</span> {online ? 'ออนไลน์' : 'ออฟไลน์'}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {desktopMode && <Button size="sm" variant="outline" title={updateActionLabel} disabled={['checking', 'downloading', 'installing'].includes(updateState.status)} onClick={() => void updateDesktopApp()}><RefreshCw aria-hidden className={updateState.status === 'downloading' || updateState.status === 'checking' ? 'animate-spin' : ''} />{updateState.status === 'available' ? `อัปเดต ${updateState.version ?? ''}` : updateState.status === 'downloading' ? `${updateState.percentage ?? 0}%` : updateState.status === 'downloaded' ? 'ติดตั้งอัปเดต' : updateState.status === 'installing' ? 'กำลังติดตั้ง' : updateState.status === 'error' ? 'ลองอัปเดต' : 'อัปเดต'}</Button>}
          <Button size="icon-sm" variant="ghost" aria-label="เปิดการตั้งค่า" title="Settings" onClick={() => setSettingsOpen(true)}><Settings2 aria-hidden /></Button>
          <Button size="sm" variant={toolOpen && tab === 'commands' ? 'default' : 'outline'} onClick={() => { setCommandCopy(null); setTab('commands'); setToolOpen(true); }}><Search aria-hidden /> คำสั่ง</Button>
          {!desktopMode && <><details className="relative"><summary className="cursor-pointer squircle-xl border border-line px-2 py-1 text-xs">โปรเจกต์ / บัญชี</summary><div className="absolute right-0 top-9 z-50 w-[min(24rem,90vw)] shadow-xl">{blueprintReady&&<ProjectSync projectId={profileId} blueprint={blueprint} studio={projectSnapshot} onLoad={updateBlueprint} onLoadStudio={project=>void loadProjectText(JSON.stringify(project))}/>}</div></details>
          <Link href="/parts?mode=custom" className="inline-flex min-h-8 items-center gap-1 squircle-xl border border-line px-2 text-xs">แต่งโดรน · {Math.round(blueprintMass(blueprint).massKg*1000)} g</Link></>}
          <Button size="sm" variant={toolOpen && tab === 'config' ? 'default' : 'outline'} onClick={() => { setTab('config'); setToolOpen(true); }}>Config</Button>
          {!desktopMode && <DropdownMenu>
            <DropdownMenuTrigger render={<Button size="sm" variant="outline" disabled={!!busy} />}>{desktopMode ? <RefreshCw aria-hidden /> : <Download aria-hidden />}{desktopMode ? 'อัปเดตแอป' : 'ดาวน์โหลดแอป'}</DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-64">
              <DropdownMenuGroup>
                <DropdownMenuLabel>{desktopMode ? 'อัปเดตแอปเมื่อเชื่อมต่ออินเทอร์เน็ต' : 'แอปเดสก์ท็อป'}</DropdownMenuLabel>
              </DropdownMenuGroup>
              <DropdownMenuItem disabled={desktopMode && ['checking', 'downloading', 'installing'].includes(updateState.status)} onClick={() => void updateDesktopApp()}>{desktopMode ? <RefreshCw aria-hidden /> : <Download aria-hidden />}{desktopMode ? updateActionLabel : <>Linux · Debian/Ubuntu <span className="ml-auto text-xs text-muted-foreground">.deb</span></>}</DropdownMenuItem>
              {desktopMode && updateState.status === 'error' && updateState.message && <p className="max-w-64 px-2 py-1 text-xs text-destructive">{updateState.message}</p>}
              {!desktopMode && <>
                <DropdownMenuItem onClick={() => window.location.assign('/api/studio/desktop-installer?platform=linux-tar-gz')}><Download aria-hidden /> Linux · Portable <span className="ml-auto text-xs text-muted-foreground">.tar.gz</span></DropdownMenuItem>
                <DropdownMenuItem onClick={() => window.location.assign('/api/studio/desktop-installer?platform=linux-rpm')}><Download aria-hidden /> Linux · Fedora/openSUSE <span className="ml-auto text-xs text-muted-foreground">.rpm</span></DropdownMenuItem>
                <DropdownMenuItem onClick={() => window.location.assign('/api/studio/desktop-installer?platform=windows')}><Download aria-hidden /> Windows x64 · ตัวติดตั้ง <span className="ml-auto text-xs text-muted-foreground">.exe</span></DropdownMenuItem>
                <DropdownMenuItem onClick={() => window.location.assign('/api/studio/desktop-installer?platform=macos-arm64')}><Download aria-hidden /> macOS · Apple Silicon <span className="ml-auto text-xs text-muted-foreground">.tar.gz</span></DropdownMenuItem>
                <DropdownMenuItem onClick={() => window.location.assign('/api/studio/desktop-installer?platform=macos-x64')}><Download aria-hidden /> macOS · Intel <span className="ml-auto text-xs text-muted-foreground">.tar.gz</span></DropdownMenuItem>
              </>}
            </DropdownMenuContent>
          </DropdownMenu>}
        </div>
      </header>
      {desktopMode && ['available', 'downloading', 'downloaded', 'installing'].includes(updateState.status) && <div role="status" className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-emerald-400/25 bg-emerald-500/10 px-4 py-2 text-sm">
        <span className="inline-flex items-center gap-2"><RefreshCw className={`size-4 ${updateState.status === 'downloading' ? 'animate-spin' : ''}`} aria-hidden />{updateState.status === 'available' ? `มี Drone Studio เวอร์ชัน ${updateState.version ?? 'ใหม่'} พร้อมอัปเดต` : updateState.status === 'downloading' ? `กำลังดาวน์โหลดอัปเดต ${updateState.percentage ?? 0}%` : updateState.status === 'downloaded' ? 'ดาวน์โหลดอัปเดตแล้ว พร้อมติดตั้ง' : 'กำลังติดตั้งอัปเดต…'}</span>
        <div className="flex items-center gap-2">{['available', 'downloaded'].includes(updateState.status) && <Button size="sm" onClick={() => void updateDesktopApp()}>{updateState.status === 'available' ? 'อัปเดตตอนนี้' : 'ติดตั้งและเปิดใหม่'}</Button>}{updateState.status === 'available' && <Button size="icon-sm" variant="ghost" aria-label="ซ่อนการแจ้งเตือนอัปเดต" onClick={() => { localStorage.setItem('drone-studio:update-dismissed', updateState.version ?? ''); setUpdateState({ status: 'current', version: updateState.version }); }}><X aria-hidden /></Button>}</div>
      </div>}
      {desktopMode && updateState.status === 'error' && <div role="status" className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-500/25 bg-amber-500/10 px-4 py-2 text-sm"><span>ตรวจอัปเดตไม่ได้ · {updateState.message ?? 'ลองใหม่เมื่อต่ออินเทอร์เน็ต'}</span><Button size="sm" variant="outline" onClick={() => void updateDesktopApp()}>ลองอีกครั้ง</Button></div>}
      <DesktopSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} settings={desktopSettings} onChange={setDesktopSettings} desktopMode={desktopMode} />
      {!simShown && notice && <p role="status" className="shrink-0 border-b border-line bg-surface px-4 py-1.5 text-xs">{notice}</p>}

      <div className={`grid min-h-0 flex-1 grid-cols-1 overflow-hidden ${simShown ? 'grid-rows-[minmax(0,1.45fr)_minmax(15rem,0.75fr)] xl:grid-cols-[minmax(0,1.55fr)_minmax(24rem,0.8fr)] xl:grid-rows-1' : 'grid-rows-1'}`}>
        <Dialog open={toolOpen} onOpenChange={setToolOpen}>
        <DialogContent className="flex h-[min(94dvh,60rem)] w-[min(96vw,76rem)] max-w-none flex-col overflow-hidden p-0 sm:max-w-[76rem]">
        <DialogHeader className="shrink-0 border-b border-line px-5 py-3 pr-14"><DialogTitle className="text-lg">{tab === 'commands' ? 'คลังคำสั่ง' : 'ตั้งค่า Studio'}</DialogTitle>
          <DialogDescription>{tab === 'commands' ? 'คัดลอกตัวอย่าง C++ หรือแทรกลงในโค้ดที่กำลังแก้ไข' : 'ปรับตัวคูณการบิน การเชื่อมต่อเซนเซอร์ และค่าประมาณในสนามจำลอง'}</DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="grid shrink-0 grid-cols-2 gap-2 border-b border-line bg-surface-2 p-3" aria-label="เครื่องมือ Studio">
            <Button className="min-h-12 text-base" variant={tab === 'commands' ? 'default' : 'ghost'} aria-pressed={tab === 'commands'} onClick={() => setTab('commands')}>คำสั่ง</Button>
            <Button className="min-h-12 text-base" variant={tab === 'config' ? 'default' : 'ghost'} aria-pressed={tab === 'config'} onClick={() => setTab('config')}>Config</Button>
          </div>
          {tab === 'commands' ? (
            <div className="grid min-h-0 flex-1 content-start gap-4 overflow-auto p-5">
              <label className="relative block"><Search aria-hidden className="absolute left-3 top-3 size-4 text-muted-foreground" />
                <input value={query} onChange={event => setQuery(event.target.value)} aria-label="ค้นหาคำสั่ง" placeholder="ค้นหาคำสั่ง" className={`${input} w-full pl-9`} />
              </label>
              {commandGroups.map(group => {
                const entries = group.commands.filter(entry => !retiredCommands[entry.name] && `${entry.name} ${entry.label} ${entry.description}`.toLowerCase().includes(query.trim().toLowerCase()));
                if (!entries.length) return null;
                return <section key={group.label} className="grid gap-1.5">
                  <h2 className="px-1 text-sm font-bold text-muted-foreground">{group.label}</h2>
                  {entries.map(entry => {
                    const step = commandStep(entry.name);
                    if (!step) return null;
                    const snippet = printStep(step);
                    const copied = commandCopy?.name === entry.name && commandCopy.ok;
                    return <article key={entry.name} className="grid gap-2 squircle-xl border border-line bg-canvas px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-base font-semibold">{entry.label}</h3>
                        <div className="flex flex-wrap gap-1.5">
                          <Button size="sm" variant="outline" aria-label={`คัดลอก ${entry.name}`} onClick={() => void copyCommand(entry.name, snippet)}>
                            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}{copied ? 'คัดลอกแล้ว' : 'คัดลอก'}
                          </Button>
                          {mode !== 'servo' && <Button size="sm" variant="ghost" aria-label={`แทรก ${entry.name}`} onClick={() => insert(step)}><Plus aria-hidden /> แทรก</Button>}
                        </div>
                      </div>
                      <code className="break-all text-sm">{snippet}</code>
                      <p className="text-sm leading-relaxed text-muted-foreground">{entry.description}</p>
                      {commandCopy?.name === entry.name && !commandCopy.ok && <p role="status" className="text-xs text-muted-foreground">คัดลอกอัตโนมัติไม่ได้ ลากเลือกโค้ดด้านบนแล้วกด Ctrl+C หรือ ⌘C</p>}
                    </article>;
                  })}
                </section>;
              })}
              {query && ![...commands.values()].some(entry => `${entry.name} ${entry.label} ${entry.description}`.toLowerCase().includes(query.trim().toLowerCase())) &&
                <p className="text-sm text-muted-foreground">ไม่พบคำสั่งที่ตรงกับคำค้น</p>}
            </div>
          ) : tab === 'config' ? (
            <div className="grid min-h-0 flex-1 gap-5 overflow-auto p-5">
              <div><h2 className="text-lg font-bold">ตัวคูณจากโค้ดบนบอร์ด</h2><p className="mt-1 text-sm text-muted-foreground">ค่าตั้งต้นอ่านจาก config.hpp ในโค้ดโค้ดบนบอร์ด; คำอธิบายบอกความหมายและวิธีหาค่าจากการวัดโดรนจริง</p></div>
              {Object.entries(motionConfig).map(([name, value]) => <label key={name} className="grid gap-1.5 rounded-xl border border-line p-4">
                <span className="break-all font-mono text-sm font-semibold">{name}</span>
                <input className={input} type="number" step={name.startsWith('MS_PER_CM') ? 0.01 : 1} value={config[name as keyof StudioConfig]}
                  onChange={event => {
                    const value = event.target.valueAsNumber;
                    if (Number.isFinite(value)) setConfig({ ...config, [name]: value });
                  }} />
                <span className="text-sm leading-relaxed text-muted-foreground">{motionHelp[name as keyof typeof motionConfig]}</span>
                <span className="text-xs text-muted-foreground">ค่าเริ่มต้น {value.toFixed(name.startsWith('MS_PER_CM') ? 2 : 0)} {configUnit(name)} · ที่มา: config.hpp</span>
              </label>)}
              <div><h2 className="text-lg font-bold">แบบจำลองสนาม</h2><p className="mt-1 text-sm text-muted-foreground">ค่าชุดนี้มีผลกับการจำลองเท่านั้น ไม่ได้เขียนทับค่าคาลิเบรตของ Flight Controller</p></div>
              {(Object.keys(modelFields) as (keyof ModelConfig)[]).map(name => <label key={name} className="grid gap-1.5 rounded-xl border border-line p-4 text-sm">
                <span className="text-sm font-semibold">{modelFields[name].label}</span>
                <input className={input} type="number" min={1} max={2500} value={model[name]} onChange={event => {
                  const value = event.target.valueAsNumber;
                  if (value >= 1 && value <= 2500) setModel({ ...model, [name]: value });
                }} />
                <span className="text-sm leading-relaxed text-muted-foreground">{modelFields[name].help}</span>
              </label>)}
              <Button className="min-h-12 text-base" variant="outline" onClick={() => { setConfig(defaultConfig); setModel(setupDefaults); }}><RotateCcw aria-hidden /> คืนค่าเดิม</Button>
            </div>
          ) : null}
        </div>
        </DialogContent>
        </Dialog>

        <section aria-label="พื้นที่เขียนโปรแกรม" className="flex min-h-0 min-w-0 flex-col overflow-hidden border-r border-line">
          <div className="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-1.5">
            <h2 className="px-1 font-bold">Code</h2>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button variant="outline" size="sm" onClick={() => {
                if (source.trim() && source !== starter && !window.confirm('โหลดตัวอย่างแทนโค้ดปัจจุบันหรือไม่?')) return;
                setStudioCodeFile('Main.ino'); setMode('cpp'); edit(starter);
              }}><BookOpen aria-hidden /> ตัวอย่างโค้ด</Button>
              <Button variant="outline" size="sm" aria-pressed={simShown} onClick={() => setSimShown(shown => !shown)}>{simShown ? 'ซ่อนสนาม' : 'แสดงสนาม'}</Button>
              <div className="flex gap-1 squircle-xl bg-surface-2 p-1">
                <Button variant={mode === 'blocks' ? 'default' : 'ghost'} size="sm" aria-pressed={mode === 'blocks'} onClick={() => {
                  setBlockNotice(false); setMode('blocks');
                }}><Layers3 aria-hidden /> บล็อก</Button>
                <Button variant={mode === 'cpp' ? 'default' : 'ghost'} size="sm" aria-pressed={mode === 'cpp'} onClick={() => setMode('cpp')}><Braces aria-hidden /> Code</Button>
                <Button variant={mode === 'servo' ? 'default' : 'ghost'} size="sm" aria-pressed={mode === 'servo'} onClick={() => setMode('servo')}><SlidersHorizontal aria-hidden /> Servo</Button>
              </div>
            </div>
          </div>
          <fieldset disabled={!!busy} className="min-w-0 shrink-0">{profileControls}</fieldset>
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-surface-2 px-3 py-1.5 [@media(max-height:820px)]:hidden">
            <span className="text-xs font-semibold text-muted-foreground">{mode === 'blocks' ? 'บล็อกกับ C++ ซิงก์กันอัตโนมัติ · มี setup(), ฟังก์ชัน คำสั่งบิน LED, เซอร์โว if / else และ for · KEY แยกกดครั้งเดียว/สองครั้ง' : 'ทุกปุ่มแสดงพร้อมกัน · ช่อง 1 กดครั้งเดียว · ช่อง 2 กดสองครั้ง'} · บันทึกอัตโนมัติในเครื่อง</span>
          </div>
          {mode === 'servo' ? <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"><ServoTuner settings={servoTune} onChange={setServoTune} onApply={applyServoTune} device={selectedPort} config={config} onUploadFirmware={() => upload(programEmpty)} onSessionChange={setLiveServoSession} /></div> : mode === 'cpp' ? (
            renderCodeWorkspace()
          ) : (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden"><div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-1"><select aria-label="ไฟล์ของบล็อก" className="min-h-8 border border-line bg-canvas text-xs" value={studioCodeFile} onChange={e=>setStudioCodeFile(e.target.value)}>{studioFiles.map(name=><option key={name}>{name}</option>)}</select><label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={showBlockCode} onChange={e=>setShowBlockCode(e.target.checked)}/>แสดงโค้ดคู่กับบล็อก</label></div><div className={`grid min-h-0 flex-1 ${showBlockCode?'grid-cols-1 grid-rows-2 xl:grid-cols-2 xl:grid-rows-1':'grid-cols-1'}`}><CppBlockWorkspace language={blockLanguage} onLanguageChange={changeBlockLanguage} filename={studioCodeFile} source={visibleCode} onChange={value=>studioCodeFile==='Main.ino'?edit(value):editFirmwareFile(studioCodeFile,value)} onSelect={(start,end)=>{blockSelection.current={start,end};showMatch(studioCodeFile,start,end,false);}} selectedOffset={blockOffset}/>{showBlockCode&&renderCodeWorkspace()}</div></div>
          )}
          <div className="grid shrink-0 gap-1 border-t border-line px-4 py-1.5 text-xs text-muted-foreground">
            {sourceKind === 'blocks' && <p>ปุ่ม K13 ยกเลิกโปรแกรม · K14 ตัดมอเตอร์</p>}
            {blockNotice && <p role="status">โค้ดชุดนี้ยังเปิดเป็นบล็อกไม่ได้ แก้และคอมไพล์ต่อในแท็บ Code ได้</p>}
            {(configError || (sourceKind === 'blocks' && orderError)) && <p role="alert" className="text-sm font-medium text-destructive">{configError || orderError}</p>}
          </div>
        </section>

        <aside className={`min-h-0 min-w-0 flex-col overflow-hidden ${simShown ? 'flex' : 'hidden'}`}>
          <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-gutter:stable] [scrollbar-width:thin]">
          <section aria-label="จำลองก่อนบิน" className="flex min-h-[min(52dvh,34rem)] shrink-0 flex-col overflow-hidden border-b border-line">
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-1.5"><div className="min-w-0"><h2 className="font-bold">สนามจำลอง · Simulator</h2><p className="text-xs text-muted-foreground">{remoteSim ? 'บังคับด้วยรีโมต USB · โหมดโค้ดกดปุ่ม K บนรีโมตเพื่อรันภารกิจ' : 'กดปุ่ม KEY ด้านล่างเพื่อเลือกและรันภารกิจจากโค้ดหรือบล็อก พร้อม Config ล่าสุด'}</p></div><Button type="button" size="sm" variant={remoteSim ? 'default' : 'outline'} aria-pressed={remoteSim} onClick={() => setRemoteSim(value => { localStorage.setItem('drone-studio:remote-sim', value ? '0' : '1'); return !value; })}>รีโมต USB</Button></div>
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              <FlightRunner key={`${profileId}:studio-simulator:${remoteSim}`} dedicatedRemote={remoteSim} event={simEvent} code={previewCode} config={desktopMode ? flightConfig : {...flightConfig,blueprint}} scene={simScene}
                bigPlay={false} fullHeightField studioMode onStart={() => {}} onFinish={() => {}} playLabel="เริ่มจำลองภารกิจ" />
              {source.trim() && parsed.error && <p className="mt-1 px-2 py-1 text-xs text-muted-foreground">สนามจำลองยังรันโค้ด C++ ชุดนี้ไม่ได้</p>}
              {orderError && sourceKind === 'cpp' && <p className="mt-1 px-2 py-1 text-xs text-muted-foreground">{orderError}</p>}
              {unsupportedPreview.length > 0 && <p className="mt-1 truncate bg-emphasis px-2 py-1 text-xs text-emphasis-foreground" title={unsupportedPreview.join(', ')}>ไม่มีการเคลื่อนไหวจำลองแทน: {unsupportedPreview.join(', ')}</p>}
            </div>
          </section>

          <section aria-label="โค้ดบนบอร์ดและการอัปโหลด" className="grid shrink-0 gap-2 p-3">
            <div className="flex items-center justify-between gap-2"><h2 className="font-bold">พอร์ตและอัปโหลด</h2><span className={`text-xs ${selectedPort ? 'text-emerald-600' : 'text-muted-foreground'}`}>{selectedPort ? 'พบพอร์ตที่เลือก' : usbSupported ? 'ยังไม่พบพอร์ต' : 'เบราว์เซอร์ไม่รองรับ USB'}</span></div>
            <div className="flex min-w-0 flex-wrap gap-2">
              <select aria-label="เลือกพอร์ต Arduino" className={`${input} min-w-0 flex-1`} value={portIndex} onChange={event => setPortIndex(event.target.value)} disabled={!ports.length || !!busy}>
                {!ports.length && <option value="">ไม่พบพอร์ต USB Serial · ttyUSB / ttyACM</option>}
                {ports.map((port, index) => <option key={`${index}-${portLabel(port)}`} value={String(index)}>{portLabel(port)} · {index + 1}</option>)}
              </select>
              <Button type="button" variant="outline" onClick={choosePort} disabled={!usbSupported || !!busy}><RefreshCw aria-hidden /> เลือก / ค้นหาพอร์ต</Button>
            </div>
            <p className="text-xs text-muted-foreground">เลือกพอร์ตไว้ก่อน แล้วกดครั้งเดียว ระบบคอมไพล์สำหรับ ATmega328P และลอง Bootloader 57600/115200 ให้อัตโนมัติ · ต้องใช้ Chrome หรือ Edge</p>
            <Button disabled={!ready || !usbSupported || !selectedPort || invalid || programEmpty || !!busy || !!liveServoSession} onClick={() => void upload()}>
              <Cable aria-hidden /> {busy === 'flash' ? `กำลังคอมไพล์ / อัปโหลด ${progress ? `· ${progress}%` : ''}` : 'คอมไพล์และอัปโหลด'}
            </Button>
            <Button type="button" variant="outline" disabled={!usbSupported || !!liveServoSession} onClick={() => setFirmwareOpen(true)}>รีโมต / เฟิร์มแวร์</Button>
            <Dialog open={firmwareOpen} onOpenChange={open => { if (!busy) setFirmwareOpen(open); }}>
              <DialogContent className="max-h-[85dvh] overflow-y-auto">
                <DialogHeader><DialogTitle>รีโมตและเฟิร์มแวร์</DialogTitle><DialogDescription>รีโมตกับ Nano ใช้ชิป USB เดียวกัน ตรวจว่าเลือกพอร์ตถูกอุปกรณ์</DialogDescription></DialogHeader>
                <div className="flex min-w-0 flex-wrap gap-2">
                  <select aria-label="เลือกพอร์ตสำหรับเฟิร์มแวร์" className={`${input} min-w-0 flex-1`} value={portIndex} onChange={event => setPortIndex(event.target.value)} disabled={!ports.length || !!busy}>
                    {!ports.length && <option value="">ไม่พบพอร์ต USB Serial</option>}
                    {ports.map((port, index) => <option key={`${index}-${portLabel(port)}`} value={String(index)}>{portLabel(port)} · {index + 1}</option>)}
                  </select>
                  <Button type="button" variant="outline" onClick={choosePort} disabled={!!busy}><RefreshCw aria-hidden /> ค้นหาพอร์ต</Button>
                </div>
                <FirmwarePanel port={selectedPort} busy={busy === 'flash'} onBusy={value => { setProgress(0); setBusy(value ? 'flash' : ''); }} />
              </DialogContent>
            </Dialog>
            {busy === 'flash' && <progress aria-label="ความคืบหน้าการอัปโหลด" value={progress} max={100} className="w-full" />}
            {terminalLogs.length > 0 && <pre role="log" aria-label="ข้อความคอมไพล์และอัปโหลด" className="max-h-64 overflow-auto squircle-xl border border-line bg-neutral-950 p-3 font-mono text-xs leading-5 text-emerald-300">{terminalLogs.join('\n')}</pre>}
            {notice && <p role="status" className="border-t border-line pt-2 text-sm">{notice}</p>}
            <SerialMonitor port={selectedPort} paused={!!busy || !!liveServoSession || firmwareOpen} />
          </section>
          </div>
        </aside>
      </div>
    </main>
  );
}
