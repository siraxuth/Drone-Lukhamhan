'use client';

import { isTypingTarget } from '@/lib/typing-target';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { House, Blocks, BookOpen, Braces, ChevronDown, CircleHelp, CodeXml, Gamepad2, Map, Plus, RotateCcw, Save, Settings2, Undo2, Redo2, FolderOpen, Download, Search } from 'lucide-react';
import '@/studio/tauri-bridge';
import { DesktopSettingsDialog } from '@/studio/DesktopSettingsDialog';
import { WorkspaceCodeEditor } from '@/studio/WorkspaceCodeEditor';
import { packWorkspace, unpackWorkspace, downloadArchive } from '@/drone/archive';
import { createStudioProject, parseStudioProject } from '@/studio/project-file';
import { defaultConfig, setupDefaults } from '@/studio/catalog';
import { defaultServoTuneSettings } from '@/studio/servo-settings';
import { useBlueprint } from '@/drone/useBlueprint';
import { blueprintMass } from '@/drone/blueprint';
import { StudioLocaleContext, studioTranslations } from '@/studio/studio-locale';
import { useWorkspaceSettings } from '@/studio/useWorkspaceSettings';
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { toast, Toaster } from '@/components/ui/toast';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { CodeEditor, highlightCode } from '@/components/CodeEditor';
import { ScenePreview } from '@/field/ScenePlan';
import { currentSeason as season } from '@/rules';
import { LEVELS, maxScore, PATTERNS, type ScenarioView, type SceneObject } from '@/lib/scenarios';
import { commandsFor } from './commands';
import { buildScenarioConfig } from './config';
import { FlightRunner } from './FlightRunner';
import { Tour, type TourStep } from '@/components/Tour';
import { programs } from './programs';
import type { Style } from './style';
import type { Result } from './engine';
import { TuningLab } from './TuningLab';
import { countsFor, EMPTY_PAYLOAD, PAYLOAD_CHANNELS, type Payload } from './payload';
import { bindStarterToKey, KEY_FUNCTION_EXAMPLE } from './key-program';
import { BlockProgramEditor } from './BlockProgramEditor';
import { generateBlockProgram } from './block-program';
import { parseBlockProgram, type BlockProgram } from './parser';
import { readWorkspace, WORKSPACE_STORAGE_KEY, type SimulatorWorkspaceData } from './workspace';


const LEVEL_TONE: Record<string, string> = { เริ่มต้น: 'bg-surface-2 text-foreground', กลาง: 'bg-brand-blue/10 text-brand-blue', ยาก: 'bg-emphasis text-emphasis-foreground', 'โหดมาก': 'bg-destructive/10 text-destructive' };
const LEGACY: Record<string, string> = { mission: 'mission-start', aviation: 'aviation-start', innovation: 'innovation-start' };
const LAST_KEY = 'sim-last-mission-v1';
const DONE_KEY = 'sim-progress-v1';
/** ด่านสำหรับคนเพิ่งเริ่ม เรียงจากง่ายไปยาก (ด่านที่ไม่มีในฐานข้อมูลจะถูกข้าม) */
const START_HERE = ['blank-hover', 'grid-line', 'first-hoop', 'grid-l', 'grid-square', 'grid-hoops', 'grid-delivery'];
const RADIO_COURSES = ['blank-hover', 'first-hoop', 'grid-hoops', 'grid-delivery', 'grid-balloons', 'grid-course'];
/** เป้าหมายของด่าน: บล็อก (ย่อหน้าหรือข้อในรายการ) ที่ขึ้นต้นด้วย "เป้าหมาย" ถ้าไม่มีใช้ย่อหน้าแรก (มักเป็นคำโปรย) */
function objectiveOf(html: string) {
  const blocks = [...html.matchAll(/<(p|li)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].map((match) => ({ tag: match[1].toLowerCase(), inner: match[2] }));
  const goal = blocks.find((block) => block.inner.replace(/<[^>]+>/g, '').trim().startsWith('เป้าหมาย'));
  return (goal ?? blocks.find((block) => block.tag === 'p'))?.inner ?? html;
}
const KEYS: Array<[string, string]> = [
  ['Tab / Shift+Tab', 'เยื้องเข้า / ออก (เลือกหลายบรรทัดได้)'], ['Ctrl+] / Ctrl+[', 'เยื้องเข้า / ออกทั้งบรรทัด'],
  ['Enter', 'ขึ้นบรรทัดใหม่ คงการเยื้อง · หลัง { เยื้องเพิ่มและปิด } ให้'], ['Ctrl+Enter / Ctrl+Shift+Enter', 'เพิ่มบรรทัดใหม่ด้านล่าง / ด้านบน'],
  ['Ctrl+/', 'คอมเมนต์ / เลิกคอมเมนต์บรรทัด'], ['Alt+↑ / Alt+↓', 'ย้ายบรรทัดขึ้น / ลง'], ['Shift+Alt+↑ / ↓', 'คัดลอกบรรทัดขึ้น / ลง'],
  ['Ctrl+Shift+K', 'ลบทั้งบรรทัด'], ['Ctrl+L', 'เลือกทั้งบรรทัด'], ['Ctrl+C', 'ถ้าไม่ได้เลือกข้อความ จะคัดลอกทั้งบรรทัด'], ['Ctrl+D', 'เลือกคำ กดซ้ำไปคำเดียวกันถัดไป'],
  ['Ctrl+Z / Ctrl+Y', 'ย้อนกลับ / ทำซ้ำ'], ['( [ { " \'', 'พิมพ์เปิดแล้วปิดให้เอง พิมพ์ปิดซ้ำเพื่อข้าม · Backspace ลบทั้งคู่'],
  ['Esc แล้ว Tab', 'ออกจากช่องโค้ดไปปุ่มถัดไป (สำหรับผู้ใช้คีย์บอร์ด)'],
];
/** ตารางเทียบชื่อ: ย่อ | เต็ม (ค่าเริ่มต้น) | drone. | pArduino-> */
const PAIRS: Array<[string, string, string, string]> = [
  ['calibration()', 'calibration()', 'drone.calibration()', 'pArduino->calibration()'],
  ['takeOff()', 'take_off()', 'drone.takeOff()', 'pArduino->take_off()'],
  ['autoLand()', 'auto_land()', 'drone.autoLand()', 'pArduino->auto_land()'],
  ['sh(100)', 'set_height(100)', 'drone.sh(100)', 'pArduino->set_height(100)'],
  ['fw(100)', 'move_forward(100)', 'drone.fw(100)', 'pArduino->move_forward_cm(100)'],
  ['bw(100)', 'move_backward(100)', 'drone.bw(100)', 'pArduino->move_backward_cm(100)'],
  ['ml(100)', 'move_left(100)', 'drone.ml(100)', 'pArduino->move_left_cm(100)'],
  ['mr(100)', 'move_right(100)', 'drone.mr(100)', 'pArduino->move_right_cm(100)'],
  ['fwt(1500)', 'move_forward_time(1500)', 'drone.moveForwardTime(1500)', 'pArduino->move_forward_time(1500)'],
  ['bwt / mlt / mrt', 'move_backward_time / move_left_time / move_right_time', 'drone.moveBackwardTime ...', 'pArduino->move_backward_time ...'],
  ['yaw(90) / yaw(-90)', 'set_yaw(1, 90) / set_yaw(2, 90)', 'drone.setYaw(1, 90)', 'pArduino->set_yaw(1, 90)'],
  ['poshold()', 'poshold()', 'drone.posHold()', 'pArduino->poshold()'],
  ['settle(500)', 'delay(500)', 'drone.settle(500)', 'delay(500)'],
];

const demoScene = { pattern: 'blank' as const, objects: [] };
const demoConfig = { ...buildScenarioConfig({ ...demoScene, event: 'mission' }), style: 'full' as const };

const demoEvent = season.events.find((event) => event.id === 'mission')!;

const flightHeader = `void setup() {
}

void loop() {
  drone.onKey1(fly);
}

void fly() {`;
const starter = `${flightHeader}
  // พิมพ์คำสั่งบินตรงนี้
}
`;

const firstFlightCommands = [
  'calibration();',
  'delay(3000);',
  'take_off();',
  'delay(3000);',
  'set_height(100);',
  'poshold();',
  'delay(1000);',
  'auto_land();',
];

const practiceCommands = commandsFor('full');

function KeyExamplePopover() {
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" className="min-h-10" />}>ช่วยเขียน</PopoverTrigger>
      <PopoverContent align="end" className="max-h-[min(70svh,32rem)] w-[min(38rem,calc(100vw-2rem))] overflow-y-auto p-3">
        <p className="mb-2 text-sm font-semibold">ตัวอย่างผูก KEY</p>
        <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-5">{KEY_FUNCTION_EXAMPLE}</pre>
        <p className="mb-2 mt-3 text-sm font-semibold">ชื่อคำสั่ง</p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs"><thead><tr><th className="p-1">ย่อ</th><th className="p-1">เต็ม</th><th className="p-1">drone.</th><th className="p-1">pArduino-&gt;</th></tr></thead>
            <tbody>{PAIRS.map(([a, b, c, d]) => <tr key={a} className="border-t border-line"><td className="p-1 font-mono">{a}</td><td className="p-1 font-mono">{b}</td><td className="p-1 font-mono">{c}</td><td className="p-1 font-mono">{d}</td></tr>)}</tbody>
          </table>
        </div>
        <details className="mt-2 text-xs"><summary className="cursor-pointer font-semibold">คีย์ลัดในตัวแก้โค้ด</summary><ul className="mt-1 grid gap-1 sm:grid-cols-2">{KEYS.map(([key, description]) => <li key={key}><kbd className="font-mono">{key}</kbd> · {description}</li>)}</ul></details>
      </PopoverContent>
    </Popover>
  );
}

function FirstFlightExercise({ onComplete }: { onComplete: (complete: boolean) => void }) {
  const [body, setBody] = useState('');
  const [finished, setFinished] = useState(false);
  const lines = body.split('\n').map((line) => line.trim().replace(/\s*([();])\s*/g, '$1')).filter(Boolean);
  const nextLine = firstFlightCommands.findIndex((command, index) => command !== lines[index]);
  const ready = nextLine === -1 && lines.length === firstFlightCommands.length;
  const code = `${flightHeader}\n${body}\n}\n`;
  const updateBody = (value: string) => {
    setBody(value);
    setFinished(false);
    onComplete(false);
  };
  const finishFlight = useCallback((result: Result) => {
    const passed = result.landedOnPad && !result.events.some((event) => event.kind === 'error');
    setFinished(passed);
    onComplete(passed);
  }, [onComplete]);

  return (
    <div className="grid min-w-0 gap-4 md:grid-cols-2">
      <div className="grid min-w-0 content-start gap-2">
        <div className="overflow-x-auto whitespace-pre font-mono text-sm">{highlightCode(flightHeader)}</div>
        <label htmlFor="first-flight-body" className="text-sm font-semibold">พิมพ์คำสั่งตรงนี้ ภายในปีกกาของ fly()</label>
        {nextLine >= 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 squircle-xl border border-line bg-surface-2 p-3">
            <div>
              <p className="text-sm font-semibold">บรรทัดที่ {nextLine + 1} จาก {firstFlightCommands.length}</p>
              <code className="text-sm">{firstFlightCommands[nextLine]}</code>
            </div>
            <Button type="button" onClick={() => {
              const draftLines = body.split('\n').filter((line) => line.trim());
              draftLines[nextLine] = `  ${firstFlightCommands[nextLine]}`;
              updateBody(draftLines.join('\n'));
              document.getElementById('first-flight-body')?.focus();
            }}>
              <Plus aria-hidden="true" className="size-4" /> เติมลงในโค้ด
            </Button>
          </div>
        )}
        <CodeEditor
          id="first-flight-body"
          autoFocus
          label="คำสั่งในฟังก์ชัน fly"
          value={body}
          rows={10}
          commands={practiceCommands}
          showQuick={false}
          onChange={updateBody}
        />
        <pre className="font-mono text-sm">{'}'}</pre>
        <p role="status" className="text-sm">
          {finished ? 'บินจบแล้ว กด “ถัดไป” ได้เลย' : ready ? 'เขียนครบแล้ว กด KEY 1 เพื่อดูผลบิน' : nextLine === -1 ? `ขั้นนี้ใช้ ${firstFlightCommands.length} คำสั่ง ลบบรรทัดที่เกินออกก่อน` : <>บรรทัดที่ {nextLine + 1} ให้พิมพ์ <code>{firstFlightCommands[nextLine]}</code></>}
        </p>
      </div>
      {ready ? (
        <FlightRunner
          event={demoEvent} code={code} config={demoConfig} scene={demoScene}
          previewKey={1} focusPlay playLabel="KEY 1 · ดูตัวอย่างบิน"
          onStart={() => { setFinished(false); onComplete(false); }}
          onFinish={finishFlight}
        />
      ) : (
        <div className="grid min-h-32 place-items-center squircle-2xl border border-line bg-surface-2 p-4 text-center text-sm text-muted-foreground">
          เขียนครบทั้ง {firstFlightCommands.length} บรรทัดเพื่อปลดล็อก KEY 1
        </div>
      )}
    </div>
  );
}

const firstRoute: SceneObject[] = [
  { type: 'waypoint', id: 'จุด 1', x: 0, y: 1, order: 1, r: 40, zMin: 80, zMax: 120 },
];
const middleRoute: SceneObject[] = [
  ...firstRoute,
  { type: 'waypoint', id: 'จุด 2', x: 1, y: 1, order: 2, r: 40, zMin: 125, zMax: 175 },
];

function FlightExercise({ initialCode, objects = demoScene.objects, compareKeys = false }: { initialCode: string; objects?: SceneObject[]; compareKeys?: boolean }) {
  const [draft, setDraft] = useState(initialCode);
  const [result, setResult] = useState<Result | null>(null);
  const scene = useMemo(() => ({ ...demoScene, objects }), [objects]);
  const config = useMemo(() => ({ ...buildScenarioConfig({ ...scene, event: 'mission' }), style: 'full' as const }), [scene]);
  const updateDraft = (value: string) => {
    setDraft(value);
    setResult(null);
  };
  const checkpoints = objects.filter((object) => object.type === 'waypoint');
  const reached = checkpoints.filter((point) => result?.visits.some((visit) => visit.id === point.id));

  return (
    <div className="grid min-w-0 gap-3 md:grid-cols-2">
      <div className="grid min-w-0 content-start gap-2">
        <label htmlFor="sim-exercise-code" className="text-sm font-semibold">โค้ดสำหรับฝึก</label>
        <CodeEditor id="sim-exercise-code" label="โค้ดสำหรับฝึก" value={draft} onChange={updateDraft} rows={10} commands={practiceCommands} showQuick={false} />
        <Button variant="outline" onClick={() => updateDraft(initialCode)}>คืนโค้ดตั้งต้นของขั้นนี้</Button>
        {result && checkpoints.length > 0 && (
          <p role="status" className="text-sm">
            ผ่านจุดตรวจ {reached.length}/{checkpoints.length} · {result.landedOnPad ? 'ลงจอดบนฐานแล้ว' : 'ยังไม่ได้ลงจอดบนฐาน'}
          </p>
        )}
      </div>
      <FlightRunner event={demoEvent} code={draft} config={config} scene={scene} previewKey={1} bigPlay={!compareKeys} remoteKeys={compareKeys ? [1, 2] : undefined} initialView={compareKeys ? "top" : undefined} playLabel="KEY 1 · ทดสอบโค้ด" onStart={() => setResult(null)} onFinish={setResult} />
    </div>
  );
}

const SIM_TOUR: TourStep[] = [
  {
    target: '[data-tour="sim-pick"]',
    title: 'เลือกสนามฝึก',
    text: 'กด “เลือกภารกิจ” ด้านบนเพื่อดูด่าน ถ้าเพิ่งเริ่ม เลือกจากกลุ่ม “เริ่มจากตรงนี้” อ่านเป้าหมายแล้วกดด่านหนึ่งครั้ง สนามและโค้ดตั้งต้นจะเปลี่ยนตามด่าน',
    advanceOnClick: true,
  },
  {
    target: '[data-tour="sim-brief-toggle"]',
    title: 'อ่านโจทย์ของด่านปัจจุบัน',
    text: 'กด “อ่านโจทย์” บนการ์ดชื่อด่าน รายละเอียดจะเลื่อนลงมาใต้ชื่อ กด “ซ่อนโจทย์” เพื่อพับกลับและคืนพื้นที่ให้สนาม',
  },
  {
    target: '[data-tour="sim-keys"]',
    title: 'กด KEY เพื่อทดลองโค้ด',
    text: 'รีโมตอยู่ใต้สนาม กด KEY ที่ขึ้นว่า “พร้อมกด” เพื่อบินตามโค้ด ในมุมเดินมีปุ่ม “เปิดรีโมท” อยู่บนสนามด้วย ถ้าไม่มี KEY ที่พร้อมกด ให้ตรวจชื่อฟังก์ชันที่ผูกไว้ใน `loop()`',
  },
  {
    target: '[data-tour="sim-camera"]',
    title: 'เลือกมุมกล้องให้เหมาะกับสิ่งที่ดู',
    text: 'เลือก “ตามโดรน” เพื่อดูตัวลำ “มองจากบน” เพื่อดูเส้นทาง หรือ “เดินในสนาม” เพื่อวางโดรนเอง มุมเดินจะขยายสนามเต็มจอและเปิดวิธีบังคับให้ครั้งแรก ในเต็มจอมีปุ่มสลับมุมอยู่ด้านบน ถ้าเครื่องใช้ 3D ไม่ได้ ยังดูสนาม 2D ได้',
  },
];

const CODE_COURSE: TourStep[] = [
  {
    target: '[data-sim-editor] textarea',
    title: 'เริ่มต้น · โค้ดหนึ่งบรรทัดทำอะไร',
    text: 'คำสั่งอย่าง `delay(3000);` มีชื่อคำสั่ง ค่าที่ส่งในวงเล็บ และเครื่องหมาย ; ปิดท้าย ในตัวอย่างนี้ 3000 คือมิลลิวินาที หรือ 3 วินาที อ่านคำสั่งจากบนลงล่าง ส่วนปีกกา { } ใช้บอกว่าบรรทัดไหนอยู่ในฟังก์ชันเดียวกัน',
  },
  {
    title: 'เริ่มต้น · ผูกปุ่มกับฟังก์ชัน',
    text: 'พิมพ์ `drone.onKey1(fly);` ใน `loop()` เพื่อบอกว่า KEY 1 ต้องเรียกฟังก์ชันชื่อ fly แล้วเขียน `void fly() { ... }` แยกไว้นอก loop ชื่อทั้งสองที่ต้องสะกดเหมือนกัน ตอนเปิดเครื่องโดรนอาจยังอยู่ในมือ ให้วางบนฐานนิ่ง ๆ ก่อนกด KEY 1 ฟังก์ชัน fly จึงค่อยเริ่มตั้งศูนย์',
    content: <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words squircle-xl border border-line bg-canvas p-3 font-mono text-xs leading-relaxed sm:text-sm">{starter}</pre>,
  },
  {
    title: 'เริ่มต้น · ขึ้นบิน ลอยตัว แล้วลงจอด',
    wide: true,
    text: 'วางโดรนบนฐานให้หยุดนิ่งก่อนกด KEY 1 ขั้นนี้ให้พิมพ์คำสั่งในช่องใต้ void fly() ทีละบรรทัด เริ่มจากตั้งศูนย์และรอ 3 วินาที จากนั้นขึ้นบิน รอให้ยกตัว ตั้งความสูง ใช้ `poshold();` ค้างตำแหน่งและความสูง ตามด้วย `delay(1000);` เพื่อรอ 1 วินาทีก่อนลงจอด เขียนครบแล้วปุ่มทดลองบินจะเปิดให้กด',
    blockedHint: 'ปลดล็อกขั้นถัดไปเมื่อเขียนครบ กด KEY 1 และลงจอดบนฐานสำเร็จ',
    exercise: (setComplete) => <FirstFlightExercise onComplete={setComplete} />,
  },
  {
    title: 'เริ่มต้น · ทิศทางอิงจากหัวโดรน',
    wide: true,
    text: 'กด KEY 1 ให้บินจนจบ แล้วกด KEY 2 ทั้งสองเที่ยวเริ่มจากฐานเดียวกันและใช้คำสั่งเดินหน้า 100 ซม. เหมือนกัน\n\nKEY 1 เรียก `flyForward()` โดรนบินไปตรงหน้าจากทิศหัวเดิม\nKEY 2 เรียก `turnThenForward()` โดรนหมุนขวา 90° ด้วย `set_yaw(1, 90);` อยู่กับที่ แล้วค้างด้วย `poshold();` รอ 1 วินาทีด้วย `delay(1000);` ก่อนใช้ `move_forward(100);` จึงบินไปทางขวาเมื่อมองจากด้านบน\n\nลองแก้ระยะในฟังก์ชันของ KEY 2 เป็น 50 ซม. แล้วกดเฉพาะ KEY 2 อีกครั้ง ดูว่าทิศเดิมแต่จุดลงจอดใกล้ฐานขึ้นไหม',
    content: <FlightExercise initialCode={KEY_FUNCTION_EXAMPLE} compareKeys />,
  },
  {
    title: 'ภารกิจแรก · ผ่านจุดตรวจแล้วกลับฐาน',
    wide: true,
    text: 'จุด 1 อยู่ตรงหน้า 100 ซม. ที่ระดับ 80–120 ซม. เริ่มด้วยการตั้งศูนย์ รอ ขึ้นบิน แล้วรอให้ยกตัว จากนั้นตั้งความสูง 100 ซม. เดินหน้าไปจุดตรวจ หยุดนิ่งด้วย `poshold();` ตามด้วย `delay(1000);` แล้วถอยกลับระยะเท่ากันก่อนลงจอด กด KEY 1 แล้วดูว่าผ่านจุดตรวจและกลับลงฐานได้ครบไหม',
    content: <FlightExercise initialCode={starter} objects={firstRoute} />,
  },
  {
    title: 'ระดับกลาง · ผ่านสองจุดที่คนละความสูง',
    wide: true,
    text: 'ใช้ขั้นตั้งศูนย์และขึ้นบินจากบทก่อน สนามนี้มีจุด 1 ตรงหน้า 100 ซม. และจุด 2 อยู่ทางขวาอีก 100 ซม. ที่ระดับ 125–175 ซม. เลือกผ่านจุดไหนก่อนก็ได้ ลองวางแผนว่าจะตั้งความสูง 150 ซม. ตอนไหน แล้วหาทางกลับฐานเอง เปิดมองจากบนเพื่อเช็กว่าผ่านครบทั้งสองจุดหรือยัง',
    content: <FlightExercise initialCode={starter} objects={middleRoute} />,
  },
  {
    target: '[data-sim-editor] textarea',
    title: 'เอาโค้ดที่เรียนไปวางแผนด่านจริง',
    text: 'เริ่มจากอ่านโจทย์แล้วจดจุดที่ต้องผ่าน ทิศหัว และความสูง เขียนเป็นช่วงสั้น ๆ แล้วกด KEY ทดสอบทีละรอบ ถ้าพลาด ให้เปลี่ยนทีละอย่าง เช่น ระยะหรือความสูง จะได้รู้ว่าการแก้บรรทัดไหนเปลี่ยนผลบิน กด “ฝึกเขียนโค้ด” เหนือช่องโค้ดเพื่อกลับมาทบทวนได้',
  },
];

/**
 * ตัวจำลองแบบเต็มจอเหมือน Arduino IDE: ซ้าย = ตัวแก้โค้ดใหญ่ · ขวา = สนามจำลองที่โดรนบินตามโค้ด (ตก/ชน/พังก็เห็น)
 * ใช้ครั้งแรกจะมีบทสอนเขียนโค้ดทีละขั้นก่อน (เปิดซ้ำได้ที่ปุ่ม "บทสอน") · โจทย์มาจากฐานข้อมูล (จัดการที่ /admin/challenges)
 * URL: ?tab=<slug ของโจทย์> (รับ mission|aviation|innovation แบบเก่าด้วย) · ?lesson=1 เปิดบทสอน · ?notour ปิดบทสอนอัตโนมัติ
 */
export function SimulatorApp({ scenarios, initialWorkspace, signedIn, remoteOnly = false, desktop = false }: { scenarios: ScenarioView[]; initialWorkspace: SimulatorWorkspaceData | null; signedIn: boolean; remoteOnly?: boolean; desktop?: boolean }) {
  const qs = useSearchParams();
  const {blueprint,update:updateBlueprint,ready:blueprintReady}=useBlueprint();
  const [wantsCustomDrone,setCustomDrone]=useState(qs.get('custom')==='1');
  // Building your own drone is a website feature; a choice saved earlier must not stick in the app.
  const customDrone=!desktop&&wantsCustomDrone;
  useEffect(()=>{if(!blueprintReady)return;if(qs.get('custom')!=='1'&&localStorage.getItem('drone-studio:sim-custom')==='1')setCustomDrone(true);},[blueprintReady]);
  const [settings, setSettings] = useWorkspaceSettings(desktop);
  const locale = settings.interfaceLanguage;
  const t = studioTranslations[locale];
  const localLevel = (level: string) => ({ 'เริ่มต้น': t('เริ่มต้น', 'Beginner'), 'ง่าย': t('ง่าย', 'Easy'),
    'ปานกลาง': t('ปานกลาง', 'Intermediate'), 'กลาง': t('กลาง', 'Intermediate'),
    'ยาก': t('ยาก', 'Advanced') }[level] ?? level);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const codeFileInput = useRef<HTMLInputElement>(null);const projectFileInput=useRef<HTMLInputElement>(null);const [projectMessage,setProjectMessage]=useState('');
  const [radioMode, setRadioMode] = useState(remoteOnly);
  const workspaceKey = remoteOnly ? `${WORKSPACE_STORAGE_KEY}-remote` : WORKSPACE_STORAGE_KEY;
  const lastMissionKey = remoteOnly ? `${LAST_KEY}-remote` : LAST_KEY;
  const wanted = LEGACY[qs.get('tab') ?? ''] ?? qs.get('tab') ?? null;
  const legacyProgram = programs.find((p) => p.id === qs.get('p'));
  const hasLink = !!wanted || !!legacyProgram;
  // เข้ามาครั้งแรกเริ่มที่ด่านง่ายสุด ไม่ใช่ด่านแรกของรายการ (ซึ่งเป็นโจทย์นำเสนอที่ยากที่สุด)
  const beginnerSlug = (remoteOnly ? ['first-hoop', ...START_HERE] : START_HERE).find((id) => scenarios.some((s) => s.slug === id));
  const initial = scenarios.find((s) => s.slug === wanted) ?? scenarios.find((s) => legacyProgram && s.slug === LEGACY[legacyProgram.event]) ?? scenarios.find((s) => s.slug === initialWorkspace?.slug) ?? scenarios.find((s) => s.slug === beginnerSlug) ?? scenarios[0];
  const [slug, setSlug] = useState(initial.slug);
  const [drafts, setDrafts] = useState<Record<string, string>>(legacyProgram ? { ...initialWorkspace?.drafts, [initial.slug]: bindStarterToKey(legacyProgram.code) } : initialWorkspace?.drafts ?? {});
  const [briefOpen, setBriefOpen] = useState(false);
  const [panel, setPanel] = useState<null | 'pick'>(null);
  const [editorMode, setEditorMode] = useState<'cpp' | 'blocks'>(initialWorkspace?.editorMode ?? 'cpp');
  const [mobilePanel, setMobilePanel] = useState<'stage' | 'code'>('stage');
  const [blockPrograms, setBlockPrograms] = useState<Record<string, BlockProgram>>(initialWorkspace?.blockPrograms ?? {});
  const [blockProgram, setBlockProgram] = useState<BlockProgram | null>(initialWorkspace?.editorMode === 'blocks' ? initialWorkspace.blockPrograms[initial.slug] ?? parseBlockProgram(initialWorkspace.drafts[initial.slug] ?? initial.starter).program : null);
  const [blockProgramSlug, setBlockProgramSlug] = useState(initial.slug);
  const [blockSkipped, setBlockSkipped] = useState(0);
  const [blockRevision, setBlockRevision] = useState(0);
  const [activeBlockCommand, setActiveBlockCommand] = useState<{ key: number; line: number } | null>(null);
  const [pendingBlockImport, setPendingBlockImport] = useState<{ slug: string; program: BlockProgram; skipped: number } | null>(null);
  const [missionSearch, setMissionSearch] = useState('');
  const [missionLevel, setMissionLevel] = useState('ทุกระดับ');
  const [missionType, setMissionType] = useState('ทุกประเภท');
  const [payloads, setPayloads] = useState<Record<string, Payload>>({});
  const [canReload, setCanReload] = useState(true);
  const [loadDraft, setLoadDraft] = useState({ L: '20', R: '20' });
  const loadCount = { L: Number(loadDraft.L) || 0, R: Number(loadDraft.R) || 0 };
  const payloadPanel = useRef<HTMLElement>(null);
  const [payloadDialogOpen, setPayloadDialogOpen] = useState(false);
  const [tuningOpen, setTuningOpen] = useState(false);
  useEffect(() => {
    const open = (event: KeyboardEvent) => {
      if (tuningOpen || !event.shiftKey || event.code !== 'KeyS' || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if (isTypingTarget(event.target)) return;
      if (!payloadPanel.current) return;
      event.preventDefault(); event.stopImmediatePropagation();
      setPayloadDialogOpen(true);
      if (document.pointerLockElement) document.exitPointerLock();

    };
    window.addEventListener('keydown', open, true);
    return () => window.removeEventListener('keydown', open, true);
  }, [tuningOpen]);
  /** คะแนนสูงสุดต่อด่านที่เคยบินจบโดยไม่พัง เก็บในเครื่องนี้ */
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [workspaceReady, setWorkspaceReady] = useState(signedIn);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const latestWorkspace = useRef<{ ready: boolean; data: SimulatorWorkspaceData }>({ ready: workspaceReady, data: { slug, drafts, style: 'any', editorMode, blockPrograms } });
  latestWorkspace.current = { ready: workspaceReady, data: { slug, drafts, style: 'any', editorMode, blockPrograms } };
  const sc = scenarios.find((s) => s.slug === slug) ?? scenarios[0];
  const code = drafts[sc.slug] ?? sc.starter;
  const edited = code !== sc.starter;
  const ev = season.events.find((e) => e.id === sc.config.event)!;
  const style: Style = 'any';
  const commands = useMemo(() => [
    ...commandsFor('any').map(command => ({ ...command, owner: 'bare' })),
    ...commandsFor('drone').filter(command => command.insert.startsWith('drone.')).map(command => ({ ...command, owner: 'drone' })),
    ...commandsFor('parduino').filter(command => command.insert.startsWith('pArduino->')).map(command => ({ ...command, owner: 'pArduino' })),
    ...Array.from({ length: 12 }, (_, index) => ({ name: `onKey${index + 1}`, owner: 'drone', insert: `drone.onKey${index + 1}([[fly]]);`, sig: `drone.onKey${index + 1}(handler)`, desc: `ผูก KEY ${index + 1} กับฟังก์ชันภารกิจใน loop()`, group: 'ภารกิจ' as const })),
  ], []);
  const payload = payloads[sc.slug] ?? EMPTY_PAYLOAD;
  const payloadChannels = countsFor(payload);
  const requestedChannels = countsFor(loadCount);
  const requestedLoadReady = PAYLOAD_CHANNELS.every(channel =>
    payloadChannels[channel] === requestedChannels[channel]
    && (payload.installed ?? payloadChannels)[channel] === requestedChannels[channel]);
  const config = useMemo(() => ({ ...buildScenarioConfig(sc.config), style, initialPayload: payload, ...(customDrone?{blueprint}: {}) }), [sc, style, payload, customDrone, blueprint]);
  const scene = useMemo(() => (sc.config.pattern !== 'standard' || sc.config.objects.length || sc.config.start ? { pattern: sc.config.pattern, objects: sc.config.objects, start: sc.config.start, base: sc.config.base } : undefined), [sc]);
  const max = maxScore(sc.config);
  const pat = PATTERNS.find((p) => p.id === sc.config.pattern);

  useEffect(() => {
    if (signedIn) return;
    try {
      const saved = readWorkspace(JSON.parse(localStorage.getItem(workspaceKey) ?? 'null'));
      if (saved) {
        setDrafts(saved.drafts);
        setEditorMode(saved.editorMode);
        setBlockPrograms(saved.blockPrograms);
        const target = hasLink ? initial.slug : scenarios.some(item => item.slug === saved.slug) ? saved.slug : initial.slug;
        if (!hasLink) setSlug(target);
        if (saved.editorMode === 'blocks') {
          setBlockProgram(saved.blockPrograms[target] ?? parseBlockProgram(saved.drafts[target] ?? scenarios.find(item => item.slug === target)?.starter ?? '').program);
          setBlockProgramSlug(target);
        }
      }
    } catch { /* storage may be disabled */ }
    setWorkspaceReady(true);
  }, [signedIn]);
  // กลับมาใหม่: ถ้าไม่ได้เข้าด้วยลิงก์ด่านเฉพาะ ให้ต่อจากด่านที่เล่นล่าสุด
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(DONE_KEY) ?? '{}');
      if (saved && typeof saved === 'object') setProgress(saved as Record<string, number>);
      const last = localStorage.getItem(lastMissionKey);
      if (!signedIn && !hasLink && !localStorage.getItem(workspaceKey) && last && last !== initial.slug && scenarios.some((s) => s.slug === last)) setSlug(last);
    } catch { /* ไม่มี storage ก็เริ่มที่ด่านง่าย */ }
  }, []);
  useEffect(() => {
    if (!workspaceReady) return;
    const data = latestWorkspace.current.data;
    try { localStorage.setItem(workspaceKey, JSON.stringify(data)); } catch { /* storage may be disabled */ }
    if (!signedIn) { setSaveStatus('saved'); return; }
    setSaveStatus('saving');
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/simulator/workspace', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
        setSaveStatus(response.ok ? 'saved' : 'error');
      } catch { setSaveStatus('error'); }
    }, 600);
    return () => clearTimeout(timer);
  }, [workspaceReady, signedIn, slug, drafts, editorMode, blockPrograms]);
  useEffect(() => {
    if (!signedIn) return;
    const flush = () => {
      if (!latestWorkspace.current.ready) return;
      void fetch('/api/simulator/workspace', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(latestWorkspace.current.data), keepalive: true });
    };
    window.addEventListener('pagehide', flush);
    return () => { window.removeEventListener('pagehide', flush); flush(); };
  }, [signedIn]);
  const saveNow = async () => {
    if (!latestWorkspace.current.ready || saveStatus === 'saving') return;
    setSaveStatus('saving');
    const data = latestWorkspace.current.data;
    try {
      localStorage.setItem(workspaceKey, JSON.stringify(data));
      if (signedIn) {
        const response = await fetch('/api/simulator/workspace', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
        if (!response.ok) throw new Error('workspace save failed');
      }
      setSaveStatus('saved');
      toast.add({ title: t("บันทึกงาน Simulator แล้ว", "Simulator workspace saved"), description: signedIn ? t("บันทึกในเครื่องและบัญชีแล้ว", "Saved on this device and to your account.") : t("บันทึกไว้ในเครื่องนี้", "Saved on this device."), type: 'success' });
    } catch (error) {
      setSaveStatus('error');
      toast.add({ title: t("บันทึกงาน Simulator ไม่สำเร็จ", "Could not save simulator workspace"), description: error instanceof Error ? error.message : String(error), type: 'error', timeout: 0, priority: 'high' });
    }
  };

  useEffect(() => { document.title = `${remoteOnly ? t("สนามรีโมท", "Remote control field") : t("ตัวจำลองการบิน", "Flight simulator")} · ชมรมโดรน ลือคำหาญฯ`; }, [remoteOnly]);

  const onFinish = useCallback((result: Result) => {
    setPayloads((current) => ({ ...current, [sc.slug]: result.payloadRemaining }));
    setCanReload(result.landedOnPad);
    if (!result.events.some((event) => event.kind === 'error')) {
      setProgress((current) => {
        const next = { ...current, [sc.slug]: Math.max(current[sc.slug] ?? 0, result.score) };
        try { localStorage.setItem(DONE_KEY, JSON.stringify(next)); } catch { /* ไม่เป็นไร */ }
        return next;
      });
    }
  }, [sc.slug]);
  const onFlightResult = useCallback((result: Result | null) => { if (!result) setCanReload(true); }, []);

  const commitPick = (s: string) => {
    setSlug(s); setPanel(null);
    setCanReload(true);
    try { localStorage.setItem(lastMissionKey, s); } catch { /* ไม่เป็นไร */ }
    const u = new URL(window.location.href);
    u.searchParams.set('tab', s); u.searchParams.delete('p');
    window.history.replaceState(null, '', u);
  };
  const setCode = (v: string) => setDrafts((d) => ({ ...d, [sc.slug]: v }));
  const saveAction = useRef(saveNow);
  saveAction.current = saveNow;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      const matches = (shortcut: string) => {
        const parts = shortcut.toLowerCase().split('+');
        return parts.at(-1) === event.key.toLowerCase()
          && (event.ctrlKey || event.metaKey) === (parts.includes('ctrl') || parts.includes('cmd'))
          && event.shiftKey === parts.includes('shift') && event.altKey === parts.includes('alt');
      };
      if (matches(settings.shortcuts.openSettings)) { event.preventDefault(); event.stopPropagation(); setSettingsOpen(true); }
      else if (matches(settings.shortcuts.save)) { event.preventDefault(); event.stopPropagation(); void saveAction.current(); }
      else if (matches(settings.shortcuts.find)) {
        event.preventDefault();
        event.stopPropagation();
        window.__droneStudioMonaco?.find();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [settings.shortcuts]);
  const downloadCode = () => {
    const url = URL.createObjectURL(new Blob([code], { type: 'text/plain;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${sc.slug}.ino`; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.add({ title: t("ดาวน์โหลดโค้ดแล้ว", "Code downloaded"), description: `${sc.slug}.ino`, type: 'success' });
  };
  const useBlockProgram = (targetSlug: string, program: BlockProgram, skipped: number) => {
    setBlockProgram(program);
    setBlockPrograms(current => ({ ...current, [targetSlug]: program }));
    setBlockProgramSlug(targetSlug);
    setBlockSkipped(skipped);
    setDrafts((current) => ({ ...current, [targetSlug]: generateBlockProgram(program) }));
    setEditorMode('blocks');
    setPendingBlockImport(null);
    if (targetSlug !== slug) commitPick(targetSlug);
  };
  const pick = (s: string) => {
    if (radioMode) { commitPick(s); return; }
    if (editorMode === 'blocks') {
      const target = scenarios.find((scenario) => scenario.slug === s);
      if (target) {
        const savedProgram = blockPrograms[s];
        if (savedProgram) { useBlockProgram(s, savedProgram, 0); return; }
        const imported = parseBlockProgram(drafts[s] ?? target.starter);
        if (imported.skipped) {
          setPendingBlockImport({ slug: s, ...imported });
          setPanel(null);
          return;
        }
        useBlockProgram(s, imported.program, 0);
        return;
      }
    }
    commitPick(s);
  };
  const enterBlocks = () => {
    if (editorMode === 'blocks') return;
    const imported = parseBlockProgram(code);
    if (imported.skipped) setPendingBlockImport({ slug: sc.slug, ...imported });
    else useBlockProgram(sc.slug, imported.program, 0);
  };
  const resetCode = () => {
    setDrafts((d) => { const n = { ...d }; delete n[sc.slug]; return n; });
    if (editorMode === 'blocks') {
      const imported = parseBlockProgram(sc.starter);
      setBlockProgram(imported.program);
      setBlockProgramSlug(sc.slug);
      setBlockSkipped(imported.skipped);
      setBlockRevision((revision) => revision + 1);
      setBlockPrograms(current => { const next = { ...current }; delete next[sc.slug]; return next; });
    }
  };
  const blockCommandCounts = useMemo(() => editorMode === 'blocks' && blockProgram && blockProgramSlug === sc.slug
    ? Object.fromEntries(Object.entries(blockProgram.scripts).map(([key, statements]) => [key, statements?.length ?? 0]))
    : undefined, [blockProgram, blockProgramSlug, editorMode, sc.slug]);

  const onBlockProgramChange = (program: BlockProgram) => {
    setBlockProgram(program);
    setBlockPrograms(current => ({ ...current, [blockProgramSlug]: program }));
    setDrafts((current) => ({ ...current, [blockProgramSlug]: generateBlockProgram(program) }));
  };

  const categories = [...new Set(scenarios.flatMap((s) => s.config.tags?.length ? s.config.tags : [s.config.event]))];
  const typeLabel: Record<string, string> = { route: t("วางเส้นทาง", "Route planning"), checkpoint: 'Checkpoint', altitude: t("ความสูง", "Altitude"), hoop: t("ลอดห่วง", "Fly through hoops"), cargo: t("ปล่อยบอล", "Ball drop"), landing: t("ลงจอด", "Landing"), target: t("ยิงเป้า", "Target course"), mixed: t("ภารกิจผสม", "Combined mission"), mission: t("ปล่อยบอล", "Ball drop"), aviation: t("แตะลูกโป่ง", "Balloon course"), innovation: t("ยิงเป้า", "Target course") };
  const filteredScenarios = scenarios.filter((s) => {
    const tags = s.config.tags?.length ? s.config.tags : [s.config.event];
    return (missionLevel === 'ทุกระดับ' || s.level === missionLevel)
      && (missionType === 'ทุกประเภท' || tags.includes(missionType))
      && `${s.title} ${s.briefHtml}`.toLocaleLowerCase().includes(missionSearch.toLocaleLowerCase());
  });
  const reloadPayload = () => {
    if (canReload && sc.config.requiresPayload) setPayloads((current) => ({ ...current, [sc.slug]: { ...loadCount } }));
  };


  const payloadControls = <>

            <div className="flex flex-wrap items-center gap-2"><h2 className="mr-auto text-sm font-bold">{t("เตรียมโดรน · Shift+S", "Prepare drone")}</h2>{sc.config.requiresPayload && <span className="text-xs text-muted-foreground">{t("บอล ซ้าย", "Balls left")}{payload.L}{t("/20 · ขวา", "/20 · right")}{payload.R}/20</span>}{sc.config.requiresPayload && <Button size="sm" variant="outline" className="min-h-9" onClick={reloadPayload} disabled={!canReload || requestedLoadReady} title={!canReload ? t("ต้องกลับมาลงบนฐานก่อน", "Land on the pad first.") : undefined}>{`ใส่บอล ${loadCount.L + loadCount.R} ลูก`}</Button>}</div>
            {!canReload ? <p className="text-xs text-muted-foreground">{t("เติมบอลได้เมื่อโดรนลงบนฐานแล้ว", "Land on the pad to reload.")}</p> : requestedLoadReady ? <p className="text-xs text-muted-foreground">{t("ใส่บอลตามจำนวนที่เลือกแล้ว พร้อมบิน", "Balls loaded. Ready to fly.")}</p> : <p className="text-xs text-muted-foreground">{t("ถ้าโจทย์ให้ปล่อยบอล ให้เติมก่อนกด KEY", "Load balls before running a drop mission.")}</p>}
          <div className="flex flex-wrap gap-3">
              {(['L', 'R'] as const).map(side => <label key={side} className="flex items-center gap-2 text-sm">{t("เติมฝั่ง", "Load side")}{side === 'L' ? t("ซ้าย", "Left") : t("ขวา", "Right")}
                <input aria-label={`จำนวนบอลฝั่ง${side === 'L' ? t("ซ้าย", "Left") : t("ขวา", "Right")}`} type="number" min={0} max={20} step={1} disabled={!canReload} value={loadDraft[side]} onFocus={e => e.currentTarget.select()} onChange={e => { const raw = e.target.value; setLoadDraft(c => ({ ...c, [side]: raw === '' ? '' : String(Math.max(0, Math.min(20, Math.trunc(Number(raw) || 0)))) })); }} className="h-9 w-16 squircle-xl border border-line bg-surface px-2" />{t("ลูก", "balls")}</label>)}
            </div>
            <p className="font-mono text-xs text-muted-foreground">L · CH1 {payloadChannels[1]} / CH3 {payloadChannels[3]} · R · CH4 {payloadChannels[4]} / CH6 {payloadChannels[6]}</p>
            {sc.config.objects.filter((o): o is Extract<SceneObject, { type: 'platform' }> => o.type === 'platform').map(o => <p key={o.id} className="text-xs text-muted-foreground">{o.id}: ต้องใส่ {o.requiredBalls ?? 20}{t("ลูก", "balls")}</p>)}
          
  </>;
  return (
    <StudioLocaleContext.Provider value={locale}><main lang={locale} data-simulator-shell data-desktop={desktop ? 'true' : 'false'} data-mobile-panel={mobilePanel} className={`flex w-full min-w-0 flex-col bg-canvas ${desktop ? 'fixed inset-0 z-40 h-dvh overflow-hidden' : 'min-h-svh pt-[4.75rem] xl:h-svh xl:overflow-hidden'}`}>
      <Toaster />
      <DesktopSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} settings={settings} onChange={setSettings} desktopMode={desktop} />
      <input ref={codeFileInput} type="file" accept=".ino,.cpp,.hpp,.h,.txt" className="sr-only" aria-label={t("เปิดไฟล์โค้ดใน Simulator", "Open a code file in Simulator")} onChange={async event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) { try { setCode(await file.text()); setEditorMode('cpp'); toast.add({ title: t("เปิดไฟล์โค้ดแล้ว", "Code file opened"), description: file.name, type: 'success' }); } catch (error) { toast.add({ title: t("เปิดไฟล์โค้ดไม่สำเร็จ", "Could not open code file"), description: error instanceof Error ? error.message : String(error), type: 'error', timeout: 0, priority: 'high' }); } } }} />
      <nav data-simulator-toolbar aria-label={t("เมนูพื้นที่ทำงาน", "Workspace menu")} className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-line bg-surface px-3 py-1.5 sm:px-6">
        <span className="mr-2 text-sm font-bold">Drone Simulator</span>
        <Link href="/" className="inline-flex min-h-9 items-center gap-1.5 squircle-xl px-2.5 text-sm font-medium hover:bg-surface-2"><House className="size-4" aria-hidden />{t("หน้าแรก", "Home")}</Link>
        <DropdownMenu><DropdownMenuTrigger render={<Button size="sm" variant="ghost" />}>{t("ไฟล์", "File")}</DropdownMenuTrigger><DropdownMenuContent align="start"><DropdownMenuGroup>
          <DropdownMenuLabel>{t("โค้ดภารกิจ", "Mission code")}</DropdownMenuLabel>
          <DropdownMenuItem onClick={() => codeFileInput.current?.click()}><FolderOpen aria-hidden />{t("เปิดไฟล์โค้ด…", "Open code file…")}</DropdownMenuItem>
          <DropdownMenuItem onClick={() => void saveNow()}><Save aria-hidden />{t("บันทึกภารกิจ", "Save mission")}</DropdownMenuItem>
          <DropdownMenuItem onClick={downloadCode}><Download aria-hidden />{t("ดาวน์โหลด C++ (.ino)", "Download C++ (.ino)")}</DropdownMenuItem>
        </DropdownMenuGroup></DropdownMenuContent></DropdownMenu>
        <DropdownMenu><DropdownMenuTrigger render={<Button size="sm" variant="ghost" />}>{t("แก้ไข", "Edit")}</DropdownMenuTrigger><DropdownMenuContent align="start">
          <DropdownMenuItem onClick={() => window.__droneStudioMonaco?.undo()}><Undo2 aria-hidden /> {t("เลิกทำ", "Undo")}</DropdownMenuItem>
          <DropdownMenuItem onClick={() => window.__droneStudioMonaco?.redo()}><Redo2 aria-hidden /> {t("ทำซ้ำ", "Redo")}</DropdownMenuItem>
          <DropdownMenuSeparator /><DropdownMenuItem onClick={() => window.__droneStudioMonaco?.find()}><Search aria-hidden />{t("ค้นหาในโค้ด", "Find in code")}</DropdownMenuItem>
        </DropdownMenuContent></DropdownMenu>
        <Link href="/studio" className="inline-flex min-h-9 items-center gap-1.5 squircle-xl px-2.5 text-sm font-medium hover:bg-surface-2"><CodeXml className="size-4" aria-hidden /> Studio</Link>
        <span aria-current="page" className="inline-flex min-h-9 items-center gap-1.5 squircle-xl bg-surface-2 px-2.5 text-sm font-semibold"><Gamepad2 className="size-4" aria-hidden /> Simulator</span>
        <Link href="/docs" className="inline-flex min-h-9 items-center gap-1.5 squircle-xl px-2.5 text-sm font-medium hover:bg-surface-2"><BookOpen className="size-4" aria-hidden />{t("คู่มือ", "Documentation")}</Link>
        <Button size="sm" variant="ghost" onClick={()=>projectFileInput.current?.click()}><FolderOpen/>{t("เปิด .droneproj", "Open .droneproj")}</Button>{!desktop&&<Button size="sm" variant="ghost" onClick={()=>{const project=createStudioProject({name:sc.title,workspace:{source:code,blockDraft:[],config:defaultConfig,model:setupDefaults,servoTune:defaultServoTuneSettings,mode:'cpp',firmwareSource:{},blueprint}});void packWorkspace(blueprint,project).then(bytes=>downloadArchive(project.name,bytes)).catch(error=>setProjectMessage(String(error)));}}><Download/>{t("เก็บโปรเจกต์", "Save project")}</Button>}
        <input ref={projectFileInput} type="file" accept=".droneproj" className="hidden" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;if(file.size>100*1024*1024){const message=t("ไฟล์ใหญ่เกิน 100 MB", "The file exceeds 100 MB.");setProjectMessage(message);toast.add({title:t("เปิดโปรเจกต์ไม่สำเร็จ", "Could not open project"),description:message,type:'error',timeout:0,priority:'high'});return;}void file.arrayBuffer().then(bytes=>unpackWorkspace(new Uint8Array(bytes))).then(archive=>{updateBlueprint(archive.blueprint);setCustomDrone(true);if(archive.studio)setCode(parseStudioProject(JSON.stringify(archive.studio)).workspace.source);setProjectMessage(t("เปิดโปรเจกต์พร้อมโมเดลแล้ว", "Project and model opened"));toast.add({title:t("เปิดโปรเจกต์แล้ว", "Project opened"),description:file.name,type:'success'});}).catch(error=>{const message=error instanceof Error?error.message:String(error);setProjectMessage(message);toast.add({title:t("เปิดโปรเจกต์ไม่สำเร็จ", "Could not open project"),description:message,type:'error',timeout:0,priority:'high'});});}}/>{projectMessage&&<span role="status" className="text-xs">{projectMessage}</span>}
        {!desktop&&<><Link href="/parts?mode=custom" className="min-h-9 px-2 py-2 text-xs">{t("แต่งโดรน", "Customize drone")}</Link>
        <select aria-label={t("โดรนที่ใช้จำลอง", "Drone model")} className="min-h-9 max-w-64 squircle-xl border border-line bg-canvas px-2 text-xs" value={customDrone?'custom':'lesson'} onChange={e=>{const enabled=e.target.value==='custom';setCustomDrone(enabled);localStorage.setItem('drone-studio:sim-custom',enabled?'1':'0');}}><option value="lesson">{t("โดรนบทเรียนเดิม", "Standard drone")}</option><option value="custom">{blueprint.name} · {Math.round(blueprintMass(blueprint).massKg*1000)} g</option></select></>}
        <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSettingsOpen(true)}><Settings2 aria-hidden />{t("ตั้งค่า", "Settings")}</Button>
      </nav>
      <header data-simulator-heading className="flex shrink-0 min-w-0 flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2">
        <div className="min-w-0 flex-1"><h1 className="truncate text-base font-extrabold sm:text-2xl">{remoteOnly ? t("สนามรีโมท", "Remote control field") : t("สนามฝึกการบินโดรน", "Drone flight training")}</h1><p className="hidden text-sm text-muted-foreground lg:block">{remoteOnly ? t("บังคับด้วยก้าน สลับมารันโค้ด แล้วกลับไปบังคับได้ระหว่างบิน", "Fly with the sticks and switch to code during a flight.") : t("วางแผนคำสั่ง ดูเส้นทางจริง แล้วเรียนรู้จากสิ่งที่คลาดเคลื่อน", "Write a flight plan and compare it with the simulated path.")}</p></div>
        {!remoteOnly && qs.get('lesson') !== '1' && <Button variant="outline" className="min-h-10 px-2 sm:px-4" data-sim-guide aria-label={t("วิธีใช้", "Help")}><CircleHelp className="size-4" /><span className="hidden sm:inline">{t("วิธีใช้", "Help")}</span></Button>}
        <Link aria-label={remoteOnly ? t("สนามเขียนโค้ด", "Coding field") : t("สนามรีโมท", "Remote control field")} href={remoteOnly ? '/simulator' : '/simulator/remote'} className="inline-flex min-h-10 items-center gap-1.5 squircle-xl border border-line px-2 text-sm font-semibold hover:bg-surface-2 sm:px-3"><Gamepad2 className="size-4" aria-hidden /> <span className="hidden sm:inline">{remoteOnly ? t("สนามเขียนโค้ด", "Coding field") : t("สนามรีโมท", "Remote control field")}</span></Link>
        {remoteOnly && <Link href="/simulator/rescue" className="inline-flex min-h-10 items-center gap-1.5 squircle-xl border border-line px-2 text-sm font-semibold hover:bg-surface-2 sm:px-3"><Map className="size-4" aria-hidden />{t("ห้องกู้ภัย 3D", "3D rescue room")}</Link>}
        <Button type="button" variant="outline" aria-label={saveStatus === 'saving' ? t("กำลังบันทึก", "Saving") : t("บันทึก", "Save")} className="min-h-10 px-2 sm:px-4" disabled={!workspaceReady || saveStatus === 'saving'} onClick={saveNow}><Save className="size-4" /><span className="hidden sm:inline">{saveStatus === 'saving' ? t("กำลังเซฟ", "Saving") : t("เซฟ", "Save")}</span></Button>
        <span role="status" className="col-span-2 hidden min-w-0 text-xs text-muted-foreground sm:order-none sm:block sm:w-auto">{saveStatus === 'saving' ? t("กำลังบันทึก…", "Saving…") : saveStatus === 'saved' ? signedIn ? t("บันทึกในบัญชีแล้ว", "Saved to your account") : t("บันทึกในเครื่องแล้ว", "Saved on this device") : saveStatus === 'error' ? t("บันทึกไม่สำเร็จ กดเซฟอีกครั้ง", "Could not save. Try again.") : ''}</span>
        <Button className="min-h-10 whitespace-nowrap px-2 sm:px-4" aria-label={t("เลือกภารกิจ", "Choose mission")} data-tour="sim-pick" onClick={() => setPanel('pick')}><BookOpen className="size-4" /><span className="hidden sm:inline">{t("เลือกภารกิจ", "Choose mission")}</span></Button>
      </header>
      <div data-simulator-workspace className={`grid w-full min-h-0 min-w-0 flex-1 auto-rows-max grid-cols-1 gap-3 overflow-y-auto overscroll-contain p-3 sm:p-4 xl:min-h-0 xl:auto-rows-[minmax(0,1fr)] xl:overflow-hidden ${radioMode ? 'xl:grid-cols-[minmax(18rem,1fr)_minmax(0,2.6fr)]' : 'xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]'}`}>
        <section data-simulator-stage data-tour="sim-stage" aria-label={t("สนามจำลอง", "Simulator")} className="order-1 grid min-h-0 min-w-0 grid-cols-1 content-start gap-2 xl:order-2 xl:grid-rows-[auto_auto_auto] xl:overflow-y-auto">
          <div className="min-w-0 squircle-2xl border border-line bg-surface">
            <div className="flex min-w-0 items-center gap-2 px-3 py-2">
            <div className="min-w-0 flex-1"><h2 className="truncate text-sm font-extrabold sm:text-base">{sc.title}</h2><p className="truncate text-xs text-muted-foreground">{localLevel(sc.level)} · {pat?.label}</p>{!briefOpen && <p className="rich mt-0.5 line-clamp-2 text-xs leading-5" dangerouslySetInnerHTML={{ __html: objectiveOf(sc.briefHtml) }} />}</div>
              <Button size="sm" variant="outline" className="min-h-9" data-tour="sim-brief-toggle" aria-expanded={briefOpen} aria-controls="sim-mission-brief" onClick={() => setBriefOpen(!briefOpen)}>
                <ChevronDown className={`size-4 transition-transform motion-reduce:transition-none ${briefOpen ? 'rotate-180' : ''}`} />
                {briefOpen ? t("ซ่อนโจทย์", "Hide brief") : t("อ่านโจทย์", "Read brief")}
              </Button>
            </div>
            <div id="sim-mission-brief" inert={!briefOpen} className={`grid transition-[grid-template-rows] duration-200 motion-reduce:transition-none ${briefOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
              <div className="min-h-0 overflow-hidden">
                <div className="rich border-t border-line px-3 py-3 text-sm leading-6 xl:max-h-[25svh] xl:overflow-y-auto" dangerouslySetInnerHTML={{ __html: sc.briefHtml }} />
                {sc.config.objects.filter((object) => object.type === 'waypoint').length > 1 && <p className="border-t border-line px-3 py-2 text-xs text-muted-foreground">เลขบนจุดใช้ดูตำแหน่งในสนาม เลือกผ่านจุดไหนก่อนก็ได้ ขอให้ผ่านครบตามโจทย์</p>}
              </div>
            </div>
          </div>
          <div data-tour="sim-stage-canvas" className="min-w-0 squircle-3xl border border-line bg-surface p-2 sm:p-3">
            <FlightRunner event={ev} code={code} config={config} scene={scene} maxPoints={max} bigPlay={false} blockCommandCounts={blockCommandCounts} fullHeightField dedicatedRemote={remoteOnly} onRadioModeChange={setRadioMode} controlsBlocked={panel !== null || payloadDialogOpen || tuningOpen || settingsOpen} onResult={onFlightResult} onCommandProgress={setActiveBlockCommand} onStart={() => setCanReload(false)} onFinish={onFinish} />
          </div>
          {sc.config.requiresPayload && <section ref={payloadPanel} className="grid gap-2 squircle-2xl border border-line bg-surface p-3" aria-label={t("เตรียมโดรน", "Prepare drone")} aria-keyshortcuts="Shift+S">{payloadControls}</section>}
          <Dialog open={payloadDialogOpen} onOpenChange={setPayloadDialogOpen}>
            <DialogContent data-payload-dialog overlayClassName="z-[150]" className="z-[151] sm:max-w-md" onKeyDown={event => event.stopPropagation()}>
              <DialogHeader><DialogTitle>{t("เตรียมโดรน", "Prepare drone")}</DialogTitle><DialogDescription>{t("กำหนดจำนวนบอลซ้าย–ขวา แล้วกดใส่บอล", "Select how many balls to load on each side.")}</DialogDescription></DialogHeader>
              <div className="grid gap-3">{payloadControls}</div>
              <Button onClick={() => setPayloadDialogOpen(false)}>{t("เสร็จแล้ว กลับสนาม", "Done")}</Button>
            </DialogContent>
          </Dialog>
        </section>
        {radioMode && <aside className="order-2 grid min-w-0 content-start gap-3 self-start xl:order-1" aria-label={t("คู่มือฝึกบิน", "Flight guide")}>
          <section className="grid gap-3 squircle-3xl border border-line bg-surface p-4">
            <h2 className="flex items-center gap-2 text-lg font-bold"><Gamepad2 aria-hidden className="size-5" />{t("ฝึกบินบังคับ", "Manual flight training")}</h2>
            <ol className="grid gap-2 text-sm">
              {[
                ['K1', t("สลับได้ระหว่างบิน", "Switch during flight"), t("เข้า Coding แล้วกด K2–K10 เพื่อเรียกฟังก์ชัน กด K1 อีกครั้งเพื่อบังคับต่อ · รีโมต RCSA E01 ใช้ปุ่มเปลี่ยนโหมดบนรีโมตแทน K1 และใช้ปุ่ม calibrate / takeoff แทน K2 / K8", "In coding mode, press K2–K10 to run a function, then press K1 to return to manual. On the RCSA E01 use the dedicated mode, calibration, and takeoff buttons.")],
                ['K2', t("ตั้งศูนย์", "Calibrate"), t("วางก้านไว้กลาง แล้วรอ 3 วินาที", "Center both sticks and wait 3 seconds.")],
                ['K8', t("ขึ้นบิน", "Take off"), t("ใบพัดเร่งรอบ 3 วินาที แล้วโดรนจึงยกตัว", "The propellers spin up for 3 seconds before takeoff.")],
              ].map(([key, title, detail]) => <li key={key} className="grid grid-cols-[auto_1fr] gap-2 squircle-xl border border-line bg-surface-2 p-2">
                <kbd className="self-start squircle-lg border border-line bg-surface px-2 py-1 font-mono text-xs font-bold">{key}</kbd>
                <div><p className="font-semibold">{title}</p><p className="text-xs leading-5 text-muted-foreground">{detail}</p></div>
              </li>)}
            </ol>
            <dl className="grid gap-2 border-t border-line pt-3 text-xs leading-5">
              <div><dt className="font-semibold">{t("ก้านซ้าย", "Left stick")}</dt><dd className="text-muted-foreground">{t("ขึ้น/ลงเปลี่ยนความสูง · ซ้าย/ขวาหมุนหัว", "Up and down change altitude. Left and right rotate the drone.")}</dd></div>
              <div><dt className="font-semibold">{t("ก้านขวา", "Right stick")}</dt><dd className="text-muted-foreground">{t("หน้า/หลัง/ซ้าย/ขวา ตามทิศที่หัวโดรนหันอยู่", "Move forward, backward, or sideways relative to the drone heading.")}</dd></div>
            </dl>
          </section>
          <section className="grid gap-2 squircle-3xl border border-line bg-surface p-4">
            <h2 className="text-sm font-bold">{t("โจทย์ฝึกแนะนำ", "Suggested practice")}</h2>
            {RADIO_COURSES.map(id => scenarios.find(scenario => scenario.slug === id)).filter(scenario => scenario !== undefined).map(scenario => (
              <Button key={scenario.slug} type="button" variant={scenario.slug === slug ? 'default' : 'outline'} aria-pressed={scenario.slug === slug}
                className="h-auto min-h-10 justify-start whitespace-normal text-left" onClick={() => pick(scenario.slug)}>{scenario.title}</Button>
            ))}
          </section>
        </aside>}
        <aside data-simulator-code hidden={radioMode} className={`order-2 ${radioMode ? 'hidden' : 'grid'} min-h-0 min-w-0 content-start gap-2 xl:order-1 xl:grid-rows-[minmax(0,1fr)] xl:overflow-hidden xl:pr-1`}>
          <section className="grid h-[38rem] min-h-[28rem] min-w-0 xl:h-full grid-rows-[auto_auto_minmax(0,1fr)] overflow-hidden squircle-3xl border border-line bg-surface xl:min-h-0" data-tour="sim-code" aria-label={t("โค้ดภารกิจ", "Mission code")}>
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
              <div className="min-w-0 flex-1"><h2 className="font-bold">{t("เขียนโค้ดภารกิจ", "Write mission code")}</h2><p data-sim-editor-help className="text-xs text-muted-foreground">{editorMode === 'blocks' ? 'Connect commands below a KEY block, then press that key to test.' : remoteOnly ? 'ผูก K2–K10 แล้วกดปุ่มบนรีโมทเมื่ออยู่ในโหมด Coding' : 'เขียนฟังก์ชัน → ผูก KEY → กดปุ่มใต้สนาม'}</p></div>
              {!remoteOnly && <Button className="min-h-10" data-sim-course>{t("ฝึกเขียนโค้ด", "Coding lessons")}</Button>}
              <KeyExamplePopover />
            </div>
            <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface-2 px-3 py-2">
        <div role="tablist" aria-label={t("รูปแบบการเขียนโปรแกรม", "Programming mode")} className="flex items-center gap-1 squircle-xl border border-line bg-surface p-1">
          <button type="button" role="tab" aria-selected={editorMode === 'blocks'} onClick={enterBlocks} className={`inline-flex h-8 items-center gap-1.5 squircle-lg px-3 text-sm font-semibold transition-colors ${editorMode === 'blocks' ? 'bg-brand-blue text-background' : 'hover:bg-surface-2'}`}><Blocks className="size-4" />{t("บล็อก", "Blocks")}</button>
          <button type="button" role="tab" aria-selected={editorMode === 'cpp'} onClick={() => setEditorMode('cpp')} className={`inline-flex h-8 items-center gap-1.5 squircle-lg px-3 text-sm font-semibold transition-colors ${editorMode === 'cpp' ? 'bg-brand-blue text-background' : 'hover:bg-surface-2'}`}><Braces className="size-4" /> C++</button>
        </div>
        <Button variant="outline" className="min-h-9" onClick={() => setTuningOpen(true)}>{t("ปรับจูนขั้นสูง", "Advanced tuning")}</Button>
        {edited && <Button variant="outline" onClick={resetCode}><RotateCcw className="size-4" />{t("คืนโค้ดตั้งต้น", "Restore starter code")}</Button>}
            </div>
            {editorMode === 'cpp'
              ? <div data-sim-editor className="grid min-h-0 min-w-0"><WorkspaceCodeEditor key={sc.slug} desktop={desktop} value={code} onChange={setCode} commands={commands} settings={settings} /></div>
              : blockProgram && blockProgramSlug === sc.slug
                ? <div className={`grid min-h-0 min-w-0 ${blockSkipped > 0 ? 'grid-rows-[auto_minmax(0,1fr)]' : 'grid-rows-[minmax(0,1fr)]'}`}>
                    {blockSkipped > 0 && <p role="status" className="border-b border-line bg-emphasis px-3 py-2 text-xs text-emphasis-foreground">นำเข้าเป็นบล็อกแล้ว ข้าม {blockSkipped} ส่วนที่ไม่มีบล็อกรองรับ โค้ด C++ ส่วนนั้นไม่ได้อยู่ในโปรแกรมบล็อก</p>}
                    <BlockProgramEditor key={`${sc.slug}-${blockRevision}`} program={blockProgram} activeCommand={activeBlockCommand} onChange={onBlockProgramChange} />
                  </div>
                : <div className="grid min-h-[26rem] place-items-center text-sm text-muted-foreground">{t("กำลังเตรียมโปรแกรมบล็อก…", "Loading block workspace…")}</div>}
          </section>

        </aside>
      </div>
      <nav data-simulator-mobile-nav aria-label={t("พื้นที่ Simulator", "Simulator workspace")} className="hidden shrink-0 grid-cols-2 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
        <button type="button" aria-current={mobilePanel === 'stage' ? 'page' : undefined} onClick={() => setMobilePanel('stage')} className={`flex min-h-14 touch-manipulation flex-col items-center justify-center gap-0.5 text-xs font-semibold ${mobilePanel === 'stage' ? 'text-brand-blue' : 'text-muted-foreground'}`}><Gamepad2 aria-hidden className="size-5" /><span>{t("สนามจำลอง", "Simulator")}</span></button>
        <button type="button" aria-current={mobilePanel === 'code' ? 'page' : undefined} onClick={() => setMobilePanel('code')} className={`flex min-h-14 touch-manipulation flex-col items-center justify-center gap-0.5 text-xs font-semibold ${mobilePanel === 'code' ? 'text-brand-blue' : 'text-muted-foreground'}`}><Braces aria-hidden className="size-5" /><span>{t("เขียนโค้ด", "Code")}</span></button>
      </nav>
      {!remoteOnly && qs.get('lesson') !== '1' && <Tour id="simulator-guide-v2" steps={SIM_TOUR} autoOpenImmediately trigger="[data-sim-guide]" allowTargetInteraction paused={panel === 'pick' || tuningOpen || payloadDialogOpen || settingsOpen} />}
      <TuningLab open={tuningOpen} onOpenChange={setTuningOpen} config={config} mission={code}
        onApply={sketch => {
          setEditorMode('cpp');
          setCode(sketch);
          setTuningOpen(false);
        }} />
      {!remoteOnly && <Tour id="sim-code-course" steps={CODE_COURSE} forceQuery="lesson" autoOpenImmediately startOnFocus="[data-sim-editor] .monaco-editor textarea" trigger="[data-sim-course]" allowTargetInteraction paused={tuningOpen || payloadDialogOpen || settingsOpen} />}
      <Dialog open={!!pendingBlockImport} onOpenChange={(open) => { if (!open) setPendingBlockImport(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("มีโค้ดบางส่วนที่แปลงเป็นบล็อกไม่ได้", "Some code cannot be converted to blocks.")}</DialogTitle>
            <DialogDescription>
              พบ {pendingBlockImport?.skipped ?? 0} ส่วนที่ยังไม่มีบล็อกตรงกัน หากไปต่อ ส่วนเหล่านี้จะไม่อยู่ใน workspace และโค้ดจะถูกสร้างใหม่จากบล็อก
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setPendingBlockImport(null)}>{t("กลับไปใช้ C++", "Keep C++")}</Button>
            <Button onClick={() => {
              if (!pendingBlockImport) return;
              useBlockProgram(pendingBlockImport.slug, pendingBlockImport.program, pendingBlockImport.skipped);
            }}>{t("ข้ามส่วนที่แปลงไม่ได้", "Skip unsupported code")}</Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={panel === 'pick'} onOpenChange={(open) => setPanel(open ? 'pick' : null)}>
        <DialogContent className="max-h-[90svh] w-[96vw] gap-4 overflow-y-auto p-4 sm:max-w-5xl sm:p-6">
          <DialogHeader><DialogTitle className="font-display text-2xl font-extrabold">{t("เลือกภารกิจ", "Choose mission")}</DialogTitle><DialogDescription>เพิ่งเริ่มเขียนโค้ด ให้เริ่มจาก 6 ด่านแรกด้านล่าง หรือค้นหาและกรองจากทั้งหมด กดการ์ดหนึ่งครั้งเพื่อเลือก</DialogDescription></DialogHeader>
          <section className="flex flex-wrap items-center gap-2 squircle-2xl border border-line bg-surface-2 px-3 py-2" aria-label={t("ภารกิจที่เลือกอยู่", "Selected mission")}>
            <p className="min-w-0 flex-1 text-sm"><span className="text-muted-foreground">{t("กำลังใช้", "Active")}</span><b>{sc.title}</b> · {localLevel(sc.level)}<span className="block text-xs text-muted-foreground">{pat?.label} · {ev.short}{max !== null ? ` · คะแนนเต็ม ${max}` : ''}{sc.config.pattern === 'grid5' ? ' · ฐาน C3 · 1 ช่อง = 1 เมตร' : ''}</span></p>
            <Button size="sm" className="min-h-9" onClick={() => setPanel(null)}>{t("ใช้ด่านนี้ต่อ", "Continue this mission")}</Button>
          </section>
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
            <input value={missionSearch} onChange={(e) => setMissionSearch(e.target.value)} placeholder={t("ค้นหาด่าน...", "Search missions…")} aria-label={t("ค้นหาภารกิจ", "Search missions")} className="h-10 min-w-0 squircle-xl border border-line bg-canvas px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-blue" />
            <select aria-label={t("กรองตามระดับ", "Filter by difficulty")} value={missionLevel} onChange={(e) => setMissionLevel(e.target.value)} className="h-10 squircle-xl border border-line bg-canvas px-3 text-sm"><option value="ทุกระดับ">{t("ทุกระดับ", "All levels")}</option>{LEVELS.map((level) => <option key={level} value={level}>{localLevel(level)}</option>)}</select>
            <select aria-label={t("กรองตามชนิดภารกิจ", "Filter by mission type")} value={missionType} onChange={(e) => setMissionType(e.target.value)} className="h-10 squircle-xl border border-line bg-canvas px-3 text-sm"><option value="ทุกประเภท">{t("ทุกประเภท", "All types")}</option>{categories.map((type) => <option key={type} value={type}>{typeLabel[type] ?? type}</option>)}</select>
          </div>
          {(() => {
            const card = (s: ScenarioView, n?: number) => {
              const selected = slug === s.slug;
              const best = progress[s.slug];
              return <button key={s.slug} type="button" aria-pressed={selected} onClick={() => pick(s.slug)} className={'grid min-w-0 grid-cols-[3rem_minmax(0,1fr)] items-center gap-2 squircle-2xl border p-2 text-left ' + (selected ? 'border-brand-blue bg-brand-blue/5' : 'border-line bg-surface hover:border-brand-blue hover:bg-surface-2')}>
                <ScenePreview config={s.config} className="size-12 squircle-xl" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold">{n ? `${n}. ` : ''}{s.title}</span>
                  <span className={'mt-1 inline-block squircle-xl px-2 py-0.5 text-xs font-medium ' + (LEVEL_TONE[s.level] ?? 'bg-surface-2 text-foreground')}>{localLevel(s.level)}</span>
                  <span className="rich mt-1 block line-clamp-2 text-xs leading-5 text-muted-foreground" dangerouslySetInnerHTML={{ __html: objectiveOf(s.briefHtml) }} />
                  <span className="mt-2 flex flex-wrap items-center justify-between gap-x-2 text-xs"><span className="font-semibold text-brand-blue">{selected ? t("กำลังใช้งาน", "Active") : t("เลือกด่านนี้ →", "Select mission →")}</span>{best !== undefined && <span className="text-muted-foreground">{t("✓ บินแล้ว", "✓ Completed")}{best > 0 ? ` · ${best} คะแนน` : ''}</span>}</span>
                </span>
              </button>;
            };
            const startList = START_HERE.map((id) => scenarios.find((s) => s.slug === id)).filter((s): s is ScenarioView => !!s);
            const showStart = !missionSearch && missionLevel === 'ทุกระดับ' && missionType === 'ทุกประเภท' && startList.length > 0;
            const rest = showStart ? filteredScenarios.filter((s) => !START_HERE.includes(s.slug)) : filteredScenarios;
            return <>
              {showStart && <section aria-label={t("เริ่มจากตรงนี้", "Start here")}><h3 className="mb-2 text-sm font-bold">{t("เริ่มจากตรงนี้ · เรียงจากง่ายไปยาก", "Start here · Easiest first")}</h3><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{startList.map((s, i) => card(s, i + 1))}</div></section>}
              <p className="text-sm text-muted-foreground">{showStart ? `ภารกิจอื่น ๆ ${rest.length} ด่าน` : `พบ ${filteredScenarios.length} ภารกิจ`}{t("· กดการ์ดหนึ่งครั้งเพื่อเลือก", "· Select a card to begin")}</p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{rest.map((s) => card(s))}</div>
            </>;
          })()}
        </DialogContent>
      </Dialog>
    </main></StudioLocaleContext.Provider>
  );
}
