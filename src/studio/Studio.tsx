'use client';

import { arduinoProjectSources } from './arduino-project';
import { upgradeLegacyServoSources } from './servo-source-upgrade';

import { ArrowLeft, Archive, BookOpen, Braces, Cable, Check, Cloud, CodeXml, Copy, Download, FileArchive, FileCode2, FolderOpen, Gamepad2, Home, Layers3, Package, Plus, RotateCcw, Save, Search, RefreshCw, SlidersHorizontal, Settings2, X, FilePlus2, Undo2, Redo2, Eye, Palette, Terminal, Trash2, ChevronDown } from 'lucide-react';
import { useCallback, useDeferredValue, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { DesktopSettingsDialog } from './DesktopSettingsDialog';
import { StudioSplitHandle } from './StudioSplitHandle';
import { WorkspaceCodeEditor } from './WorkspaceCodeEditor';
import type { EditorTheme } from './editor-themes';
import { useWorkspaceSettings } from './useWorkspaceSettings';
import { insertCppStatement } from '@/language/cpp-mutation';
import './tauri-bridge';
import { CodeSearch, type SearchRequest } from './CodeSearch';
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { Cmd } from '@/flight/commands';
import { Button } from '@/components/ui/button';
import { toast, Toaster } from '@/components/ui/toast';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FlightRunner } from '@/flight/FlightRunner';
import { currentSeason } from '@/rules';
import { buildScenarioConfig } from '@/flight/config';
import type { SceneSpec } from '@/field/SceneObjects';
import { FirmwarePanel } from './FirmwarePanel';
import { useBlueprint } from '@/drone/useBlueprint';
import { ProjectSync } from '@/drone/ProjectSync';
import { validateProjectFiles, validProjectFilename } from '@/language/files';
import { StudioBlockEditor, type StudioLanguage } from './StudioBlockEditor';
import { defaultServoTuneSettings, readServoTuneSettings, ServoTuner, type ServoTuneSettings } from './ServoTuner';
import type { ServoTuningSession } from './serial';
import { commandEnglish, commandGroups, commandImplementation, commands, configUnit, defaultConfig, motionConfig, retiredCommands, setupDefaults, type ModelConfig, type StudioConfig } from './catalog';
import { storageNamespace } from './offline';
import { describeSymbol, indexFiles } from './symbols';
import { downloadStudioBundle } from './download';
import { inspectProgram, maxSourceLength, missionName, parseProgram, previousStarter, printProgram, printStep, readConfig, starter, type Mission, type Step } from './program';
import { flashNanoAuto, readHex, serialApi, type DesktopUpdateState, type Port } from './serial';
import { servoPortNumber } from './servo-ports';
import { simulatorSource, simulatorUnsupportedSteps } from './simulator-adapter';
import { checkFlightOrder } from './flight-check';
import { compileStudioJob, StudioCompileError } from './compile';
import { createStudioProject, downloadStudioProject, parseStudioProject, decodeStudioProject, encodeStudioProject, studioProjectExtension, studioProjectMime } from './project-file';

const input = 'min-h-12 min-w-0 squircle-xl border border-line bg-canvas px-3 text-base text-foreground';
const panel = 'min-w-0 squircle-panel border border-line bg-surface';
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
type StudioEditorHandle = { value(): string; caret(): number; selection(): { start: number; end: number }; focus(): void; selectAll(): void; undo(): void; redo(): void };
type StudioFileHandle = { getFile(): Promise<File>; createWritable(): Promise<{ write(data: Uint8Array): Promise<void>; close(): Promise<void> }> };
const emptyMission = { key: 1, doubleTap: false, steps: [] };

function matchesShortcut(event: KeyboardEvent, shortcut: string) {
  const parts = shortcut.split('+').map(part => part.trim());
  const key = parts.at(-1)?.replace('↑', 'ArrowUp').replace('↓', 'ArrowDown').toLowerCase();
  const wantsCtrl = parts.slice(0, -1).some(part => part === 'Ctrl' || part === 'Cmd');
  const wantsShift = parts.includes('Shift');
  const wantsAlt = parts.some(part => part === 'Alt' || part === 'Option');
  if ((event.ctrlKey || event.metaKey) !== wantsCtrl || event.shiftKey !== wantsShift || event.altKey !== wantsAlt) return false;
  const actual = event.key.toLowerCase();
  return key === actual || (!!key && /^[a-z]$/.test(key) && event.code === `Key${key.toUpperCase()}`)
    || (key === 'space' && event.code === 'Space') || (key === '/' && event.code === 'Slash');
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
  const [source, setSource] = useState(starter);
  const latestSource = useRef(source);
  latestSource.current = source;
  const { blueprint, update: updateBlueprint } = useBlueprint();
  const [config, setConfig] = useState<StudioConfig>(defaultConfig);
  // On a small window the simulator would leave the editor only a sliver, so it starts hidden.
  const [simShown, setSimShown] = useState(true);
  useEffect(() => { if (window.innerWidth < 1024 || window.innerHeight < 700) setSimShown(false); }, []);
  const workspaceHost = useRef<HTMLDivElement>(null);
  const [mobileTab, setMobileTab] = useState<'code' | 'blocks' | 'simulator'>('code');
  const [servoTune, setServoTune] = useState<ServoTuneSettings>(defaultServoTuneSettings);
  const [liveServoSession, setLiveServoSession] = useState<ServoTuningSession | null>(null);
  const [model, setModel] = useState<ModelConfig>(setupDefaults);
  const [mode, setMode] = useState<'blocks' | 'cpp' | 'servo'>('cpp');
  useEffect(() => { setMobileTab(current => current === 'simulator' ? current : mode === 'blocks' ? 'blocks' : 'code'); }, [mode]);
  const [blockDraft, setBlockDraft] = useState<Mission[]>([]);
  const [blockLanguage, setBlockLanguage] = useState<StudioLanguage>('th');
  const [tab, setTab] = useState<'commands' | 'config'>('commands');
  const [firmwareSource, setFirmwareSource] = useState<Record<string, string> | null>(null);
  const [firmwareOriginal, setFirmwareOriginal] = useState<Record<string, string> | null>(null);
  const [studioCodeFile, setStudioCodeFile] = useState('Main.ino');
  const [newFileOpen, setNewFileOpen] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [newFileError, setNewFileError] = useState('');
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
  const [settingsSection, setSettingsSection] = useState<'appearance' | 'editor'>('appearance');
  const [editorThemeDraft, setEditorThemeDraft] = useState<EditorTheme | null>(null);
  const editorSettings = useMemo(() => {
    if (!settingsOpen || !editorThemeDraft) return desktopSettings;
    return {
      ...desktopSettings, editorTheme: 'studio-theme-preview',
      editorThemes: [{ ...editorThemeDraft, id: 'studio-theme-preview' }, ...desktopSettings.editorThemes],
    };
  }, [desktopSettings, editorThemeDraft, settingsOpen]);
  const [notice, setNotice] = useState('');
  const operationActive = useRef(false);
  const [busy, setBusy] = useState<'' | 'compile' | 'flash'>('');
  const [firmwareOpen, setFirmwareOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [remoteSim, setRemoteSim] = useState(false);
  // The remote view stays as the user left it, so a plugged-in remote connects without choosing again.
  useEffect(() => { setRemoteSim(localStorage.getItem('drone-studio:remote-sim') === '1'); }, []);
  const [usbSupported, setUsbSupported] = useState(false);
  const [ports, setPorts] = useState<Port[]>([]);
  const [portIndex, setPortIndex] = useState('');
  const [progress, setProgress] = useState(0);
  const [terminalLogs, setTerminalLogs] = useState<string[]>([]);
  const [terminalOpen, setTerminalOpen] = useState(true);
  const [terminalHeight, setTerminalHeight] = useState<number>();
  const terminalDrag = useRef<{ y: number; height: number } | null>(null);
  const terminalElement = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const terminal = terminalElement.current;
    if (terminal) terminal.scrollTop = terminal.scrollHeight;
  }, [terminalLogs, terminalOpen]);
  const [projectName, setProjectName] = useState(projectTitle);
  const projectFileHandle = useRef<StudioFileHandle | null>(null);
  const lastUpdateToast = useRef('');
  const lastLogProgress = useRef(0);
  const projectFileInput = useRef<HTMLInputElement>(null);
  const openingNativeProject = useRef(false);
  const loadingBoardFiles = useRef<Promise<Record<string, string>> | null>(null);
  const blockGeneratedSource = useRef<string | null>(null);
  const restoredBlockDraft = useRef(false);
  const storage = profileId === 'default' ? storageNamespace(user) : `${storageNamespace(user)}:profile:${profileId}`;
  const syncProject = useMemo(() => createStudioProject({
    name: projectName,
    workspace: { source, blockDraft, config, model, servoTune, mode, firmwareSource: firmwareSource ?? {}, blueprint },
  }), [projectName, source, blockDraft, config, model, servoTune, mode, firmwareSource, blueprint]);

  useEffect(() => {
    const bridge = window.droneStudioDesktop;
    if (!bridge) return;
    const applyState = (state: DesktopUpdateState) => {
      const dismissed = localStorage.getItem('drone-studio:update-dismissed') === state.version;
      if (state.status === 'available' && localStorage.getItem('drone-studio:update-dismissed') === state.version) {
        setUpdateState({ status: 'current', version: state.version });
      } else setUpdateState(state);
      const key = `${state.status}:${state.version ?? ''}:${state.message ?? ''}`;
      if (key !== lastUpdateToast.current && !dismissed) {
        lastUpdateToast.current = key;
        if (state.status === 'current') toast.add({ title: 'Drone Studio เป็นเวอร์ชันล่าสุดแล้ว', description: state.version ? `เวอร์ชัน ${state.version}` : 'ไม่พบเวอร์ชันใหม่', type: 'success' });
        else if (state.status === 'available') toast.add({ title: `มีเวอร์ชัน ${state.version ?? 'ใหม่'} พร้อมอัปเดต`, description: 'เลือกดาวน์โหลดจากเมนูอัปเดตด้านบน', type: 'info' });
        else if (state.status === 'downloaded') toast.add({ title: 'ดาวน์โหลดอัปเดตแล้ว', description: `เวอร์ชัน ${state.version ?? ''} พร้อมติดตั้ง`, type: 'success' });
        else if (state.status === 'error') toast.add({ title: 'ตรวจสอบอัปเดตไม่สำเร็จ', description: state.message ?? 'ลองตรวจสอบการเชื่อมต่อแล้วกดใหม่', type: 'error', timeout: 0, priority: 'high' });
      }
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
    try { setBlockLanguage((localStorage.getItem('drone-studio:block-language') ?? localStorage.getItem('drone-studio-block-language')) === 'en' ? 'en' : 'th'); }
    catch { /* Keep Thai if browser storage is unavailable. */ }
  }, []);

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
          const restoredSource = [previousStarter, starter.replace(/^#include "DroneEasy\.hpp"\n\n/, '')].includes(draft.source) ? starter : draft.source;
          setSource(restoredSource);
          try {
            setBlockDraft(parseProgram(restoredSource));
            if (draft.mode === 'blocks') setMode('blocks');
          } catch {
            if (draft.mode === 'blocks') setMode('cpp');
          }
        }
        if (typeof draft.projectName === 'string') setProjectName(draft.projectName);
        const savedBlocks = draft.blockDraft ?? JSON.parse(localStorage.getItem(`${storage}:blocks`) ?? 'null');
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
        localStorage.setItem(storage, JSON.stringify({ source, blockDraft, projectName, config, model, mode, servoTune }));
        localStorage.setItem(`${storage}:blocks`, JSON.stringify(blockDraft));
      }
      catch { /* The current tab still holds the draft. */ }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [ready, storage, source, projectName, config, model, mode, servoTune, blockDraft, firmwareSource]);

  const parseSource = useDeferredValue(source);
  const parsed = useMemo(() => {
    const result = inspectProgram(parseSource);
    return result.ok ? { missions: result.missions, error: '' } : { missions: [], error: result.error };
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
  // Flight-order feedback is advisory: keep generating KEY bindings and the
  // simulator preview so a warning about setHeight timing cannot hide controls.
  const previewCode = useMemo(() => parsed.error || !previewMissions.length ? '' : simulatorSource(previewMissions, model.takeoffHeight, config.MIN_HEIGHT_CM), [previewMissions, model.takeoffHeight, config.MIN_HEIGHT_CM, parsed.error]);
  const sourceKind = mode === 'blocks' ? 'blocks' : 'cpp';
  const job = JSON.stringify({ firmwareRevision: 'studio-cpp-servo-poll-v2', sourceKind: 'cpp', source, config, ...(firmwareSource ? { firmwareSource } : {}) });
  const latestJob = useRef(job);
  latestJob.current = job;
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
      const upgraded = upgradeSavedBoardFiles(editable);
      setFirmwareSource(upgraded);
      return upgraded;
    } catch (error) {
      setSourceError((error as Error).message);
      return {};
    }
  }

  function upgradeSavedBoardFiles(files: Record<string, string>) {
    const upgraded = upgradeLegacyServoSources(files);
    if (upgraded === files) return files;
    try {
      const backup = `${storage}:firmware-source:before-servo-polling-fix`;
      if (!localStorage.getItem(backup)) localStorage.setItem(backup, JSON.stringify(files));
      localStorage.setItem(`${storage}:firmware-source`, JSON.stringify(upgraded));
      localStorage.removeItem(`${storage}:hex`);
      setNotice('ซ่อมส่วนเรียกจูนเซอร์โวในไฟล์โปรเจกต์รุ่นเก่าแล้ว · อัปโหลดอีกครั้งเพื่อใช้กับบอร์ด');
    } catch {
      setNotice('ซ่อมส่วนจูนเซอร์โวแล้ว แต่บันทึกลงเครื่องไม่สำเร็จ · บันทึกเป็นไฟล์โปรเจกต์เพื่อเก็บตัวแก้');
    }
    setArtifact(null);
    return upgraded;
  }

  function editFirmwareFile(name: string, value: string) {
    if (!firmwareSource || value.length > 256_000) return false;
    const updated = { ...firmwareSource, [name]: value };
    if (Object.values(updated).reduce((total, text) => total + text.length, 0) > 500_000) {
      setNotice('ซอร์สรวมใหญ่เกินไป · ลดขนาดให้ต่ำกว่า 500 KB ก่อนคอมไพล์');
      return false;
    }
    setFirmwareSource(updated);
    try { localStorage.setItem(`${storage}:firmware-source`, JSON.stringify(updated)); } catch { setNotice('บันทึก source ในเครื่องไม่สำเร็จ · ตรวจพื้นที่จัดเก็บของเบราว์เซอร์'); }
    return true;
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
  const editorCaret = () => desktopEditorHandle()?.caret() ?? 0;
  const focusEditor = () => desktopEditorHandle()?.focus();
  const selectAllCode = () => desktopEditorHandle()?.selectAll();
  const copyCode = async () => {
    const editor = desktopEditorHandle();
    const selection = editor?.selection();
    const code = editor?.value() ?? visibleCode;
    const hasSelection = !!selection && selection.start !== selection.end;
    const text = hasSelection ? code.slice(selection.start, selection.end) : code;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const temporary = document.createElement('textarea');
      temporary.value = text;
      temporary.setAttribute('readonly', '');
      temporary.style.position = 'fixed';
      temporary.style.opacity = '0';
      temporary.style.fontSize = '16px';
      document.body.append(temporary);
      temporary.select();
      const copied = document.execCommand('copy');
      temporary.remove();
      if (!copied) {
        toast.add({ title: 'คัดลอกไม่สำเร็จ', description: 'ลองเลือกข้อความแล้วใช้เมนูคัดลอกของเครื่อง', type: 'error' });
        return;
      }
    }
    toast.add({ title: hasSelection ? 'คัดลอกข้อความที่เลือกแล้ว' : 'คัดลอกทั้งไฟล์แล้ว', type: 'success' });
  };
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
  const saveFromShortcut = useEffectEvent(() => { void saveProjectFile(); });
  const compileFromShortcut = useEffectEvent(() => { void compileOnly(); });
  const uploadFromShortcut = useEffectEvent(() => { void upload(); });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      const dialogOpen = Array.from(document.querySelectorAll('[role="dialog"]')).some(dialog => !dialog.closest('[hidden]') && dialog.getClientRects().length);
      const compile = matchesShortcut(event, desktopSettings.shortcuts.compile ?? 'Ctrl+R');
      const upload = matchesShortcut(event, desktopSettings.shortcuts.upload ?? 'Ctrl+U');
      if (compile || upload) {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat && !dialogOpen) (compile ? compileFromShortcut : uploadFromShortcut)();
        return;
      }
      if (dialogOpen) return;
      if (matchesShortcut(event, desktopSettings.shortcuts.save)) {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) saveFromShortcut();
        return;
      }
      if (matchesShortcut(event, desktopSettings.shortcuts.openSettings ?? 'Ctrl+,')) {
        event.preventDefault();
        event.stopPropagation();
        setSettingsSection('appearance');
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
  }, [mode, openSearch, desktopSettings.shortcuts]);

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
    if (mode === 'blocks') {
      if (parsed.error) return;
      updateSteps([...mission.steps, step]);
      setStudioCodeFile('Main.ino');
      setMode('cpp');
    } else if (mode === 'cpp') {
      const handle = desktopEditorHandle();
      if (!handle) return;
      const snippet = printStep(step);
      const selection = handle?.selection();
      const start = selection?.start ?? 0;
      const selectedEnd = selection?.end ?? start;
      const current = handle.value();
      const next = current.slice(0, start) + snippet + current.slice(selectedEnd);
      if (studioCodeFile === 'Main.ino') edit(next);
      else editFirmwareFile(studioCodeFile, next);
      const caretOffset = start + snippet.length;
      showMatch(studioCodeFile, caretOffset, caretOffset, true);
    } else return;
    setToolOpen(false);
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

  async function compileJob(compileInput: string) {
    setNotice('กำลังคอมไพล์สำหรับ Arduino Nano (ATmega328P)…');
    setTerminalLogs(['กำลังคอมไพล์ด้วย Arduino CLI…']);
    const record = await compileStudioJob(compileInput);
    setTerminalLogs(record.logs);
    setArtifact(record);
    try { localStorage.setItem(`${storage}:hex`, JSON.stringify(record)); }
    catch { /* The compiled artifact remains usable in this tab. */ }
    return record;
  }

  async function compileOnly() {
    if (operationActive.current || busy) return;
    setTerminalOpen(true);
    if (!ready || sourceLoading || configError || !source.trim()) {
      setNotice(configError || (!source.trim() ? 'เพิ่มโค้ดก่อนคอมไพล์' : 'รอให้ Studio โหลดโปรเจกต์ก่อนคอมไพล์'));
      return;
    }
    operationActive.current = true;
    setBusy('compile');
    const snapshot = job;
    try {
      await compileJob(snapshot);
      setNotice(latestJob.current === snapshot
        ? 'คอมไพล์สำเร็จ · พร้อมอัปโหลดเมื่อเลือกพอร์ต'
        : 'คอมไพล์โค้ดก่อนแก้ไขสำเร็จ · โค้ดเปลี่ยนแล้ว กรุณาคอมไพล์อีกครั้ง');
      toast.add({ title: 'คอมไพล์สำเร็จ', description: 'Arduino Nano · พร้อมอัปโหลดเมื่อเลือกพอร์ต', type: 'success' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setNotice(message);
      setTerminalLogs([...(error instanceof StudioCompileError ? error.logs : []), `คอมไพล์: error: ${message}`]);
      toast.add({ title: 'คอมไพล์ไม่ผ่าน', description: message, type: 'error', timeout: 0, priority: 'high' });
    } finally {
      operationActive.current = false;
      setBusy('');
    }
  }

  async function upload(servoTuningOnly = false): Promise<boolean> {
    if (operationActive.current || busy) return false;
    setTerminalOpen(true);
    if (liveServoSession) { setNotice('ตัดการเชื่อมต่อจูนเซอร์โวก่อน แล้วจึงอัปโหลดผ่านพอร์ตเดียวกัน'); return false; }
    const serial = serialApi();
    if (!serial || !selectedPort) { setNotice('เลือกพอร์ต USB ของ Arduino Nano ก่อนอัปโหลด'); return false; }
    if (!servoTuningOnly && (!ready || sourceLoading || invalid || programEmpty)) {
      setNotice(configError || (programEmpty ? 'เพิ่มโค้ดก่อนอัปโหลด' : 'ตรวจโค้ดและการตั้งค่าก่อนอัปโหลด'));
      return false;
    }
    const uploadJob = servoTuningOnly
      ? JSON.stringify({ firmwareRevision: 'studio-live-servo-auto-flash-v3', servoTuningOnly: true, config, ...(firmwareSource ? { firmwareSource } : {}) })
      : job;
    const matchingArtifact = artifact?.job === uploadJob ? artifact : null;
    operationActive.current = true;
    let uploading = false;
    setBusy('flash'); setProgress(0); setTerminalLogs([]); setNotice(''); lastLogProgress.current = 0;
    try {
      let hex = matchingArtifact?.hex ?? null;
      if (!hex) {
        hex = (await compileJob(uploadJob)).hex;
      } else setTerminalLogs(matchingArtifact?.logs ?? ['ใช้โค้ดบนบอร์ดที่คอมไพล์ไว้สำหรับโค้ดและ Config ชุดนี้']);
      setTerminalLogs(previous => [...previous, '', `กำลังเชื่อมต่อกับ ${portLabel(selectedPort)}…`, 'กำลังรีเซ็ต Nano และตรวจ Bootloader…']);
      if (typeof hex !== 'string') throw new Error('ไม่พบโค้ดบนบอร์ดสำหรับอัปโหลด');
      uploading = true;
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
      toast.add({ title: 'อัปโหลดลง Nano สำเร็จ', description: `${portLabel(selectedPort)} · Bootloader ยืนยันการเขียนแล้ว`, type: 'success' });
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setNotice(message);
      setTerminalLogs(previous => [
        ...(error instanceof StudioCompileError ? error.logs : previous),
        `${uploading ? 'avrdude' : 'คอมไพล์'}: error: ${message}`,
      ]);
      toast.add({ title: uploading ? 'อัปโหลดไม่สำเร็จ' : 'คอมไพล์ไม่ผ่าน', description: message, type: 'error', timeout: 0, priority: 'high' });
      return false;
    } finally { operationActive.current = false; setBusy(''); }
  }

  const invalid = Boolean(configError || (sourceKind === 'blocks' && (parsed.error || orderError)));
  const programEmpty = sourceKind === 'cpp' ? !source.trim()
    : !parsed.missions.some(item => item.steps.length || item.setupSteps?.length);
  const studioFiles = useMemo(() => ['Main.ino', ...Object.keys(firmwareSource ?? {}).filter(name => name !== 'Main.ino')], [firmwareSource]);
  const visibleCode = studioCodeFile === 'Main.ino' ? source : firmwareSource?.[studioCodeFile] ?? '';
  const projectFiles = useMemo<Record<string, string>>(() => ({ ...firmwareSource, 'Main.ino': source }), [firmwareSource, source]);
  const searchFiles = useMemo(() => studioFiles.map(name => ({ name, text: projectFiles[name] ?? '' })), [studioFiles, projectFiles]);
  const indexedFiles = useDeferredValue(projectFiles);
  const symbolIndex = useMemo(() => indexFiles(indexedFiles), [indexedFiles]);

  function openNewFile() {
    setNewFileName('');
    setNewFileError('');
    setNewFileOpen(true);
  }

  function createCodeFile() {
    if (!firmwareSource) { setNewFileError('โหลดไฟล์ของโปรเจกต์ให้เสร็จก่อนเพิ่มไฟล์'); return; }
    const requested = newFileName.trim();
    const name = requested.includes('.') ? requested : requested + '.ino';
    if (!requested || !/^[A-Za-z_][\w-]{0,55}\.(ino|cpp|hpp|h)$/.test(name) || !validProjectFilename(name) ||
        /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(name)) {
      setNewFileError('ใช้ชื่อภาษาอังกฤษ ตัวเลข _ หรือ - และลงท้าย .ino, .cpp, .hpp หรือ .h');
      return;
    }
    if ([...studioFiles, 'Studio.ino', 'StudioSketchDefaults.cpp', 'StudioAutoDeclarations.hpp'].some(file => file.toLowerCase() === name.toLowerCase())) {
      setNewFileError('มีไฟล์ชื่อนี้ในโปรเจกต์แล้ว');
      return;
    }
    const content = /\.h(?:pp)?$/.test(name) ? '#pragma once\n\n' : name.endsWith('.cpp') ? '#include "DroneEasy.hpp"\n\n' : '';
    const next = { ...firmwareSource, [name]: content };
    try { validateProjectFiles({ ...next, 'Main.ino': source }); }
    catch (error) { setNewFileError((error as Error).message); return; }
    if (!editFirmwareFile(name, content)) { setNewFileError('เพิ่มไฟล์ไม่ได้ · โปรเจกต์มีซอร์สเกินพื้นที่ที่รองรับ'); return; }
    setStudioCodeFile(name);
    setMode('cpp');
    setMobileTab('code');
    setNewFileOpen(false);
    requestAnimationFrame(focusEditor);
  }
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

  function downloadFiles(code: Record<string, string> = firmwareSource ?? {}, primarySource = source) {
    return [
      ...Object.entries(arduinoProjectSources(primarySource, code, config)).map(([name, content]) => ({ name, content })),
      { name: 'studio-config.json', content: JSON.stringify({ config, model, servoTune }, null, 2) },
      { name: 'README.txt', content: 'Drone Studio code bundle\n\nExtract the entire project folder, then open the .ino with the same name as that folder in Arduino IDE. All board source files and current config values are included. Select Arduino Nano, ATmega328P (Old Bootloader). Wire comes with Arduino AVR Boards. Keep all .cpp, .hpp and .ino files together.\n' },
    ];
  }

  async function download(format: 'ino' | 'zip' | 'tar.gz' | 'tar.xz', primarySource = source, title = projectName) {
    try {
      const code = firmwareSource ?? await loadCodeSource();
      const filename = await downloadStudioBundle(downloadFiles(code, primarySource), format, title);
      setNotice(`ดาวน์โหลด ${filename} แล้ว · แตกทั้งโฟลเดอร์แล้วเปิดไฟล์ .ino ที่ชื่อเดียวกับโฟลเดอร์ใน Arduino IDE`);
      toast.add({ title: 'ส่งออกโปรเจกต์แล้ว', description: filename, type: 'success' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setNotice(`ดาวน์โหลดไม่สำเร็จ: ${message}`);
      toast.add({ title: 'ส่งออกโปรเจกต์ไม่สำเร็จ', description: message, type: 'error', timeout: 0, priority: 'high' });
    }
  }

  async function saveProjectFile(saveAs = false) {
    try {
      const code = firmwareSource ?? await loadCodeSource();
      if (!Object.keys(code).length) throw new Error('โหลดไฟล์ C++ ไม่สำเร็จ · เชื่อมต่อแอปหรืออินเทอร์เน็ตแล้วลองอีกครั้ง');
      const project = createStudioProject({
        name: projectName,
        workspace: { source, blockDraft, config, model, servoTune, mode, firmwareSource: code, blueprint },
      });
      const bridge = window.droneStudioDesktop;
      if (!saveAs && projectFileHandle.current) {
        const writable = await projectFileHandle.current.createWritable();
        await writable.write(await encodeStudioProject(project));
        await writable.close();
        setNotice(`บันทึกทับ ${projectName}${studioProjectExtension} แล้ว`);
        toast.add({ title: 'บันทึกโปรเจกต์แล้ว', description: `${projectName}${studioProjectExtension}`, type: 'success' });
      } else if (!saveAs && bridge?.saveProjectBinaryCurrent) {
        const filename = await bridge.saveProjectBinaryCurrent(await encodeStudioProject(project));
        if (filename) {
          setNotice(`บันทึกทับ ${filename} แล้ว`);
          toast.add({ title: 'บันทึกทับโปรเจกต์แล้ว', description: filename, type: 'success' });
        } else if (bridge.saveProjectBinary) {
          const filename = await bridge.saveProjectBinary(project.name, await encodeStudioProject(project));
          if (filename) setNotice(`บันทึก ${filename} แล้ว`);
        }
      } else if (bridge?.saveProjectBinary) {
        const filename = await bridge.saveProjectBinary(project.name, await encodeStudioProject(project));
        if (filename) { setNotice(`บันทึก ${filename} แล้ว`); toast.add({ title: 'บันทึกโปรเจกต์แล้ว', description: filename, type: 'success' }); }
      } else if (bridge?.saveProject) {
        const filename = await bridge.saveProject(project.name, JSON.stringify(project, null, 2));
        if (filename) setNotice(`บันทึก ${filename} แล้ว`);
      } else if (saveAs && !bridge) {
        const picker = (window as Window & { showSaveFilePicker?: (options: unknown) => Promise<StudioFileHandle> }).showSaveFilePicker;
        if (picker) {
          const handle = await picker({ suggestedName: `${project.name}${studioProjectExtension}`, types: [{ description: 'Drone Studio Project', accept: { 'application/octet-stream': [studioProjectExtension] } }] });
          const writable = await handle.createWritable();
          await writable.write(await encodeStudioProject(project));
          await writable.close();
          projectFileHandle.current = handle;
          setNotice(`บันทึก ${project.name}${studioProjectExtension} แล้ว · บันทึกครั้งต่อไปจะเขียนทับไฟล์นี้`);
          toast.add({ title: 'สร้างไฟล์โปรเจกต์แล้ว', description: `${project.name}${studioProjectExtension}`, type: 'success' });
        } else {
          await downloadStudioProject(project);
          setNotice(`ดาวน์โหลด ${project.name}${studioProjectExtension} แล้ว · เบราว์เซอร์นี้ไม่รองรับการบันทึกทับไฟล์`);
        }
      } else {
        await downloadStudioProject(project);
        setNotice(`บันทึก ${projectName}${studioProjectExtension} แล้ว · เปิดต่อได้ทั้งบนเว็บและแอป`);
        toast.add({ title: 'ดาวน์โหลดโปรเจกต์แล้ว', description: `${projectName}${studioProjectExtension} · เบราว์เซอร์นี้ยังไม่มีสิทธิ์เขียนทับไฟล์ต้นฉบับ`, type: 'success' });
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setNotice(`บันทึกโปรเจกต์ไม่สำเร็จ: ${error instanceof Error ? error.message : String(error)}`);
      toast.add({ title: 'บันทึกโปรเจกต์ไม่สำเร็จ', description: error instanceof Error ? error.message : String(error), type: 'error', timeout: 0, priority: 'high' });
    }
  }

  async function loadProjectText(text: string) {
    try {
      const project = parseStudioProject(text);
      if (project.workspace.blueprint) updateBlueprint(project.workspace.blueprint);
      await loadCodeSource();
      for (const retired of ['FcAttitudeFrame.hpp', 'GroundRangeGuard.hpp']) delete project.workspace.firmwareSource[retired];
      const boardFiles = upgradeSavedBoardFiles(project.workspace.firmwareSource);
      setFirmwareSource(boardFiles);
      try { localStorage.setItem(`${storage}:firmware-source`, JSON.stringify(boardFiles)); }
      catch { /* Imported sources remain active for this session and can still be saved as a project file. */ }
      setProjectName(project.name);
      setSource(project.workspace.source);
      setBlockNotice(false);
      restoredBlockDraft.current = true;
      setBlockDraft(project.workspace.blockDraft);
      setConfig(project.workspace.config);
      setModel(project.workspace.model);
      setServoTune(project.workspace.servoTune);
      if (project.workspace.mode === 'blocks') {
        try { parseProgram(project.workspace.source); setMode('blocks'); }
        catch { setMode('cpp'); }
      } else setMode(project.workspace.mode);
      setStudioCodeFile('Main.ino');
      setArtifact(null);
      setNotice(`เปิดโปรเจกต์ “${project.name}” แล้ว · บันทึกอัตโนมัติในเครื่องนี้${boardFiles !== project.workspace.firmwareSource ? ' · ซ่อมส่วนเรียกจูนเซอร์โวในไฟล์รุ่นเก่าแล้ว' : ''}`);
      toast.add({ title: 'เปิดโปรเจกต์แล้ว', description: project.name, type: 'success' });
      return true;
    } catch (error) {
      setNotice(`เปิดโปรเจกต์ไม่สำเร็จ: ${error instanceof Error ? error.message : String(error)}`);
      toast.add({ title: 'เปิดโปรเจกต์ไม่สำเร็จ', description: error instanceof Error ? error.message : String(error), type: 'error', timeout: 0, priority: 'high' });
      return false;
    }
  }

  async function openProjectFile(file: File, handle?: StudioFileHandle) {
    try {
      if (file.size > 100 * 1024 * 1024) throw new Error('ไฟล์ใหญ่เกิน 100 MB');
      const decoded = await decodeStudioProject(new Uint8Array(await file.arrayBuffer()));
      projectFileHandle.current = handle ?? null;
      updateBlueprint(decoded.blueprint);
      if (decoded.project) await loadProjectText(JSON.stringify(decoded.project));
      else setNotice('โหลดโดรนที่แต่งไว้แล้ว · โค้ดภารกิจปัจจุบันยังอยู่');
    } catch (error) {
      setNotice(`เปิดโปรเจกต์ไม่สำเร็จ: ${error instanceof Error ? error.message : String(error)}`);
      toast.add({ title: 'เปิดโปรเจกต์ไม่สำเร็จ', description: error instanceof Error ? error.message : String(error), type: 'error', timeout: 0, priority: 'high' });
    }
  }

  async function chooseProjectFile() {
    const bridge = window.droneStudioDesktop;
    if (bridge?.chooseProject) {
      try { await bridge.chooseProject(); } catch (error) { setNotice(`เปิดโปรเจกต์ไม่สำเร็จ: ${error instanceof Error ? error.message : String(error)}`); }
    } else {
      const picker = (window as Window & { showOpenFilePicker?: (options: unknown) => Promise<StudioFileHandle[]> }).showOpenFilePicker;
      if (picker) {
        try {
          const [handle] = await picker({ multiple: false, types: [{ description: 'Drone Studio Project', accept: { 'application/octet-stream': [studioProjectExtension], 'application/json': ['.json'] } }] });
          if (!handle) return;
          const file = await handle.getFile();
          await openProjectFile(file, handle);
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') return;
          toast.add({ title: 'เลือกไฟล์โปรเจกต์ไม่ได้', description: error instanceof Error ? error.message : String(error), type: 'error', timeout: 0, priority: 'high' });
        }
      }
      projectFileInput.current?.click();
    }
  }

  const receiveNativeProject = useEffectEvent(async () => {
    const bridge = window.droneStudioDesktop;
    if (!ready || busy || liveServoSession || openingNativeProject.current || !bridge?.getPendingProject || !bridge.completeProjectOpen) return;
    openingNativeProject.current = true;
    try {
      const pending = await bridge.getPendingProject();
      if (pending) {
        const decoded=pending.bytes?await decodeStudioProject(new Uint8Array(pending.bytes)):null;
        if(decoded)updateBlueprint(decoded.blueprint);
        const accepted=decoded?decoded.project?await loadProjectText(JSON.stringify(decoded.project)):true:await loadProjectText(pending.text);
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

  const terminalText = terminalLogs.join('\n').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '');
  const resizeTerminal = (height: number) => setTerminalHeight(Math.min(300, Math.max(42, Math.round(height))));
  const canCompile = ready && !sourceLoading && !busy && !configError && !!source.trim();
  const canUpload = ready && !sourceLoading && usbSupported && !!selectedPort && !invalid && !programEmpty && !busy && !liveServoSession;

  const revealFileTab = useCallback((tab: HTMLButtonElement | null) => {
    tab?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, []);

  const renderCodeWorkspace = () => <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
    <div className="flex min-h-9 shrink-0 items-center border-b border-line bg-surface pr-2">
      <div data-studio-file-tabs role="tablist" aria-label="ไฟล์โค้ด" className="flex min-w-0 self-stretch overflow-x-auto [scrollbar-width:thin]">
        {studioFiles.map(file => <Button key={file} ref={studioCodeFile === file ? revealFileTab : undefined} role="tab" aria-selected={studioCodeFile === file} className="h-auto min-h-9 shrink-0 rounded-none border-r border-line px-2.5" size="sm" variant="ghost" onClick={() => setStudioCodeFile(file)}>
          {file === 'Main.ino' ? <FileCode2 aria-hidden /> : <CodeXml aria-hidden />}{file}
        </Button>)}
      </div>
      <Button type="button" size="icon-lg" variant="ghost" className="mx-1 text-muted-foreground hover:bg-accent max-md:size-11"
        aria-label="เพิ่มไฟล์โค้ด" title="เพิ่มไฟล์โค้ด"
        disabled={!firmwareSource || sourceLoading || !!busy} onClick={openNewFile}><Plus aria-hidden /></Button>
      <Button type="button" size="sm" variant="outline" className="ml-auto" title={`ค้นหาในไฟล์ (${desktopSettings.shortcuts.find})`} onClick={() => openSearch('file')}>ค้นหา</Button>
    </div>
    {sourceLoading && <p role="status" className="shrink-0 px-2 py-1 text-xs text-muted-foreground">กำลังโหลดไฟล์ C++…</p>}
    {sourceError && <p role="status" className="shrink-0 px-2 py-1 text-xs text-destructive">โหลดไฟล์ C++ ไม่สำเร็จ · {sourceError}</p>}
    <div className="flex shrink-0 gap-2 overflow-x-auto border-b border-line bg-canvas p-2 md:hidden" aria-label="เครื่องมือแก้โค้ดบนมือถือ">
      <Button type="button" size="lg" variant="outline" className="min-h-12 shrink-0 touch-manipulation" onClick={selectAllCode}>เลือกทั้งหมด</Button>
      <Button type="button" size="lg" variant="outline" className="min-h-12 shrink-0 touch-manipulation" onClick={() => void copyCode()}><Copy aria-hidden /> คัดลอก</Button>
      <span className="self-center text-xs text-muted-foreground">แตะค้างแล้วลากเพื่อเลือกโค้ด</span>
    </div>
    {studioCodeFile !== 'Main.ino' && firmwareSource && <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-1.5">
      <p className="text-xs text-muted-foreground">แก้ไขและบันทึกอัตโนมัติ · คอมไพล์/อัปโหลดจะใช้ไฟล์นี้</p>
      {firmwareOriginal?.[studioCodeFile] !== undefined && <Button type="button" size="sm" variant="outline" onClick={resetFirmwareFile} disabled={firmwareSource[studioCodeFile] === firmwareOriginal[studioCodeFile]}><RotateCcw aria-hidden /> คืนไฟล์นี้</Button>}
    </div>}
    {search && <CodeSearch request={search} activeFile={studioCodeFile}
      files={searchFiles}
      caret={editorCaret} onScope={scope => openSearch(scope)} onReveal={showMatch}
      onReplace={replaceInFiles} onMarks={setMarks} onClose={closeSearch} />}
    <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-sim-editor>
      <WorkspaceCodeEditor desktop={desktopMode} value={visibleCode}
        onChange={value => { if (studioCodeFile === 'Main.ino') edit(value); else editFirmwareFile(studioCodeFile, value); }}
        commands={codeSuggestions} projectSymbols={symbolIndex} settings={editorSettings} reveal={reveal} marks={search ? marks : undefined}
        workspace={{
          config, files: projectFiles, filename: studioCodeFile,
          onOpenFile: setStudioCodeFile,
          onFilesChange: files => {
            const { 'Main.ino': main, ...rest } = files;
            if (main !== undefined) edit(main);
            setFirmwareSource(rest);
            try { localStorage.setItem(`${storage}:firmware-source`, JSON.stringify(rest)); }
            catch { setNotice('บันทึกซอร์สไม่สำเร็จ'); }
          },
        }}
        describe={offset=>describeSymbol(symbolIndex,studioCodeFile,visibleCode,offset,config)} />
      {desktopMode && <p className="shrink-0 border-t border-line px-4 py-1.5 text-xs text-muted-foreground">บันทึกอัตโนมัติ · คำแนะนำทำงานในเครื่อง · Alt+คลิก เพิ่ม cursor · Alt+Shift+↑/↓ คัดลอกบรรทัด · Ctrl+D เลือกคำถัดไป</p>}
    </div>
  </div>;

  return (
    <main data-studio-shell data-mobile-tab={mobileTab} className="fixed inset-0 z-40 flex h-dvh w-screen flex-col overflow-hidden bg-canvas">
      <input ref={projectFileInput} className="sr-only" type="file" accept={`${studioProjectExtension},${studioProjectMime},application/json,.json`} aria-label="เปิดไฟล์โปรเจกต์ Drone Studio" onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void openProjectFile(file);
      }} />
      <Toaster />
      <header className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-1.5">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {desktopMode && <div className="mr-1 flex items-center gap-2 border-r border-line pr-3"><img src="/icon.png" alt="" className="size-6 rounded-md" /><span className="hidden font-semibold sm:inline">Drone Studio</span></div>}
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button size="sm" variant={desktopMode ? 'ghost' : 'outline'} disabled={!!busy} />}>{!desktopMode && <FolderOpen aria-hidden />}{desktopMode ? 'File' : 'ไฟล์'}</DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-56">
              <DropdownMenuGroup>
                <DropdownMenuLabel>โปรเจกต์ · {studioProjectExtension}</DropdownMenuLabel>
                <DropdownMenuItem disabled={!firmwareSource || !!busy} onClick={openNewFile}><FilePlus2 aria-hidden /> เพิ่มไฟล์โค้ด…</DropdownMenuItem>
                <DropdownMenuItem disabled={!!liveServoSession} onClick={chooseProjectFile}><FolderOpen aria-hidden /> เปิดโปรเจกต์…</DropdownMenuItem>
                <DropdownMenuItem onClick={() => void saveProjectFile()}><Save aria-hidden /> บันทึกทับโปรเจกต์ที่เปิดอยู่</DropdownMenuItem>
                <DropdownMenuItem onClick={() => void saveProjectFile(true)}><FilePlus2 aria-hidden /> บันทึกเป็นไฟล์ใหม่…</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setSyncOpen(true)}><Cloud aria-hidden /> ซิงก์และประวัติโปรเจกต์…</DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>ส่งออกโค้ด</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => void download('ino')}><FileCode2 aria-hidden /> โปรเจกต์ Arduino <span className="ml-auto text-xs text-muted-foreground">.ino + source · ZIP</span></DropdownMenuItem>
                <DropdownMenuItem onClick={() => void download('zip')}><Package aria-hidden /> ZIP <span className="ml-auto text-xs text-muted-foreground">.zip</span></DropdownMenuItem>
                <DropdownMenuItem onClick={() => void download('tar.gz')}><Archive aria-hidden /> TAR gzip <span className="ml-auto text-xs text-muted-foreground">.tar.gz</span></DropdownMenuItem>
                <DropdownMenuItem onClick={() => void download('tar.xz')}><FileArchive aria-hidden /> TAR xz <span className="ml-auto text-xs text-muted-foreground">.tar.xz</span></DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <span title={projectName} className="hidden max-w-48 truncate rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-muted-foreground sm:inline-flex">{projectName || projectTitle || 'Untitled'} · โปรเจกต์ปัจจุบัน</span>
          {desktopMode && <>
            <DropdownMenu><DropdownMenuTrigger render={<Button size="sm" variant="ghost" />}>Edit</DropdownMenuTrigger><DropdownMenuContent align="start" className="min-w-52">
              <DropdownMenuItem onClick={() => desktopEditorHandle()?.undo()}><Undo2 aria-hidden /> Undo <span className="ml-auto text-xs text-muted-foreground">Ctrl+Z</span></DropdownMenuItem>
              <DropdownMenuItem onClick={() => desktopEditorHandle()?.redo()}><Redo2 aria-hidden /> Redo <span className="ml-auto text-xs text-muted-foreground">Ctrl+Y</span></DropdownMenuItem>
              <DropdownMenuSeparator /><DropdownMenuItem onClick={() => openSearch('file')}><Search aria-hidden /> ค้นหาในไฟล์ <span className="ml-auto text-xs text-muted-foreground">{desktopSettings.shortcuts.find}</span></DropdownMenuItem>
            </DropdownMenuContent></DropdownMenu>
            <DropdownMenu><DropdownMenuTrigger render={<Button size="sm" variant="ghost" />}>View</DropdownMenuTrigger><DropdownMenuContent align="start" className="min-w-56">
              <DropdownMenuGroup><DropdownMenuLabel>ไปยังหน้า</DropdownMenuLabel><DropdownMenuItem onClick={() => { window.location.assign('/studio'); }}><CodeXml aria-hidden /> Studio</DropdownMenuItem><DropdownMenuItem onClick={() => { window.location.assign('/simulator'); }}><Gamepad2 aria-hidden /> Simulator</DropdownMenuItem><DropdownMenuItem onClick={() => { window.location.assign('/docs'); }}><BookOpen aria-hidden /> คู่มือ</DropdownMenuItem>
              <DropdownMenuSeparator /><DropdownMenuItem disabled={['checking', 'downloading', 'installing'].includes(updateState.status)} onClick={() => void updateDesktopApp()}><RefreshCw aria-hidden /> ตรวจสอบอัปเดต</DropdownMenuItem><DropdownMenuSeparator /><DropdownMenuLabel>ธีม</DropdownMenuLabel><DropdownMenuItem onClick={() => setDesktopSettings(previous => ({ ...previous, theme: previous.theme === 'dark' ? 'light' : 'dark' }))}><Palette aria-hidden /> สลับ Light / Dark</DropdownMenuItem><DropdownMenuItem onClick={() => setSettingsOpen(true)}><Settings2 aria-hidden /> ธีมและการตั้งค่า…</DropdownMenuItem></DropdownMenuGroup>
            </DropdownMenuContent></DropdownMenu>
            <div className="ml-2 hidden max-w-56 items-center gap-2 rounded-t-lg border border-b-0 border-line bg-surface px-3 py-2 text-xs sm:flex"><FileCode2 className="size-4 text-primary" aria-hidden /><span className="max-w-36 truncate">{projectName || projectTitle || 'Untitled'}</span><span className="text-muted-foreground">· autosaved</span></div>
          </>}
          {!desktopMode && <>
            <Button className="hidden md:inline-flex" size="sm" variant="ghost" onClick={() => {
              if (window.history.length > 1) window.history.back(); else window.location.assign('/');
            }}><ArrowLeft aria-hidden /> กลับ</Button>
            <Link href="/" aria-label="หน้าแรก" className="hidden min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm hover:bg-surface-2 md:inline-flex"><Home className="size-4" aria-hidden /><span className="hidden sm:inline">หน้าแรก</span></Link>
            <Link href="/simulator" className="hidden min-h-9 items-center rounded-lg px-2 text-sm hover:bg-surface-2 md:inline-flex">ตัวจำลอง</Link>
            <Link href="/docs" className="hidden min-h-9 items-center rounded-lg px-2 text-sm hover:bg-surface-2 md:inline-flex">คู่มือ</Link>
          </>}
        </div>
        <div className="hidden md:block">
          <div className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
            <Cloud className="size-4" aria-hidden /> {online ? 'ออนไลน์' : 'ออฟไลน์'}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="icon-sm" variant="ghost" aria-label="เปิดการตั้งค่าแอป" title="Settings" onClick={() => { setSettingsSection('appearance'); setSettingsOpen(true); }}><Settings2 aria-hidden /></Button>
          <Button size="sm" className="px-2 sm:px-3" variant={toolOpen && tab === 'commands' ? 'default' : 'outline'} aria-label="คำสั่ง" onClick={() => { setCommandCopy(null); setTab('commands'); setToolOpen(true); }}><Search aria-hidden /><span className="hidden sm:inline">คำสั่ง</span></Button>
          <Button size="sm" className="px-2 sm:px-3" variant={toolOpen && tab === 'config' ? 'default' : 'outline'} aria-label="Config" onClick={() => { setTab('config'); setToolOpen(true); }}><Settings2 aria-hidden /><span className="hidden sm:inline">Config</span></Button>
          {!desktopMode && <DropdownMenu>
            <DropdownMenuTrigger render={<Button size="sm" className="px-2 sm:px-3" variant="outline" disabled={!!busy} aria-label="ดาวน์โหลดแอป" />}><Download aria-hidden /><span className="hidden sm:inline">ดาวน์โหลดแอป</span></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-64">
              <DropdownMenuGroup>
                <DropdownMenuLabel>{desktopMode ? 'อัปเดตแอปเมื่อเชื่อมต่ออินเทอร์เน็ต' : 'แอปเดสก์ท็อป'}</DropdownMenuLabel>
              </DropdownMenuGroup>
              <DropdownMenuItem disabled={desktopMode && ['checking', 'downloading', 'installing'].includes(updateState.status)} onClick={() => void updateDesktopApp()}>{desktopMode ? <RefreshCw aria-hidden /> : <Download aria-hidden />}{desktopMode ? updateActionLabel : <>Linux · Debian/Ubuntu <span className="ml-auto text-xs text-muted-foreground">.deb</span></>}</DropdownMenuItem>
              {desktopMode && updateState.status === 'error' && updateState.message && <p className="max-w-64 px-2 py-1 text-xs text-destructive">{updateState.message}</p>}
              {!desktopMode && <>
                <DropdownMenuItem onClick={() => window.location.assign('/api/studio/desktop-installer?platform=linux-appimage')}><Download aria-hidden /> Linux · AppImage <span className="ml-auto text-xs text-muted-foreground">.AppImage</span></DropdownMenuItem>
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
      <div aria-label="คอมไพล์และอัปโหลด" className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-surface-2 px-2 py-1.5 sm:px-3">
        <span className="hidden shrink-0 text-xs font-semibold sm:inline">Arduino Nano</span>
        <div className="flex min-w-0 flex-1 items-center gap-1 sm:max-w-72">
          {selectedPort && <span className="size-2 shrink-0 rounded-full bg-emerald-500" title="พบพอร์ตที่เลือก" />}
          <select id="studio-board-port" aria-label="เลือกพอร์ต Arduino" className="h-9 min-w-0 flex-1 truncate squircle-xl border border-line bg-canvas px-2 text-sm"
            value={portIndex} onChange={event => setPortIndex(event.target.value)} disabled={!ports.length || !!busy}>
            <option value="">{!usbSupported ? 'USB ใช้ไม่ได้' : ports.length ? 'เลือกพอร์ต' : 'ไม่พบพอร์ต'}</option>
            {ports.map((port, index) => <option key={`${index}-${portLabel(port)}`} value={String(index)}>{portLabel(port)}</option>)}
          </select>
          <Button type="button" size="icon-sm" variant="outline" onClick={choosePort} disabled={!usbSupported || !!busy} title={usbSupported ? 'เลือก / ค้นหาพอร์ต' : 'ใช้ Chrome, Edge หรือแอปเพื่อเชื่อมต่อ USB'} aria-label="เลือก / ค้นหาพอร์ต"><RefreshCw aria-hidden /></Button>
        </div>
        <Button type="button" variant="outline" size="sm" className="min-h-9" disabled={!canCompile} onClick={() => void compileOnly()}>
          <Check aria-hidden /> {busy === 'compile' ? 'กำลังคอมไพล์…' : 'Compile'} <kbd className="hidden font-mono text-xs text-muted-foreground md:inline">{desktopSettings.shortcuts.compile}</kbd>
        </Button>
        <Button type="button" size="sm" className="min-h-9" disabled={!canUpload} onClick={() => void upload()}>
          <Cable aria-hidden /> {busy === 'flash' ? `Upload ${progress}%` : 'Upload'} <kbd className="hidden font-mono text-xs md:inline">{desktopSettings.shortcuts.upload}</kbd>
        </Button>
        <div className="ml-auto flex items-center gap-1">
          <Button type="button" size="sm" variant={simShown ? 'default' : 'outline'} className="hidden md:inline-flex" aria-pressed={simShown} onClick={() => setSimShown(shown => !shown)}><Gamepad2 aria-hidden /> Simulator</Button>
          <Button type="button" size="sm" variant="outline" aria-label="ธีมโค้ด" title="ธีมโค้ด" onClick={() => { setSettingsSection('editor'); setSettingsOpen(true); }}><Palette aria-hidden /><span className="hidden sm:inline">Editor Theme</span></Button>
          <Button type="button" size="icon-sm" variant="ghost" aria-label="รีโมตและเฟิร์มแวร์" title="รีโมต / เฟิร์มแวร์" disabled={!usbSupported || !!busy || !!liveServoSession} onClick={() => setFirmwareOpen(true)}><SlidersHorizontal aria-hidden /></Button>
        </div>
      </div>
      {desktopMode && ['available', 'downloading', 'downloaded', 'installing'].includes(updateState.status) && <div role="status" className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-emerald-400/25 bg-emerald-500/10 px-4 py-2 text-sm">
        <span className="inline-flex items-center gap-2"><RefreshCw className={`size-4 ${updateState.status === 'downloading' ? 'animate-spin' : ''}`} aria-hidden />{updateState.status === 'available' ? `มี Drone Studio เวอร์ชัน ${updateState.version ?? 'ใหม่'} พร้อมอัปเดต` : updateState.status === 'downloading' ? `กำลังดาวน์โหลดอัปเดต ${updateState.percentage ?? 0}%` : updateState.status === 'downloaded' ? 'ดาวน์โหลดอัปเดตแล้ว พร้อมติดตั้ง' : 'กำลังติดตั้งอัปเดต…'}</span>
        <div className="flex items-center gap-2">{['available', 'downloaded'].includes(updateState.status) && <Button size="sm" onClick={() => void updateDesktopApp()}>{updateState.status === 'available' ? 'อัปเดตตอนนี้' : 'ติดตั้งและเปิดใหม่'}</Button>}{updateState.status === 'available' && <Button size="icon-sm" variant="ghost" aria-label="ซ่อนการแจ้งเตือนอัปเดต" onClick={() => { localStorage.setItem('drone-studio:update-dismissed', updateState.version ?? ''); setUpdateState({ status: 'current', version: updateState.version }); }}><X aria-hidden /></Button>}</div>
      </div>}
      {desktopMode && updateState.status === 'error' && <div role="status" className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-500/25 bg-amber-500/10 px-4 py-2 text-sm"><span>ตรวจอัปเดตไม่ได้ · {updateState.message ?? 'ลองใหม่เมื่อต่ออินเทอร์เน็ต'}</span><Button size="sm" variant="outline" onClick={() => void updateDesktopApp()}>ลองอีกครั้ง</Button></div>}
      <DesktopSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} settings={desktopSettings} onChange={setDesktopSettings}
        onEditorThemePreview={setEditorThemeDraft} desktopMode={desktopMode} initialTab={settingsSection} />
      <Dialog open={newFileOpen} onOpenChange={setNewFileOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>เพิ่มไฟล์โค้ด</DialogTitle><DialogDescription>ไฟล์จะอยู่ในโปรเจกต์นี้และไปด้วยตอนคอมไพล์และส่งออก</DialogDescription></DialogHeader>
          <form className="grid gap-3" onSubmit={event => { event.preventDefault(); createCodeFile(); }}>
            <label className="grid gap-1 text-sm">ชื่อไฟล์
              <input className={input} value={newFileName} maxLength={60} placeholder="ServoControl.ino"
                onChange={event => { setNewFileName(event.target.value); setNewFileError(''); }} autoFocus required />
            </label>
            <p className="text-xs text-muted-foreground">ใช้ .ino สำหรับโค้ดที่เรียกจากสเก็ตช์ได้เลย หรือเพิ่ม .cpp คู่กับ .hpp แล้ว include เฮดเดอร์ที่ประกาศฟังก์ชัน</p>
            {newFileError && <p role="alert" className="text-sm text-destructive">{newFileError}</p>}
            <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setNewFileOpen(false)}>ยกเลิก</Button><Button type="submit">สร้างไฟล์</Button></div>
          </form>
        </DialogContent>
      </Dialog>

      <div ref={workspaceHost} data-studio-workspace data-split={simShown} className="grid min-h-0 flex-1 grid-cols-1 grid-rows-1 overflow-hidden">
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

        <section id="studio-editor-pane" data-studio-editor aria-label="พื้นที่เขียนโปรแกรม" className="flex min-h-0 min-w-0 flex-col overflow-hidden">
          <div className="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-1.5">
            <h2 className="px-1 font-bold">Code</h2>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button variant="outline" size="sm" onClick={() => {
                if (source.trim() && source !== starter && !window.confirm('โหลดตัวอย่างแทนโค้ดปัจจุบันหรือไม่?')) return;
                setStudioCodeFile('Main.ino'); setMode('cpp'); edit(starter);
              }}><BookOpen aria-hidden /> ตัวอย่างโค้ด</Button>
              <div className="flex gap-1 squircle-xl bg-surface-2 p-1">
                <Button variant={mode === 'blocks' ? 'default' : 'ghost'} size="sm" aria-pressed={mode === 'blocks'} onClick={() => {
                  if (parsed.error) { setBlockNotice(true); return; }
                  setBlockNotice(false); setBlockDraft(parsed.missions); setMode('blocks');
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
          {mode === 'servo' ? <div className="min-h-0 flex-1 overflow-hidden"><ServoTuner onDownloadExample={example => download('ino', example, `${projectName}_Servo_${servoTune.port}`)} settings={servoTune} onChange={setServoTune} onApply={applyServoTune} device={selectedPort} config={config} onUploadFirmware={() => upload(programEmpty)} onSessionChange={setLiveServoSession} /></div> : mode === 'cpp' ? (
            renderCodeWorkspace()
          ) : (
            <div className="min-h-0 flex-1 overflow-hidden"><StudioBlockEditor config={config} onConfigChange={(name, value) => setConfig(current => ({ ...current, [name]: value }))} missions={blockDraft} language={blockLanguage} onLanguageChange={changeBlockLanguage} onChange={next => {
              setBlockDraft(next);
              try { localStorage.setItem(`${storage}:blocks`, JSON.stringify(next)); } catch { /* React state keeps the current workspace until storage is available. */ }
              const nextSource = printProgram(next);
              blockGeneratedSource.current = nextSource;
              edit(nextSource);
            }} /></div>
          )}
          <div className="grid shrink-0 gap-1 border-t border-line px-4 py-1.5 text-xs text-muted-foreground">
            {sourceKind === 'blocks' && <p>ปุ่ม K13 ยกเลิกโปรแกรม · K14 ตัดมอเตอร์</p>}
            {blockNotice && <p role="status">โค้ดชุดนี้ยังเปิดเป็นบล็อกไม่ได้ แก้และคอมไพล์ต่อในแท็บ Code ได้</p>}
            {(configError || (sourceKind === 'blocks' && orderError)) && <p role="alert" className="text-sm font-medium text-destructive">{configError || orderError}</p>}
          </div>
        </section>

        {simShown && <StudioSplitHandle host={workspaceHost} />}
        {simShown && <aside id="studio-simulator-pane" data-studio-simulator className="flex min-h-0 min-w-0 flex-col overflow-hidden">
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

          </div>
        </aside>}
      </div>
      <section aria-label="Terminal" className="shrink-0 border-t border-line bg-surface-2">
        {terminalOpen && <div role="separator" tabIndex={0} aria-orientation="horizontal" aria-label="ปรับความสูง Terminal"
          aria-valuemin={42} aria-valuemax={300} aria-valuenow={terminalHeight ?? 42}
          className="hidden h-2 touch-none cursor-row-resize select-none items-center justify-center hover:bg-primary/25 focus-visible:bg-primary/25 md:flex"
          onPointerDown={event => {
            if (event.button !== 0) return;
            terminalDrag.current = { y: event.clientY, height: terminalElement.current?.offsetHeight ?? 42 };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={event => {
            if (terminalDrag.current && event.currentTarget.hasPointerCapture(event.pointerId))
              resizeTerminal(terminalDrag.current.height + terminalDrag.current.y - event.clientY);
          }}
          onLostPointerCapture={() => { terminalDrag.current = null; }}
          onKeyDown={event => {
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
            event.preventDefault();
            resizeTerminal((terminalElement.current?.offsetHeight ?? 42) + (event.key === 'ArrowUp' ? 16 : -16));
          }}>
          <span className="h-0.5 w-8 rounded-full bg-muted-foreground" aria-hidden />
        </div>}
        <div className="flex flex-wrap items-center gap-1.5 px-2 py-1 sm:px-3">
          <Button type="button" size="sm" variant="ghost" aria-expanded={terminalOpen} aria-controls="studio-terminal-log" onClick={() => setTerminalOpen(value => !value)}>
            <Terminal aria-hidden /> Terminal <ChevronDown className={terminalOpen ? '' : '-rotate-90'} aria-hidden />
          </Button>
          {!terminalOpen && notice && <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={notice}>{notice}</span>}
          <div className="ml-auto flex gap-1">
            <Button type="button" size="sm" variant="ghost" aria-label="คัดลอก Terminal" disabled={!terminalText} onClick={async () => {
              try { await navigator.clipboard.writeText(terminalText); toast.add({ title: 'คัดลอก Terminal แล้ว', type: 'success' }); }
              catch { toast.add({ title: 'คัดลอก Terminal ไม่สำเร็จ', type: 'error' }); }
            }}><Copy aria-hidden /><span className="hidden sm:inline">คัดลอก</span></Button>
            <Button type="button" size="sm" variant="ghost" aria-label="ล้าง Terminal" disabled={!!busy || (!terminalLogs.length && !notice)} onClick={() => { setTerminalLogs([]); setNotice(''); }}><Trash2 aria-hidden /><span className="hidden sm:inline">ล้าง</span></Button>
          </div>
        </div>
        {terminalOpen && <div className="px-2 pb-1.5 sm:px-3">
          {busy === 'flash' && <progress aria-label="ความคืบหน้าการอัปโหลด" value={progress} max={100} className="block h-1 w-full" />}
          <pre id="studio-terminal-log" ref={terminalElement} role="log" aria-label="ข้อความคอมไพล์และอัปโหลด" aria-busy={!!busy}
            style={terminalHeight ? { height: terminalHeight, maxHeight: '32dvh' } : undefined}
            className="max-h-[min(18dvh,10rem)] min-h-8 overflow-auto whitespace-pre-wrap break-words squircle-xl border border-line bg-canvas px-2 py-1.5 font-mono text-xs leading-5 text-foreground">{terminalText || 'พร้อมรับคำสั่ง Compile / Upload'}</pre>
          {notice && <p role="status" className="max-h-12 overflow-y-auto pt-1 text-xs text-muted-foreground">{notice}</p>}
        </div>}
      </section>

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
          <FirmwarePanel port={selectedPort} busy={!!busy} onBusy={value => { setProgress(0); setBusy(value ? 'flash' : ''); }} />
        </DialogContent>
      </Dialog>
      <div hidden={!syncOpen} className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-3" onMouseDown={event => { if (event.target === event.currentTarget) setSyncOpen(false); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="studio-sync-title" className="max-h-[88dvh] w-[min(96vw,48rem)] overflow-y-auto squircle-2xl border border-line bg-canvas p-4 shadow-2xl">
          <header className="mb-4 grid gap-1">
            <h2 id="studio-sync-title" className="text-lg font-semibold">บันทึกและซิงก์โปรเจกต์</h2>
            <p className="text-sm text-muted-foreground">บันทึกในเครื่องได้แม้ออฟไลน์ และซิงก์ขึ้นบัญชีเมื่อออนไลน์</p>
          </header>
          {ready && <ProjectSync
            blueprint={blueprint}
            onLoad={updateBlueprint}
            studio={syncProject}
            projectId={`${blueprint.id}:studio:${profileId}`}
            autoSyncByDefault
            autoSyncStorageKey={`${storage}:auto-cloud`}
            onLoadStudio={project => {
              setProjectName(project.name);
              setSource(project.workspace.source);
              setBlockDraft(project.workspace.blockDraft);
              setConfig(project.workspace.config);
              setModel(project.workspace.model);
              setServoTune(project.workspace.servoTune);
              setMode(project.workspace.mode);
              setFirmwareSource(project.workspace.firmwareSource);
              try { localStorage.setItem(`${storage}:firmware-source`, JSON.stringify(project.workspace.firmwareSource)); } catch { /* Current session remains usable. */ }
            }}
          />}
        </section>
      </div>
      <nav data-studio-mobile-nav aria-label="พื้นที่ทำงาน Studio" className="hidden shrink-0 grid-cols-3 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
        {([
          ['code', <Braces aria-hidden className="size-5" />, 'Code'],
          ['blocks', <Layers3 aria-hidden className="size-5" />, 'Blocks'],
          ['simulator', <Gamepad2 aria-hidden className="size-5" />, 'Simulator'],
        ] as const).map(([view, icon, label]) => <button key={view} type="button" aria-current={mobileTab === view ? 'page' : undefined} onClick={() => {
          if (view === 'blocks') {
            if (parsed.error) { setBlockNotice(true); setMobileTab('code'); setMode('cpp'); return; }
            setBlockNotice(false); setBlockDraft(parsed.missions); setMode('blocks');
          } else if (view === 'code') setMode('cpp');
          else setSimShown(true);
          setMobileTab(view);
        }} className={`flex min-h-14 touch-manipulation flex-col items-center justify-center gap-0.5 text-xs font-semibold ${mobileTab === view ? 'text-brand-blue' : 'text-muted-foreground'}`}>
          {icon}<span>{label}</span>
        </button>)}
      </nav>
    </main>
  );
}
