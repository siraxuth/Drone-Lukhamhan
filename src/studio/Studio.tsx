'use client';

import { signOutHere } from '@/lib/sign-out';
import {effectiveRules} from './flight-rules';
import {RuleSettings} from './RuleSettings';
import {MissionBuilder} from './MissionBuilder';
import { servoCurves } from './gate-profile';
import { defaultGates } from '@/flight/servo-gates';
import { DuelCode } from './DuelCode';
import { blueStage8Practice, twinPayload } from './blue-stage8';
import { stages } from '@/field/duel';
import {readMission,surfaceMat,templates,type StudentMission} from './mission-files';
import { PracticeEquipment, usePracticeKit } from './PracticeEquipment';
import { kitPayload } from '@/flight/practice-kit';
import { StudioSelect, StudioOption } from '@/studio/StudioSelect';
import { arduinoProjectSources } from './arduino-project';
import { upgradeLegacyServoSources } from './servo-source-upgrade';

import { CircuitBoard, Archive, LogOut, BookOpen, Braces, Cable, Check, ChevronDown, Cloud, Pencil, Copy, Download, FileArchive, FileCode2, FolderOpen, Gamepad2, Home, Layers3, List, Package, Plus, RotateCcw, Save, Search, RefreshCw, SlidersHorizontal, Settings2, X, FilePlus2, Undo2, Redo2, Palette, Terminal, Trash2, Upload } from 'lucide-react';
import { useCallback, useDeferredValue, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { DesktopSettingsDialog } from './DesktopSettingsDialog';
import { StudioSplitHandle } from './StudioSplitHandle';
import { WorkspaceCodeEditor } from './WorkspaceCodeEditor';
import { studioMemberCommands } from './completion';
import type { EditorTheme } from './editor-themes';
import { StudioLocaleContext, studioTranslations, type StudioTranslate } from './studio-locale';
import { useWorkspaceSettings } from './useWorkspaceSettings';
import { insertCppStatement } from '@/language/cpp-mutation';
import './tauri-bridge';
import { CodeFileTabs, CodeFileIcon } from './CodeFileTabs';
import { fileSuggestions, orderedFiles, renameCodeFile, resolveCodeName } from './code-files';
import { CodeSearch, type SearchRequest } from './CodeSearch';
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { Cmd } from '@/flight/commands';
import { Button } from '@/components/ui/button';
import { toast, Toaster } from '@/components/ui/toast';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { currentSeason } from '@/rules';
import { buildScenarioConfig } from '@/flight/config';
import { maxScore } from '@/lib/scenarios';
import { rcsa2027 } from '@/field/rcsa-2027';
import { amberMat, practiceCourses } from '@/field/practice';
import type { SceneSpec } from '@/field/SceneObjects';
import { readEditedConfig, readExtra, tuneFiles } from './firmware-profiles';
const FirmwareStudio = dynamic(()=>import('./FirmwareStudio').then(m=>m.FirmwareStudio),{ssr:false});
import { useBlueprint } from '@/drone/useBlueprint';
import { ProjectSync } from '@/drone/ProjectSync';
import { validateProjectFiles, validProjectFilename } from '@/language/files';
import { CppBlockWorkspace, type BlockDraft } from '@/language/CppBlockWorkspace';
import { StudioBlockEditor } from './StudioBlockEditor';
import { defaultServoTuneSettings, readServoTuneSettings, type ServoTuneSettings } from './servo-settings';
import type { ServoTuningSession } from './serial';
import { commandEnglish, commandGroupEnglish, commandGroups, commandImplementation, commands, configUnit, defaultConfig, motionConfig, retiredCommands, setupDefaults, type ModelConfig, type StudioConfig } from './catalog';
import { storageNamespace } from './offline';
import { describeSymbol, indexFiles } from './symbols';
import { downloadStudioBundle } from './download';
import { inspectProgram, maxSourceLength, missionName, previousStarter, printProgram, printStep, readConfig, starter, type Mission, type Step } from './program';
import { flashNanoAuto, readHex, serialApi, type DesktopUpdateState, type Port } from './serial';
import { servoPortNumber } from './servo-ports';
import { previewProgram } from './preview-program';
import { simulatorSource, simulatorUnsupportedSteps } from './simulator-adapter';
import { checkFlightOrder } from './flight-check';
import { compileStudioJob, StudioCompileError } from './compile';
import { createStudioProject, downloadStudioProject, parseStudioProject, decodeStudioProject, encodeStudioProject, studioProjectExtension, studioProjectExtensions, studioProjectMime } from './project-file';

const input = 'min-h-12 min-w-0 squircle-xl border border-line bg-canvas px-3 text-base text-foreground';
const panel = 'min-w-0 squircle-panel border border-line bg-surface';
const ServoTuner = dynamic(() => import('./ServoTuner').then(module => module.ServoTuner), { ssr: false });
const FlightRunner = dynamic(() => import('@/flight/FlightRunner').then(module => module.FlightRunner), { ssr: false });
const emptyScene: SceneSpec = { pattern: 'blank', objects: [], visits: {} };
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
type StudioFileHandle = { readonly name: string; getFile(): Promise<File>; createWritable(): Promise<{ write(data: Uint8Array): Promise<void>; close(): Promise<void> }> };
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
function memberSuggestions(): Cmd[] {
  return memberMethods.flatMap(([method, commandName]) => {
    const command = editorCommands.find(item => item.name === commandName);
    if (!command) return [];
    const args = /\(([^()]*)\);$/.exec(command.insert)?.[1] ?? '';
    const prefix = 'pArduino->';
    const signatureArgs = args.replace(/\[\[|\]\]/g, '');
    const sig = `${prefix}${method}(${signatureArgs})`;
    return [{ ...command, name: method, owner: 'pArduino', insert: `${prefix}${method}(${args});`, sig }];
  });
}
export const allEditorCommands: Cmd[] = [...editorCommands, ...memberSuggestions()]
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

function samePort(left: Port, right: Port) {
  const path = left.getPath?.();
  return left === right || (!!path && path === right.getPath?.());
}

type Profile = { id: string; title: string };
const initialProfiles: Profile[] = [{ id: 'default', title: 'ภารกิจหลัก' }];

export function Studio({ user, desktop = false }: { user: string; desktop?: boolean }) {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);
  const [oldUsers,setOldUsers]=useState<string[]>([]);
  const [deviceUser,selectUser]=useState(user);
  const catalogKey = `${storageNamespace(deviceUser)}:profiles`;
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
        if(desktop){
          const legacy=[...new Set(Object.keys(localStorage).map(k=>k.match(/^drone-studio:(local-[a-f0-9]{24})(?::|$)/)?.[1]).filter((k): k is string=>!!k))];
          setOldUsers(legacy);
          document.cookie = 'drone-studio-workspace=' + deviceUser + '; Path=/; SameSite=Strict';
          if(!loaded){
            const last=localStorage.getItem('drone-studio:active-user')??(legacy.length===1?legacy[0]:user);
            if(last!==deviceUser && (last===user||legacy.includes(last))){selectUser(last);return}
          }
        }
        setProfiles(initialProfiles);setProfileId('default');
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

  const profileControls = (t: StudioTranslate) => <>
    <div className="flex min-w-0 items-center gap-1.5">
      {desktop&&oldUsers.length>0&&<StudioSelect aria-label={t('พื้นที่เดิม','Legacy workspace')} value={deviceUser} className="max-w-36" onChange={e=>{localStorage.setItem('drone-studio:active-user',e.target.value);setLoaded(false);selectUser(e.target.value)}}>
        <StudioOption value={user}>{t('เครื่องนี้','Device')}</StudioOption>
        {oldUsers.map((u,i)=><StudioOption key={u} value={u}>{t('งานเดิม','Legacy')} {i+1} · {u.slice(-4)}</StudioOption>)}
      </StudioSelect>}
      <StudioSelect id="studio-profile" aria-label={t('ชุดภารกิจ', 'Mission set')} className="h-8 min-w-0 max-w-40 truncate squircle-xl border border-line bg-surface px-2 text-xs" value={profileId}
        onChange={event => { setProfileId(event.target.value); }}>
        {profiles.map(profile => <StudioOption key={profile.id} value={profile.id}>{profile.id === 'default' && profile.title === 'ภารกิจหลัก' ? t(profile.title, 'Main mission') : profile.title}</StudioOption>)}
      </StudioSelect>
      <Button size="icon-sm" variant="ghost" title={t('เพิ่มชุดภารกิจ', 'Add mission set')} aria-label={t('เพิ่มชุดภารกิจ', 'Add mission set')} disabled={profiles.length >= 20} onClick={() => { setName(''); setEditing('add'); }}><Plus aria-hidden /></Button>
      <Button size="sm" variant="ghost" onClick={() => { setName(profiles.find(profile => profile.id === profileId)?.title ?? ''); setEditing('rename'); }}>{t('เปลี่ยนชื่อ', 'Rename')}</Button>
    </div>
    <Dialog open={editing !== null} onOpenChange={open => { if (!open) setEditing(null); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{editing === 'add' ? t('เพิ่มชุดภารกิจ', 'Add mission set') : t('เปลี่ยนชื่อชุดภารกิจ', 'Rename mission set')}</DialogTitle>
          <DialogDescription>{t('แต่ละชุดมีโค้ดและการตั้งค่าของตัวเอง', 'Each set has its own code and settings.')}</DialogDescription>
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
          <label className="grid gap-1 text-sm">{t('ชื่อชุดภารกิจ', 'Mission set name')}
            <input value={name} onChange={event => setName(event.target.value)} className={input} required maxLength={60} />
          </label>
          <Button type="submit">{t('บันทึก', 'Save')}</Button>
        </form>
      </DialogContent>
    </Dialog>
  </>;

  const activeProfileTitle = profiles.find(profile => profile.id === profileId)?.title ?? 'Drone Studio Project';
  return <StudioWorkspace key={deviceUser+profileId} user={deviceUser} profileId={profileId} projectTitle={activeProfileTitle} profileControls={profileControls} desktop={desktop} />;
}

function StudioWorkspace({ user, profileId, projectTitle, profileControls, desktop: desktopMode }: { user: string; profileId: string; projectTitle: string; profileControls: (t: StudioTranslate) => React.ReactNode; desktop: boolean }) {
  const [source, setSource] = useState(starter);
  const latestSource = useRef(source);
  latestSource.current = source;
  const { blueprint, update: updateBlueprint } = useBlueprint();
  const [config, setConfig] = useState<StudioConfig>(defaultConfig);
  const [simShown, setSimShown] = useState(false);
  const [fieldSettings,setFieldSettings] = useState(false);
  const [useCustomDrone, setUseCustomDrone] = useState(false);
  const workspaceHost = useRef<HTMLDivElement>(null);
  const [mobileTab, setMobileTab] = useState<'code' | 'blocks' | 'simulator'>('code');
  const [servoTune, setServoTune] = useState<ServoTuneSettings>(defaultServoTuneSettings);
  const [liveServoSession, setLiveServoSession] = useState<ServoTuningSession | null>(null);
  const [model, setModel] = useState<ModelConfig>(setupDefaults);
  const [mode, setMode] = useState<'blocks' | 'cpp' | 'servo'>('cpp');
  useEffect(() => { setMobileTab(current => current === 'simulator' ? current : mode === 'blocks' ? 'blocks' : 'code'); }, [mode]);
  const [blockDraft, setBlockDraft] = useState<Mission[]>([]);
  const [tab, setTab] = useState<'commands' | 'config'>('commands');
  const [firmwareSource, setFirmwareSource] = useState<Record<string, string> | null>(null);
  const [firmwareOriginal, setFirmwareOriginal] = useState<Record<string, string> | null>(null);
  const [studioCodeFile, setStudioCodeFile] = useState('Main.ino');
  const [deleteFile, setDeleteFile] = useState<string | null>(null);
  const [fileOrder, setFileOrder] = useState<string[]>([]);
  const [renameFrom, setRenameFrom] = useState<string | null>(null);
  const [newFileOpen, setNewFileOpen] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [newFileError, setNewFileError] = useState('');
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState('');
  const [toolOpen, setToolOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [commandCopy, setCommandCopy] = useState<{ name: string; ok: boolean } | null>(null);
  const [blockNotice, setBlockNotice] = useState('');
  const insertCppBlock = useRef<((statement: string) => void) | null>(null);
  const visualDraft = useRef<BlockDraft | null>(null);
  const [blockPending, setBlockPending] = useState(true);
  const [cppBlocks, setCppBlocks] = useState(false);
  const blockIncomplete = mode === 'blocks' && cppBlocks && blockPending;

  function openBlocks(code: string, advanced = false) {
    const result = inspectProgram(code);
    setBlockNotice('');
    setStudioCodeFile('Main.ino');
    if (mode !== 'blocks' || !cppBlocks) setBlockPending(true);
    setCppBlocks(advanced || !result.ok || visualDraft.current?.source === code);
    if (result.ok) setBlockDraft(result.missions);
    setMode('blocks');
    setMobileTab('blocks');
  }
  const [artifact, setArtifact] = useState<Artifact | null>(null);
  const [ready, setReady] = useState(false);
  const [updateState, setUpdateState] = useState<DesktopUpdateState>({ status: 'idle' });
  const [desktopSettings, setDesktopSettings] = useWorkspaceSettings(desktopMode);
  const locale = desktopSettings.interfaceLanguage;
  const t = studioTranslations[locale];
  const chrome = desktopSettings.customThemes.some(theme => theme.id === desktopSettings.theme)
    ? 'custom'
    : desktopSettings.theme === 'light' ? 'light' : 'dark';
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
  const [firmwareQuick, setFirmwareQuick] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [remoteSim, setRemoteSim] = useState(false);
  // The remote view stays as the user left it, so a plugged-in remote connects without choosing again.
  useEffect(() => { setRemoteSim(localStorage.getItem('drone-studio:remote-sim') === '1'); }, []);
  const [usbSupported, setUsbSupported] = useState(false);
  const [serialPorts, setSerialPorts] = useState<{ ports: Port[]; selected: Port | null }>({ ports: [], selected: null });
  const { ports, selected: selectedPort } = serialPorts;
  const portIndex = selectedPort ? String(ports.indexOf(selectedPort)) : '';
  const setPortIndex = (index: string) => setSerialPorts(current => ({
    ...current, selected: index === '' ? null : current.ports[Number(index)] ?? null,
  }));
  const portRequest = useRef(0);
  const [refreshingPorts, setRefreshingPorts] = useState(false);
  const [progress, setProgress] = useState(0);
  const [terminalLogs, setTerminalLogs] = useState<string[]>([]);
  const [terminalOpen, setTerminalOpen] = useState(false);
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
  const syncSource = useDeferredValue(source);
  const syncFiles = useDeferredValue(firmwareSource);
  const syncProject = useMemo(() => createStudioProject({
    name: projectName,
    workspace: { source: syncSource, blockDraft, config, model, servoTune, mode, firmwareSource: syncFiles ?? {}, fileOrder, blueprint },
  }), [projectName, syncSource, blockDraft, config, model, servoTune, mode, syncFiles, fileOrder, blueprint]);

  const applyDesktopUpdateState = useEffectEvent((state: DesktopUpdateState) => {
    const dismissed = localStorage.getItem('drone-studio:update-dismissed') === state.version;
    setUpdateState(state.status === 'available' && dismissed ? { status: 'current', version: state.version } : state);
    const key = `${state.status}:${state.version ?? ''}:${state.message ?? ''}`;
    if (key === lastUpdateToast.current || dismissed) return;
    lastUpdateToast.current = key;

    if (state.status === 'current') toast.add({ title: t('Drone Studio เป็นเวอร์ชันล่าสุดแล้ว', 'Drone Studio is up to date'), description: state.version, type: 'success' });
    else if (state.status === 'available') toast.add({ title: t('มีเวอร์ชันใหม่พร้อมอัปเดต', 'Update available'), description: state.version, type: 'info' });
    else if (state.status === 'downloaded') toast.add({ title: t('ดาวน์โหลดอัปเดตแล้ว', 'Update downloaded'), description: state.version, type: 'success' });
    else if (state.status === 'error') toast.add({ title: t('ตรวจสอบอัปเดตไม่สำเร็จ', 'Could not check for updates'), description: state.message ?? t('ลองตรวจสอบการเชื่อมต่อแล้วกดใหม่', 'Check your connection and try again.'), type: 'error', timeout: 0, priority: 'high' });
  });

  useEffect(() => {
    const bridge = window.droneStudioDesktop;
    if (!bridge) return;
    let active = true;
    const applyState = (state: DesktopUpdateState) => {
      if (active) applyDesktopUpdateState(state);
    };
    void bridge.getUpdateState().then(applyState).catch(() => {});
    const unsubscribe = bridge.onUpdateState(applyState);
    return () => { active = false; unsubscribe(); };
  }, []);

  const updateRunning = useRef(false);
  const saveBeforeRestart = useRef(() => {});
  saveBeforeRestart.current = () => {
    localStorage.setItem(storage, JSON.stringify({ source, blockDraft, projectName, config, model, mode, cppBlocks, servoTune, fileOrder }));
    localStorage.setItem(storage + ':blocks', JSON.stringify(blockDraft));
    if (firmwareSource) localStorage.setItem(storage + ':firmware-source', JSON.stringify(firmwareSource));
  };
  const canRestart = useRef(false);
  canRestart.current = !busy && !firmwareOpen && !liveServoSession;
  useEffect(() => () => { canRestart.current = false; }, []);
  const updateDesktopApp = async () => {
    if(updateRunning.current||busy||liveServoSession||operationActive.current)return;
    const bridge = window.droneStudioDesktop;
    if (!bridge) {
      window.location.assign('/api/studio/desktop-installer');
      return;
    }
    updateRunning.current = true;
    try {
      let current = updateState;
      if (current.status !== 'available' && current.status !== 'downloaded') {
        current = await bridge.checkForUpdates();
      } else {
        if (current.status === 'available') current = await bridge.downloadUpdate();
        if (current.status === 'downloaded' && canRestart.current && !operationActive.current && latestJob.current === job) {
          saveBeforeRestart.current();
          current = await bridge.installUpdate();
        }
      }
      setUpdateState(current);
    } catch (error) {
      setUpdateState({ status: 'error', message: error instanceof Error ? error.message : String(error) });
    } finally {updateRunning.current=false;}
  };

  useEffect(() => {
    try {
      const draft = JSON.parse(localStorage.getItem(storage) ?? 'null');
      if (draft) {
        if (typeof draft.source === 'string') {
          const restoredSource = [previousStarter, starter.replace(/^#include "DroneEasy\.hpp"\n\n/, '')].includes(draft.source) ? starter : draft.source;
          setSource(restoredSource);
          if (draft.mode === 'blocks') openBlocks(restoredSource, draft.cppBlocks === true);
        }
        if (Array.isArray(draft.fileOrder)) setFileOrder(draft.fileOrder.filter((name: unknown) => typeof name === 'string'));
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

    setReady(true);
  }, [storage, user]);

  const refreshPorts = useCallback(async (serial: NonNullable<ReturnType<typeof serialApi>>, granted?: Port) => {
    const request = ++portRequest.current;
    try {
      const found = await serial.getPorts();
      if (request !== portRequest.current) return;
      setSerialPorts(current => {
        const target = granted ?? current.selected;
        return { ports: found, selected: target ? found.find(port => samePort(port, target)) ?? null : null };
      });
      return found;
    } catch (error) {
      if (request !== portRequest.current) return;
      setSerialPorts({ ports: [], selected: null });
      throw error;
    }
  }, []);

  useEffect(() => {
    const serial = serialApi();
    setUsbSupported(Boolean(serial));
    if (!serial) return;
    const refresh = () => {
      void refreshPorts(serial).catch(() => {});
    };
    refresh();
    serial.addEventListener('connect', refresh);
    serial.addEventListener('disconnect', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      portRequest.current++;
      serial.removeEventListener('connect', refresh);
      serial.removeEventListener('disconnect', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [refreshPorts]);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(storage, JSON.stringify({ source, blockDraft, projectName, config, model, mode, cppBlocks, servoTune, fileOrder }));
        localStorage.setItem(`${storage}:blocks`, JSON.stringify(blockDraft));
      }
      catch { /* The current tab still holds the draft. */ }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [ready, storage, source, projectName, config, model, mode, cppBlocks, servoTune, blockDraft, firmwareSource, fileOrder]);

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
  const [avr, setAvr] = useState<{source: string; height: number; missions?: Mission[]; error?: string}>();
  const needsPreview = desktopMode && simShown && (mode !== 'blocks' || cppBlocks) && !!parsed.error && source === parseSource && !!source.trim();
  const compiled = needsPreview && avr?.source === source && avr.height === model.takeoffHeight ? avr : undefined;
  useEffect(() => {
    if (!needsPreview || busy) return;
    const controller = new AbortController();
    const snapshot = { source, height: model.takeoffHeight };
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/studio/firmware', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-studio-preview': 'avr' },
          body: JSON.stringify({previewAvr:true, sourceKind:'cpp', source, config, takeoffHeight:snapshot.height}),
          signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok || !result.missions) throw new Error(result.error || 'Simulation failed');
        if (!controller.signal.aborted) setAvr({...snapshot, missions:result.missions, error:result.warnings?.join('\n')});
      } catch (error) {
        if (!controller.signal.aborted) setAvr({...snapshot, error:(error as Error).message});
      }
    }, 750);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [needsPreview, busy, source, config, model.takeoffHeight]);
  const previewMissions = useMemo(() => {
    if (!simShown) return [];
    if (compiled) return compiled.missions ?? [];
    const missions = parsed.error ? (desktopMode ? [] : previewProgram(parseSource)) : parsed.missions;
    return missions.filter(item => item.steps.length > 0);
  }, [compiled, desktopMode, parsed, parseSource, simShown]);
  // Flight-order feedback is advisory: keep generating KEY bindings and the
  // simulator preview so a warning about setHeight timing cannot hide controls.
  const previewCode = useMemo(() => !previewMissions.length ? '' : simulatorSource(previewMissions, model.takeoffHeight, config.MIN_HEIGHT_CM), [previewMissions, model.takeoffHeight, config.MIN_HEIGHT_CM]);
  const sourceKind = mode === 'blocks' && !cppBlocks ? 'blocks' : 'cpp';
  const job = useMemo(() => JSON.stringify({ firmwareRevision: 'studio-cpp-servo-frame-v3', sourceKind: 'cpp', source, config, ...(firmwareSource ? { firmwareSource } : {}) }), [source, config, firmwareSource]);
  const latestJob = useRef(job);
  latestJob.current = job;
  const unsupportedPreview = useMemo(() => simShown ? [...new Set(previewMissions.flatMap(item => simulatorUnsupportedSteps(item, model.takeoffHeight)))] : [], [simShown, previewMissions, model.takeoffHeight]);
  const [kit,applyKit] = usePracticeKit(storage);
  const [courseId, setCourseId] = useState('');
  const [attachment,setAttachment] = useState<'default'|'bare'|'i2'|'full'>('default');
  const [practiceK1K4, setPracticeK1K4] = useState(true);
  const [practiceMechanism, setPracticeMechanism] = useState<'dual' | 'i2'>('dual');
  const [linkedGates, setLinkedGates] = useState(true);
  const [saved,setSaved]=useState<StudentMission[]>([]);
  const missionKey=storage+':missions-v1';
  useEffect(()=>{try{setSaved(JSON.parse(localStorage.getItem(missionKey)??'[]').map(readMission))}catch{setSaved([])}},[missionKey]);
  const student=[...saved,...templates].find(item=>item.slug===courseId);
  const course = student ?? practiceCourses.find(item => item.slug === courseId);
  function chooseCourse(id:string){
    setAttachment('default');
    const next=[...saved,...templates].find(item=>item.slug===id);
    if(next){applyKit(next.kit);setUseCustomDrone(false)}
    setCourseId(id);
  }
  const simScene = useMemo<SceneSpec>(() => course ? { ...course.config, mat: student ? surfaceMat(student.surface) : amberMat, visits: {} } : emptyScene, [course,student]);
  const flightRules = useMemo(()=>effectiveRules(config),[config]);
  const curves = useMemo(() => {
    try { return servoCurves(config,firmwareSource); } catch { return null; }
  }, [config,firmwareSource]);
  const flightConfig = useMemo(() => ({ ...simFlightConfig, ...(course ? buildScenarioConfig(course.config) : {}),
    ...(course?.config.duel && servoTune.singleGate && servoTune.fan?.capacity===10 ? {initialPayload:{L:5,R:5}} : {}),
    ...(student?.surface === 'duel2027' ? { rcsa2027: true, fieldSize: { width: rcsa2027.field, length: rcsa2027.field } } : {}),
    fan:servoTune.fan,
    singleGate: servoTune.singleGate ? servoPortNumber(servoTune.singleGate) ?? undefined : undefined,
    servoGates: servoTune.gates ?? defaultGates,
    servoCurves: curves ?? undefined,
    servoMoveMs: flightRules.servoDelay + (config.SERVO_MOVE_STEPS + config.SERVO_HOLD_FRAMES)*20,
    motionMultipliers: {
      fw: config.MS_PER_CM_FWD, bw: config.MS_PER_CM_BACK, ml: config.MS_PER_CM_LEFT, mr: config.MS_PER_CM_RIGHT,
      fwFast: config.MS_PER_CM_FWD_FAST, bwFast: config.MS_PER_CM_BACK_FAST, mlFast: config.MS_PER_CM_LEFT_FAST, mrFast: config.MS_PER_CM_RIGHT_FAST,
    },
    yawMsPerDegree: config.YAW_MS_PER_DEG,
    yawSettleMs: flightRules.yawExtra,
    autoLandHoldMs: flightRules.firstMs,
    finalLandHoldMs: flightRules.finalMs,
    landApproachCm: flightRules.approachCm,
    landDescendMs: config.LAND_DESCEND_MS,
    motionModel: { takeoffHeightCm: model.takeoffHeight, climbSpeedCmPerSec: model.climbSpeed, descentSpeedCmPerSec: model.descentSpeed, responseMs: model.responseMs },
  }), [config, model, course, student?.surface, flightRules, servoTune.gates, servoTune.singleGate,servoTune.fan, curves]);
  const canUseK1K4 = student?.config.duel?.stage === 8 && student.config.duel.side === 'blue' && student.surface === 'duel2027';
  const useK1K4 = canUseK1K4 && practiceK1K4;
  const simulatorConfig = useMemo(() => {
    if (useK1K4) {
      const practice = blueStage8Practice(flightConfig, practiceMechanism, true, linkedGates);
      if (attachment==='bare') return { ...practice, bareAirframe:true, initialPayload:{L:0,R:0} };
      return practice;
    }
    if (course?.config.duel || course?.config.missionRules) return flightConfig;
    if (useCustomDrone) return { ...flightConfig, blueprint };
    if (attachment==='bare') return { ...flightConfig, bareAirframe:true, singleGate:undefined, initialPayload:{L:0,R:0} };
    if (attachment==='i2' || attachment==='full') return {
      ...flightConfig, practiceI2:true, singleGate:undefined,
      servoGates:{ left:{...defaultGates.left,port:3 as const}, right:{...defaultGates.right,port:6 as const} },
      initialPayload:twinPayload(attachment==='full'),
    };
    return { ...flightConfig, singleGate:undefined, initialPayload:kitPayload(kit) };
  }, [course, useCustomDrone, useK1K4, practiceMechanism, linkedGates, flightConfig, blueprint, kit, attachment]);

  function toggleSimulator() {
    if (window.matchMedia('(max-width: 767px)').matches) {
      if (mobileTab === 'simulator') {
        setMobileTab(mode === 'blocks' ? 'blocks' : 'code');
        setSimShown(false);
      } else {
        setSimShown(true);
        setMobileTab('simulator');
      }
    } else setSimShown(shown => !shown);
  }

  function edit(next: string) {
    setSource(next.slice(0, maxSourceLength));
    setBlockNotice('');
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
    setConfig(previous=>readEditedConfig(updated,previous));
    setArtifact(null);
    localStorage.removeItem(storage+':hex');
    return true;
  }

  function applyTuning(next:StudioConfig, updated:Record<string,string>){
    if(Object.values(updated).some(text=>text.length>256000)||Object.values(updated).reduce((n,text)=>n+text.length,0)>500000) throw Error('Source exceeds 500 KB');
    localStorage.setItem(storage+':firmware-source',JSON.stringify(updated));
    localStorage.removeItem(storage+':hex');
    setArtifact(null); setFirmwareSource(updated); setConfig(next);
  }
  function changeConfig(next:StudioConfig){
    if(!firmwareSource){setConfig(next);return}
    try{applyTuning(next,tuneFiles(firmwareSource,next,readExtra(firmwareSource)))}catch(e){setNotice(String(e))}
  }
  async function showFirmware(quick = false){
    if(busy||liveServoSession||updateRunning.current)return;
    const loaded=await loadCodeSource();
    setFirmwareQuick(quick);
    setFirmwareOpen(true);
    if(!loaded['config.hpp'])setNotice(t('โหลดซอร์ส Nano ไม่สำเร็จ','Unable to load Nano source'));
  }
  async function addSequence(statement:string){
    const before=source;
    const routine=mission.name&&/^[A-Za-z_]\w*$/.test(mission.name)?mission.name:`key${mission.key}${mission.doubleTap?'Double':''}`;
    const result=await insertCppStatement(before,routine,statement);
    if(latestSource.current!==before)throw Error('Source changed');
    edit(result.source);setMode('cpp');setStudioCodeFile('Main.ino');setArtifact(null);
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
    setConfig(previous=>readEditedConfig(updated,previous));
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
        toast.add({ title: t('คัดลอกไม่สำเร็จ', 'Could not copy'), description: t('ลองเลือกข้อความแล้วใช้เมนูคัดลอกของเครื่อง', 'Select the text and use your device’s copy menu.'), type: 'error' });
        return;
      }
    }
    toast.add({ title: hasSelection ? t('คัดลอกข้อความที่เลือกแล้ว', 'Selection copied') : t('คัดลอกทั้งไฟล์แล้ว', 'File copied'), type: 'success' });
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
  const renameFromShortcut = useEffectEvent((target: EventTarget | null) => {
    const name = target instanceof HTMLElement ? target.closest('[data-studio-file-tabs] [role=tab]')?.getAttribute('data-file') : null;
    openRename(name ?? studioCodeFile);
  });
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
      if (event.key === 'F2' && mode === 'cpp' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
        if (event.target instanceof HTMLElement && event.target.matches('input,textarea,[contenteditable=true]') && !event.target.closest('.monaco-editor')) return;
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) renameFromShortcut(event.target);
        return;
      }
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

  async function applyServoTune(target=servoTune.port,value=servoTune.pulse,angle?:number) {
    const port=Number(target.replace('PORT',''));try{updateBlueprint({...blueprint,modules:blueprint.modules.map(m=>m.port===port?{...m,minPulse:servoTune.minimum,maxPulse:servoTune.maximum,pulse:value}:m)});}catch(error){setNotice(String(error));return;}
    const selectedPort=servoPortNumber(target);if(selectedPort===null)return;
    const before=source;const routine=mission.name&&/^[A-Za-z_]\w*$/.test(mission.name)?mission.name:`key${mission.key}${mission.doubleTap?'Double':''}`;
    setNotice('กำลังใส่ค่าจูนลงใน C++…');
    try{const result=await insertCppStatement(before,routine,printStep({name:angle===undefined?'servoRelease':'servoAngle',args:[selectedPort,angle??value]}));if(latestSource.current!==before)throw new Error('โค้ดเปลี่ยนระหว่างอ่าน · กดใส่ค่าจูนอีกครั้ง');edit(result.source);setStudioCodeFile('Main.ino');setMode('cpp');setNotice(`ใส่ค่าจูน ${target}, ${value} µs ใน ${result.routine} แล้ว · พร้อม compile/upload หรือ export Arduino`);}catch(error){setNotice(error instanceof Error?error.message:String(error));}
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
    if (mode === 'blocks' && cppBlocks) {
      insertCppBlock.current?.(printStep(step));
    } else if (mode === 'blocks') {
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

  async function reloadPorts() {
    const serial = serialApi();
    if (!serial || refreshingPorts) return;
    setRefreshingPorts(true);
    try {
      const found = await refreshPorts(serial);
      if (found) toast.add({ title: found.length
        ? t(`พบพอร์ต ${found.length} รายการ`, `Ports found: ${found.length}`)
        : t('ยังไม่พบพอร์ต USB ของบอร์ด', 'No board USB ports found') });
    } catch (error) {
      toast.add({ title: t('รีโหลดพอร์ตไม่สำเร็จ', 'Could not refresh ports'), description: String(error), type: 'error' });
    } finally {
      setRefreshingPorts(false);
    }
  }

  async function choosePort() {
    const serial = serialApi();
    if (!serial) return;
    try {
      const granted = await serial.requestPort();
      const found = await refreshPorts(serial, granted);
      if (!found) return;
      const port = found.find(item => samePort(item, granted));
      if (!port) {
        toast.add({ title: t('พอร์ตนี้ใช้กับบอร์ดโดรนไม่ได้', 'Unsupported board port'), type: 'error' });
        return;
      }
      toast.add({ title: t('เลือกพอร์ตแล้ว', 'Port selected'), description: portLabel(port), type: 'success' });
    } catch (error) {
      if ((error as Error).name !== 'NotFoundError') toast.add({ title: t('เปิดพอร์ตไม่สำเร็จ', 'Could not open port'), description: (error as Error).message, type: 'error' });
    }
  }

  useEffect(() => { void loadCodeSource(); }, [storage]);

  async function compileJob(compileInput: string) {
    setNotice(t("กำลังคอมไพล์สำหรับ Arduino Nano (ATmega328P)…", "Compiling for Arduino Nano (ATmega328P)…"));
    setTerminalLogs(['กำลังคอมไพล์ด้วย Arduino CLI…']);
    const record = await compileStudioJob(compileInput);
    setTerminalLogs(record.logs);
    setArtifact(record);
    try { localStorage.setItem(`${storage}:hex`, JSON.stringify(record)); }
    catch { /* The compiled artifact remains usable in this tab. */ }
    return record;
  }

  async function compileOnly() {
    if (blockIncomplete) return;
    if (operationActive.current || busy) return;
    setTerminalOpen(true);
    if (!ready || sourceLoading || configError || !source.trim()) {
      setNotice(configError || (!source.trim() ? t("เพิ่มโค้ดก่อนคอมไพล์", "Add code before compiling.") : t("รอให้ Studio โหลดโปรเจกต์ก่อนคอมไพล์", "Wait for Studio to load the project before compiling.")));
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
      toast.add({ title: t("คอมไพล์สำเร็จ", "Compilation successful"), description: 'Arduino Nano · พร้อมอัปโหลดเมื่อเลือกพอร์ต', type: 'success' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setNotice(message);
      setTerminalLogs([...(error instanceof StudioCompileError ? error.logs : []), `คอมไพล์: error: ${message}`]);
      toast.add({ title: t("คอมไพล์ไม่ผ่าน", "Compilation failed"), description: message, type: 'error', timeout: 0, priority: 'high' });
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
    if (!serial || !selectedPort) { setNotice(t("เลือกพอร์ต USB ของ Arduino Nano ก่อนอัปโหลด", "Select the Arduino Nano USB port before uploading.")); return false; }
    if (!servoTuningOnly && (!ready || sourceLoading || invalid || programEmpty)) {
      setNotice(configError || (programEmpty ? t("เพิ่มโค้ดก่อนอัปโหลด", "Add code before uploading.") : t("ตรวจโค้ดและการตั้งค่าก่อนอัปโหลด", "Check your code and settings before uploading.")));
      return false;
    }
    const uploadJob = servoTuningOnly
      ? JSON.stringify({ firmwareRevision: 'studio-live-servo-auto-flash-v4', servoTuningOnly: true, config, ...(firmwareSource ? { firmwareSource } : {}) })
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
      toast.add({ title: uploading ? t("อัปโหลดไม่สำเร็จ", "Upload failed") : t("คอมไพล์ไม่ผ่าน", "Compilation failed"), description: message, type: 'error', timeout: 0, priority: 'high' });
      return false;
    } finally { operationActive.current = false; setBusy(''); }
  }

  const invalid = Boolean(blockIncomplete || configError || (sourceKind === 'blocks' && (parsed.error || orderError)));
  const programEmpty = sourceKind === 'cpp' ? !source.trim()
    : !parsed.missions.some(item => item.steps.length || item.setupSteps?.length);
  const studioFiles = useMemo(() => orderedFiles(firmwareSource ?? {}, fileOrder), [firmwareSource, fileOrder]);
  const suggestedFiles = useMemo(() => newFileOpen ? fileSuggestions(newFileName, studioFiles, renameFrom ?? undefined) : [],
    [newFileOpen, newFileName, studioFiles, renameFrom]);
  const visibleCode = studioCodeFile === 'Main.ino' ? source : firmwareSource?.[studioCodeFile] ?? '';
  const projectFiles = useMemo<Record<string, string>>(() => ({ ...firmwareSource, 'Main.ino': source }), [firmwareSource, source]);
  const searchFiles = useMemo(() => studioFiles.map(name => ({ name, text: projectFiles[name] ?? '' })), [studioFiles, projectFiles]);
  const indexedFiles = useDeferredValue(projectFiles);
  const symbolIndex = useMemo(() => indexFiles(indexedFiles), [indexedFiles]);

  const canDeleteFile = (name: string) => name !== 'Main.ino' && !!firmwareOriginal &&
    !Object.hasOwn(firmwareOriginal, name) && !!firmwareSource && Object.hasOwn(firmwareSource, name) && !busy;

  function deleteCodeFile(name: string) {
    if (!firmwareSource || !canDeleteFile(name)) return;
    const updated = { ...firmwareSource };
    delete updated[name];
    setFileOrder(studioFiles.filter(file => file !== name));
    localStorage.removeItem(storage + ':hex');
    setFirmwareSource(updated);
    setStudioCodeFile('Main.ino');
    closeSearch();
    setArtifact(null);
    setDeleteFile(null);
    try {
      localStorage.setItem(`${storage}:firmware-source`, JSON.stringify(updated));
    } catch {
      setNotice(t('บันทึกการลบในเครื่องไม่สำเร็จ ให้บันทึกเป็นไฟล์โปรเจกต์เพื่อเก็บการแก้ไข', 'Could not save the deletion on this device. Save a project file to keep the change.'));
      return;
    }
    toast.add({ title: t('ลบไฟล์แล้ว', 'File deleted'), description: name, type: 'success' });
  }

  function openRename(file: string) {
    if (!canDeleteFile(file)) {
      if (!busy) toast.add({ title: t('ไฟล์หลักของระบบต้องใช้ชื่อเดิม', 'Built-in files must keep their original names'), description: file });
      return;
    }
    setRenameFrom(file);
    setNewFileName(file);
    setNewFileError('');
    setNewFileOpen(true);
  }

  function openNewFile() {
    setRenameFrom(null);
    setNewFileName('');
    setNewFileError('');
    setNewFileOpen(true);
  }

  function createCodeFile() {
    if (!firmwareSource) { setNewFileError('โหลดไฟล์ของโปรเจกต์ให้เสร็จก่อนเพิ่มไฟล์'); return; }
    const name = resolveCodeName(newFileName, studioFiles, renameFrom ?? undefined);
    if (!name) {
      setNewFileError(t('ใช้ชื่อที่ไม่ซ้ำ เริ่มด้วยตัวอักษรอังกฤษหรือ _ และลงท้าย .ino, .cpp, .hpp หรือ .h',
        'Choose an unused name starting with a letter or _ and ending in .ino, .cpp, .hpp or .h.'));
      return;
    }
    if (renameFrom) {
      if (!canDeleteFile(renameFrom)) return;
      if (name !== renameFrom) {
        try {
          const { 'Main.ino': main, ...board } = renameCodeFile(projectFiles, renameFrom, name);
          if (main.length > maxSourceLength) throw Error(t('โค้ดหลักยาวเกินกำหนด', 'Sketch size limit exceeded'));
          applyTuning(config, board);
          if (main !== source) edit(main);
          setFileOrder(studioFiles.map(file => file === renameFrom ? name : file));
          setStudioCodeFile(name);
          closeSearch();
        } catch (error) { setNewFileError((error as Error).message); return; }
      }
      setNewFileOpen(false);
      requestAnimationFrame(focusEditor);
      return;
    }
    const content = /\.h(?:pp)?$/.test(name) ? '#pragma once\n\n' : name.endsWith('.cpp') ? '#include "DroneEasy.hpp"\n\n' : '';
    const next = { ...firmwareSource, [name]: content };
    try { validateProjectFiles({ ...next, 'Main.ino': source }); }
    catch (error) { setNewFileError((error as Error).message); return; }
    if (!editFirmwareFile(name, content)) { setNewFileError('เพิ่มไฟล์ไม่ได้ · โปรเจกต์มีซอร์สเกินพื้นที่ที่รองรับ'); return; }
    setFileOrder([...studioFiles, name]);
    setStudioCodeFile(name);
    setMode('cpp');
    setMobileTab('code');
    setNewFileOpen(false);
    requestAnimationFrame(focusEditor);
  }
  const codeSuggestions = useMemo(() => studioMemberCommands(allEditorCommands, symbolIndex)
    .filter(command => !retiredCommands[command.name]), [symbolIndex]);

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
      toast.add({ title: t("ส่งออกโปรเจกต์แล้ว", "Project exported"), description: filename, type: 'success' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setNotice(`ดาวน์โหลดไม่สำเร็จ: ${message}`);
      toast.add({ title: t("ส่งออกโปรเจกต์ไม่สำเร็จ", "Could not export project"), description: message, type: 'error', timeout: 0, priority: 'high' });
    }
  }

  async function saveProjectFile(saveAs = false) {
    try {
      const code = firmwareSource ?? await loadCodeSource();
      if (!Object.keys(code).length) throw new Error('โหลดไฟล์ C++ ไม่สำเร็จ · เชื่อมต่อแอปหรืออินเทอร์เน็ตแล้วลองอีกครั้ง');
      const project = createStudioProject({
        name: projectName,
        workspace: { source, blockDraft, config, model, servoTune, mode, firmwareSource: code, fileOrder, blueprint },
      });
      const bridge = window.droneStudioDesktop;
      if (!saveAs && projectFileHandle.current) {
        const filename = projectFileHandle.current.name;
        const writable = await projectFileHandle.current.createWritable();
        await writable.write(await encodeStudioProject(project));
        await writable.close();
        setNotice(`บันทึกทับ ${filename} แล้ว`);
        toast.add({ title: t("บันทึกโปรเจกต์แล้ว", "Project saved"), description: filename, type: 'success' });
      } else if (!saveAs && bridge?.saveProjectBinaryCurrent) {
        const filename = await bridge.saveProjectBinaryCurrent(await encodeStudioProject(project));
        if (filename) {
          setNotice(`บันทึกทับ ${filename} แล้ว`);
          toast.add({ title: t("บันทึกทับโปรเจกต์แล้ว", "Project saved"), description: filename, type: 'success' });
        } else if (bridge.saveProjectBinary) {
          const filename = await bridge.saveProjectBinary(project.name, await encodeStudioProject(project));
          if (filename) setNotice(`บันทึก ${filename} แล้ว`);
        }
      } else if (bridge?.saveProjectBinary) {
        const filename = await bridge.saveProjectBinary(project.name, await encodeStudioProject(project));
        if (filename) { setNotice(`บันทึก ${filename} แล้ว`); toast.add({ title: t("บันทึกโปรเจกต์แล้ว", "Project saved"), description: filename, type: 'success' }); }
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
          toast.add({ title: t("สร้างไฟล์โปรเจกต์แล้ว", "Project file created"), description: `${project.name}${studioProjectExtension}`, type: 'success' });
        } else {
          await downloadStudioProject(project);
          setNotice(`ดาวน์โหลด ${project.name}${studioProjectExtension} แล้ว · เบราว์เซอร์นี้ไม่รองรับการบันทึกทับไฟล์`);
        }
      } else {
        await downloadStudioProject(project);
        setNotice(`บันทึก ${projectName}${studioProjectExtension} แล้ว · เปิดต่อได้ทั้งบนเว็บและแอป`);
        toast.add({ title: t("ดาวน์โหลดโปรเจกต์แล้ว", "Project downloaded"), description: `${projectName}${studioProjectExtension} · เบราว์เซอร์นี้ยังไม่มีสิทธิ์เขียนทับไฟล์ต้นฉบับ`, type: 'success' });
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setNotice(`บันทึกโปรเจกต์ไม่สำเร็จ: ${error instanceof Error ? error.message : String(error)}`);
      toast.add({ title: t("บันทึกโปรเจกต์ไม่สำเร็จ", "Could not save project"), description: error instanceof Error ? error.message : String(error), type: 'error', timeout: 0, priority: 'high' });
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
      setFileOrder(project.workspace.fileOrder ?? []);
      setSource(project.workspace.source);
      setBlockNotice('');
      restoredBlockDraft.current = true;
      setBlockDraft(project.workspace.blockDraft);
      setConfig(project.workspace.config);
      setModel(project.workspace.model);
      setServoTune(project.workspace.servoTune);
      if (project.workspace.mode === 'blocks') openBlocks(project.workspace.source);
      else setMode(project.workspace.mode);
      setStudioCodeFile('Main.ino');
      setArtifact(null);
      setNotice(`เปิดโปรเจกต์ “${project.name}” แล้ว · บันทึกอัตโนมัติในเครื่องนี้${boardFiles !== project.workspace.firmwareSource ? ' · ซ่อมส่วนเรียกจูนเซอร์โวในไฟล์รุ่นเก่าแล้ว' : ''}`);
      toast.add({ title: t("เปิดโปรเจกต์แล้ว", "Project opened"), description: project.name, type: 'success' });
      return true;
    } catch (error) {
      setNotice(`เปิดโปรเจกต์ไม่สำเร็จ: ${error instanceof Error ? error.message : String(error)}`);
      toast.add({ title: t("เปิดโปรเจกต์ไม่สำเร็จ", "Could not open project"), description: error instanceof Error ? error.message : String(error), type: 'error', timeout: 0, priority: 'high' });
      return false;
    }
  }

  async function openProjectFile(file: File, handle?: StudioFileHandle) {
    try {
      if (file.size > 100 * 1024 * 1024) throw new Error('ไฟล์ใหญ่เกิน 100 MB');
      const decoded = await decodeStudioProject(new Uint8Array(await file.arrayBuffer()));
      projectFileHandle.current = /\.json$/i.test(file.name) ? null : handle ?? null;
      updateBlueprint(decoded.blueprint);
      if (decoded.project) await loadProjectText(JSON.stringify(decoded.project));
      else setNotice('โหลดโดรนที่แต่งไว้แล้ว · โค้ดภารกิจปัจจุบันยังอยู่');
    } catch (error) {
      setNotice(`เปิดโปรเจกต์ไม่สำเร็จ: ${error instanceof Error ? error.message : String(error)}`);
      toast.add({ title: t("เปิดโปรเจกต์ไม่สำเร็จ", "Could not open project"), description: error instanceof Error ? error.message : String(error), type: 'error', timeout: 0, priority: 'high' });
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
          const [handle] = await picker({ multiple: false, types: [{ description: 'Drone Studio Project', accept: { 'application/octet-stream': studioProjectExtensions, 'application/json': ['.json'] } }] });
          if (!handle) return;
          const file = await handle.getFile();
          await openProjectFile(file, handle);
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') return;
          toast.add({ title: t("เลือกไฟล์โปรเจกต์ไม่ได้", "Could not select project"), description: error instanceof Error ? error.message : String(error), type: 'error', timeout: 0, priority: 'high' });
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

  const terminalText = [...terminalLogs, compiled?.error, sourceKind === 'cpp' && simShown && orderError,
    unsupportedPreview.length ? t('ยังจำลองไม่ได้', 'Unsupported in simulation') + ' ' + unsupportedPreview.join(', ') : ''].filter(Boolean).join('\n').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '');
  const resizeTerminal = (height: number) => setTerminalHeight(Math.min(300, Math.max(42, Math.round(height))));
  const canCompile = !blockIncomplete && ready && !sourceLoading && !busy && !configError && !!source.trim();
  const canUpload = ready && !sourceLoading && usbSupported && !!selectedPort && !invalid && !programEmpty && !busy && !liveServoSession;
  const renderCodeWorkspace = () => <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
    <div className="flex min-h-9 shrink-0 items-center border-b border-line bg-surface pr-2">
      <CodeFileTabs files={studioFiles} active={studioCodeFile} select={setStudioCodeFile}
        reorder={setFileOrder} rename={openRename} editable={canDeleteFile} />
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button type="button" size="icon-sm" variant="ghost" className="ml-1 max-md:size-9" />}
          aria-label={t('เลือกไฟล์โค้ด', 'Switch code file')} title={t('เลือกไฟล์โค้ด', 'Switch code file')}>
          <List aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent data-studio-chrome={chrome} align="end" className="max-h-[min(50dvh,24rem)] min-w-48 overflow-y-auto">
          <DropdownMenuRadioGroup value={studioCodeFile} onValueChange={setStudioCodeFile}>
            {studioFiles.map(file => <DropdownMenuRadioItem key={file} value={file}>
              <CodeFileIcon name={file} /><span className="truncate">{file}</span>
            </DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button type="button" size="icon-lg" variant="ghost" className="mx-1 text-muted-foreground hover:bg-accent max-md:size-11"
        aria-label={t('เพิ่มไฟล์โค้ด', 'Add code file')} title={t('เพิ่มไฟล์โค้ด', 'Add code file')}
        disabled={!firmwareSource || sourceLoading || !!busy} onClick={openNewFile}><Plus aria-hidden /></Button>
      <Button type="button" size="sm" variant="outline" className="ml-auto" title={`${t('ค้นหาในไฟล์', 'Find in file')} (${desktopSettings.shortcuts.find})`} onClick={() => openSearch('file')}>{t('ค้นหา', 'Find')}</Button>
    </div>
    {sourceLoading && <p role="status" className="shrink-0 px-2 py-1 text-xs text-muted-foreground">{t('กำลังโหลดไฟล์ C++…', 'Loading C++ files…')}</p>}
    {sourceError && <p role="status" className="shrink-0 px-2 py-1 text-xs text-destructive">{t('โหลดไฟล์ C++ ไม่สำเร็จ', 'Could not load C++ files')} · {sourceError}</p>}
    <div className="flex shrink-0 gap-2 overflow-x-auto border-b border-line bg-canvas p-2 md:hidden" aria-label={t('เครื่องมือแก้โค้ดบนมือถือ', 'Mobile code tools')}>
      <Button type="button" size="lg" variant="outline" className="min-h-12 shrink-0 touch-manipulation" onClick={selectAllCode}>{t('เลือกทั้งหมด', 'Select all')}</Button>
      <Button type="button" size="lg" variant="outline" className="min-h-12 shrink-0 touch-manipulation" onClick={() => void copyCode()}><Copy aria-hidden /> {t('คัดลอก', 'Copy')}</Button>
      <span className="self-center text-xs text-muted-foreground">{t('แตะค้างแล้วลากเพื่อเลือกโค้ด', 'Touch and hold, then drag to select code.')}</span>
    </div>
    {studioCodeFile !== 'Main.ino' && firmwareSource && <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-1.5">
      <p className="text-xs text-muted-foreground">{t("แก้ไขและบันทึกอัตโนมัติ · คอมไพล์/อัปโหลดจะใช้ไฟล์นี้", "Changes are saved locally and included when you compile or upload.")}</p>
      {canDeleteFile(studioCodeFile) && <Button type="button" size="sm" variant="outline" onClick={() => openRename(studioCodeFile)}><Pencil aria-hidden/>{t('เปลี่ยนชื่อ', 'Rename')} <kbd>F2</kbd></Button>}
      {canDeleteFile(studioCodeFile) && <Button type="button" size="sm" variant="outline" onClick={() => setDeleteFile(studioCodeFile)}><Trash2 aria-hidden />{t('ลบไฟล์', 'Delete file')}</Button>}
      {firmwareOriginal?.[studioCodeFile] !== undefined && <Button type="button" size="sm" variant="outline" onClick={resetFirmwareFile} disabled={firmwareSource[studioCodeFile] === firmwareOriginal[studioCodeFile]}><RotateCcw aria-hidden />{t("คืนไฟล์นี้", "Restore file")}</Button>}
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
    </div>
  </div>;

  return (
    <StudioLocaleContext.Provider value={locale}><main data-studio-shell data-studio-chrome={chrome} lang={locale} data-mobile-tab={mobileTab} className="fixed inset-0 z-40 flex h-dvh w-screen flex-col overflow-hidden bg-canvas">
      <input ref={projectFileInput} className="sr-only" type="file" accept={`${studioProjectExtensions.join(',')},${studioProjectMime},application/json,.json`} aria-label={t("เปิดไฟล์โปรเจกต์ Drone Studio", "Open a Drone Studio project")} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void openProjectFile(file);
      }} />
      <Toaster />
      <header className="flex min-h-10 shrink-0 items-center gap-1 border-b border-line bg-surface px-2 sm:px-3">
        <div className="flex min-w-0 items-center gap-1">
          <div className="mr-1 flex shrink-0 items-center gap-1.5 pr-1 sm:mr-2"><img src="/icon.png" alt="" className="size-5" /><span className="hidden text-sm font-semibold sm:inline">Drone Studio</span></div>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button size="sm" variant="ghost" />}>{t('ไฟล์', 'File')}</DropdownMenuTrigger>
            <DropdownMenuContent data-studio-chrome={chrome} align="start" className="min-w-56">
              <DropdownMenuItem disabled={!firmwareSource || !!busy} onClick={openNewFile}><FilePlus2 aria-hidden /> {t('เพิ่มไฟล์โค้ด…', 'New code file…')}</DropdownMenuItem>
              <DropdownMenuItem disabled={!canDeleteFile(studioCodeFile)} onClick={() => openRename(studioCodeFile)}><Pencil aria-hidden /> {t('เปลี่ยนชื่อไฟล์…', 'Rename file…')}<kbd className="ml-auto">F2</kbd></DropdownMenuItem>
              <DropdownMenuItem disabled={!canDeleteFile(studioCodeFile)} onClick={() => setDeleteFile(studioCodeFile)}><Trash2 aria-hidden /> {t('ลบไฟล์ที่เปิดอยู่…', 'Delete current file…')}</DropdownMenuItem>
              <DropdownMenuItem disabled={!!busy || !!liveServoSession} onClick={chooseProjectFile}><FolderOpen aria-hidden /> {t('เปิดโปรเจกต์…', 'Open project…')}</DropdownMenuItem>
              <DropdownMenuItem title={desktopSettings.shortcuts.save} onClick={() => void saveProjectFile()}><Save aria-hidden /> {t('บันทึกโปรเจกต์', 'Save project')}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => void saveProjectFile(true)}><FilePlus2 aria-hidden /> {t('บันทึกเป็น…', 'Save as…')}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setSyncOpen(true)}><Cloud aria-hidden /> {t('ซิงก์และประวัติโปรเจกต์…', 'Sync and project history…')}</DropdownMenuItem>
              {!desktopMode&&<DropdownMenuItem disabled={!!busy || !!liveServoSession} onClick={() => void signOutHere()}><LogOut aria-hidden /> {t('ออกจากระบบในเครื่องนี้', 'Sign out on this device')}</DropdownMenuItem>}
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>{t('ส่งออกโปรเจกต์', 'Export project')}</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => void download('ino')}><FileCode2 aria-hidden /> Arduino (.ino)</DropdownMenuItem>
                <DropdownMenuItem onClick={() => void download('zip')}><Package aria-hidden /> ZIP</DropdownMenuItem>
                <DropdownMenuItem onClick={() => void download('tar.gz')}><Archive aria-hidden /> TAR gzip</DropdownMenuItem>
                <DropdownMenuItem onClick={() => void download('tar.xz')}><FileArchive aria-hidden /> TAR xz</DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button size="sm" variant="ghost" />}>{t('แก้ไข', 'Edit')}</DropdownMenuTrigger>
            <DropdownMenuContent data-studio-chrome={chrome} align="start" className="min-w-48">
              <DropdownMenuItem disabled={mode !== 'cpp'} title="Ctrl+Z" onClick={() => desktopEditorHandle()?.undo()}><Undo2 aria-hidden /> {t('เลิกทำ', 'Undo')}</DropdownMenuItem>
              <DropdownMenuItem disabled={mode !== 'cpp'} title="Ctrl+Y" onClick={() => desktopEditorHandle()?.redo()}><Redo2 aria-hidden /> {t('ทำซ้ำ', 'Redo')}</DropdownMenuItem>
              <DropdownMenuItem title={desktopSettings.shortcuts.find} onClick={() => { setMode('cpp'); openSearch('file'); }}><Search aria-hidden /> {t('ค้นหาในไฟล์', 'Find in file')}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button size="sm" variant="ghost" />}>{t('มุมมอง', 'View')}</DropdownMenuTrigger>
            <DropdownMenuContent data-studio-chrome={chrome} align="start" className="min-w-56">
              <DropdownMenuItem onClick={toggleSimulator}><Gamepad2 aria-hidden /> {simShown ? t('ปิดสนามจำลอง', 'Hide simulator') : t('เปิดสนามจำลอง', 'Show simulator')}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setTerminalOpen(open => !open)}><Terminal aria-hidden /> {terminalOpen ? t('ปิดผลลัพธ์', 'Hide output') : t('เปิดผลลัพธ์', 'Show output')}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => { setSettingsSection('editor'); setSettingsOpen(true); }}><Palette aria-hidden /> {t('ธีมตัวแก้โค้ด…', 'Editor theme…')}</DropdownMenuItem>
              <DropdownMenuSeparator />
              {!desktopMode && <DropdownMenuItem onClick={() => window.location.assign('/')}><Home aria-hidden /> {t('หน้าแรก', 'Home')}</DropdownMenuItem>}
              <DropdownMenuItem onClick={() => window.location.assign('/simulator')}><Gamepad2 aria-hidden /> {t('ไปหน้าสนามจำลอง', 'Open simulator page')}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => window.location.assign('/docs')}><BookOpen aria-hidden /> {t('คู่มือ', 'Documentation')}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button size="sm" variant="ghost" />}>{t('เครื่องมือ', 'Tools')}</DropdownMenuTrigger>
            <DropdownMenuContent data-studio-chrome={chrome} align="start" className="min-w-56">
              <DropdownMenuItem onClick={() => { setCommandCopy(null); setTab('commands'); setToolOpen(true); }}><Search aria-hidden /> {t('คลังคำสั่ง…', 'Command reference…')}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => { setTab('config'); setToolOpen(true); }}><SlidersHorizontal aria-hidden /> {t('ตั้งค่าการบิน…', 'Flight configuration…')}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => {
                if (source.trim() && source !== starter && !window.confirm(t('แทนที่โค้ดหลักด้วยตัวอย่างหรือไม่?', 'Replace the main sketch with the example?'))) return;
                setStudioCodeFile('Main.ino'); setMode('cpp'); setMobileTab('code'); edit(starter);
              }}><BookOpen aria-hidden /> {t('เปิดโค้ดตัวอย่าง', 'Load example sketch')}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => { setUseCustomDrone(value => !value); setSimShown(true); setMobileTab('simulator'); }}><Gamepad2 aria-hidden />
                {useCustomDrone ? t('จำลองด้วยโดรนมาตรฐาน', 'Simulate the standard drone') : t('จำลองด้วยโดรนที่แต่ง', 'Simulate my custom drone')}</DropdownMenuItem>
              <DropdownMenuItem disabled={!!busy || !!liveServoSession} onClick={() => void showFirmware(true)}><Cable aria-hidden /> {t('รีโมตและเฟิร์มแวร์…', 'Remote and firmware…')}</DropdownMenuItem>
              <DropdownMenuItem disabled={!!busy || !!liveServoSession || sourceLoading} onClick={() => void showFirmware()}><CircuitBoard aria-hidden /> Firmware Studio…</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => { setSettingsSection('appearance'); setSettingsOpen(true); }}><Settings2 aria-hidden /> {t('การตั้งค่า…', 'Settings…')}</DropdownMenuItem>
              {desktopMode
                ? <DropdownMenuItem disabled={['checking', 'downloading', 'installing'].includes(updateState.status)} onClick={() => void updateDesktopApp()}><RefreshCw aria-hidden /> {t('ตรวจสอบอัปเดต', 'Check for updates')}</DropdownMenuItem>
                : <DropdownMenuItem onClick={() => window.location.assign('https://github.com/siraxuth/Drone-Lukhamhan/releases/latest')}><Download aria-hidden /> {t('ดาวน์โหลดแอป', 'Download the app')}</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="sm" aria-label={t('บันทึกโปรเจกต์','Save project')} disabled={!!busy || !!liveServoSession} onClick={()=>void saveProjectFile()}><Save/><span className="hidden sm:inline">{t('บันทึก','Save')}</span></Button>
          <Button variant="ghost" size="sm" aria-label={t('การตั้งค่า','Settings')} onClick={()=>{setSettingsSection('appearance');setSettingsOpen(true)}}><Settings2/></Button>
        </div>
      </header>
      <div aria-label={t('นำโค้ดลงบอร์ด', 'Board actions')} className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-surface px-2 py-1.5 sm:px-3">
        <Button type="button" variant="outline" size="sm" className="min-h-9" disabled={!canCompile}
          title={`${t('ตรวจว่าโค้ดคอมไพล์ผ่าน โดยยังไม่เขียนลงบอร์ด', 'Compile the code without writing it to the board')} (${desktopSettings.shortcuts.compile})`}
          onClick={() => void compileOnly()}>
          <Check aria-hidden /> {busy === 'compile' ? t('กำลังตรวจโค้ด…', 'Compiling…') : t('ตรวจโค้ด', 'Verify')}
        </Button>
        <div role="group" aria-label={t('พอร์ตและอัปโหลด', 'Port and upload')} className="flex min-w-0 items-center gap-1.5">
          <DropdownMenu>
            <DropdownMenuTrigger aria-label={t('พอร์ต Arduino Nano', 'Arduino Nano port')}
              title={selectedPort ? portLabel(selectedPort) : t('เลือกพอร์ต Arduino Nano', 'Select an Arduino Nano port')}
              render={<Button type="button" size="sm" variant="outline" className="min-h-9 max-w-36 sm:max-w-60" />}
              disabled={!!busy || !!liveServoSession}>
              <Cable data-icon="inline-start" aria-hidden />
              <span className="truncate">{selectedPort ? selectedPort.getPath?.() ?? portLabel(selectedPort) : t('เลือกพอร์ต', 'Select port')}</span>
              <ChevronDown data-icon="inline-end" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent data-studio-chrome={chrome} align="start" className="w-max max-w-[min(24rem,90vw)] min-w-52">
              <DropdownMenuGroup>
                <DropdownMenuLabel>{t('พอร์ต Arduino Nano', 'Arduino Nano ports')}</DropdownMenuLabel>
                {!ports.length && <DropdownMenuItem disabled>{usbSupported
                  ? t('ยังไม่พบพอร์ต', 'No ports found')
                  : t('ระบบนี้ไม่รองรับ USB Serial', 'USB serial unavailable')}</DropdownMenuItem>}
              </DropdownMenuGroup>
              {ports.length > 0 && <DropdownMenuRadioGroup value={portIndex} onValueChange={setPortIndex}>
                {ports.map((port, index) => <DropdownMenuRadioItem key={port.getPath?.() ?? index} value={String(index)}>
                  <span className="truncate">{portLabel(port)}</span>
                </DropdownMenuRadioItem>)}
              </DropdownMenuRadioGroup>}
              {usbSupported && !desktopMode && <>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuItem onClick={() => void choosePort()}>
                    <Cable aria-hidden />{t('อนุญาตพอร์ต USB…', 'Grant access to a USB port…')}
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </>}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button type="button" size="icon-lg" variant="outline"
            aria-label={t('รีโหลดพอร์ต', 'Refresh ports')} title={t('รีโหลดรายการพอร์ต USB', 'Refresh USB port list')}
            onClick={() => void reloadPorts()} disabled={!usbSupported || !!busy || !!liveServoSession || refreshingPorts}>
            <RefreshCw aria-hidden className={refreshingPorts ? 'animate-spin' : undefined} />
          </Button>
          <span title={canUpload ? undefined : t('เลือกพอร์ตและตรวจโค้ดให้พร้อมก่อนอัปโหลด', 'Select a port and make sure the sketch is ready')}>
            <Button type="button" size="sm" className="min-h-9" disabled={!canUpload} onClick={() => void upload()}
              title={`${t('คอมไพล์แล้วเขียนโค้ดลงบอร์ดที่เลือก', 'Compile and write the code to the selected board')} (${desktopSettings.shortcuts.upload})`}>
              <Upload data-icon="inline-start" aria-hidden />
              {busy === 'flash' ? t(`อัปโหลด ${progress}%`, `Uploading ${progress}%`) : t('อัปโหลด', 'Upload')}
            </Button>
          </span>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <Button type="button" size="sm" variant={simShown ? "default" : "ghost"} className="hidden md:inline-flex" aria-pressed={simShown} title={t('เปิดหรือปิดสนามจำลอง', 'Toggle the simulator')} onClick={toggleSimulator}><Gamepad2 aria-hidden /> {t('จำลอง', 'Simulator')}</Button>
          <Button type="button" size="sm" variant="ghost" className="aria-pressed:bg-surface aria-pressed:shadow-sm" aria-pressed={terminalOpen}
            title={t('ดูข้อความตรวจโค้ดและอัปโหลด', 'Show compile and upload output')} onClick={() => setTerminalOpen(open => !open)}>
            <Terminal aria-hidden /> {t('ผลลัพธ์', 'Output')}
          </Button>
        </div>
      </div>
      {desktopMode && ['available', 'downloading', 'downloaded', 'installing'].includes(updateState.status) && <div role="status" className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-emerald-400/25 bg-emerald-500/10 px-4 py-2 text-sm">
        <span className="inline-flex items-center gap-2"><RefreshCw className={`size-4 ${updateState.status === 'downloading' ? 'animate-spin' : ''}`} aria-hidden />{updateState.status === 'available' ? t(`มี Drone Studio เวอร์ชัน ${updateState.version ?? 'ใหม่'} พร้อมอัปเดต`, `Drone Studio ${updateState.version ?? 'update'} is available`) : updateState.status === 'downloading' ? t(`กำลังดาวน์โหลดอัปเดต ${updateState.percentage ?? 0}%`, `Downloading update ${updateState.percentage ?? 0}%`) : updateState.status === 'downloaded' ? t("ดาวน์โหลดอัปเดตแล้ว พร้อมติดตั้ง", "Update downloaded and ready to install") : t("กำลังติดตั้งอัปเดต…", "Installing update…")}</span>
        <div className="flex items-center gap-2">{['available', 'downloaded'].includes(updateState.status) && <Button size="sm" disabled={!!busy||!!liveServoSession} onClick={() => void updateDesktopApp()}>{updateState.status === 'available' ? t("อัปเดตตอนนี้", "Update now") : t("ติดตั้งและเปิดใหม่", "Install and restart")}</Button>}{updateState.status === 'available' && <Button size="icon-sm" variant="ghost" aria-label={t("ซ่อนการแจ้งเตือนอัปเดต", "Dismiss update notification")} onClick={() => { localStorage.setItem('drone-studio:update-dismissed', updateState.version ?? ''); setUpdateState({ status: 'current', version: updateState.version }); }}><X aria-hidden /></Button>}</div>
      </div>}
      {desktopMode && updateState.status === 'error' && <div role="status" className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-500/25 bg-amber-500/10 px-4 py-2 text-sm"><span>{t('ตรวจอัปเดตไม่ได้', 'Could not check for updates')} · {updateState.message ?? t('ลองใหม่เมื่อต่ออินเทอร์เน็ต', 'Try again when connected.')}</span><Button size="sm" variant="outline" onClick={() => void updateDesktopApp()}>{t("ลองอีกครั้ง", "Try again")}</Button></div>}
      <DesktopSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} settings={desktopSettings} onChange={setDesktopSettings} chrome={chrome}
        onEditorThemePreview={setEditorThemeDraft} desktopMode={desktopMode} initialTab={settingsSection} />
      <Dialog open={deleteFile !== null} onOpenChange={open => { if (!open) setDeleteFile(null); }}>
        <DialogContent data-studio-chrome={chrome} className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('ลบไฟล์ออกจากโปรเจกต์?', 'Delete this file from the project?')}</DialogTitle>
            <DialogDescription>{t(`ไฟล์ ${deleteFile ?? ''} จะถูกลบจากโปรเจกต์นี้`, `${deleteFile ?? ''} will be removed from this project.`)}</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDeleteFile(null)}>{t('ยกเลิก', 'Cancel')}</Button>
            <Button type="button" variant="destructive" disabled={!deleteFile || !canDeleteFile(deleteFile)} onClick={() => { if (deleteFile) deleteCodeFile(deleteFile); }}>{t('ลบไฟล์', 'Delete file')}</Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={newFileOpen} onOpenChange={setNewFileOpen}>
        <DialogContent data-studio-chrome={chrome}>
          <DialogHeader><DialogTitle>{renameFrom ? t('เปลี่ยนชื่อไฟล์', 'Rename file') : t("เพิ่มไฟล์โค้ด", "New code file")}</DialogTitle><DialogDescription>{renameFrom ? t('ปรับ #include ที่อ้างถึงไฟล์นี้ในโปรเจกต์ให้ด้วย', 'Matching #include directives in this project will be updated.') : t("ไฟล์จะอยู่ในโปรเจกต์นี้และไปด้วยตอนคอมไพล์และส่งออก", "This file will be compiled and exported with your project.")}</DialogDescription></DialogHeader>
          <form className="grid gap-3" onSubmit={event => { event.preventDefault(); createCodeFile(); }}>
            <label className="grid gap-1 text-sm">{t("ชื่อไฟล์", "File name")}<input className={input} value={newFileName} maxLength={60} placeholder="ServoControl.ino"
                onFocus={event => { if (renameFrom) event.currentTarget.setSelectionRange(0, renameFrom.lastIndexOf('.')); }}
                onChange={event => { setNewFileName(event.target.value); setNewFileError(''); }} autoFocus required />
            </label>
            {!!suggestedFiles.length && <div role="group" aria-label={t('ชื่อไฟล์แนะนำ', 'Suggested names')} className="flex flex-wrap gap-1.5">
              {suggestedFiles.map(name => <Button type="button" key={name} variant="outline" size="sm" className="max-w-full"
                onClick={() => { setNewFileName(name); setNewFileError(''); }}>
                <CodeFileIcon name={name}/><span className="truncate">{name}</span>
              </Button>)}
            </div>}
            <p className="text-xs text-muted-foreground">{t("ใช้ .ino สำหรับโค้ดที่เรียกจากสเก็ตช์ได้เลย หรือเพิ่ม .cpp คู่กับ .hpp แล้ว include เฮดเดอร์ที่ประกาศฟังก์ชัน", "Use .ino for sketch code, or add a .cpp file and include its .hpp header from the sketch.")}</p>
            {newFileError && <p role="alert" className="text-sm text-destructive">{newFileError}</p>}
            <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setNewFileOpen(false)}>{t("ยกเลิก", "Cancel")}</Button><Button type="submit">{renameFrom ? t('เปลี่ยนชื่อ', 'Rename') : t("สร้างไฟล์", "Create file")}</Button></div>
          </form>
        </DialogContent>
      </Dialog>

      <div ref={workspaceHost} data-studio-workspace data-split={simShown} className="grid min-h-0 flex-1 grid-cols-1 grid-rows-1 overflow-hidden">
        <Dialog open={toolOpen} onOpenChange={setToolOpen}>
        <DialogContent data-studio-chrome={chrome} className="flex h-[min(94dvh,60rem)] w-[min(96vw,76rem)] max-w-none flex-col overflow-hidden p-0 sm:max-w-[76rem]">
        <DialogHeader className="shrink-0 border-b border-line px-5 py-3 pr-14"><DialogTitle className="text-lg">{tab === 'commands' ? t("คลังคำสั่ง", "Command reference") : t("ตั้งค่า Studio", "Studio configuration")}</DialogTitle>
          <DialogDescription>{tab === 'commands' ? t("คัดลอกตัวอย่าง C++ หรือแทรกลงในโค้ดที่กำลังแก้ไข", "Copy a C++ example or insert it in the active sketch.") : t("ปรับตัวคูณการบิน การเชื่อมต่อเซนเซอร์ และค่าประมาณในสนามจำลอง", "Adjust flight multipliers, sensor connections, and simulation estimates.")}</DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="grid shrink-0 grid-cols-2 gap-2 border-b border-line bg-surface-2 p-3" aria-label={t("เครื่องมือ Studio", "Studio tools")}>
            <Button className="min-h-12 text-base" variant={tab === 'commands' ? 'default' : 'ghost'} aria-pressed={tab === 'commands'} onClick={() => setTab('commands')}>{t("คำสั่ง", "Commands")}</Button>
            <Button className="min-h-12 text-base" variant={tab === 'config' ? 'default' : 'ghost'} aria-pressed={tab === 'config'} onClick={() => setTab('config')}>{t("Config", "Configuration")}</Button>
          </div>
          {tab === 'commands' ? (
            <div className="grid min-h-0 flex-1 content-start gap-4 overflow-auto p-5">
              <label className="relative block"><Search aria-hidden className="absolute left-3 top-3 size-4 text-muted-foreground" />
                <input value={query} onChange={event => setQuery(event.target.value)} aria-label={t("ค้นหาคำสั่ง", "Find a command")} placeholder={t("ค้นหาคำสั่ง", "Find a command")} className={`${input} w-full pl-9`} />
              </label>
              {commandGroups.map(group => {
                const entries = group.commands.filter(entry => !retiredCommands[entry.name] && `${entry.name} ${entry.label} ${commandEnglish(entry.name)} ${entry.description}`.toLowerCase().includes(query.trim().toLowerCase()));
                if (!entries.length) return null;
                return <section key={group.label} className="grid gap-1.5">
                  <h2 className="px-1 text-sm font-bold text-muted-foreground">{locale === 'en' ? commandGroupEnglish[group.label] ?? group.label : group.label}</h2>
                  {entries.map(entry => {
                    const step = commandStep(entry.name);
                    if (!step) return null;
                    const snippet = printStep(step);
                    const copied = commandCopy?.name === entry.name && commandCopy.ok;
                    return <article key={entry.name} className="grid gap-2 squircle-xl border border-line bg-canvas px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-base font-semibold">{locale === 'en' ? commandEnglish(entry.name) : entry.label}</h3>
                        <div className="flex flex-wrap gap-1.5">
                          <Button size="sm" variant="outline" aria-label={t(`คัดลอก ${entry.name}`, `Copy ${entry.name}`)} onClick={() => void copyCommand(entry.name, snippet)}>
                            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}{copied ? t("คัดลอกแล้ว", "Copied") : t("คัดลอก", "Copy")}
                          </Button>
                          {mode !== 'servo' && <Button size="sm" variant="ghost" aria-label={t(`แทรก ${entry.name}`, `Insert ${entry.name}`)} onClick={() => insert(step)}><Plus aria-hidden />{t("แทรก", "Insert")}</Button>}
                        </div>
                      </div>
                      <code className="break-all text-sm">{snippet}</code>
                      <p lang="th" className="text-sm leading-relaxed text-muted-foreground">{entry.description}</p>
                      {commandCopy?.name === entry.name && !commandCopy.ok && <p role="status" className="text-xs text-muted-foreground">{t("คัดลอกอัตโนมัติไม่ได้ ลากเลือกโค้ดด้านบนแล้วกด Ctrl+C หรือ ⌘C", "Automatic copy failed. Select the example and use your device’s copy command.")}</p>}
                    </article>;
                  })}
                </section>;
              })}
              {query && ![...commands.values()].some(entry => `${entry.name} ${entry.label} ${commandEnglish(entry.name)} ${entry.description}`.toLowerCase().includes(query.trim().toLowerCase())) &&
                <p className="text-sm text-muted-foreground">{t("ไม่พบคำสั่งที่ตรงกับคำค้น", "No commands match your search.")}</p>}
            </div>
          ) : tab === 'config' ? (
            <div className="grid min-h-0 flex-1 gap-5 overflow-auto p-5">
              <Button variant="outline" className="justify-start" disabled={!!busy||!!liveServoSession} onClick={()=>void showFirmware()}><CircuitBoard/>Firmware Studio</Button>
              <div><h2 className="text-lg font-bold">{t("ตัวคูณจากโค้ดบนบอร์ด", "Board configuration")}</h2><p className="mt-1 text-sm text-muted-foreground">{t("ค่าตั้งต้นอ่านจาก config.hpp ในโค้ดโค้ดบนบอร์ด; คำอธิบายบอกความหมายและวิธีหาค่าจากการวัดโดรนจริง", "Default values come from config.hpp. See below for how to measure them on a real drone.")}</p></div>
              <RuleSettings config={config} language={locale} change={(key,value)=>changeConfig({...config,[key]:value})}/>
              {Object.entries(motionConfig).filter(([key])=>!['AUTO_LAND_HOLD_MS','LAND_APPROACH_CM','LAND_DESCEND_MS'].includes(key)).map(([name, value]) => <label key={name} className="grid gap-1.5 rounded-xl border border-line p-4">
                <span className="break-all font-mono text-sm font-semibold">{name}</span>
                <input className={input} type="number" step={name.startsWith('MS_PER_CM') ? 0.01 : 1} value={config[name as keyof StudioConfig]}
                  onChange={event => {
                    const value = event.target.valueAsNumber;
                    if (Number.isFinite(value)) changeConfig({ ...config, [name]: value });
                  }} />
                <span className="text-sm leading-relaxed text-muted-foreground">{motionHelp[name as keyof typeof motionConfig]}</span>
                <span className="text-xs text-muted-foreground">ค่าเริ่มต้น {value.toFixed(name.startsWith('MS_PER_CM') ? 2 : 0)} {configUnit(name)} · ที่มา: config.hpp</span>
              </label>)}
              <div><h2 className="text-lg font-bold">{t("แบบจำลองสนาม", "Field model")}</h2><p className="mt-1 text-sm text-muted-foreground">{t("ค่าชุดนี้มีผลกับการจำลองเท่านั้น ไม่ได้เขียนทับค่าคาลิเบรตของ Flight Controller", "These settings apply to the simulator.")}</p></div>
              {(Object.keys(modelFields) as (keyof ModelConfig)[]).map(name => <label key={name} className="grid gap-1.5 rounded-xl border border-line p-4 text-sm">
                <span className="text-sm font-semibold">{modelFields[name].label}</span>
                <input className={input} type="number" min={1} max={2500} value={model[name]} onChange={event => {
                  const value = event.target.valueAsNumber;
                  if (value >= 1 && value <= 2500) setModel({ ...model, [name]: value });
                }} />
                <span className="text-sm leading-relaxed text-muted-foreground">{modelFields[name].help}</span>
              </label>)}
              <Button className="min-h-12 text-base" variant="outline" onClick={() => { changeConfig(defaultConfig); setModel(setupDefaults); }}><RotateCcw aria-hidden />{t("คืนค่าเดิม", "Restore defaults")}</Button>
            </div>
          ) : null}
        </div>
        </DialogContent>
        </Dialog>

        <section id="studio-editor-pane" data-studio-editor aria-label={t("พื้นที่เขียนโปรแกรม", "Programming workspace")} className="flex min-h-0 min-w-0 flex-col overflow-hidden">
          <div data-studio-editor-toolbar className="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line bg-surface px-2 py-1">
            <div role="group" className="flex min-w-0 items-center gap-1" aria-label={t('พื้นที่แก้ไข', 'Editor mode')}>
              <Button variant={mode === 'cpp' ? 'secondary' : 'ghost'} size="sm" aria-pressed={mode === 'cpp'} onClick={() => setMode('cpp')}>
                <Braces aria-hidden />{t('โค้ด', 'Code')}
              </Button>
              <Button variant={mode === 'blocks' ? 'secondary' : 'ghost'} size="sm" aria-pressed={mode === 'blocks'} onClick={() => openBlocks(source, mode === 'blocks' && cppBlocks)}>
                <Layers3 aria-hidden />{t('บล็อก', 'Blocks')}
              </Button>
              <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-line" />
              <Button variant={mode === 'servo' ? 'secondary' : 'ghost'} size="sm" aria-pressed={mode === 'servo'} onClick={() => setMode('servo')}>
                <SlidersHorizontal aria-hidden />{t('จูนเซอร์โว', 'Servo tuning')}
              </Button>
            </div>
            <fieldset disabled={!!busy} className="min-w-0">{profileControls(t)}</fieldset>
          </div>
          {mode === 'servo' ? <div className="min-h-0 flex-1 overflow-hidden"><ServoTuner fieldGates={useK1K4 && practiceMechanism !== 'i2' ? simulatorConfig.servoGates : undefined} curves={curves} onDownloadExample={example => download('ino', example, `${projectName}_Servo_${servoTune.port}`)} settings={servoTune} onChange={setServoTune} onApply={applyServoTune} device={selectedPort} config={config} onUploadFirmware={() => upload(programEmpty)} onSessionChange={setLiveServoSession} /></div> : mode === 'cpp' ? (
            renderCodeWorkspace()
          ) : cppBlocks ? (
            <div className="min-h-0 flex-1 overflow-hidden">
              <CppBlockWorkspace draft={visualDraft} onPending={setBlockPending} insertRef={insertCppBlock} source={source} onChange={edit} language={locale}
                onLanguageChange={interfaceLanguage => setDesktopSettings(settings => ({ ...settings, interfaceLanguage }))}
                onError={message => {
                  setBlockNotice(message);
                  setMode('cpp');
                  setMobileTab('code');
                }} />
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-hidden"><StudioBlockEditor onOpenCpp={() => openBlocks(source, true)} config={config} onConfigChange={(name, value) => changeConfig({ ...config, [name]: value })} missions={blockDraft} language={locale} onLanguageChange={interfaceLanguage => setDesktopSettings(settings => ({ ...settings, interfaceLanguage }))} onChange={next => {
              setBlockDraft(next);
              try { localStorage.setItem(`${storage}:blocks`, JSON.stringify(next)); } catch { /* React state keeps the current workspace until storage is available. */ }
              const nextSource = printProgram(next);
              blockGeneratedSource.current = nextSource;
              edit(nextSource);
            }} /></div>
          )}
          {(sourceKind === 'blocks' || blockNotice || configError) && <div className="grid shrink-0 gap-1 border-t border-line px-4 py-1.5 text-xs text-muted-foreground">
            {sourceKind === 'blocks' && <p>{t("ปุ่ม K13 ยกเลิกโปรแกรม · K14 ตัดมอเตอร์", "Remote keys: K13 cancels the program. K14 stops the motors.")}</p>}
            {blockNotice && <p role="alert" className="text-destructive">{blockNotice}</p>}
            {(configError || (sourceKind === 'blocks' && orderError)) && <p role="alert" className="text-sm font-medium text-destructive">{configError || orderError}</p>}
          </div>}
        </section>

        {simShown && <StudioSplitHandle host={workspaceHost} />}
        {simShown && <aside id="studio-simulator-pane" data-studio-simulator className="flex min-h-0 min-w-0 flex-col overflow-hidden">
          <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-gutter:stable] [scrollbar-width:thin]">
          <section aria-label={t("จำลองก่อนบิน", "Flight preview")} className="flex min-h-[min(52dvh,34rem)] shrink-0 flex-col overflow-hidden border-b border-line">
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-1.5"><div className="min-w-0"><h2 className="font-bold">{t("สนามจำลอง", "Simulator")}</h2></div><Button size="sm" variant="outline" onClick={()=>setFieldSettings(true)}><SlidersHorizontal/>{t('สนามและอุปกรณ์','Field settings')}</Button></div>
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              <label className="mb-2 flex min-w-0 items-center gap-2 text-sm">{t('ภารกิจฝึก','Course')}
                <StudioSelect className="min-w-0 flex-1 squircle-xl border border-line bg-canvas p-2" value={courseId} onChange={e=>chooseCourse(e.target.value)}>
                  <StudioOption value="">{t('สนามว่าง','Empty field')}</StudioOption>
                  {[...saved,...templates,...practiceCourses].map(c=><StudioOption key={c.slug} value={c.slug}>{c.title}</StudioOption>)}
                </StudioSelect>
              </label>
              {(useK1K4 || (!course?.config.duel && !useCustomDrone)) && <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                <span className="flex-1">{attachment==='bare' || (attachment==='default' && !useK1K4 && kit.frame==='none') ? 'ลำเปล่า · LED ใต้ลำ' : useK1K4 || attachment!=='default' ? 'ชุดปล่อยซ้าย–ขวา · LED ใต้ลำ' : 'อุปกรณ์ตามภารกิจ'}</span>
                <Button size="sm" variant="outline" onClick={()=>setAttachment(useK1K4 ? (attachment==='bare'?'default':'bare') : (attachment==='i2'||attachment==='full'?'bare':'i2'))}>
                  {(useK1K4 ? attachment!=='bare' : attachment==='i2'||attachment==='full') ? 'ถอดชุดปล่อย' : 'ติดชุดปล่อย'}
                </Button>
                {!useK1K4 && (attachment==='i2'||attachment==='full') && <Button size="sm" variant="outline" onClick={()=>setAttachment(attachment==='full'?'i2':'full')}>{attachment==='full'?'เอาบอลออก':'ใส่บอล 40 ลูก'}</Button>}
              </div>}
              {(student?.config.duel || student?.config.missionRules) && <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                <p className="min-w-40 flex-1">{student.config.missionRules ? 'ภารกิจกำหนดเอง · คะแนนเต็ม 100' : useK1K4 ? 'ลงที่ Reload แล้วกด Load เพื่อเติมบอลทั้งสองฝั่ง' : stages[student.config.duel!.stage-1][1].replace('180 วินาที',(student.config.duel?.seconds??180)+' วินาที').replace(/\b1 วินาที/,((student.config.duel?.holdMs??1000)/1000)+' วินาที')}</p>
                <DuelCode key={courseId} tuningStorageKey={`${storage}:rcsa-route:${courseId}`} config={student.config} flight={simulatorConfig} apply={next=>{edit(next);setMode('cpp');setStudioCodeFile('Main.ino');setArtifact(null);setMobileTab('code');}}/>
                              </div>}
              <Dialog open={fieldSettings} onOpenChange={setFieldSettings}>
                <DialogContent data-studio-chrome={chrome} className="max-h-[90dvh] overflow-auto sm:max-w-lg">
                  <DialogHeader><DialogTitle>{t('สนามและอุปกรณ์','Field settings')}</DialogTitle>
                  <DialogDescription>{course?.title ?? t('สนามว่าง','Empty field')} · {t('เปลี่ยนชุดปล่อยหรือรีโมตจะเริ่มรอบใหม่','Changing equipment restarts practice')}</DialogDescription></DialogHeader>
                  <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant={remoteSim ? 'default' : 'outline'} aria-pressed={remoteSim} onClick={() => setRemoteSim(value => { localStorage.setItem('drone-studio:remote-sim', value ? '0' : '1'); return !value; })}>{t("รีโมต USB", "USB remote")}</Button>{student?.config.duel && <>{student.slug.startsWith('local-template-') && <Button size="sm" variant="outline" onClick={()=>chooseCourse(student.slug.replace(/(red|blue)$/,student.config.duel!.side==='red'?'blue':'red'))}>สลับเป็นทีม{student.config.duel.side==='red'?'น้ำเงิน':'แดง'}</Button>}
</>}</div>
              {canUseK1K4 && <details open className="mb-2 border-b border-line pb-2 text-sm">
                <summary className="cursor-pointer py-1 font-medium">{useK1K4 ? `ฝึก 40 ลูก · ${practiceMechanism === 'i2' ? 'I2' : 'เซอร์โวคู่'} · ตั้งค่าชุดปล่อย` : 'ตั้งค่าโหมดฝึก'}</summary>
                <div className="grid gap-3 py-3">
                  <label className="flex items-center gap-2"><input type="checkbox" checked={practiceK1K4} onChange={e=>{setAttachment('default');setPracticeK1K4(e.target.checked)}} />ฝึกส่ง 4 บ่อ บ่อละ 10 ลูก</label>
                  {useK1K4 && <>
                    <label className="flex items-center gap-3">ชุดปล่อย
                      <StudioSelect value={practiceMechanism} onChange={e=>setPracticeMechanism(e.target.value==='i2'?'i2':'dual')}>
                        <StudioOption value="dual">เซอร์โวคู่</StudioOption>
                        <StudioOption value="i2">SolidCraft I2 × 2</StudioOption>
                      </StudioSelect>
                    </label>
                    <p>ซ้าย PORT3 · ขวา PORT6 · ฝั่งละ 20 ลูก</p>
                    {practiceMechanism==='dual' && <label className="flex items-center gap-2"><input type="checkbox" checked={linkedGates} onChange={e=>setLinkedGates(e.target.checked)}/>ใช้ค่าจูนฝั่งซ้ายทั้งสองฝั่งในสนามจำลอง</label>}
                    <Button size="sm" variant="outline" onClick={()=>{setFieldSettings(false);setMode('servo');setMobileTab('code')}}>ปรับมุมและพัลส์เซอร์โว</Button>
                    <p className="text-xs text-muted-foreground">เมื่อเปลี่ยนชุดปล่อยหรือค่าจูน ให้เปิดโค้ดบินใหม่เพื่อใช้ค่าล่าสุด</p>
                  </>}
                </div>
              </details>}
              <details open className="mb-2 text-xs text-muted-foreground"><summary className="cursor-pointer py-1">แก้ไขสนามและอุปกรณ์</summary>
              <MissionBuilder current={student?{...student,kit}:course?{...templates[6],slug:'local-copy',title:course.title,config:course.config,kit,surface:'amber'}:undefined} save={m=>{
                const next=[{...m,slug:m.slug.startsWith('local-template-')||m.slug==='local-copy'?'local-'+crypto.randomUUID():m.slug},...saved.filter(item=>item.slug!==m.slug)];
                localStorage.setItem(missionKey,JSON.stringify(next));setSaved(next);applyKit(m.kit);setUseCustomDrone(false);setCourseId(next[0].slug);
              }}/>
              {course?.config.duel ? <p className="mb-2 text-xs text-muted-foreground">{useK1K4 ? 'ชุดปล่อยคู่ · เติมครั้งเดียว 40 ลูก' : `โดรนฝึก · บอล ${servoTune.singleGate?Math.min(20,servoTune.fan?.capacity??20):20} ลูก`} · <a className="underline" href="/downloads/duel-guide.pdf" target="_blank">กติกาและขนาดสนาม (PDF)</a></p> : useCustomDrone ? <p className="mb-2 text-xs text-muted-foreground">ใช้ชุดอุปกรณ์จากตัวออกแบบโดรน · {blueprint.name}</p>
                : <PracticeEquipment kit={kit} apply={next=>{setAttachment("default");applyKit(next)}} />}
              </details>
                </DialogContent>
              </Dialog>
              <FlightRunner key={`${profileId}:studio-simulator:${attachment}:${courseId}:${useK1K4 ? practiceMechanism + linkedGates : 'standard'}:${useCustomDrone ? 'custom' : JSON.stringify(kit)}`} dedicatedRemote={remoteSim} event={currentSeason.events.find(e=>e.id===course?.config.event)??simEvent} code={previewCode} config={simulatorConfig} scene={simScene} maxPoints={useK1K4 ? 100 : course ? maxScore(course.config) : undefined}
                bigPlay={false} fullHeightField studioMode playLabel={t('เริ่มจำลองภารกิจ', 'Run mission')} />
            </div>
          </section>

          </div>
        </aside>}
      </div>
      {terminalOpen && <section aria-label={t('ผลลัพธ์', 'Output')} className="shrink-0 border-t border-line bg-surface">
        {terminalOpen && <div role="separator" tabIndex={0} aria-orientation="horizontal" aria-label={t("ปรับความสูง Terminal", "Resize output panel")}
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
          <h2 className="flex items-center gap-1.5 px-2 text-sm font-medium"><Terminal className="size-4" aria-hidden /> {t('ผลลัพธ์', 'Output')}</h2>
          <div className="ml-auto flex gap-1">
            <Button type="button" size="sm" variant="ghost" aria-label={t("คัดลอก Terminal", "Copy output")} disabled={!terminalText} onClick={async () => {
              try { await navigator.clipboard.writeText(terminalText); toast.add({ title: t("คัดลอก Terminal แล้ว", "Output copied"), type: 'success' }); }
              catch { toast.add({ title: t("คัดลอก Terminal ไม่สำเร็จ", "Could not copy output"), type: 'error' }); }
            }}><Copy aria-hidden /><span className="hidden sm:inline">{t("คัดลอก", "Copy")}</span></Button>
            <Button type="button" size="sm" variant="ghost" aria-label={t("ล้าง Terminal", "Clear output")} disabled={!!busy || (!terminalLogs.length && !notice)} onClick={() => { setTerminalLogs([]); setNotice(''); }}><Trash2 aria-hidden /><span className="hidden sm:inline">{t("ล้าง", "Clear")}</span></Button>
            <Button type="button" size="icon-sm" variant="ghost" aria-label={t('ปิดผลลัพธ์', 'Close output')} title={t('ปิดผลลัพธ์', 'Close output')} onClick={() => setTerminalOpen(false)}><X aria-hidden /></Button>
          </div>
        </div>
        {terminalOpen && <div className="px-2 pb-1.5 sm:px-3">
          {busy === 'flash' && <progress aria-label={t("ความคืบหน้าการอัปโหลด", "Upload progress")} value={progress} max={100} className="block h-1 w-full" />}
          <pre id="studio-terminal-log" ref={terminalElement} role="log" aria-label={t("ข้อความคอมไพล์และอัปโหลด", "Compile and upload messages")} aria-busy={!!busy}
            style={terminalHeight ? { height: terminalHeight, maxHeight: '32dvh' } : undefined}
            className="max-h-[min(18dvh,10rem)] min-h-8 overflow-auto whitespace-pre-wrap break-words squircle-xl border border-line bg-canvas px-2 py-1.5 font-mono text-xs leading-5 text-foreground">{terminalText || 'พร้อมรับคำสั่ง Compile / Upload'}</pre>
          {notice && <p role="status" className="max-h-12 overflow-y-auto pt-1 text-xs text-muted-foreground">{notice}</p>}
        </div>}
      </section>}

      <Dialog open={firmwareOpen} onOpenChange={open => { if (!busy) setFirmwareOpen(open); }}>
        <DialogContent data-studio-chrome={chrome} className="block h-[96dvh] w-[97vw] max-w-none overflow-hidden squircle-3xl p-0 sm:max-w-[1520px]" showCloseButton={!busy}>
          <FirmwareStudio chrome={chrome} quick={firmwareQuick} setQuick={setFirmwareQuick} config={config} files={firmwareSource??{}} apply={applyTuning} insert={addSequence}
            view={(file,line)=>{if(!firmwareSource)return;setFirmwareOpen(false);setMode('cpp');setMobileTab('code');const at=Math.max(0,firmwareSource[file].indexOf(line));showMatch(file,at,at+line.length,true)}}
            storage={storage} kit={kit} port={selectedPort} busy={!!busy} notice={notice} progress={progress} upload={()=>upload()}
            setBusy={value=>{setProgress(0);setBusy(value?'flash':'')}} ports={
          <div className="flex min-w-0 flex-wrap gap-2">
            <StudioSelect aria-label={t("เลือกพอร์ตสำหรับเฟิร์มแวร์", "Select a firmware port")} className={`${input} min-w-0 flex-1`} value={portIndex} onChange={event => setPortIndex(event.target.value)} disabled={!ports.length || !!busy}>
              {!ports.length && <StudioOption value="">{t("ไม่พบพอร์ต USB Serial", "No USB serial port found")}</StudioOption>}
              {ports.map((port, index) => <StudioOption key={`${index}-${portLabel(port)}`} value={String(index)}>{portLabel(port)} · {index + 1}</StudioOption>)}
            </StudioSelect>
            <Button type="button" variant="outline" onClick={choosePort} disabled={!!busy}><RefreshCw aria-hidden />{t("ค้นหาพอร์ต", "Find port")}</Button>
          </div>
            }/>
        </DialogContent>
      </Dialog>
      <div hidden={!syncOpen} className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-3" onMouseDown={event => { if (event.target === event.currentTarget) setSyncOpen(false); }}>
        <section role={syncOpen ? "dialog" : undefined} aria-modal={syncOpen || undefined} aria-labelledby="studio-sync-title" className="max-h-[88dvh] w-[min(96vw,48rem)] overflow-y-auto squircle-2xl border border-line bg-canvas p-4 shadow-2xl">
          <header className="mb-4 grid gap-1">
            <h2 id="studio-sync-title" className="text-lg font-semibold">{t("บันทึกและซิงก์โปรเจกต์", "Save and sync projects")}</h2>
            <p className="text-sm text-muted-foreground">{t("บันทึกในเครื่องได้แม้ออฟไลน์ และซิงก์ขึ้นบัญชีเมื่อออนไลน์", "Save locally and sync to your account when connected.")}</p>
          </header>
          {ready && <ProjectSync
            localUser={desktopMode ? user : undefined}
            blueprint={blueprint}
            onLoad={updateBlueprint}
            studio={syncProject}
            projectId={`${blueprint.id}:studio:${profileId}`}
            autoSyncByDefault={!desktopMode}
            autoSyncStorageKey={`${storage}:auto-cloud`}
            onLoadStudio={project => {
              setProjectName(project.name);
              setFileOrder(project.workspace.fileOrder ?? []);
              setStudioCodeFile('Main.ino');
              setSource(project.workspace.source);
              setBlockDraft(project.workspace.blockDraft);
              setConfig(project.workspace.config);
              setModel(project.workspace.model);
              setServoTune(project.workspace.servoTune);
              if (project.workspace.mode === 'blocks') openBlocks(project.workspace.source);
              else setMode(project.workspace.mode);
              setFirmwareSource(project.workspace.firmwareSource);
              try { localStorage.setItem(`${storage}:firmware-source`, JSON.stringify(project.workspace.firmwareSource)); } catch { /* Current session remains usable. */ }
            }}
          />}
        </section>
      </div>
      <nav data-studio-mobile-nav aria-label={t('พื้นที่ทำงาน', 'Workspace views')} className="hidden shrink-0 grid-cols-3 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
        {([
          ['code', <Braces aria-hidden className="size-5" />, t('โค้ด', 'Code')],
          ['blocks', <Layers3 aria-hidden className="size-5" />, t('บล็อก', 'Blocks')],
          ['simulator', <Gamepad2 aria-hidden className="size-5" />, t('จำลอง', 'Simulator')],
        ] as const).map(([view, icon, label]) => <button key={view} type="button" aria-current={mobileTab === view ? 'page' : undefined} onClick={() => {
          if (view === 'blocks') {
            openBlocks(source, mode === 'blocks' && cppBlocks);
          } else if (view === 'code') setMode('cpp');
          else setSimShown(true);
          setMobileTab(view);
        }} className={`flex min-h-14 touch-manipulation flex-col items-center justify-center gap-0.5 text-xs font-semibold ${mobileTab === view ? 'text-brand-blue' : 'text-muted-foreground'}`}>
          {icon}<span>{label}</span>
        </button>)}
      </nav>
    </main></StudioLocaleContext.Provider>
  );
}
