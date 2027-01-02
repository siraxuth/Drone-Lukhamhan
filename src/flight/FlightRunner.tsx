'use client';

import { StudioSelect, StudioOption } from '@/studio/StudioSelect';
import { useStudioLocale } from '@/studio/studio-locale';

import { isTypingTarget } from '@/lib/typing-target';
import { evaluatePhysical } from '@/drone/evaluate';
import { simulatePhysical, createLivePhysical, type LivePhysical } from '@/drone/simulation';
import { DroneRuntimeContext } from '@/drone/DroneRuntime';
import { countsFor, EMPTY_PAYLOAD, PAYLOAD_CHANNELS, type GatePositions, type Payload } from './payload';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FieldLegend, FieldSet } from '@/components/ui/field';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { NO_MARKS, type LivePose, type Marks, type ShotHighlight, type ViewPreset, type WalkInput, type WalkPose } from '@/field/Field3D';
import { FieldPlan2D } from '@/field/FieldPlan2D';
import { DRONE_SIZE, launchFrameBars } from '@/field/layout';
import type { RuleEvent } from '@/rules/types';
import { detectQuality } from '@/scene/quality';
import { DRONE_MODEL, STUDIO_AIRFRAME, DRACO_DECODER_PATH } from '@/lib/drone-assets';
import { useGLTF, useTexture } from '@react-three/drei';
import { Box, CircleHelp, Footprints, Keyboard, Gamepad2, Braces, Layers, Lightbulb, Maximize2, Minimize2, PanelBottom, Pause, Play, RotateCcw, Ruler, Video, Volume2, VolumeX } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildConfig, toField } from './config';
import { flightMotion } from './visual-pose';
import { MatControls } from '@/field/MatControls';
import type { MatSpec } from '@/field/practice';
import { loadStage8 } from '@/studio/blue-stage8';
import { emptyMissionProgress, missionPoints, missionProgressAt, prepareMissionLoad } from './custom-mission';
import { bankDuelFlight, duelRawScore, stage8PracticeScore } from './duel-judge';
import { edgeDistance, RCSA_LEGS_CM } from './engine';
import { baseAt } from '@/lib/scenarios';
import type { FlightConfig } from './engine';
import type { SceneSpec } from '@/field/SceneObjects';
import { insideFootprint, frameAt, parse, simulate, TIME_LIMIT_MS, type Frame, type Result, type SimEvent } from './engine';
import { CEILING_LIGHTS_ON, LIGHTS_OFF, LIGHTS_ON, requiredLights, type CeilingLights, type FieldLights, type FlightAction, type FlightDifficulty, type FlightEnvironment, type ManualStick } from './environment';
import { TouchStick, TouchWalkControls } from './TouchControls';
import { EMPTY_PHONE_READOUT, RemotePanel } from './RemotePanel';
import { E01_LAND_HOLD_MS } from './remote-input';
import { PhoneRemoteHost } from './PhoneRemoteHost';
import { useTouchControls } from '@/hooks/use-touch-controls';
import type { CapturePhoneFrame } from './phone-remote';
import { NEUTRAL_STICK, RADIO_READY_MS } from './radio-physics';
import { WalkGuide } from './WalkGuide';
import { localPlacement, placementHeading, placementStep, restingLaunch, type LaunchPose } from './placement';
import { FlightAudio, type FlightAudioState } from './sound';
import { FieldMeasure } from './FieldMeasure';
import type { Measurement } from './measurements';
import { dimensionTargets } from '@/field/dimension-targets';

const Field3D = dynamic(() => import('@/field/Field3D'), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-sm text-muted-foreground">กำลังโหลดสนาม 3 มิติ…</div>,
});
/** ขาโดรนอยู่ต่ำกว่าจุดกึ่งกลางโมเดล 7.0 ซม. · แท่น Takeoff สูง 20 ซม. → โดรนจอดอยู่บนแท่น ไม่จมพื้น */
const LEG = 0.0702;
const PAD = 0.2;
const REST = PAD + LEG;
const PICKUP_DISTANCE_M = 1.5;
const LAUNCH_FRAME = launchFrameBars();
const SingleGate = dynamic(()=>import('@/studio/SingleGate').then(m=>m.SingleGate),{ssr:false});
const GateAssembly = dynamic(()=>import('@/field/GateAssembly'),{ssr:false});
const DIFFICULTY_OPTIONS = [
  { id: 'easy', label: ['ง่าย', 'Easy'], tip: ['บินตรงตามระยะที่สั่ง ไม่มีความคลาดสะสมและไม่ไหลต่อหลังหยุด', 'Fly the commanded distance and stop without drift.'] },
  { id: 'medium', label: ['ปานกลาง', 'Medium'], tip: ['มีลมอ่อนพัดเป็นช่วง ๆ เผื่อระยะเร่ง เบรก และความสูงเล็กน้อย', 'Allow for light gusts, acceleration, braking, and slight altitude and position errors.'] },
  { id: 'hard', label: ['ยาก', 'Hard'], tip: ['ใช้ความคลาดเดิมทุกเที่ยว เปลี่ยนจุดอ้างอิงเล็กน้อยตอนขึ้นบิน แสงและเงายังมีผล', 'Repeatable bias with a small takeoff offset. Lighting and shadows still matter.'] },
] as const;
const VIEWS: Array<{ id: ViewPreset; label: [string, string]; Icon: typeof Video }> = [
  { id: 'arena', label: ['ทั้งสนาม', 'Arena view'], Icon: Box },
  { id: 'chase', label: ['ตามโดรน', 'Follow drone'], Icon: Video },
  { id: 'top', label: ['มองจากบน', 'Top view'], Icon: Layers },
  { id: 'walk', label: ['เดินในสนาม', 'Walk around'], Icon: Footprints },
];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const fmtTime = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}.${Math.floor((ms % 1000) / 100)}`;

type Props = {
  event: RuleEvent;
  code: string;
  /** ปุ่มเล่นใหญ่ตรงกลางสนามเมื่อยังไม่เคยเล่น */
  bigPlay?: boolean;
  onResult?: (r: Result | null) => void;
  /** Active source command while the flight animation is playing. */
  onCommandProgress?: (focus: { key: number; line: number } | null) => void;
  /** เรียกเมื่อโดรนบินเริ่ม/จบ */
  onStart?: () => void;
  onFinish?: (r: Result) => void;
  /** คำที่ใช้บนปุ่ม */
  playLabel?: string;
  simpleControls?: boolean;
  previewKey?: number;
  blockCommandCounts?: Readonly<Partial<Record<number, number>>>;
  remoteKeys?: number[];
  initialView?: ViewPreset;
  focusPlay?: boolean;
  /** โจทย์ฝึก: ตั้งค่าเอนจินและวัตถุบนสนามเอง (ไม่ใส่ = สนามแข่งจริงตามประเภท) */
  config?: FlightConfig;
  scene?: Pick<SceneSpec, 'pattern' | 'objects' | 'start' | 'base' | 'mat' | 'takeoffHoop'>;
  /** คะแนนเต็มที่โชว์ (undefined = ตามกติกาของประเภท, null = ไม่โชว์คะแนนเต็ม) */
  maxPoints?: number | null;
  /** ขยายสนามจริงให้สูงประมาณครึ่งจอในหน้า Simulator */
  fullHeightField?: boolean;
  controlsBlocked?: boolean;
  dedicatedRemote?: boolean;
  /** Simplified Studio preview: physical USB only, no phone or in-field placement controls. */
  studioMode?: boolean;
  /** Keep K1 available as a program key instead of reserving it for mode switching. */
  remoteKey1ModeSwitch?: boolean;
  onRadioModeChange?: (manual: boolean) => void;
};

/**
 * เครื่องเล่นการบินจำลอง: รันโค้ดผ่าน engine แล้วเล่นบนสนาม 3 มิติ พร้อมเสียง
 * ใช้ทั้งหน้า /field (เดโมโค้ดตัวอย่าง) และ /simulator (โค้ดที่ผู้ใช้เขียนเอง)
 */
export function FlightRunner({ event, code, bigPlay = true, onResult, onCommandProgress, onStart, onFinish, playLabel: requestedPlayLabel, simpleControls = false, config, scene: originalScene, maxPoints, previewKey, blockCommandCounts, remoteKeys, initialView, focusPlay, fullHeightField = false, controlsBlocked = false, dedicatedRemote = false, studioMode = false, remoteKey1ModeSwitch = true, onRadioModeChange }: Props) {
  const t = useStudioLocale();
  const playLabel = requestedPlayLabel ?? t("เริ่มจำลองการบิน", "Start simulation");
  const touchControls = useTouchControls();
  const [override, setOverride] = useState<{ source: typeof originalScene; mat?: MatSpec }>();
  const scene = useMemo(() => !override || override.source !== originalScene ? originalScene :
    { ...(originalScene ?? { pattern: 'standard' as const, objects: [] }), mat: override.mat }, [originalScene, override]);
  const [launchChoice, chooseLaunch] = useState<{ scene: typeof originalScene; id: string }>();
  const launchId = launchChoice && launchChoice.scene === originalScene ? launchChoice.id : '';
  const cfg = useMemo(() => {
    const base = config ?? buildConfig(event.id);
    const extra = base.platforms.find(p => p.padRole === 'takeoff' && p.id === launchId);
    return { ...base, start: extra ? { x: extra.x, y: extra.y } : fullHeightField && base.padAt ? base.padAt : base.start,
      fieldSize: scene?.mat ? { width: scene.mat.width, length: scene.mat.length } : base.fieldSize };
  }, [config, event.id, fullHeightField, scene, launchId]);
  const flightLimit = cfg.missionRules ? cfg.missionRules.seconds * 1000 : cfg.duel ? (cfg.duel.seconds??180)*1000 : TIME_LIMIT_MS;
  const launchPads = cfg.duel ? [] : cfg.platforms.filter(p => p.padRole === 'takeoff');
  const twinRig = cfg.missionRules ? 'dual' : cfg.practiceI2 ? 'i2' : cfg.stage8Rig;
  const bottom = twinRig || cfg.bareAirframe ? RCSA_LEGS_CM / 100 : LEG;
  const launchHeight = cfg.duel ? cfg.platforms.find(p=>p.team===cfg.duel?.side&&p.padRole==='takeoff')?.height : launchPads.find(p => p.id === launchId)?.height;
  const initialPayload = cfg.initialPayload;
  const payloadRef = useRef(initialPayload);
  payloadRef.current = initialPayload;
  // จุดวางโดรนตอนเริ่ม (ตามโจทย์) · สูงเท่าแท่น 20 ซม. ถ้าเริ่มบนฐาน ไม่งั้นเริ่มบนพื้น
  const { HOME, IDLE } = useMemo(() => {
    const st = { ...toField(cfg.start.x, cfg.start.y), yaw: cfg.startYaw ?? 0 };
    const pb = scene ? baseAt(scene) : { x: 0, y: 0 };
    const onBase = !!pb && Math.abs(pb.x - st.x) <= 0.75 && Math.abs(pb.y - st.y) <= 0.75;
    const alt = launchHeight !== undefined ? bottom + launchHeight / 100 : onBase ? REST : LEG;
    return { HOME: { x: st.x, y: st.y, yaw: st.yaw, alt }, IDLE: { x: st.x, y: st.y, alt, yaw: st.yaw, pitch: 0, roll: 0, spin: 0 } as LivePose };
  }, [scene, cfg.start.x, cfg.start.y, cfg.startYaw, launchHeight, bottom]);
  const [preparingPhysics,setPreparingPhysics]=useState(false);
  const physicsGeneration=useRef(0);const livePhysics=useRef<LivePhysical|null>(null);const physicsPending=useRef(false);const livePhysicsTerminal=useRef(false);
  useEffect(()=>()=>{physicsGeneration.current++;livePhysics.current?.dispose();},[]);
  const [result, setResult] = useState<Result | null>(null);
  const [plannedResult, setPlannedResult] = useState<Result | null>(null);
  const [flightSeed, setFlightSeed] = useState(0);
  const [difficulty, setDifficulty] = useState<FlightDifficulty>(cfg.duel ? 'easy' : 'medium');
  const [chosenLights, setLights] = useState<FieldLights>(LIGHTS_OFF);
  const [ceilingLights, setCeilingLights] = useState<CeilingLights>(CEILING_LIGHTS_ON);
  const lights = useMemo(() => requiredLights(difficulty, chosenLights), [difficulty, chosenLights]);
  const lightsLocked = difficulty === 'hard';
  const [launch, setLaunch] = useState<LaunchPose | null>(null);
  const flightLaunch = useRef<LaunchPose | undefined>(undefined);
  const [walkPosition, setWalkPosition] = useState({ x: 0, y: -4.45, yaw: 0, pitch: -14 });
  const [radioMode, setRadioMode] = useState(dedicatedRemote);
  /** Mode reported by the E01 remote; null for every other input. */
  const [e01Manual, setE01Manual] = useState<boolean | null>(null);
  const landHeldSince = useRef(0);
  const [radioSetup, setRadioSetup] = useState(dedicatedRemote);
  const keyboardRun = useRef(false);
  const [hardwareConnected, setHardwareConnected] = useState(false);
  const [phoneConnected, setPhoneConnected] = useState(false);
  const phoneLinked = useRef(false);
  const phoneReadout = useRef(EMPTY_PHONE_READOUT);
  const capturePhone = useRef<CapturePhoneFrame | null>(null);
  const usbLinked = useRef(false);
  const [calibration, setCalibration] = useState<'idle' | 'running' | 'ready'>('idle');
  const [radioCalibrated, setRadioCalibrated] = useState(false);
  const calibrationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const radioRun = useRef(false);
  const radioEnding = useRef(false);
  const lastRadioAction = useRef<FlightAction | undefined>(undefined);
  const [remoteManual, setRemoteManual] = useState(false);
  const [remoteOpen, setRemoteOpen] = useState(false);
  const [lightsOpen, setLightsOpen] = useState(false);
  const [rescued, setRescued] = useState(false);
  const [rescuePose, setRescuePose] = useState<LivePose | null>(null);
  const [emergencyRequested, setEmergencyRequested] = useState(false);
  const [emergencyLanded, setEmergencyLanded] = useState(false);
  const [needsPlacementAfterRecovery, setNeedsPlacementAfterRecovery] = useState(false);
  const [rescueStatus, setRescueStatus] = useState('');
  const [hazard, setHazard] = useState('');
  const [scoreCarry, setScoreCarry] = useState(0);
  const [timeCarry, setTimeCarry] = useState(0);
  const [standby, setStandby] = useState(false);
  const [replaying, setReplaying] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState(0);
  const ledEvents = useMemo(() => result?.events.filter(event => event.actuation?.type === 'led'), [result]);
  const currentLed = ledEvents?.findLast(event => event.t <= now)?.actuation;
  const ledRgb = currentLed?.type === 'led' ? currentLed.rgb : undefined;
  const [done, setDone] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [measureOpen, setMeasureOpen] = useState(false);
  const [showDimensions, setShowDimensions] = useState(false);
  const [dimensionFromId, setDimensionFromId] = useState('start');
  const [dimensionToId, setDimensionToId] = useState('');
  const [measurements, setMeasurements] = useState<Measurement[]>([{ id: 1, kind: 'distance', points: [] }]);
  const [activeMeasureId, setActiveMeasureId] = useState(1);
  const [view, setView] = useState<ViewPreset>(initialView ?? (bigPlay && !previewKey ? 'top' : 'chase'));
  const [marks, setMarks] = useState<Marks>(NO_MARKS);
  const [highlight, setHighlight] = useState<ShotHighlight>(null);
  const [shotCallout, setShotCallout] = useState<{ id: number; ok: boolean; points: number; target?: string } | null>(null);
  const [popCallout, setPopCallout] = useState<{ id: number; points: number; target: string } | null>(null);
  const [dropCallout, setDropCallout] = useState<{ id: number; points: number; balls: number; target: string } | null>(null);
  const dropSequence = useRef(0);
  const [landingCallout, setLandingCallout] = useState<{ id: number; points: number; target: string } | null>(null);
  const [log, setLog] = useState<SimEvent[]>([]);
  const [muted, setMuted] = useState(false);
  const [soundState, setSoundState] = useState<FlightAudioState>('idle');
  const [supports3d, setSupports3d] = useState(false);
  const [mode, setMode] = useState<'pending' | '2d' | '3d'>('pending');
  useEffect(() => {
    if (!initialView && !studioMode && scene?.objects.some(o => o.type === 'pad' ? o.role === 'reload' : o.type === 'platform' && o.reload)) setView('arena');
  }, [scene, initialView]);
  const [expanded, setExpanded] = useState(false);
  const [showMissionDock, setShowMissionDock] = useState(true);

  useEffect(() => {
    if (controlsBlocked) walkInputRef.current = { forward: 0, right: 0, lookX: 0, lookY: 0 };
  }, [controlsBlocked]);
  const [walkGuideOpen, setWalkGuideOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [draftLaunch, setDraftLaunch] = useState<LaunchPose | null>(null);
  const [keyPickerOpen, setKeyPickerOpen] = useState(false);
  const [low, setLow] = useState(true);
  const [pose2d, setPose2d] = useState(HOME);
  const [holdKey, setHoldKey] = useState(0);
  const [loaded, setLoaded] = useState<Payload>(initialPayload ?? EMPTY_PAYLOAD);
  const [reloadPrompt, setReloadPrompt] = useState<Payload | null>(null);
  const [reloadOpen, setReloadOpen] = useState(false);
  const [reloadDraft, setReloadDraft] = useState({ left: 0, right: 0 });
  const pendingLoad = useRef<Payload | null>(null);
  const [loadedAt, setLoadedAt] = useState<string | null>(null);
  const [rightAngle,setRightAngle] = useState(cfg.fan?.closed??90);
  const [tubeStock,setTubeStock]=useState<number[]>();
  const [gateAngle,setGateAngle]=useState(cfg.fan?.closed??90);
  const [showGates,setShowGates]=useState(false);
  const [gatePositions, setGatePositions] = useState<GatePositions>({});
  const [holding, setHolding] = useState(false);
  const [manualActive, setManualActive] = useState(true);
  const [activeKey, setActiveKey] = useState<number | null>(null);
  const activeKeyRef = useRef<number | null>(null);
  const pendingKeyTap = useRef<{ key: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  useEffect(() => () => { if (pendingKeyTap.current) clearTimeout(pendingKeyTap.current.timer); pendingKeyTap.current = null; }, [code]);
  const commandFocusRef = useRef<{ key: number; line: number } | null>(null);

  const poseRef = useRef<LivePose>({ ...IDLE });
  const beforePlacementRef = useRef<LivePose>({ ...IDLE });
  const placementReturnViewRef = useRef<ViewPreset>('walk');
  const walkPoseRef = useRef<WalkPose>({ x: 0, y: -4.45, yaw: 0, pitch: -14 });
  const walkInputRef = useRef<WalkInput>({ forward: 0, right: 0, lookX: 0, lookY: 0 });
  const lastWalkRef = useRef({ x: 0, y: -4.45 });
  const stickRef = useRef<ManualStick>({ forward: 0, right: 0, up: 0, yaw: 0 });
  const actionsRef = useRef<FlightAction[]>([]);
  const completedRef = useRef<NonNullable<FlightEnvironment['completed']>>({ balls: [], balloons: [], platforms: [], boards: [], visits: [] });
  const actionHistoryRef = useRef<FlightAction[][]>([]);
  const carryMarksRef = useRef<Marks>(NO_MARKS);
  const ballSounds = useRef<{ at: number; basket: boolean; gain: number }[]>([]);
  const lastRecomputeRef = useRef(0);
  const replayRef = useRef(false);
  const playheadRef = useRef(0);
  const shotSequence = useRef(0);
  const popSequence = useRef(0);
  const landingSequence = useRef(0);
  const audio = useRef<FlightAudio | null>(null);
  const run = useRef<{ t: number; last: number; raf: number; fired: number; count: ReturnType<typeof setInterval> | undefined; spin: number; prev: { x: number; y: number }; speed: number; uiAt: number; airborne: boolean }>({ t: 0, last: 0, raf: 0, fired: 0, count: undefined, spin: 0, prev: { x: 0, y: 0 }, speed: 0, uiAt: 0, airborne: false });
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (fn: () => void, ms: number) => { timers.current.push(setTimeout(fn, ms)); };
  const resultRef = useRef<Result | null>(null);
  const finishedResultRef = useRef<Result | null>(null);
  const seedRef = useRef(0);
  const replayPayloadRef = useRef<Payload | null>(null);
  const remainingPayloadRef = useRef<Payload | null>(null);
  const speedRef = useRef(1);
  speedRef.current = speed;
  const { calls: directCommands, keyBindings: parsedBindings, errors: codeErrors } = useMemo(() => parse(code, cfg.style ?? 'any'), [code, cfg.style]);
  const keyBindings = useMemo(() => blockCommandCounts
    ? parsedBindings.filter(({ key }) => (blockCommandCounts[key] ?? 0) > 0)
    : parsedBindings, [blockCommandCounts, parsedBindings]);
  const environmentOf = useCallback((actions: FlightAction[] = actionsRef.current): FlightEnvironment => ({
    difficulty, lights, ceilingLights, actions, radio: radioRun.current,
    radioUntilMs: Math.max(RADIO_READY_MS + 200, run.current.t + (radioEnding.current ? 10_000 : 1800)),
    launch: flightLaunch.current, timeLimitMs: flightLimit - timeCarry, completed: completedRef.current }), [difficulty, lights, ceilingLights, timeCarry, flightLimit]);
  const groundAltitudeAt = useCallback((x: number, y: number) => {
    const pad = cfg.padAt === undefined ? cfg.start : cfg.padAt;
    const onPad = !!pad && Math.abs(x - pad.x) <= cfg.pad.half && Math.abs(y - pad.y) <= cfg.pad.half;
    const platform = cfg.platforms.find(p => insideFootprint(p, x, y));
    return Math.max(onPad && !cfg.duel ? REST : bottom, platform ? bottom + (platform.height ?? 20) / 100 : bottom);
  }, [cfg,bottom]);
  const openWalkGuide = useCallback(() => {
    if (document.pointerLockElement) document.exitPointerLock();
    setKeyPickerOpen(false);
    setLightsOpen(false);
    walkInputRef.current = { forward: 0, right: 0, lookX: 0, lookY: 0 };
    setWalkGuideOpen(true);
  }, []);
  const closeWalkGuide = useCallback(() => {
    setWalkGuideOpen(false);
  }, []);
  const cancelPlacement = useCallback(() => {
    setPlacing(false);
    setDraftLaunch(null);
    setRescueStatus('');
    poseRef.current = { ...beforePlacementRef.current };
    setPose2d({ x: poseRef.current.x, y: poseRef.current.y, yaw: poseRef.current.yaw, alt: poseRef.current.alt });
    setView(placementReturnViewRef.current);
  }, []);
  const chooseView = useCallback((next: ViewPreset) => {
    if (placing || rescued) return;
    if (document.pointerLockElement) document.exitPointerLock();
    setKeyPickerOpen(false);
    setView(next);
    if (next !== 'walk' || !fullHeightField) return;
    setExpanded(true);
    if (view !== 'walk' && !dedicatedRemote) openWalkGuide();
  }, [fullHeightField, openWalkGuide, view, dedicatedRemote, rescued, placing]);

  useEffect(() => {
    const q = detectQuality();
    setLow(q !== 'high');
    setSupports3d(q !== 'off');
    setMode(q === 'off' ? '2d' : '3d');
    if (q !== 'off') {
      useGLTF.preload((studioMode ? STUDIO_AIRFRAME : DRONE_MODEL)[q], DRACO_DECODER_PATH);
      useTexture.preload(q === 'high' ? '/field/mat-2048.webp' : '/field/mat-1024.webp');
    }
    try { setMuted(localStorage.getItem('flight-muted') === '1'); } catch { /* ไม่มี storage ก็ไม่เป็นไร */ }
    return () => {
      cancelAnimationFrame(run.current.raf);
      clearInterval(run.current.count);
      timers.current.forEach(clearTimeout);
      if (calibrationTimer.current) clearTimeout(calibrationTimer.current);
      audio.current?.dispose();
    };
  }, []);

  useEffect(() => {
    if (previewKey !== undefined) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (walkGuideOpen) { closeWalkGuide(); return; }
        if (lightsOpen) { setLightsOpen(false); return; }
        if (placing) { cancelPlacement(); return; }
        if (keyPickerOpen) { setKeyPickerOpen(false); return; }
        if (document.pointerLockElement) { document.exitPointerLock(); return; }
        setExpanded(false);
        return;
      }
      if (isTypingTarget(event.target)) return;
      if (!dedicatedRemote && event.code === 'KeyH' && !event.ctrlKey && !event.metaKey && fullHeightField && mode === '3d') {
        event.preventDefault(); openWalkGuide(); return;
      }
      if (event.code === 'KeyX' && event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey) {
        event.preventDefault();
        if (document.pointerLockElement) document.exitPointerLock();
        setLightsOpen(false);
        setExpanded((current) => !current);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dedicatedRemote, previewKey, walkGuideOpen, lightsOpen, placing, keyPickerOpen, cancelPlacement, closeWalkGuide, fullHeightField, mode, openWalkGuide]);

  const snd = () => (audio.current ??= new FlightAudio());
  const startSound = (silent: boolean) => {
    const sound = snd();
    sound.setMuted(silent);
    if (!silent) sound.start(setSoundState);
    return sound;
  };

  const reset = useCallback(() => {
    if (pendingKeyTap.current) clearTimeout(pendingKeyTap.current.timer);
    pendingKeyTap.current = null;
    physicsGeneration.current++;livePhysics.current?.dispose();livePhysics.current=null;physicsPending.current=false;setPreparingPhysics(false);
    cancelAnimationFrame(run.current.raf);
    clearInterval(run.current.count);
    timers.current.forEach(clearTimeout); timers.current = [];
    audio.current?.stopMotor();
    if (calibrationTimer.current) clearTimeout(calibrationTimer.current);
    calibrationTimer.current = null;
    setCalibration('idle');
    setRadioCalibrated(false);
    keyboardRun.current = false;
    radioRun.current = false;
    radioEnding.current = false;
    resultRef.current = null;
    finishedResultRef.current = null;
    flightLaunch.current = undefined;
    Object.assign(run.current, { t: 0, fired: 0, count: undefined, spin: 0, speed: 0, airborne: false });
    poseRef.current = { ...IDLE };
    beforePlacementRef.current = { ...IDLE };
    playheadRef.current = 0;
    shotSequence.current = 0;
    popSequence.current = 0;
    landingSequence.current = 0;
    setReloadPrompt(null); setReloadOpen(false);
    pendingLoad.current = null; setLoadedAt(null); setPose2d(HOME); setResult(null); setPlannedResult(null); setPlaying(false); setDone(false); setNow(0); setMarks(NO_MARKS); setHighlight(null); setShotCallout(null); setPopCallout(null); setDropCallout(null); setLandingCallout(null); setLog([]); setHolding(false); setLoaded(payloadRef.current ?? EMPTY_PAYLOAD); setGatePositions({}); setRightAngle(cfg.fan?.closed??90); setGateAngle(cfg.fan?.closed??90); setTubeStock(undefined); setManualActive(true); setActiveKey(null);
    activeKeyRef.current = null;
    commandFocusRef.current = null;
    onCommandProgress?.(null);
    onResult?.(null);
    actionsRef.current = [];
    completedRef.current = { balls: [], balloons: [], platforms: [], boards: [], visits: [] };
    actionHistoryRef.current = [];
    carryMarksRef.current = NO_MARKS;
    ballSounds.current = [];
    stickRef.current = { forward: 0, right: 0, up: 0, yaw: 0 };
    const startY = -Math.min(4.45, (scene?.mat?.length ?? 10) / 2 - 0.28);
    walkPoseRef.current = { x: 0, y: startY, yaw: 0, pitch: -14 };
    walkInputRef.current = { forward: 0, right: 0, lookX: 0, lookY: 0 };
    lastWalkRef.current = { x: 0, y: startY };
    setWalkPosition({ ...walkPoseRef.current });
    replayRef.current = false;
    setLaunch(null); setRemoteManual(false); setRemoteOpen(false); setLightsOpen(false); setRescued(false); setRescuePose(null); setEmergencyRequested(false); setEmergencyLanded(false); setNeedsPlacementAfterRecovery(false); setRescueStatus(''); setHazard(''); setScoreCarry(0); setTimeCarry(0); setStandby(false); setReplaying(false); setPlacing(false); setDraftLaunch(null); setKeyPickerOpen(false);
  }, [onCommandProgress, onResult, HOME, IDLE, scene]);
  useEffect(() => {
    if (!fullHeightField || previewKey !== undefined || walkGuideOpen) return;
    const onRestart = (event: KeyboardEvent) => {
      if (event.code !== 'KeyR' || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
      if (isTypingTarget(event.target)) return;
      if (!resultRef.current && !placing && !launch && !standby && !needsPlacementAfterRecovery) return;
      event.preventDefault();
      reset();
    };
    window.addEventListener('keydown', onRestart);
    return () => window.removeEventListener('keydown', onRestart);
  }, [fullHeightField, previewKey, walkGuideOpen, placing, launch, standby, needsPlacementAfterRecovery, reset]);

  // Editing the next key must not move a parked drone or interrupt the current flight.
  const codeForReset = fullHeightField ? '' : code;
  useEffect(() => {
    reset();
    seedRef.current = 0;
    replayPayloadRef.current = null;
    remainingPayloadRef.current = null;
  }, [event.id, codeForReset, scene, reset]);

  // สะท้อนจำนวนสัมภาระที่เตรียมจากแผงด้านข้าง โดยไม่ล้างผลเที่ยวบินที่เพิ่งจบ
  useEffect(() => { if (!cfg.stage8Rig) setLoaded(initialPayload ?? EMPTY_PAYLOAD); }, [initialPayload, cfg.stage8Rig]);

  useEffect(() => {
    if (!standby) return;
    const interval = setInterval(() => setTimeCarry(value => Math.min(flightLimit, value + 100)), 100);
    return () => clearInterval(interval);
  }, [standby, flightLimit]);

  const fire = useCallback((e: SimEvent, r: Result) => {
    const a = audio.current;
    const sp = speedRef.current;
    setLog((l) => [...l, e]);
    if(e.tubeStock)setTubeStock(e.tubeStock);
    if (e.kind === 'takeoff') { run.current.airborne = true; a?.sfx('takeoff'); }
    else if (e.kind === 'land') {
      run.current.airborne = false;
      if (cfg.rcsa2027) a?.contact();
      else a?.sfx('land');
      if (e.ok && e.points) {
        a?.ting(0);
        const id = ++landingSequence.current;
        setLandingCallout({ id, points: e.points, target: e.id === 'pad' ? t("แท่น Takeoff", "Takeoff pad") : (e.id ?? 'แท่นวงกลม') });
        later(() => setLandingCallout((current) => current?.id === id ? null : current), 1300 / sp);
      }
      if (e.id === 'pad' && r.stopTime !== null) later(() => a?.sfx('win'), 1300 / sp);
    }
    else if (e.kind === 'info' && e.id === 'load') {
      // แสดงจำนวนบอลเพิ่มทีละลูกตลอดช่วงบรรจุ
      a?.sfx('load');
      const dur = (e.dur ?? 4000) / sp;
      setLoaded({ L: 0, R: 0 });
      const total = 40;
      for (let i = 1; i <= total; i++) later(() => setLoaded({ L: Math.min(20, i), R: Math.max(0, i - 20) }), (dur * 0.12) + ((dur * 0.8) * i) / total);
      for (let i = 0; i < 8; i++) later(() => a?.ting(i, true), dur * 0.15 + (dur * 0.75 * i) / 8);
    }
    else if (e.kind === 'info' && e.id === 'reload' && e.payload) {
      setLoaded(e.payload);
      a?.sfx('load');
      setRescueStatus(e.text);
      later(() => setRescueStatus(current => current === e.text ? '' : current), 1800 / sp);
    }
    else if (e.kind === 'info' && e.id === 'turn') {
      // โดรนหมุนตามเฟรมจากเอนจิน
      a?.sfx('load');
    }
    else if (e.kind === 'hold') {
      a?.sfx('hold');
      setHoldKey((k) => k + 1); setHolding(true);
      later(() => setHolding(false), (e.dur ?? 1200) / sp);
    }
    else if (e.kind === 'beep') a?.sfx('beep', e.n ?? 1);
    else if (e.kind === 'servo') {
      if (cfg.rcsa2027 && e.actuation?.type === 'servo') a?.servo();
      if (e.gatePositions) setGatePositions(e.gatePositions);
      if(e.gateDegrees?.[4]!==undefined)setRightAngle(e.gateDegrees[4]);
      if(e.gateDegrees?.[1]!==undefined)setGateAngle(e.gateDegrees[1]);
    }
    else if (e.kind === 'drop') {
      if (e.payload) setLoaded(e.payload);
      if (cfg.rcsa2027 && e.at) {
        const platform = cfg.platforms.find(pad => pad.id === e.id);
        const origin = toField(e.at.x, e.at.y);
        const center = platform ? toField(platform.x, platform.y) : origin;
        const height = platform ? 0.02 : 0;
        const releaseHeight = Math.max(height, e.at.z / 100 - 0.04);
        const yaw = frameAt(r.frames, e.t).yaw * Math.PI / 180;
        const fallMs = Math.sqrt(2 * (releaseHeight - height) / 9.81) * 1000;
        const count = e.n ?? 1;
        const step = Math.min(30, (e.dur ?? 80) / count);
        const balls = Array.from({ length: count }, (_, i) => {
          const angle = (i + e.t) * 2.399963;
          const radius = (platform ? platform.r / 100 - 0.04 : 0.3) * (0.22 + 0.66 * ((i % 11) / 10));
          const side = i < (e.from?.L ?? 0) ? -1 : 1;
          return {
            x: center.x + Math.cos(angle) * radius,
            y: center.y + Math.sin(angle) * radius,
            height,
            fall: {
              x: origin.x + 0.11 * side * Math.cos(yaw),
              y: origin.y - 0.11 * side * Math.sin(yaw),
              height: releaseHeight,
              at: e.t + i * step,
              ms: fallMs,
            },
          };
        });
        setMarks(m => ({ ...m, balls: [...m.balls, ...balls] }));
        for (const [index, ball] of balls.entries()) {
          const at = ball.fall.at + fallMs;
          ballSounds.current.push({ at, basket: !!platform, gain: count > 4 ? 0.68 : 1 });
          if (index % 3 === 0) ballSounds.current.push({ at: at + 130, basket: !!platform, gain: 0.33 });
        }
        ballSounds.current.sort((left, right) => left.at - right.at);
        if (e.ok && platform) {
          later(() => {
            const id = ++dropSequence.current;
            setDropCallout({ id, points: e.points ?? 0, balls: e.creditedBalls ?? count, target: platform.id });
            later(() => setDropCallout(current => current?.id === id ? null : current), 1300 / sp);
          }, (fallMs + (count - 1) * step) / sp);
        }
        return;
      }
      if (!e.ok || !e.at) { a?.sfx('miss'); return; }
      // ปล่อยบอลทีละลูกตลอดช่วงเวลาที่ปล่อย: ลูกละหนึ่ง "ติ๊ง" ไล่โน้ตขึ้น (ค่อยๆ เบาเมื่อลูกเยอะ)
      const p = cfg.platforms.find((q) => q.id === e.id);
      const c = p ? toField(p.x, p.y) : toField(e.at.x, e.at.y);
      const n = e.n ?? 1, gap = (e.dur ?? 300) / Math.max(1, n);
      // คะแนนเด้งเมื่อบอลชุดนี้ตกถึงแท่นครบ
      later(() => {
        const id = ++dropSequence.current;
        setDropCallout({ id, points: e.points ?? 0, balls: e.creditedBalls ?? n, target: p?.id ?? e.id ?? '' });
        later(() => setDropCallout((current) => current?.id === id ? null : current), 1300 / sp);
      }, ((n - 1) * gap + 300) / sp);
      for (let i = 0; i < n; i++) {
        later(() => {
          const ang = (i / Math.max(1, n)) * Math.PI * 7;
          const rr = 0.08 + 0.3 * Math.sqrt((i % 20) / 20);
          setMarks((m) => ({ ...m, balls: [...m.balls, { x: c.x + Math.cos(ang) * rr, y: c.y + Math.sin(ang) * rr, height: (p?.height ?? 20) / 100 }] }));
          if (n <= 4) { a?.sfx('drop'); a?.ting(i); } else { if (i % 2 === 0) a?.ting(i, true); if (i % 4 === 0) a?.sfx('drop'); }
        }, (i * gap + 260) / sp); // ลูกบอลใช้เวลาตกลงถึงแท่น ~0.26 วินาที
      }
    } else if (e.kind === 'pop') {
      if (e.ok && e.id) {
        a?.sfx('pop'); later(() => a?.ting(2), 90);
        setMarks((m) => ({ ...m, popped: [...m.popped, e.id as string] }));
        const id = ++popSequence.current;
        setPopCallout({ id, points: e.points ?? 5, target: e.id });
        later(() => setPopCallout((current) => current?.id === id ? null : current), 1100 / sp);
      } else a?.sfx('miss');
    } else if (e.kind === 'shot' || e.kind === 'shot_b') {
      if (e.payload) setLoaded(e.payload);
      a?.sfx('shot');
      later(() => a?.sfx(e.ok ? 'hit' : 'miss', e.points ?? 0), 220 / sp);
      if (e.at && e.to) {
        const f = toField(e.at.x, e.at.y), t = toField(e.to.x, e.to.y);
        const mount = e.kind === 'shot_b' ? 'back' : 'front';
        const yaw = frameAt(r.frames, e.t).yaw * Math.PI / 180;
        const side = mount === 'front' ? 1 : -1;
        const from: [number, number, number] = [f.x + Math.sin(yaw) * side * 0.085, f.y + Math.cos(yaw) * side * 0.085, e.at.z / 100 + 0.065];
        const id = ++shotSequence.current;
        setHighlight({ id, from, to: [t.x, t.y, e.to.z / 100] });
        setShotCallout(null);
        later(() => setShotCallout({ id, ok: !!e.ok, points: e.points ?? 0, target: e.id }), 220 / sp);
        later(() => setShotCallout((current) => current?.id === id ? null : current), 1350 / sp);
        later(() => setHighlight((current) => current?.id === id ? null : current), 1550 / sp);
        setMarks((m) => ({
          ...m, darts: [...m.darts, {
            from,
            to: [t.x, t.y, e.to!.z / 100],
            ok: !!e.ok,
            mount,
            t: e.t,
            terminal: e.t >= r.duration,
            speed: sp,
          }]
        }));
      }
    } else if (e.kind === 'error') {
      if (cfg.rcsa2027 && e.at) { a?.contact(true); later(() => a?.contact(), Math.max(0, r.duration - e.t) / sp); }
      else a?.sfx('error');
    }
  }, [cfg.platforms, cfg.rcsa2027]);

  useEffect(() => {
    if (done && result && finishedResultRef.current !== result) {
      finishedResultRef.current = result;
      remainingPayloadRef.current = result.payloadRemaining;
      onFinish?.(result);
      if (fullHeightField) {
        try { localStorage.setItem(dedicatedRemote ? 'sim-last-flight-remote-v1' : 'sim-last-flight-v1', JSON.stringify({ seed: flightSeed, difficulty, lights, ceilingLights, launch: flightLaunch.current, actions: [...actionHistoryRef.current.flat(), ...actionsRef.current], score: result.score, duration: timeCarry + result.duration })); } catch { /* storage may be disabled */ }
      }
    }
  }, [done, result, onFinish, fullHeightField, flightSeed, difficulty, lights, ceilingLights, timeCarry, dedicatedRemote]);

  const recompute = useCallback(() => {
    if (!resultRef.current) return;
    const next = simulate(code, { ...cfg, initialPayload: replayPayloadRef.current ?? cfg.initialPayload }, seedRef.current, activeKeyRef.current ?? undefined, environmentOf());
    if(cfg.blueprint?.profile==='physical'){
      if(physicsPending.current)return;physicsPending.current=true;
      const generation=physicsGeneration.current;const until=run.current.t+125;const pendingAction=actionsRef.current.at(-1);
      const work=livePhysics.current?livePhysics.current.advance(next,until):simulatePhysical(cfg.blueprint,next,cfg);
      void work.then(physical=>{if(generation!==physicsGeneration.current)return;const evaluated=evaluatePhysical(next,physical,cfg.blueprint!,cfg);resultRef.current=evaluated;run.current.fired=evaluated.events.filter(e=>e.t<=run.current.t).length;if(radioRun.current)lastRadioAction.current=pendingAction;livePhysicsTerminal.current=until>=next.duration&&(next.timedOut||radioEnding.current||!next.ok);setResult(evaluated);}).catch(error=>{if(generation===physicsGeneration.current)setRescueStatus(String(error));}).finally(()=>{if(generation===physicsGeneration.current)physicsPending.current=false;});
      return;
    }
    resultRef.current = next;
    run.current.fired = next.events.filter(event => event.t <= run.current.t).length;
    if (radioRun.current) lastRadioAction.current = actionsRef.current.at(-1);
    setResult(next);
  }, [code, cfg, environmentOf]);
  useEffect(() => {
    if (difficulty === 'hard' && resultRef.current && !done) recompute();
  }, [lights, ceilingLights, difficulty, done, recompute]);

  const recordAction = useCallback((action: FlightAction, refresh = true) => {
    if (!resultRef.current || done || replayRef.current) return;
    const t = radioRun.current ? (Math.floor(run.current.t / 20) + 1) * 20 : run.current.t;
    actionsRef.current.push({ ...action, t });
    if (refresh) recompute();
  }, [done, recompute]);

  const onWalk = useCallback((pose: WalkPose) => {
    if (replayRef.current) return;
    const moved = Math.hypot(pose.x - lastWalkRef.current.x, pose.y - lastWalkRef.current.y);
    setWalkPosition(previous => previous.x === pose.x && previous.y === pose.y &&
      previous.yaw === pose.yaw && previous.pitch === pose.pitch ? previous : pose);
    if (moved === 0) return;
    lastWalkRef.current = { x: pose.x, y: pose.y };
    if (!resultRef.current || done) return;
    actionsRef.current.push({ t: run.current.t, type: 'walk', position: { x: pose.x, y: pose.y } });
    if (difficulty === 'hard' && performance.now() - lastRecomputeRef.current > 450) {
      lastRecomputeRef.current = performance.now();
      recompute();
    }
  }, [dedicatedRemote, difficulty, done, recompute]);

  const openPlacement = () => {
    if (!canPlaceByHand || requiresPickup) return;
    if (pendingKeyTap.current) clearTimeout(pendingKeyTap.current.timer);
    pendingKeyTap.current = null;
    if (document.pointerLockElement) document.exitPointerLock();
    const walker = walkPoseRef.current;

    const current = launch ?? { ...cfg.start, yaw: cfg.startYaw ?? 0 };
    const local = localPlacement(cfg, view === 'walk' ? walker : { ...toField(current.x,current.y), yaw:current.yaw }, PICKUP_DISTANCE_M);
    if (view !== 'walk') local.ahead = current;
    if (view === 'walk' && !needsPlacementAfterRecovery && Math.hypot(walker.x - poseRef.current.x, walker.y - poseRef.current.y) > PICKUP_DISTANCE_M) {
      setRescueStatus('เดินเข้าใกล้โดรนก่อนปรับจุดวาง');
      return;
    }
    beforePlacementRef.current = { ...poseRef.current };
    placementReturnViewRef.current = view;
    setPlacementOptions(local);
    setPlacementCenter(!needsPlacementAfterRecovery ? current : local.pad ?? local.ahead);
    setDraftLaunch(needsPlacementAfterRecovery ? local.pad ?? local.ahead : current);
    setKeyPickerOpen(false);
    setPlacing(true);
    setView(view === 'walk' ? local.view : 'top');
    if (view === 'walk') setExpanded(true);
    setRescueStatus('');
  };
  const confirmPlacement = () => {
    if (!draftLaunch) return;
    if (edgeDistance(draftLaunch.x, draftLaunch.y, cfg.fieldSize) < 12) {
      setRescueStatus('วางโดรนให้ห่างจากขอบสนามอย่างน้อย 12 ซม.');
      return;
    }
    if (placementReturnViewRef.current === 'walk' && Math.hypot(walkPoseRef.current.x - (draftLaunch.x - 500) / 100, walkPoseRef.current.y - (500 - draftLaunch.y) / 100) > PICKUP_DISTANCE_M) {
      setRescueStatus('เดินเข้าใกล้ตำแหน่งที่จะวางก่อน แล้วกด F ใหม่');
      return;
    }
    setLaunch(draftLaunch);
    setNeedsPlacementAfterRecovery(false);
    setPlacing(false);
    setView(placementReturnViewRef.current);
    setRescueStatus(`วางโดรนแล้ว · หันหัว ${Math.round(draftLaunch.yaw)}°`);
  };
  const moveDraft = (dx: number, dy: number, yaw = 0) => setDraftLaunch(current => {
    if (!current) return current;
    const step = placementStep(dx, dy, view === 'walk' ? placementYaw : 0);
    const x = current.x + step.x, y = current.y + step.y;
    const inside = edgeDistance(x, y, cfg.fieldSize) >= 12;
    return { x: inside ? x : current.x, y: inside ? y : current.y, yaw: (current.yaw + yaw + 360) % 360 };
  });
  useEffect(() => {
    if (!placing || !draftLaunch) return;
    const position = toField(draftLaunch.x, draftLaunch.y);
    const alt = groundAltitudeAt(draftLaunch.x, draftLaunch.y);
    poseRef.current = { ...IDLE, x: position.x, y: position.y, yaw: draftLaunch.yaw, alt };
    setPose2d({ x: position.x, y: position.y, yaw: draftLaunch.yaw, alt });
  }, [placing, draftLaunch, IDLE, groundAltitudeAt]);
  const [placementCenter, setPlacementCenter] = useState<LaunchPose>({ ...cfg.start, yaw: cfg.startYaw ?? 0 });
  const [placementOptions, setPlacementOptions] = useState(() => localPlacement(cfg, walkPosition, PICKUP_DISTANCE_M));
  const placementYaw = placementHeading(walkPoseRef.current, placementCenter);
  const changePlacementView = (next: 'walk' | 'top') => {
    if (!draftLaunch || view === next) return;
    setPlacementCenter(draftLaunch);
    setView(next);
  };
  const placementTarget = placementOptions.pad ?? placementOptions.ahead;
  const focusPlacement = (target: LaunchPose) => {
    setPlacementCenter(target);
    setDraftLaunch(target);
    setRescueStatus('');
  };
  const placementAligned = !!draftLaunch && Math.hypot(draftLaunch.x - placementTarget.x, draftLaunch.y - placementTarget.y) <= 10;
  const movePlacementDrone = (patch: Partial<{ x: number; y: number }>) => {
    if (patch.x === undefined || patch.y === undefined) return;
    const x = Math.round(500 + patch.x * 100), y = Math.round(500 - patch.y * 100);
    if (edgeDistance(x, y, cfg.fieldSize) < 12) return;
    const snap = Math.hypot(x - placementTarget.x, y - placementTarget.y) <= 14;
    setDraftLaunch(current => current ? { ...current, x: snap ? placementTarget.x : x, y: snap ? placementTarget.y : y } : current);
  };

  const updateStick = useCallback((patch: Partial<ManualStick>) => {
    const value = { ...stickRef.current, ...patch };
    if (Object.keys(value).every(key => value[key as keyof ManualStick] === stickRef.current[key as keyof ManualStick])) return;
    stickRef.current = value;
    if (radioRun.current) {
      const t = (Math.floor(run.current.t / 20) + 1) * 20;
      const previous = actionsRef.current.at(-1);
      if (previous?.type === 'stick' && previous.t === t) actionsRef.current.pop();
      recordAction({ t, type: 'stick', value }, false);
    } else recordAction({ t: 0, type: 'stick', value });
  }, [recordAction]);

  useEffect(() => {
    if ((dedicatedRemote && !keyboardRun.current && radioRun.current) || !remoteManual || !fullHeightField || walkGuideOpen || controlsBlocked || view === 'walk' || !playing || replaying) return;
    const held = new Set<string>();
    const update = () => updateStick({
      forward: Number(held.has('KeyW')) - Number(held.has('KeyS')),
      right: Number(held.has('KeyD')) - Number(held.has('KeyA')),
      up: Number(held.has('ArrowUp')) - Number(held.has('ArrowDown')),
      yaw: Number(held.has('ArrowRight')) - Number(held.has('ArrowLeft')),
    });
    const down = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target, '[role="dialog"]') || radioEnding.current) return;
      if (event.code === 'KeyB' && keyboardRun.current && run.current.t >= RADIO_READY_MS) {
        event.preventDefault();
        if (!event.repeat) recordAction({ t: 0, type: 'radio-drop' });
        return;
      }
      if (!['ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowLeft', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(event.code)) return;
      event.preventDefault();
      if (!held.has(event.code)) { held.add(event.code); update(); }
    };
    const up = (event: KeyboardEvent) => { if (held.delete(event.code)) update(); };
    const clear = () => { if (held.size) { held.clear(); update(); } };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', clear);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', clear); clear(); };
  }, [dedicatedRemote, remoteManual, fullHeightField, walkGuideOpen, controlsBlocked, updateStick, view, playing, replaying, recordAction]);

  const tick = useCallback((ts: number) => {
    const c = run.current;
    if (radioRun.current && resultRef.current) {
      const r = resultRef.current;
      const inputPending = lastRadioAction.current !== actionsRef.current.at(-1);
      const liveNeedsFrames=!!livePhysics.current&&!livePhysicsTerminal.current&&c.t>=r.duration-80;
      if (inputPending || liveNeedsFrames || !radioEnding.current && !r.timedOut && r.ok && !r.events.some(event => event.kind === 'land') && c.t >= r.duration - 300) {
        recompute();
      }
    }
    const r = resultRef.current;
    if (!r) return;
    const dt = Math.min(0.05, (ts - c.last) / 1000);
    c.last = ts;
    c.t = Math.min(r.duration, c.t + dt * 1000 * speedRef.current);
    const reloadStop = cfg.manualBallReload && !replayRef.current
      ? r.events.slice(c.fired).find(event => event.t <= c.t && event.id === 'reload-ready')
      : undefined;
    if (reloadStop) c.t = reloadStop.t;
    playheadRef.current = c.t;
    const motion = flightMotion(r.frames, c.t);
    const { frame: f, speed: sp } = motion;
    const p = poseRef.current;
    const listener = walkPoseRef.current;
    const distanceFromListener = (pose: LivePose) => view === 'walk'
      ? Math.hypot(pose.x - listener.x, pose.y - listener.y, pose.alt - 1.6)
      : view === 'chase' ? 0.8
      : view === 'top' ? Math.hypot(pose.x, pose.y, 10 - pose.alt)
      : Math.hypot(pose.x, pose.y - 5.5, 2.5 - pose.alt);
    const previousDistance = distanceFromListener(p);
    const previousAltitude = p.alt;
    const k = 1 - Math.exp(-dt * 14);
    p.x = motion.x; p.y = motion.y; p.alt = motion.alt; p.yaw = motion.yaw;
    p.pitch += (motion.pitch - p.pitch) * k; p.roll += (motion.roll - p.roll) * k;
    // ใบพัด: ดับก่อนขึ้นบิน เร่งหลังขึ้นบิน ดับหลังลงจอด
    // ช่วงสตาร์ทหลัง takeOff: รอบใบพัดไต่จากช้าไปเร็วตามที่ผู้เขียน delay ไว้ (ยกตัวเมื่อครบ 3000 ms)
    if (rescued || (f.rpm ?? 0) === 0 && c.airborne && c.t > 0) c.airborne = false;
    if (emergencyRequested && (f.rpm ?? 0) === 0) c.spin = 0;
    else if (!c.airborne && (f.rpm ?? 0) > 0) c.spin = f.rpm ?? 0;
    else c.spin += ((c.airborne ? 1 : 0) - c.spin) * (1 - Math.exp(-dt * 3));
    p.spin = c.spin;
    if (emergencyRequested && !emergencyLanded && (f.rpm ?? 0) === 0) {
      setEmergencyLanded(true);
      setRescueStatus('ลงจอดแล้ว ใบพัดหยุด · เดินเข้าใกล้โดรนแล้วกด G หรือปุ่มจับแล้วพลิก');
    }
    c.speed += (clamp(sp / 1.2, 0, 1) - c.speed) * (1 - Math.exp(-dt * 4));
    const distance = distanceFromListener(p);
    const simulatedStep = Math.max(0.001, dt * speedRef.current);
    const pan = view === 'chase' ? 0 : view === 'walk' ? (p.x - listener.x) / 4 : p.x / 5;
    audio.current?.motor(c.spin, c.speed, pan, distance, {
      guarded: !cfg.blueprint || cfg.blueprint.modules.some(module => module.kind === 'guard'),
      radialSpeed: (distance - previousDistance) / simulatedStep,
      climb: (p.alt - previousAltitude) / simulatedStep,
    });

    while (c.fired < r.events.length && r.events[c.fired].t <= c.t) {
      const e = r.events[c.fired++];
      if (e.kind !== 'info' || e.t > 0) fire(e, r);
    }
    if (reloadStop?.payload) {
      setNow(c.t);
      setPlaying(false);
      setReloadPrompt(reloadStop.payload);
      setRescueStatus(reloadStop.text);
      audio.current?.motor(0, 0);
      return;
    }
    if (ts - c.uiAt > 100) {
      c.uiAt = ts;
      setNow(c.t);
      if (replayRef.current) {
        const walk = actionsRef.current.filter(action => action.type === 'walk' && action.t <= c.t).at(-1);
        if (walk?.type === 'walk') { walkPoseRef.current.x = walk.position.x; walkPoseRef.current.y = walk.position.y; setWalkPosition({ ...walkPoseRef.current }); }
      }
      if (fullHeightField && difficulty !== 'easy' && c.airborne) {
        const edge = edgeDistance(f.x, f.y, cfg.fieldSize);
        const nearHoop = cfg.hoops?.some(hoop => Math.hypot(f.x - hoop.x, f.y - hoop.y) < hoop.size / 2 + 65 && f.z <= hoop.zMax + 35);
        const nearPillar = cfg.balloons.some(balloon => Math.hypot(f.x - balloon.x, f.y - balloon.y) < 55 && f.z < balloon.z - 10);
        const nearPlatform = cfg.platforms.some(platform => Math.hypot(f.x - platform.x, f.y - platform.y) < platform.r + 35 && f.z < 65 && sp > 0.3);
        setHazard(edge < 75 && sp > 0.3 ? 'ใกล้ขอบสนาม · กู้โดรนได้' : nearHoop || nearPillar || nearPlatform ? 'ใกล้สิ่งกีดขวาง · สลับ manual หรือลงฉุกเฉิน' : '');
      } else setHazard('');
      const command = r.commandTimeline.find((item) => item.start <= c.t && item.end > c.t);
      const focusKey = command?.key ?? activeKeyRef.current;
      const focus = command && focusKey ? { key: focusKey, line: command.line } : null;
      if (radioRun.current) setActiveKey(command?.key ?? null);
      if (focus?.key !== commandFocusRef.current?.key || focus?.line !== commandFocusRef.current?.line) {
        commandFocusRef.current = focus;
        onCommandProgress?.(focus);
      }
    }
    while (ballSounds.current.length && ballSounds.current[0].at <= c.t) {
      const impact = ballSounds.current.shift()!;
      audio.current?.ballImpact(impact.basket, impact.gain);
    }
    if (c.t >= r.duration && (!livePhysics.current || livePhysicsTerminal.current)) {
      setNow(c.t); setDone(true); setPlaying(false);
      const landed = restingLaunch(r, groundAltitudeAt);
      if (fullHeightField && !replayRef.current && landed) {
        setLaunch(landed);
        const pose = { ...toField(landed.x, landed.y), yaw: landed.yaw, alt: groundAltitudeAt(landed.x, landed.y) };
        Object.assign(poseRef.current, pose, { spin: 0, pitch: 0, roll: 0 });
        setPose2d(pose);
      }
      setRemoteManual(false);
      if (radioRun.current) {
        poseRef.current.spin = 0;
        if (!landed) {
          setCalibration('idle');
          setRadioCalibrated(false);
        }
      }
      keyboardRun.current = false;
      setRescueStatus(status => status.startsWith('KEY ') ? '' : status);
      audio.current?.motor(0, 0);
      return;
    }
    c.raf = requestAnimationFrame(tick);
  }, [fire, onCommandProgress, onFinish, rescued, emergencyRequested, emergencyLanded, fullHeightField, difficulty, flightSeed, cfg, recompute, groundAltitudeAt, view]);

  const play = useCallback(async (key?: number, replayActions?: FlightAction[], fresh = false, flyRadio = false, selectedTap: 'single' | 'double' = 'single') => {
    if (preparingPhysics || physicsPending.current || placing || reloadPrompt) return;
    if (!replayActions && needsPlacementAfterRecovery) {
      setRescueStatus('วางโดรนก่อนเริ่มบิน');
      return;
    }
    const a = startSound(muted);
    const generation=++physicsGeneration.current;
    if (!flyRadio) keyboardRun.current = false;
    radioRun.current = flyRadio;
    radioEnding.current = false;
    lastRadioAction.current = undefined;
    stickRef.current = NEUTRAL_STICK;
    setRescueStatus('');
    setRescued(false); setRescuePose(null);
    if (fresh) {
      completedRef.current = { balls: [], balloons: [], platforms: [], boards: [], visits: [] };
      actionHistoryRef.current = [];
      carryMarksRef.current = NO_MARKS;
    ballSounds.current = [];
      setScoreCarry(0); setTimeCarry(0); setRescued(false); setRemoteManual(false);
    }
    const wasReplaying = replayRef.current;
    replayRef.current = !!replayActions;
    setReplaying(!!replayActions);
    if (replayActions) setView('top');
    setStandby(false);
    cancelAnimationFrame(run.current.raf);
    timers.current.forEach(clearTimeout); timers.current = [];
    if (!seedRef.current) seedRef.current = Math.max(1, Math.floor(Math.random() * 2_147_483_647));
    const previousFlight = (cfg.duelK1K4 || cfg.missionRules) && done && !fresh && !replayActions ? resultRef.current : null;
    let carriedTime = fresh ? 0 : timeCarry;
    if (previousFlight && !wasReplaying) {
      if (cfg.missionRules) {
        const beforeLoad = missionProgressAt(previousFlight, Infinity, completedRef.current.mission ?? emptyMissionProgress);
        const step = cfg.missionRules.steps[beforeLoad.next];
        completedRef.current.mission = loadedAt && step?.action === 'reload' && step.objectId === loadedAt
          ? { ...beforeLoad, next: beforeLoad.next + 1 } : beforeLoad;
      } else {
        completedRef.current = bankDuelFlight(completedRef.current, previousFlight);
      }
      const liftoff = previousFlight.events.find(event => event.kind === 'takeoff');
      if (liftoff) carriedTime += previousFlight.duration - liftoff.t;
      setTimeCarry(carriedTime);
      setScoreCarry(completedRef.current.duelScore ?? 0);
    }
    const available = cfg.initialPayload ?? EMPTY_PAYLOAD;
    const previousRemaining = remainingPayloadRef.current;
    const availableChannels = countsFor(available);
    const previousChannels = previousRemaining && countsFor(previousRemaining);
    const replaying = (replayActions || fresh || (bigPlay && done)) && previousChannels && PAYLOAD_CHANNELS.every(channel => availableChannels[channel] === previousChannels[channel]);
    const startPayload = replayActions && replayPayloadRef.current ? replayPayloadRef.current
      : previousFlight && pendingLoad.current && !wasReplaying ? pendingLoad.current : replaying ? (replayPayloadRef.current ?? available)
      : previousFlight && !wasReplaying ? previousFlight.payloadRemaining
      : (available.equipment || cfg.stage8Rig || cfg.missionRules) && !fresh && !done && previousRemaining ? previousRemaining : available;
    if (!replayActions) { pendingLoad.current = null; setLoadedAt(null); }
    replayPayloadRef.current = startPayload;
    remainingPayloadRef.current = null;
    const runConfig = { ...cfg, initialPayload: startPayload };
    actionsRef.current = replayActions ? replayActions.map(action => ({ ...action })) : [{ t: 0, type: 'walk', position: { x: walkPoseRef.current.x, y: walkPoseRef.current.y } }];
    const launchPose = replayActions ? flightLaunch.current : launch ?? undefined;
    flightLaunch.current = launchPose;
    const flightEnvironment = { ...environmentOf(), radioUntilMs: RADIO_READY_MS + 1200, launch: launchPose, timeLimitMs: Math.max(0, flightLimit - carriedTime), completed: completedRef.current };
    let r = simulate(code, runConfig, seedRef.current, key, flightEnvironment, selectedTap);
    livePhysics.current?.dispose();livePhysics.current=null;livePhysicsTerminal.current=false;
    if(cfg.blueprint?.profile==='physical'){
      setPreparingPhysics(true);
      try{let physical;if(flyRadio){const live=await createLivePhysical(cfg.blueprint,r,cfg);if(generation!==physicsGeneration.current){live.dispose();return;}livePhysics.current=live;physical=await live.advance(r,125);}else physical=await simulatePhysical(cfg.blueprint,r,cfg);if(generation!==physicsGeneration.current)return;r=evaluatePhysical(r,physical,cfg.blueprint,cfg);}
      catch(error){setRescueStatus(`จำลองลำที่แต่งไม่สำเร็จ: ${String(error)}`);setPreparingPhysics(false);return;}
      finally{setPreparingPhysics(false);}
    }
    const planned = flyRadio ? null : simulate(code, runConfig, 0, key, { difficulty: 'easy', lights: LIGHTS_OFF, ceilingLights, launch: launchPose, timeLimitMs: flightEnvironment.timeLimitMs, completed: completedRef.current }, selectedTap);
    setFlightSeed(seedRef.current);
    resultRef.current = r;
    finishedResultRef.current = null;
    onResult?.(r);
    const first = r.events.filter((e) => e.t === 0 && (e.kind === 'error'));
    shotSequence.current = 0;
    popSequence.current = 0;
    landingSequence.current = 0;
    setResult(r); setPlannedResult(planned); setMarks(carryMarksRef.current); setHighlight(null); setShotCallout(null); setPopCallout(null); setLandingCallout(null); setLog(first); setDone(false); setActiveKey(key ?? null);
    setEmergencyRequested(false);
    setEmergencyLanded(false);
    activeKeyRef.current = flyRadio ? null : key ?? keyBindings[0]?.key ?? null;
    commandFocusRef.current = null;
    onCommandProgress?.(null);
    Object.assign(run.current, { t: 0, fired: 0, spin: 0, speed: 0, uiAt: 0, airborne: false });
    audio.current?.resetTing();
    ballSounds.current = [];
    const start = launchPose ? toField(launchPose.x, launchPose.y) : null;
    const startAlt = launchPose ? groundAltitudeAt(launchPose.x, launchPose.y) : IDLE.alt;
    poseRef.current = { ...IDLE, alt: startAlt, ...(start ? { x: start.x, y: start.y, yaw: launchPose!.yaw } : {}) };
    playheadRef.current = 0;
    // นับถอยหลัง 3-2-1 แล้วเริ่มบิน
    setPlaying(true);
    setManualActive(false);
    onStart?.();
    setNow(0);
    setPose2d(start ? { x: start.x, y: start.y, yaw: launchPose!.yaw, alt: startAlt } : HOME);
    setLoaded(startPayload);
    setGatePositions({}); setRightAngle(cfg.fan?.closed??90); setGateAngle(cfg.fan?.closed??90); setTubeStock(startPayload.stage8Tubes);
    if (flyRadio) {
      setSpeed(1);
      speedRef.current = 1;
      setRemoteManual(true);
      a.sfx('go');
      run.current.last = performance.now();
      run.current.raf = requestAnimationFrame(tick);
      return;
    }
    let n = 3;
    a.sfx('count');
    const iv = setInterval(() => {
      n--;
      if (n > 0) a.sfx('count');
      else { clearInterval(iv); a.sfx('go'); run.current.last = performance.now(); run.current.raf = requestAnimationFrame(tick); }
    }, 600);
    run.current.count = iv;
    if (r.frames.length < 2) { clearInterval(iv); setPlaying(false); setDone(true); }
  }, [cfg, code, HOME, IDLE, keyBindings, reloadPrompt, muted, onCommandProgress, onFinish, onResult, onStart, tick, environmentOf, launch, timeCarry, groundAltitudeAt, ceilingLights, bigPlay, done, preparingPhysics, placing, view, needsPlacementAfterRecovery, loadedAt]);

  const toggleManual = () => {
    const next = !remoteManual;
    setRemoteManual(next);
    if (next) setKeyPickerOpen(false);
    recordAction({ t: 0, type: 'manual', enabled: next });
    if (!next) updateStick({ forward: 0, right: 0, up: 0, yaw: 0 });
    setRescueStatus(next ? 'บังคับเอง · คำสั่งเดิมยังเดินเวลาต่อ' : 'กลับสู่โหมด coding');
  };

  const pickUpDrone = () => {
    if (view !== 'walk' || !canRecover || preparingPhysics || placing) return;
    const drone = poseRef.current;
    const person = walkPoseRef.current;
    if (Math.hypot(person.x - drone.x, person.y - drone.y) > PICKUP_DISTANCE_M) {
      setRescueStatus('เดินเข้าใกล้โดรนให้ห่างไม่เกิน 1.5 ม. ก่อนจับ');
      return;
    }
    if (!resultRef.current || done) {
      if (pendingKeyTap.current) clearTimeout(pendingKeyTap.current.timer);
      pendingKeyTap.current = null;
      if (resultRef.current) finishRecovery();
      else {
        setLaunch(null);
        setNeedsPlacementAfterRecovery(true);
      }
      setRescueStatus('ถือโดรนอยู่ · เดินแล้วกด F จัดจุดวาง หรือ T วางตรงที่มอง');
      return;
    }
    recordAction({ t: 0, type: 'pickup' }, false);
    cancelAnimationFrame(run.current.raf);
    clearInterval(run.current.count);
    setPlaying(false);
    setRescuePose({ ...drone, spin: 0 });
    setRescued(true);
    setPose2d({ x: person.x, y: person.y, yaw: drone.yaw, alt: 1.2 });
    run.current.airborne = false;
    run.current.spin = 0;
    poseRef.current.spin = 0;
    audio.current?.stopMotor();
    setRescueStatus('กำลังจับแบตเตอรี่และพลิกโดรนกลางอากาศ…');
    later(() => finishRecovery(), 1000);
  };

  const finishRecovery = () => {
    const current = resultRef.current;
    if (!current) return;
    if (cfg.missionRules) {
      completedRef.current.mission = missionProgressAt(current, run.current.t, completedRef.current.mission ?? emptyMissionProgress);
      remainingPayloadRef.current = current.events.findLast(event => event.t <= run.current.t && event.payload)?.payload ?? replayPayloadRef.current;
    } else if (cfg.duelK1K4) {
      completedRef.current = bankDuelFlight(completedRef.current, current, run.current.t);
      setScoreCarry(completedRef.current.duelScore ?? 0);
      const stockAtRecovery = current.events.findLast(event => event.t <= run.current.t && event.payload)?.payload;
      remainingPayloadRef.current = stockAtRecovery ?? replayPayloadRef.current;
    } else {
      const balls = new Map(completedRef.current.balls.map(item => [item.id, item.count]));
      const balloons = new Set(completedRef.current.balloons);
      const platforms = new Set(completedRef.current.platforms);
      const boards = new Map(completedRef.current.boards.map(item => [item.id, item.points]));
      const visits = new Set(completedRef.current.visits);
      for (const event of current.events.filter(event => event.t <= run.current.t)) {
        if (event.kind === 'drop' && event.ok && event.id) balls.set(event.id, (balls.get(event.id) ?? 0) + (event.n ?? 0));
        if (event.kind === 'pop' && event.ok && event.id) balloons.add(event.id);
        if (event.kind === 'land' && event.ok && event.id && event.id !== 'pad' && event.id !== 'rest') platforms.add(event.id);
        if ((event.kind === 'shot' || event.kind === 'shot_b') && event.ok && event.id) boards.set(event.id, Math.min(boards.get(event.id) ?? Infinity, event.points ?? 0));
      }
      current.visits.filter(item => item.t <= run.current.t).forEach(item => visits.add(item.id));
      completedRef.current = { balls: [...balls].map(([id, count]) => ({ id, count })), balloons: [...balloons], platforms: [...platforms], boards: [...boards].map(([id, points]) => ({ id, points })), visits: [...visits] };
      const c = completedRef.current;
      const ballScore = c.balls.reduce((sum, item) => { const cap = cfg.platforms.find(platform => platform.id === item.id)?.requiredBalls ?? cfg.ballCap; return sum + (Math.min(item.count, cap) - Math.max(0, item.count - cap)) * cfg.points.ball; }, 0);
      const visitScore = c.visits.reduce((sum, id) => sum + (cfg.waypoints?.find(item => item.id === id)?.points ?? cfg.hoops?.find(item => item.id === id)?.points ?? 0), 0);
      setScoreCarry(ballScore + c.balloons.length * cfg.points.balloon + c.platforms.length * cfg.points.platformLanding + c.boards.reduce((sum, item) => sum + item.points, 0) + visitScore);
    }
    actionHistoryRef.current.push([...actionsRef.current, { t: run.current.t, type: 'power' }]);
    carryMarksRef.current = { ...marks, balls: marks.balls.map(({ fall: _fall, ...ball }) => ball) };
    actionsRef.current = [];
    cancelAnimationFrame(run.current.raf); clearInterval(run.current.count); timers.current.forEach(clearTimeout); timers.current = [];
    audio.current?.stopMotor();
    const captured = poseRef.current;
    const capturedX = 500 + captured.x * 100, capturedY = 500 - captured.y * 100;
    const groundedAlt = groundAltitudeAt(capturedX, capturedY);
    const pose = { ...captured, alt: groundedAlt, pitch: 0, roll: 0, spin: 0 };
    setLaunch(null); setNeedsPlacementAfterRecovery(true); poseRef.current = pose; setPose2d({ x: pose.x, y: pose.y, yaw: pose.yaw, alt: groundedAlt });
    setTimeCarry(value => Math.min(flightLimit, value + run.current.t)); setStandby(true);
    keyboardRun.current = false;
    radioRun.current = false;
    setCalibration('idle');
    setRadioCalibrated(false);
    resultRef.current = null; setResult(null); setPlannedResult(null); setPlaying(false); setDone(false); setNow(0); setRemoteManual(false); setRescued(false); setRescuePose(null); setEmergencyRequested(false); setEmergencyLanded(false); setManualActive(true); setActiveKey(null); setHazard('');
    activeKeyRef.current = null; commandFocusRef.current = null; onCommandProgress?.(null);
    setRescueStatus(dedicatedRemote ? 'ถือโดรนแล้ว · ก้มมองจุดที่จะวาง' : 'จับแบตพลิกแล้ว · ถือโดรนอยู่ กด F วางใกล้ตัว');
  };

  const pressKey = (key: number, fromManualLanding = false) => {
    if (key===3 && cfg.stage8Rig && !loadedOnce) { setRescueStatus('ลงที่ Reload แล้วกด Load ก่อน K3'); return; }
    if (keyboardRun.current && flightInProgress) { radioKey(key); return; }
    if (requiresPickup) { setRescueStatus('เดินไปเก็บโดรนด้วย G ก่อนบินต่อ'); return; }
    if (needsPlacementAfterRecovery && !launch) { setRescueStatus('กด F จัดจุดวางโดรนก่อนบินต่อ'); return; }

    if (timeCarry >= flightLimit) { setRescueStatus('หมดเวลาภารกิจ · เริ่มเที่ยวบินใหม่'); return; }
    if (resultRef.current && !done) { setRescueStatus(`KEY ${activeKey} ยังรันอยู่ · เข้าใกล้โดรนแล้วกด G เพื่อจับพลิกและวางใหม่`); return; }
    if (remoteManual || (radioMode && !fromManualLanding)) { setRescueStatus(`กด ${e01Manual === null ? 'K1' : 'ปุ่มโหมดบนรีโมต'} กลับโหมดเขียนโค้ดก่อน`); return; }
    const binding = keyBindings.find(item => item.key === key);
    if (!binding?.doubleFunctionName) { void play(key); return; }
    startSound(muted);
    const pending = pendingKeyTap.current;
    if (pending && pending.key === key) {
      clearTimeout(pending.timer);
      pendingKeyTap.current = null;
      setRescueStatus(`KEY ${key} · กดสองครั้ง`);
      void play(key, undefined, false, false, 'double');
      return;
    }
    if (pending) {
      clearTimeout(pending.timer);
      pendingKeyTap.current = null;
      const previous = keyBindings.find(item => item.key === pending.key);
      if (!studioMode || previous?.functionName !== previous?.doubleFunctionName) {
        void play(pending.key, undefined, false, false, 'single');
        return;
      }
    }
    setActiveKey(key);
    setRescueStatus(`KEY ${key} · กดอีกครั้งภายใน 450 ms เพื่อรันฟังก์ชันกดสองครั้ง`);
    const timer = setTimeout(() => {
      if (pendingKeyTap.current?.key !== key) return;
      pendingKeyTap.current = null;
      if (studioMode && binding.functionName === binding.doubleFunctionName) {
        setRescueStatus(`KEY ${key} · กดสองครั้งเพื่อเริ่มภารกิจ`);
        return;
      }
      void play(key, undefined, false, false, 'single');
    }, 450);
    pendingKeyTap.current = { key, timer };
  };

  const randomizeConditions = () => {
    seedRef.current = Math.max(1, Math.floor(Math.random() * 2_147_483_647));
    play(activeKey ?? undefined, undefined, true);
  };

  const togglePause = () => {
    if (!resultRef.current || reloadPrompt) return;
    if (playing) { clearInterval(run.current.count); cancelAnimationFrame(run.current.raf); audio.current?.motor(0, 0); setPlaying(false); }
    else { startSound(muted); setPlaying(true); run.current.last = performance.now(); run.current.raf = requestAnimationFrame(tick); }
  };

  const refillRoom = (stock: Payload, channel: 1 | 4) =>
    Math.max(0, (stock.installed?.[channel] ?? 0) - countsFor(stock)[channel]);
  const openReload = () => {
    if (!reloadPrompt) return;
    setReloadDraft({ left: refillRoom(reloadPrompt, 1), right: refillRoom(reloadPrompt, 4) });
    setReloadOpen(true);
  };
  const finishReload = (fill: boolean) => {
    if (!reloadPrompt) return;
    if (fill && (reloadDraft.left || reloadDraft.right)) {
      actionsRef.current.push({ t: run.current.t + 0.001, type: 'reload-balls', ...reloadDraft });
      recompute();
    }
    setReloadOpen(false);
    setReloadPrompt(null);
    setRescueStatus('');
    setPlaying(true);
    run.current.last = performance.now();
    run.current.raf = requestAnimationFrame(tick);
  };

  const needsSoundActivation = soundState !== 'running';
  const soundLabel = muted ? t('เปิดเสียง', 'Unmute')
    : soundState === 'idle' ? t('เปิดและทดสอบเสียง', 'Enable and test sound')
    : needsSoundActivation ? t('ลองเปิดเสียงอีกครั้ง', 'Retry audio')
    : t('ปิดเสียง', 'Mute');
  const toggleMute = () => {
    const next = !muted && !needsSoundActivation;
    setMuted(next);
    if (next) snd().setMuted(true);
    else snd().testOutput(setSoundState);
    try { localStorage.setItem('flight-muted', next ? '1' : '0'); } catch { /* Settings are still applied for this run. */ }
  };

  // 2D: ตำแหน่งโดรนบนแผนผังตามเวลา (ใช้เมื่อเครื่องไม่ไหวหรือผู้ใช้เลือก)
  useEffect(() => {
    if (mode !== '2d' || !resultRef.current || rescued) return;
    const f = frameAt(resultRef.current.frames, now);
    const p = toField(f.x, f.y);
    setPose2d({ x: p.x, y: p.y, yaw: f.yaw, alt: f.z / 100 });
  }, [now, mode, rescued]);

  // วัตถุบนสนาม: 3 มิติเปลี่ยนสีตามเวลาเล่นเอง (อ่าน playheadRef) · 2 มิติใช้เฉพาะที่ผ่านแล้วตามเวลา now
  const visitMap = useMemo(() => Object.fromEntries((result?.visits ?? []).map((v) => [v.id, v.t])), [result]);
  const countdownStart=cfg.duel ? result?.events.find(e=>e.kind==='takeoff')?.t??now : 0;
  const completedDuel=cfg.duel ? result?.visits.filter(v=>v.t<=now).map(v=>v.id)??[] : [];
  const progress=cfg.duel ? result?.events.filter(e=>e.t<=now&&e.points)??[] : [];
  const spec3d = useMemo(() => (scene ? { ...scene, visits: visitMap } : undefined), [scene, visitMap]);
  const spec2d = scene ? { ...scene, visits: Object.fromEntries(Object.entries(visitMap).filter(([, t]) => t <= now)) } : undefined;
  const dimensionOptions = useMemo(() => dimensionTargets(scene), [scene]);
  const dimensionFrom = dimensionOptions.find((target) => target.id === dimensionFromId) ?? dimensionOptions[0];
  const dimensionTo = dimensionOptions.find((target) => target.id === dimensionToId && target.id !== dimensionFrom.id)
    ?? dimensionOptions.find((target) => target.id !== dimensionFrom.id);
  const requiredWaypoints = scene?.objects.filter((object) => object.type === 'waypoint') ?? [];
  const visitedWaypointIds = new Set(result?.visits.filter((visit) => visit.kind === 'waypoint').map((visit) => visit.id) ?? []);
  useEffect(() => { setDimensionFromId('start'); setDimensionToId(''); }, [scene]);
  const cap = maxPoints === undefined ? event.maxPoints : maxPoints;
  const started = !!result;
  const flightError = result?.events.find((event) => event.kind === 'error');
  const flightInProgress = started && !done;
  const requiresPickup = !!(done && result && !result.ok && !restingLaunch(result, groundAltitudeAt));
  const loadedOnce = !!loaded.stage8Tubes;
  const atRest = done && result && !placing && !replaying && !requiresPickup &&
    !needsPlacementAfterRecovery && !rescued && !preparingPhysics && !controlsBlocked && restingLaunch(result, groundAltitudeAt);
  const customProgress = missionProgressAt(result, now, completedRef.current.mission ?? emptyMissionProgress);
  const customStep = cfg.missionRules?.steps[customProgress.next];
  const customLoad = atRest && !loadedAt ? prepareMissionLoad(cfg, atRest, loaded,
    customStep?.action === 'reload' ? customStep.objectId : undefined) : null;
  const readyLoad = customLoad?.payload ?? (atRest ? loadStage8(cfg, launch, loaded) : null);
  const activeMissionStep = loadedAt && customStep?.action === 'reload' && customStep.objectId === loadedAt
    ? cfg.missionRules?.steps[customProgress.next + 1] : customStep;

  const loadBalls = () => {
    if (!readyLoad || pendingLoad.current) return;
    const sound = startSound(muted);
    if (cfg.rcsa2027) {
      for (let i = 0; i < 12; i++) later(() => sound.ballImpact(false, 0.45), 18 * i);
    } else sound.sfx('load');
    pendingLoad.current = readyLoad;
    if (customLoad) setLoadedAt(customLoad.pad.id);
    setLoaded(readyLoad);
    setTubeStock(readyLoad.stage8Tubes);
    setRescueStatus('');
  };
  const canRecover = !needsPlacementAfterRecovery && !rescued && !replaying && !placing && !preparingPhysics && (!flightInProgress || !radioRun.current);
  const switchRadioMode = (manual: boolean) => {
    const keyboard = keyboardRun.current && flightInProgress;
    if ((keyboard ? remoteManual : radioMode) === manual || (!hardwareConnected && !keyboard && flightInProgress) || radioEnding.current && flightInProgress) return;
    if (flightInProgress) {
      if (!radioRun.current || run.current.t < RADIO_READY_MS) return;
      updateStick(NEUTRAL_STICK);
      if (manual) recordAction({ t: 0, type: 'radio-cancel-code' });
      setRemoteManual(manual);
      if (dedicatedRemote) {
        setRadioMode(manual);
        onRadioModeChange?.(manual);
      }
      if (!manual) setRadioSetup(false);
      setRescueStatus('');
      return;
    }
    if (calibrationTimer.current) clearTimeout(calibrationTimer.current);
    calibrationTimer.current = null;
    setCalibration('idle');
    setRadioCalibrated(false);
    setRadioMode(manual);
    onRadioModeChange?.(manual);
    if (manual) {
      if (view === 'walk') chooseView('chase');
      setKeyPickerOpen(false);
    }
    setRescueStatus('');
  };
  const calibrateRadio = () => {
    if (!hardwareConnected || !radioMode || flightInProgress || calibration === 'running') return;
    if (calibrationTimer.current) clearTimeout(calibrationTimer.current);
    setRadioCalibrated(false);
    setCalibration('running');
    calibrationTimer.current = setTimeout(() => {
      calibrationTimer.current = null;
      setCalibration('ready');
      if (phoneLinked.current) setRadioCalibrated(true);
    }, 3000);
  };
  const startRadio = () => {
    if (!hardwareConnected || !radioMode || flightInProgress || calibration !== 'ready' || !radioCalibrated || timeCarry + RADIO_READY_MS >= flightLimit) return;
    if (requiresPickup) return;
    if (placing || needsPlacementAfterRecovery) { setRescueStatus('จัดจุดวางโดรนให้เสร็จก่อน'); return; }
    if (view === 'walk') {
      setView('chase');
      if (document.pointerLockElement) document.exitPointerLock();
    }
    keyboardRun.current = false;
    play(undefined, undefined, false, true);
  };
  const landRadio = (lost = false) => {
    if (lost) setRadioSetup(true);
    if (!radioRun.current || !flightInProgress || radioEnding.current) return;
    radioEnding.current = true;
    updateStick(NEUTRAL_STICK);
    recordAction({ t: 0, type: 'radio-land' });
    setRescueStatus(lost ? 'รีโมทหลุด · โดรนจำลองกำลังลงจอด' : t("กำลังลงจอด", "Landing"));
  };
  const resetRemoteCalibration = () => {
    landHeldSince.current = 0;
    if (calibrationTimer.current) clearTimeout(calibrationTimer.current);
    calibrationTimer.current = null;
    setCalibration('idle');
    setRadioCalibrated(false);
  };
  const onPhoneConnection = (connected: boolean) => {
    phoneLinked.current = connected;
    phoneReadout.current = EMPTY_PHONE_READOUT;
    setPhoneConnected(connected);
    if (connected) setRadioSetup(true);
    setHardwareConnected(connected || usbLinked.current);
    resetRemoteCalibration();
    if (!connected && !keyboardRun.current) landRadio(true);
  };
  const handleRadioStick = (stick: ManualStick) => {
    if (keyboardRun.current || radioEnding.current) return;
    if (controlsBlocked || walkGuideOpen) { updateStick(NEUTRAL_STICK); return; }
    // Allow a small tolerance at the end of travel of a calibrated analog stick.
    const fullDown = stick.up <= -0.95;
    if (e01Manual === null || phoneLinked.current) {
      if (fullDown) { landRadio(); return; }
    } else if (!fullDown || !flightInProgress) {
      if (landHeldSince.current) setRescueStatus('');
      landHeldSince.current = 0;
    } else {
      // The E01 lands only after the left stick has been held fully down.
      landHeldSince.current ||= performance.now();
      const left = E01_LAND_HOLD_MS - (performance.now() - landHeldSince.current);
      if (left <= 0) { landHeldSince.current = 0; landRadio(); return; }
      setRescueStatus(`ค้างก้านซ้ายลงอีก ${Math.ceil(left / 1000)} วินาทีเพื่อลงจอด`);
    }
    updateStick(stick);
  };
  // Follow the E01 mode button, including the mode it already had when it connected.
  useEffect(() => {
    if (e01Manual !== null && hardwareConnected && !phoneLinked.current) switchRadioMode(e01Manual);
  }, [e01Manual, hardwareConnected]);
  const usingE01 = e01Manual !== null && !phoneConnected;
  const modeSwitchName = keyboardRun.current && flightInProgress ? 'M' : usingE01 ? 'ปุ่มโหมดบนรีโมต' : 'K1';
  const calibrateName = usingE01 ? 'calibrate' : 'K2';
  const takeoffName = usingE01 ? 'takeoff' : 'K8';

  const radioKey = (key: number) => {
    const keyboard = keyboardRun.current && flightInProgress;
    if ((!hardwareConnected && !keyboard) || controlsBlocked || walkGuideOpen) return;
    if (!keyboard && key === 1 && remoteKey1ModeSwitch && (e01Manual === null || phoneLinked.current)) {
      switchRadioMode(!radioMode);
      return;
    }
    if (!flightInProgress && radioMode) {
      if (key === 2) calibrateRadio();
      if (key === 8) startRadio();
      return;
    }
    if (!flightInProgress && !radioMode) {
      if (needsPlacementAfterRecovery || requiresPickup) {
        setRescueStatus(t("วางโดรนก่อนรันโค้ด", "Place the drone before running code."));
        return;
      }
      const { calls, errors } = parse(code, cfg.style ?? 'any', key);
      if (errors.length || !calls.length) {
        setRescueStatus(errors[0]?.text ?? `ยังไม่มีคำสั่งใน K${key}`);
        return;
      }
      setRescueStatus('');
      if (studioMode) pressKey(key);
      else void play(key);
      return;
    }
    if (key === 8 && e01Manual === null && radioMode && radioRun.current && flightInProgress && run.current.t >= RADIO_READY_MS && !radioEnding.current) {
      landRadio();
      return;
    }
    if ((keyboard ? remoteManual : radioMode) || !radioRun.current || !flightInProgress || !playing || radioEnding.current || run.current.t < RADIO_READY_MS) return;
    if ((resultRef.current?.commandTimeline.at(-1)?.end ?? 0) > run.current.t) {
      setRescueStatus(`รอให้คำสั่งจบ หรือกด ${modeSwitchName} เพื่อกลับไปบังคับ`);
      return;
    }
    const { calls, errors } = parse(code, cfg.style ?? 'any', key);
    const airborneOnly = calls.some(call => /^(?:takeoff|calibration|calibrate|calibrateanddelay)$/i.test(call.name.replaceAll('_', '')));
    if (errors.length || airborneOnly || !calls.length) {
      setRescueStatus(errors[0]?.text ?? (airborneOnly ? 'ฟังก์ชันกลางอากาศให้ใช้คำสั่งบิน ขึ้นบินและตั้งศูนย์ใน Manual ก่อน' : `ยังไม่มีคำสั่งใน K${key}`));
      return;
    }
    setRescueStatus('');
    recordAction({ t: 0, type: 'radio-key', key, calls });
  };
  // A keyboard flight uses the same airborne command queue as a radio flight.
  // A mission started from code keeps its timeline while the pilot takes control.
  const changeFlightMode = () => {
    if (radioRun.current) switchRadioMode(!remoteManual);
    else toggleManual();
  };
  useEffect(() => {
    if (!fullHeightField || !playing || !flightInProgress || replaying || rescued || emergencyRequested ||
        placing || controlsBlocked || walkGuideOpen || view === 'walk') return;
    const onModeKey = (event: KeyboardEvent) => {
      if (event.repeat || event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey ||
          event.shiftKey || radioEnding.current || isTypingTarget(event.target, '[role="dialog"],[role="combobox"],[role="menu"]') ||
          document.querySelector('[aria-modal="true"],[role="listbox"]')) return;
      if (event.code === 'KeyM') {
        event.preventDefault();
        changeFlightMode();
      } else if (keyboardRun.current && !remoteManual && /^(Digit|Numpad)[0-9]$/.test(event.code)) {
        event.preventDefault();
        radioKey(Number(event.code.slice(-1)) || 10);
      }
    };
    window.addEventListener('keydown', onModeKey);
    return () => window.removeEventListener('keydown', onModeKey);
  });

  const emergencyLand = () => {
    if (!flightInProgress || rescued) return;
    if (radioRun.current) radioEnding.current = true;
    recordAction({ t: 0, type: 'land' });
    setEmergencyRequested(true);
    setEmergencyLanded(false);
    setRescueStatus('กำลังลงฉุกเฉิน · รอใบพัดหยุด แล้วเดินเข้าใกล้โดรนเพื่อจับ');
  };
  useEffect(() => {
    if (!fullHeightField || mode === 'pending' || walkGuideOpen || controlsBlocked) return;
    const onFieldKey = (event: KeyboardEvent) => {
      if (document.querySelector('[data-payload-dialog], [data-mat-dialog]')) return;
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.shiftKey && event.code === 'KeyS' && (readyLoad || reloadPrompt) && !isTypingTarget(event.target)) {
        event.preventDefault();
        if (readyLoad) loadBalls(); else openReload();
        return;
      }
      if (event.defaultPrevented || event.isComposing || event.shiftKey || lightsOpen || isTypingTarget(event.target, placing ? '' : '[role=dialog],[role=combobox],[role=menu]')) return;
      if (placing && event.code === 'KeyV') {
        event.preventDefault();
        changePlacementView(view === 'walk' ? 'top' : 'walk');
      } else if (placing && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyQ', 'KeyE'].includes(event.code)) {
        event.preventDefault();
        const steps: Record<string, [number, number, number]> = { ArrowUp: [0, -10, 0], ArrowDown: [0, 10, 0], ArrowLeft: [-10, 0, 0], ArrowRight: [10, 0, 0], KeyQ: [0, 0, -5], KeyE: [0, 0, 5] };
        moveDraft(...steps[event.code]);
      } else if (event.code === 'KeyF' && (view === 'walk' || placing)) {
        event.preventDefault();
        if (placing) confirmPlacement(); else openPlacement();
      } else if (!dedicatedRemote && event.code === 'KeyE' && flightInProgress && !rescued) {
        event.preventDefault(); emergencyLand();
      } else if (event.code === 'KeyG' && view === 'walk' && canRecover) {
        event.preventDefault(); pickUpDrone();
      } else if (!dedicatedRemote && event.code === 'KeyK' && keyBindings.length > 0 && expanded && !placing && !remoteManual) {
        event.preventDefault(); setLightsOpen(false); setKeyPickerOpen(current => !current);
      } else if (!keyboardRun.current && !placing && !remoteManual && (!radioMode || done) && /^(Digit|Numpad)[0-9]$/.test(event.code)) {
        const key = Number(event.code.slice(-1)) || 10;
        if (!keyBindings.some(binding => binding.key === key)) return;
        event.preventDefault();
        if (!flightInProgress) setKeyPickerOpen(false);
        if (done && radioMode && !requiresPickup) switchRadioMode(false);
        pressKey(key, done && radioMode);
      }
    };
    window.addEventListener('keydown', onFieldKey);
    return () => window.removeEventListener('keydown', onFieldKey);
  });
  const pad = cfg.padAt === undefined ? cfg.start : cfg.padAt;
  const canPlaceByHand = fullHeightField && mode === '3d' && (view === 'walk' || studioMode && !dedicatedRemote) && !preparingPhysics && !rescued &&
    !flightInProgress && !replaying && !walkGuideOpen && !controlsBlocked && !placing && !lightsOpen;
  const holdingDrone = needsPlacementAfterRecovery;
  const handPlacement = (walker: WalkPose) => {
    if (view !== 'walk' || !canPlaceByHand || !holdingDrone || walker.pitch > -45) return null;
    const slope = Math.tan(-walker.pitch * Math.PI / 180);
    const yaw = walker.yaw * Math.PI / 180;
    // Intersect the sightline with the first walkable surface within arm's reach.
    for (const height of [...new Set([PAD, 0, ...cfg.platforms.map(p => (p.height ?? 20) / 100)])].sort((a, b) => b - a)) {
      const reach = (1.7 - height) / slope;
      if (reach > PICKUP_DISTANCE_M) continue;
      const x = 500 + 100 * (walker.x + reach * Math.sin(yaw));
      const y = 500 - 100 * (walker.y + reach * Math.cos(yaw));
      const alt = groundAltitudeAt(x, y);
      if (Math.abs(alt - bottom - height) > 0.001 || edgeDistance(x, y, cfg.fieldSize) < 12) continue;
      const radius = DRONE_SIZE.w * 50;
      if (pad && !cfg.free && LAUNCH_FRAME.some(({ position: [bx, by, bz], size: [w, h, d] }) =>
        alt + DRONE_SIZE.h - LEG >= by - h / 2 && alt - bottom <= by + h / 2 &&
        Math.hypot(Math.max(0, Math.abs(x - pad.x - bx * 100) - w * 50),
          Math.max(0, Math.abs(y - pad.y - bz * 100) - d * 50)) <= radius)) return null;
      if (cfg.balloons.some(b=>Math.hypot(b.x-x,b.y-y)<30) ||
          cfg.boards.some(b=>Math.abs(x-b.x)<b.r+15 && Math.abs(y-b.y)<15)) return null;
      return { x, y, yaw: (walker.yaw % 360 + 360) % 360, alt };
    }
    return null;
  };
  const placeByHand = () => {
    const spot = handPlacement(walkPoseRef.current);
    if (!spot) return;
    setLaunch({ x: spot.x, y: spot.y, yaw: spot.yaw });
    const pose = { ...toField(spot.x, spot.y), alt: spot.alt, yaw: spot.yaw };
    poseRef.current = { ...IDLE, ...pose };
    setPose2d(pose);
    setNeedsPlacementAfterRecovery(false);
    setRescueStatus(t("วางโดรนแล้ว", "Drone in place"));
    if(document.pointerLockElement) document.exitPointerLock();
  };
  useEffect(() => {
    if (!canPlaceByHand) return;
    const press = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      if (isTypingTarget(event.target, '[role="dialog"]')) return;
      if (event.code === 'KeyT') {
        if (!handPlacement(walkPoseRef.current)) return;
        event.preventDefault();
        placeByHand();
      }
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  });
  const placementSpot = handPlacement(walkPosition);
  const dropPreview = placementSpot ? { ...toField(placementSpot.x, placementSpot.y), height: placementSpot.alt - LEG } : null;
  const pickupNearby = Math.hypot(walkPosition.x - poseRef.current.x, walkPosition.y - poseRef.current.y) <= PICKUP_DISTANCE_M;
  const directFlight = simpleControls && !blockCommandCounts && parsedBindings.length === 0;
  const canStartDirect = directCommands.length > 0 && !codeErrors.length && !preparingPhysics &&
    !flightInProgress && !rescued && !radioMode && !remoteManual && !placing && !walkGuideOpen &&
    !controlsBlocked && timeCarry < flightLimit && !needsPlacementAfterRecovery;
  const firstCodeError = codeErrors[0];
  const directError = firstCodeError?.line ? t(
    `บรรทัด ${firstCodeError.line} · ${firstCodeError.text}`,
    `Line ${firstCodeError.line} · ${firstCodeError.text}`,
  ) : firstCodeError?.text;
  const directStatus = directError
    ?? (flightInProgress ? playing ? t('กำลังบินตามคำสั่ง', 'Flying the program') : t('หยุดชั่วคราว', 'Paused')
      : timeCarry >= flightLimit ? t('หมดเวลาแล้ว กดเริ่มเที่ยวใหม่', 'Time is up. Start a new flight.')
      : !directCommands.length ? t('เพิ่มคำสั่งในช่องโค้ดเพื่อเริ่มบิน', 'Add a command to start flying.')
      : needsPlacementAfterRecovery ? t('วางโดรนบนสนามก่อนบิน', 'Place the drone on the field first.')
      : '');
  const startDirect = () => { if (canStartDirect) void play(); };
  const startLabel = done ? t('บินอีกครั้ง', 'Fly again') : t('เริ่มบิน', 'Start flight');
  const remoteStatus = rescued ? 'กำลังจับแบตเตอรี่และพลิกโดรนกลางอากาศ'
    : done && launch && !requiresPickup ? 'กด KEY ถัดไปเพื่อบินจากจุดที่ลง หรือเดินไปกด G เพื่อย้ายโดรน'
    : canRecover && view === 'walk' ? pickupNearby ? 'กด G เก็บโดรน หรือ F ปรับจุดวาง' : 'เดินเข้าใกล้โดรนไม่เกิน 1.5 ม. แล้วกด G เก็บ'
    : flightInProgress
    ? playing ? t(`กำลังรัน KEY ${activeKey}`, `Running KEY ${activeKey}`) : t('หยุดชั่วคราว', 'Paused')
    : needsPlacementAfterRecovery && !launch ? 'กด F จัดจุดวางโดรนก่อนบินต่อ'
    : timeCarry >= flightLimit ? t("หมดเวลา · เริ่มเที่ยวบินใหม่", "Time limit reached. Start a new flight.")
    : codeErrors.length ? codeErrors[0].text
    : keyBindings.length ? t("กดปุ่มที่ขึ้นว่า “พร้อมกด” เพื่อเริ่มบิน", "Select a key marked Ready to start its mission.")
    : t("ยังไม่มีปุ่มพร้อมใช้ ผูกฟังก์ชันใน setup() หรือ loop() เช่น onKey1(runMission);", "Bind a key in setup() or loop(), for example onKey1(runMission).");
  const readyKey = (done && activeKey) || keyBindings.map((entry) => entry.key).sort((a, b) => a - b)[0];
  const live = started || manualActive;
  const events = log.filter((e) => e.kind !== 'info' || e.line);

  const keyboardFlying = keyboardRun.current && radioRun.current && flightInProgress;
  const radioFlying = (dedicatedRemote || keyboardFlying) && radioRun.current && flightInProgress;
  const radioReady = radioFlying && (hardwareConnected || keyboardFlying) && now >= RADIO_READY_MS && !radioEnding.current;
  const canSwitch = !placing && !preparingPhysics && (!flightInProgress || radioReady);
  const radioStatus = radioFlying
    ? radioEnding.current ? t("กำลังลงจอด", "Landing") : now < 3000 ? t("ใบพัดกำลังเร่งรอบ", "Propellers spinning up") : now < RADIO_READY_MS ? t("กำลังยกตัว", "Taking off") : radioMode ? t("บังคับได้แล้ว", "Controls ready") : activeKey ? `Coding · K${activeKey} กำลังทำงาน` : `Coding · รอ ${previewKey ? `K${previewKey}` : 'K2–K10'}`
    : !hardwareConnected ? 'ขึ้นบินด้วยคีย์บอร์ด หรือเชื่อมรีโมท'
    : !radioMode ? flightInProgress ? `Coding · K${activeKey} กำลังทำงาน` : `Coding · กด ${previewKey ? `K${previewKey}` : t("ปุ่ม KEY ด้านล่าง", "Keys below the field")} เพื่อเริ่มฟังก์ชันจากพื้น`
    : calibration === 'running' ? t("กำลังตั้งศูนย์ · รอ 3 วินาที", "Calibrating. Wait 3 seconds.") : calibration === 'ready' && radioCalibrated ? `ตั้งศูนย์แล้ว · กด ${takeoffName} เพื่อขึ้นบิน` : calibration === 'ready' ? `ตั้งศูนย์ไม่สำเร็จ · กด ${calibrateName} อีกครั้ง` : `กด ${calibrateName} เพื่อตั้งศูนย์`;
  const keyboardControls = (<>
    {!hardwareConnected && !flightInProgress && <Button size="sm" onClick={() => {
      if (view === 'walk') {
        if (document.pointerLockElement) document.exitPointerLock();
        setView('chase');
      }
      if (dedicatedRemote) {
        setRadioMode(true);
        onRadioModeChange?.(true);
      }
      keyboardRun.current = true;
      void play(undefined, undefined, false, true);
    }} disabled={placing || controlsBlocked || preparingPhysics || requiresPickup || needsPlacementAfterRecovery || walkGuideOpen || timeCarry + RADIO_READY_MS >= flightLimit}>
      <Keyboard className="size-4" />{t('ขึ้นบินด้วยคีย์บอร์ด', 'Fly with keyboard')}
    </Button>}
    {flightInProgress && !cfg.rcsa2027 && (keyboardFlying || !radioRun.current) && !replaying && <div className="flex flex-wrap items-center gap-2 text-xs">
      <Button size="sm" variant="outline" disabled={!playing || rescued || emergencyRequested || (keyboardFlying && !radioReady)} onClick={changeFlightMode}>
        {remoteManual ? t('M · กลับไปโหมดโค้ด', 'M · Switch to code') : t('M · บังคับเอง', 'M · Fly manually')}
      </Button>
      <span>{remoteManual ? 'WASD เคลื่อนที่ · ↑↓ ขึ้นลง · ←→ หมุน' + (keyboardFlying ? ' · B ปล่อยบอล' : '')
        : keyboardFlying ? 'Coding · กดเลขเรียก KEY (0 = 10)' : 'กำลังบินตามโค้ด'}</span>
      {keyboardFlying && !dedicatedRemote && <Button size="sm" disabled={!radioReady} onClick={() => landRadio()}>ลงจอด</Button>}
    </div>}
  </>);
  const displayScore = (raw: number) => cfg.stage8Rig && cfg.duel ? stage8PracticeScore(raw, cfg.duel) : raw;
  const rawDuelScore = duelRawScore(result, now, cfg.duelK1K4 ? scoreCarry : 0);
  const stagePoints = displayScore(rawDuelScore);
  const compactDock = studioMode && expanded;
  const runningWithoutKeyInput = flightInProgress && (!keyboardFlying || remoteManual);
  const flightModeControls = studioMode && cfg.rcsa2027 && !dedicatedRemote && !previewKey && (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('โหมดบิน', 'Flight mode')}>
      {[false, true].map(manual => {
        const active = (flightInProgress ? remoteManual : radioMode) === manual;
        return <Button key={String(manual)} size="sm" variant={active ? 'default' : 'ghost'} aria-pressed={active}
          disabled={placing || preparingPhysics || controlsBlocked || rescued || flightInProgress && (!playing || emergencyRequested || (keyboardFlying && !radioReady))}
          onClick={() => {
            if (active) return;
            if (flightInProgress) changeFlightMode();
            else switchRadioMode(manual);
          }}>
          {manual ? t('บังคับเอง', 'Manual') : t('บินตามโค้ด', 'Coding')}
        </Button>;
      })}
      {radioMode && !flightInProgress && keyboardControls}
      {flightInProgress && keyboardFlying && <Button size="sm" variant="outline" disabled={!radioReady} onClick={() => landRadio()}>
        {t('ลงจอด', 'Land')}
      </Button>}
    </div>
  );
  const quickControls = studioMode && !dedicatedRemote && !previewKey && !placing && view !== 'walk' && (
    <div className="flex flex-wrap items-center gap-1.5">
      {cfg.practiceI2 && <span className="text-xs">I2 · ซ้าย {loaded.L}/20 · ขวา {loaded.R}/20</span>}
      {canPlaceByHand && !requiresPickup && <Button size="sm" variant="outline" onClick={openPlacement}>ปรับจุดวาง</Button>}
      {flightInProgress && <Button size="sm" onClick={togglePause}>{playing?'หยุดชั่วคราว':'บินต่อ'}</Button>}
      {started && <Button size="sm" variant="ghost" className="ml-auto" onClick={reset}>เริ่มใหม่</Button>}
    </div>
  );
  const missionControls = !dedicatedRemote && !bigPlay && <section className={compactDock ? "flex min-w-0 flex-wrap items-center gap-1.5" : studioMode ? "grid gap-2 border-t border-line bg-surface px-2 py-2" : directFlight ? "flex flex-wrap items-center gap-2" : "grid gap-2 squircle-2xl border border-line bg-surface p-3"} data-tour={previewKey ? undefined : "sim-keys"} aria-label={directFlight ? t("ควบคุมการบิน", "Flight controls") : t("ปุ่มรีโมต", "Remote keys")}>
        {flightModeControls}
        {directFlight ? <div className="flex flex-wrap items-center gap-3">
          <Button className="min-h-10" disabled={!canStartDirect} onClick={startDirect}><Play aria-hidden />{startLabel}</Button>
          {directStatus && <p role="status" className={`text-sm ${codeErrors.length ? "text-destructive" : "text-muted-foreground"}`}>{directStatus}</p>}
        </div> : <>
        {!compactDock && <div>
          <h3 className="font-bold">{t("ปุ่มรันภารกิจ", "Mission keys")}</h3>
          {cfg.missionRules && <p role="status" className="text-xs">
            {activeMissionStep ? `ขั้นถัดไป · K${activeMissionStep.key} · ${activeMissionStep.objectId}` : 'ทำครบทุกขั้นแล้ว'}
          </p>}
          <p aria-live="polite" className={`text-xs leading-5 ${codeErrors.length && !flightInProgress ? 'text-destructive' : 'text-muted-foreground'}`}>
            {cfg.stage8Rig && keyBindings.length > 0 && !flightInProgress && !codeErrors.length
              ? (loadedOnce ? `ซ้าย ${loaded.L}/20 · ขวา ${loaded.R}/20` : readyLoad ? 'จอดที่ Reload แล้ว' : 'ลงที่ Reload แล้วกด Load เพื่อเติมบอล')
              : remoteStatus}
          </p>
        </div>}
        {compactDock && runningWithoutKeyInput && <span role="status" className="px-1 text-xs text-muted-foreground">
          {playing ? activeKey ? t(`กำลังบิน K${activeKey}`, `Flying K${activeKey}`) : t('กำลังบิน', 'Flying') : t('หยุดชั่วคราว', 'Paused')}
        </span>}
        {(!compactDock || !runningWithoutKeyInput) && (() => {
          const allKeys = remoteKeys ?? Array.from({ length: 12 }, (_, index) => index + 1);
          const renderKey = (key: number) => {
            const binding = keyBindings.find((entry) => entry.key === key);
            const needsBalls = cfg.stage8Rig && key === 3 && (!loadedOnce || loaded.L + loaded.R === 0);
            const disabled = (studioMode && (placing || controlsBlocked || preparingPhysics || flightInProgress && !keyboardFlying))
              || (cfg.rcsa2027 && studioMode && (flightInProgress ? remoteManual : radioMode))
              || needsBalls || !binding || codeErrors.length > 0 || requiresPickup || rescued || needsPlacementAfterRecovery && !launch || timeCarry >= flightLimit;
            const status = (cfg.rcsa2027 && studioMode && (flightInProgress ? remoteManual : radioMode)) ? t('โหมด Manual', 'Manual mode') : !binding ? (blockCommandCounts?.[key] === 0 ? t('ยังไม่มีคำสั่ง', 'No commands') : t("ยังไม่ผูก", "Unbound"))
              : needsBalls ? loadedOnce ? t("บอลหมด", "No balls left") : t("ต้องโหลดบอล", "Load balls first")
              : rescued ? t("กำลังพลิกโดรน", "Flipping drone")
              : timeCarry >= flightLimit ? t("หมดเวลา", "Time expired")
              : keyboardFlying && !remoteManual ? t('สั่งกลางอากาศ', 'Run in flight')
              : flightInProgress ? t("งานเดิมยังรัน", "Mission running")
              : remoteManual ? t("โหมด manual", "Manual mode")
              : codeErrors.length ? t("แก้โค้ดก่อน", "Fix sketch first")
              : studioMode && binding.doubleFunctionName ? (binding.doubleFunctionName === binding.functionName
                ? t("กดสองครั้ง", "Double tap") : t("กดครั้งเดียว / สองครั้ง", "Single / double tap"))
              : t("พร้อมกด", "Ready");
            return (
              <Button key={key} type="button" variant={disabled || flightInProgress || remoteManual ? 'outline' : 'default'}
                size={compactDock ? 'sm' : 'default'}
                className={compactDock ? 'min-h-8' : "h-auto min-h-11 min-w-0 flex-col items-start gap-0.5 px-1.5 py-1 text-left disabled:border-line disabled:bg-surface-2 disabled:text-muted-foreground disabled:opacity-100"}
                title={compactDock ? status : undefined}
                disabled={disabled} onClick={() => pressKey(key)}>
                <span className="flex w-full flex-wrap items-center justify-between gap-x-1">
                  <span className="text-xs font-bold">{cfg.stage8Rig && key <= 3 ? `K${key} · ${['จุดตรวจ', 'ลอดห่วง', 'ส่งบอล'][key - 1]}` : `KEY ${key}`}</span>
                  {!compactDock && <span className="text-xs">{status}</span>}
                </span>
                {!compactDock && binding && <span className="w-full truncate font-mono text-xs font-normal">{blockCommandCounts ? `${blockCommandCounts[key]} ${blockCommandCounts[key] === 1 ? 'command' : 'commands'}` : `${binding.functionName}()`}</span>}
              </Button>
            );
          };
          const gridClass = compactDock ? 'flex flex-wrap gap-1' : remoteKeys ? 'grid grid-cols-2 gap-2'
            : studioMode && fullHeightField ? 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,7.5rem),1fr))] gap-1.5'
            : 'grid grid-cols-3 gap-1.5 sm:grid-cols-4 xl:grid-cols-6';
          // ตัวจำลองหลัก: แสดงเฉพาะ KEY ที่ผูกแล้ว ปุ่มที่ว่างพับไว้ ไม่ให้ 10 ช่อง "ยังไม่ผูก" บังตา
          if (remoteKeys) return <div className={gridClass}>{allKeys.map(renderKey)}</div>;
          const bound = allKeys.filter(key => (cfg.stage8Rig && key <= 3) || parsedBindings.some(entry => entry.key === key));
          const free = allKeys.filter((key) => !bound.includes(key));
          return <>
            {bound.length > 0 && <div className={gridClass}>{bound.map(renderKey)}</div>}
            {free.length > 0 && !cfg.stage8Rig && !compactDock && (
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer select-none py-1 font-semibold hover:text-foreground">{t("KEY ที่ยังไม่ผูก", "Unbound keys")} ({free.length}) · {blockCommandCounts ? t('ต่อคำสั่งไว้ใต้บล็อก KEY', 'Connect commands below a KEY block') : t("ผูกเพิ่มได้ใน loop()", "Bind keys in loop()")}</summary>
                <div className={gridClass + ' mt-1'}>{free.map(renderKey)}</div>
              </details>
            )}
          </>;
        })()}
        </>}
        {cfg.missionRules && <Button size="sm" variant={readyLoad ? 'default' : 'outline'} disabled={!readyLoad} onClick={loadBalls} title="Shift+S">
          เติมบอลที่ Reload · ซ้าย {loaded.L}/{cfg.missionRules.left} · ขวา {loaded.R}/{cfg.missionRules.right}
        </Button>}
        {cfg.stage8Rig && (!compactDock || !flightInProgress && !loadedOnce) && <div>
          <Button size="sm" variant={readyLoad ? 'default' : 'outline'} disabled={!readyLoad} onClick={loadBalls} title="Shift+S">
            {loadedOnce ? t('โหลดแล้ว', 'Loaded') : t('Load 40 ลูก', 'Load 40 balls')}
          </Button>
        </div>}
      </section>;

  const mountedI2 = twinRig && !cfg.bareAirframe ? {
    pair: true,
    angle: twinRig==='i2' ? gateAngle : 90+41*(gatePositions[1]??0),
    rightAngle: twinRig==='i2' ? rightAngle : 90+41*(gatePositions[4]??0),
    fan: twinRig==='i2' ? cfg.fan : undefined,
    stock: tubeStock,
  } : cfg.singleGate && !cfg.bareAirframe ? { angle: gateAngle, fan: cfg.fan, stock: tubeStock } : undefined;
  const radioTelemetry = radioFlying ? frameAt(result.frames, now) : null;
  return (
    <DroneRuntimeContext.Provider value={{studioAirframe:studioMode,blueprint:cfg.blueprint,run:result?.physical,time:playheadRef}}><div className={previewKey ? "grid min-w-0 gap-2" : fullHeightField ? "grid min-w-0 gap-3" : "grid gap-3 xl:h-full xl:min-h-0 xl:grid-rows-[minmax(12rem,1fr)_auto_auto_auto] xl:gap-2"}>
      {preparingPhysics&&<p role="status" className="text-sm">{t("กำลังคำนวณแรงยก น้ำหนัก และกลไกของลำ…", "Calculating lift, weight, and mechanisms…")}</p>}
      <details open={!studioMode || dedicatedRemote} className={!fullHeightField || previewKey ? 'hidden' : studioMode && !dedicatedRemote ? 'order-last text-sm' : 'text-sm'}>
        <summary className="cursor-pointer text-muted-foreground">ตั้งค่าการบินและแสงในสนาม</summary>
      {fullHeightField && !previewKey && <section className="grid min-w-0 grid-cols-1 gap-3 squircle-2xl border border-line bg-surface p-3" aria-label={t("สภาพการบิน", "Flight conditions")}>
        <div className="flex flex-wrap items-center gap-2">
          {dedicatedRemote && <div role="group" aria-label={t("โหมดควบคุม", "Control mode")} className="mr-auto flex flex-wrap gap-1 squircle-xl border border-line bg-surface-2 p-1">
            <Button type="button" size="sm" variant={!radioMode ? 'default' : 'ghost'} aria-pressed={!radioMode} disabled={!canSwitch} onClick={() => switchRadioMode(false)}><Braces className="size-4" /> {t("รันโค้ด", "Coding")}</Button>
            <Button type="button" size="sm" variant={radioMode ? 'default' : 'ghost'} aria-pressed={radioMode} disabled={!canSwitch} onClick={() => switchRadioMode(true)}><Gamepad2 className="size-4" /> {t("บังคับเอง", "Manual")}</Button>
          </div>}
          {launchPads.length > 0 && <label className="flex flex-wrap items-center gap-2 text-sm">จุดขึ้นบิน
            <StudioSelect aria-label="เลือกฐานขึ้นบิน" value={launchId || '__start'} disabled={started || placing || preparingPhysics || !!launch || holdingDrone}
              onChange={e => chooseLaunch({ scene: originalScene, id: e.target.value === '__start' ? '' : e.target.value })}>
              <StudioOption value="__start">จุดเริ่มต้น</StudioOption>
              {launchPads.map(p => <StudioOption key={p.id} value={p.id}>{p.id} · {p.height} ซม.</StudioOption>)}
            </StudioSelect>
          </label>}
          {!expanded && keyboardControls}
          <MatControls scene={scene} disabled={flightInProgress || placing || preparingPhysics} onApply={mat => setOverride({ source: originalScene, mat })} />
          <h3 className="mr-auto text-sm font-bold">{t("ระดับการบิน", "Difficulty")}</h3>
          <TooltipProvider><div role="group" aria-label={t("ระดับการบิน", "Difficulty")} className="flex gap-1 squircle-xl border border-line bg-surface-2 p-1">
            {DIFFICULTY_OPTIONS.map(({ id, label, tip }) => <Tooltip key={id}><TooltipTrigger render={<Button type="button" size="sm" variant={difficulty === id ? 'default' : 'ghost'} aria-pressed={difficulty === id} disabled={flightInProgress} onClick={() => setDifficulty(id)} />}>{t(label[0], label[1])}</TooltipTrigger><TooltipContent side="bottom">{t(tip[0], tip[1])}</TooltipContent></Tooltip>)}
          </div></TooltipProvider>
        </div>
        <details className="border-t border-line pt-2 text-sm">
          <summary className="cursor-pointer font-semibold focus-visible:outline-2 focus-visible:outline-brand-blue">{t("ไฟในสนาม", "Field lighting")}</summary>
          <p className="mt-1 text-xs text-muted-foreground">{lightsLocked ? t("ระดับยากบังคับเปิดไฟพื้นทั้ง 4 มุม · แสงสะท้อนรบกวน optical flow ใส่ฝาครอบบังแสงที่ลำ (แต่งโดรนบนเว็บ) ช่วยได้", "Hard mode keeps the four floor lights on. Reflections can affect optical flow.") : t("ไฟด้านบนสาดทั่วสนาม · ไฟพื้นสาดเฉพาะแนว · ระดับยากแสงมีผลต่อ optical flow", "Overhead lights cover the field. Floor lights are directional and affect optical flow in Hard mode.")}</p>
          <FieldSet className="mt-3 gap-2"><FieldLegend variant="label">{t("ไฟด้านบน 4 มุม", "Overhead lights")}</FieldLegend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{ceilingLights.map((enabled, index) => <label key={index} className="flex items-center gap-2 squircle-xl border border-line bg-surface-2 px-2 py-1.5 text-xs"><input type="checkbox" checked={enabled} onChange={event => setCeilingLights(previous => previous.map((value, i) => i === index ? event.target.checked : value) as CeilingLights)} />{[t("ซ้ายบน", "Top left"), t("ขวาบน", "Top right"), t("ซ้ายล่าง", "Bottom left"), t("ขวาล่าง", "Bottom right")][index]}</label>)}</div>
          </FieldSet>
          <FieldSet className="mt-3 gap-2"><FieldLegend variant="label">{t("ไฟติดพื้น 4 มุม", "Floor lights")}</FieldLegend>
          <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" disabled={lightsLocked} onClick={() => setLights(LIGHTS_OFF.map(light => ({ ...light })) as FieldLights)}>{t("ปิดทั้งหมด", "Turn all off")}</Button><Button type="button" size="sm" variant="outline" onClick={() => setLights(LIGHTS_ON.map(light => ({ ...light })) as FieldLights)}>{t("เปิดทั้งหมด", "Turn all on")}</Button></div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {lights.map((light, index) => <div key={index} className="grid gap-2 squircle-xl border border-line bg-surface-2 p-2">
              <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={light.enabled} disabled={lightsLocked} onChange={event => setLights(previous => previous.map((item, i) => i === index ? { ...item, enabled: event.target.checked } : item) as FieldLights)} />{[t("ซ้ายบน", "Top left"), t("ขวาบน", "Top right"), t("ซ้ายล่าง", "Bottom left"), t("ขวาล่าง", "Bottom right")][index]}</label>
              <div className="flex items-center gap-2"><label className="sr-only" htmlFor={`sim-led-${index}`}>{t("สีไฟ", "Light color")}{index + 1}</label><StudioSelect id={`sim-led-${index}`} value={light.color} disabled={!light.enabled} onChange={event => setLights(previous => previous.map((item, i) => i === index ? { ...item, color: event.target.value as typeof item.color } : item) as FieldLights)} className="min-h-9 flex-1 squircle-xl border border-line bg-surface px-2 text-sm"><StudioOption value="cyan">{t("ฟ้า", "Cyan")}</StudioOption><StudioOption value="blue">{t("น้ำเงิน", "Blue")}</StudioOption><StudioOption value="ice">{t("ฟ้าอ่อน", "Light blue")}</StudioOption></StudioSelect>
                <label className="sr-only" htmlFor={`sim-led-strength-${index}`}>{t("ความแรงไฟ", "Intensity")}{index + 1}</label><input id={`sim-led-strength-${index}`} type="range" min="0" max="1" step="0.1" value={light.intensity} disabled={!light.enabled} onChange={event => setLights(previous => previous.map((item, i) => i === index ? { ...item, intensity: Number(event.target.value) } : item) as FieldLights)} className="w-24" /><span className="w-7 text-right font-mono text-xs">{Math.round(light.intensity * 10)}</span></div>
            </div>)}
          </div>
          </FieldSet>
        </details>
      </section>}
      </details>
      {cfg.duel && !cfg.stage8Rig && !previewKey && <div className="grid min-w-0 gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span>{t('สนาม','Field')} {cfg.fieldSize?.width??10} × {cfg.fieldSize?.length??10} {t('ม. รวมขอบ · ในเส้นขาว ≈ 8.33 × 8.33 ม.','m including border · ≈ 8.33 × 8.33 m inside the white line')}</span>
          <Button size="sm" variant="outline" aria-expanded={showGates} onClick={()=>setShowGates(!showGates)}>{t('ชุดปล่อย 3D','3D ball gates')} · {loaded.L} / {loaded.R}</Button>
        </div>
        {showGates && (cfg.singleGate?<SingleGate playback fan={cfg.fan} stock={tubeStock} port={`PORT${cfg.singleGate}`} angle={gateAngle} curves={cfg.servoCurves??null} live={false} change={()=>{}} test={()=>{}}/>:<div className="h-80"><GateAssembly pair={cfg.servoGates} open={[gatePositions[1]??0,gatePositions[4]??0]} counts={[loaded.L,loaded.R]}/></div>)}
      </div>}
      <div className={expanded ? 'fixed inset-0 z-[100] flex h-dvh w-screen flex-col overflow-hidden bg-surface' : 'contents'}>
      <div data-flight-arena className={expanded
        ? 'relative min-h-0 flex-1 overflow-hidden'
        : `relative w-full overflow-hidden squircle-2xl border border-line bg-surface ${previewKey ? "aspect-[4/3] max-h-[55dvh] sm:aspect-video" : fullHeightField ? "h-[min(46svh,24rem)] min-h-[15rem] sm:h-[min(50svh,36rem)] sm:min-h-[18rem]" : "aspect-[4/3] sm:aspect-video xl:aspect-auto xl:h-full xl:min-h-0"}`}>
        {mode === '3d' ? (
          <Field3D event={event} capturePhone={dedicatedRemote && !studioMode ? capturePhone : undefined} drone={{ ...pose2d }} onDrone={placing ? movePlacementDrone : () => { }} view={view} shot={null} low={low} live={live} animate={playing} poseRef={poseRef} playheadRef={playheadRef} marks={marks} highlight={highlight} dartInventory={{ front: Math.max(0, 2 - marks.darts.filter((item) => item.mount === 'front').length), back: Math.max(0, 2 - marks.darts.filter((item) => item.mount === 'back').length) }} holdKey={holdKey} statusKey={activeKey} ledRgb={ledRgb} loaded={loaded} gatePositions={gatePositions} mountedI2={mountedI2} scene={spec3d} measurements={measurements} showDimensions={!previewKey && showDimensions} dimensionFrom={dimensionFrom.id} dimensionTo={dimensionTo?.id} lights={fullHeightField ? lights : undefined} ceilingLights={fullHeightField ? ceilingLights : undefined} walkPoseRef={fullHeightField ? walkPoseRef : undefined} walkInputRef={fullHeightField ? walkInputRef : undefined} walkControlsEnabled={(!dedicatedRemote || !flightInProgress) && !controlsBlocked && !walkGuideOpen && !keyPickerOpen} onWalk={fullHeightField ? onWalk : undefined} placement={placing ? { heading: placementYaw, centerHeight: groundAltitudeAt(placementCenter.x, placementCenter.y), center: toField(placementCenter.x, placementCenter.y), surface: groundAltitudeAt(placementTarget.x, placementTarget.y) - bottom, target: toField(placementTarget.x, placementTarget.y), aligned: placementAligned, onRotate: yaw => setDraftLaunch(current => current ? { ...current, yaw: Math.round(yaw) % 360 } : current) } : undefined} dropPreview={dropPreview} carryingDrone={holdingDrone && !placing} rescuePose={rescued ? rescuePose : null} />
        ) : mode === 'pending' ? (
          <div role="status" className="grid size-full place-items-center text-sm text-muted-foreground">
            {mode === 'pending' ? t('กำลังเตรียมสนาม 3D', 'Loading 3D field') : t('เครื่องนี้เปิดสนาม 3D ไม่ได้', '3D rendering unavailable')}
          </div>
        ) : (
          <FieldPlan2D event={event} drone={pose2d} interactive={false} className="size-full p-2" scene={spec2d} measurements={measurements} balls={marks.balls} time={now} />
        )}

        {expanded && !flightModeControls && !placing && fullHeightField && !previewKey && view !== 'walk' && (keyboardFlying || (flightInProgress && !radioRun.current) || (!hardwareConnected && !flightInProgress)) &&
          <div className={`absolute left-3 z-30 max-w-[calc(100%-1.5rem)] squircle-xl bg-surface/95 p-2 ${dedicatedRemote ? 'bottom-24 sm:bottom-20' : 'bottom-12'}`}>{keyboardControls}</div>}
        {!dedicatedRemote && !placing && fullHeightField && mode === '3d' && view === 'walk' && <>
          <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 size-2 -translate-x-1/2 -translate-y-1/2 squircle-xl border border-foreground bg-surface/60" />
          <TouchWalkControls inputRef={walkInputRef} />
          {remoteOpen && <div id="walk-remote" className={`absolute right-3 z-30 grid max-h-[calc(100%-7rem)] w-[min(20rem,calc(100%-1.5rem))] min-w-0 content-start gap-2 overflow-y-auto overscroll-contain squircle-2xl border border-line bg-surface/95 p-3 text-foreground shadow-xl backdrop-blur lg:hidden ${expanded ? 'top-40 max-sm:max-h-[calc(100%-11rem)] sm:top-24' : 'top-24'}`}>
            <h3 className="text-sm font-bold">รีโมท · {remoteManual ? 'manual' : 'coding'}</h3>
            <p role="status" className="text-xs text-muted-foreground">{remoteStatus}</p>
            <div className="grid grid-cols-3 gap-1">{keyBindings.map(binding => <Button key={binding.key} type="button" size="sm" variant="outline" disabled={rescued || !!codeErrors.length || timeCarry >= flightLimit} onClick={() => pressKey(binding.key)}>KEY {binding.key}</Button>)}</div>
            <div className="flex flex-wrap gap-1"><Button type="button" size="sm" variant={remoteManual ? 'default' : 'outline'} disabled={!started || done || rescued} onClick={toggleManual}>{remoteManual ? t("กลับ coding", "Return to coding") : t("เข้า manual", "Manual control")}</Button><Button type="button" size="sm" variant="outline" disabled={!flightInProgress || rescued || emergencyRequested} onClick={emergencyLand} title="E">{t("ลงฉุกเฉิน", "Emergency land")}</Button>{view === 'walk' && canRecover && <Button type="button" size="sm" disabled={!pickupNearby} onClick={pickUpDrone} title="G">{flightInProgress ? t("จับแล้วพลิก", "Catch and flip") : t("G · เก็บโดรน", "G · Pick up")}</Button>}</div>
            {remoteManual && <div className="flex flex-wrap gap-2"><TouchStick label={t("บังคับแนวราบ", "Horizontal control")} onMove={(x, y) => updateStick({ right: x, forward: y })} /><TouchStick label={t("ขึ้นลงและหมุน", "Altitude and yaw")} onMove={(x, y) => updateStick({ yaw: x, up: y })} /></div>}
          </div>}
          <div className="absolute bottom-3 right-3 z-20 grid w-40 gap-1.5 lg:inset-x-0 lg:bottom-3 lg:w-auto lg:flex lg:justify-center lg:px-3">
            <div className="grid max-h-32 grid-cols-3 gap-1 overflow-y-auto overscroll-contain lg:hidden" role="group" aria-label={t("ปุ่มบนรีโมท", "Remote keys")}>
              {keyBindings.map(binding => <Button key={binding.key} type="button" size="sm" variant="outline" className="min-h-10 bg-surface/95 px-1 font-mono text-xs" disabled={!launch || rescued || remoteManual || !!codeErrors.length || timeCarry >= flightLimit} onClick={() => pressKey(binding.key)}>KEY {binding.key}</Button>)}
            </div>
            {!directFlight && !keyBindings.length && <p className="squircle-xl bg-surface/90 px-2 py-1 text-center text-xs lg:hidden">{blockCommandCounts ? 'Connect commands below a KEY block before flying' : t("ผูก KEY ในโค้ดก่อนบิน", "Bind a key in the sketch before flying.")}</p>}
            <div className="grid grid-cols-2 gap-1 lg:hidden">
              <Button type="button" size="sm" variant={remoteManual ? 'default' : 'outline'} className="min-h-10 px-1 text-xs" disabled={!started || done || rescued} onClick={toggleManual}>{remoteManual ? t("คำสั่ง", "Commands") : t("บังคับก้าน", "Manual control")}</Button>
              <Button type="button" size="sm" variant="outline" className="min-h-10 bg-surface/95 px-1 text-xs" disabled={!flightInProgress || rescued || emergencyRequested} onClick={emergencyLand}>{t("ลงฉุกเฉิน", "Emergency land")}</Button>
            </div>
            {remoteManual && <Button type="button" size="sm" variant="outline" className="min-h-10 bg-surface/95 lg:hidden" aria-expanded={remoteOpen} aria-controls="walk-remote" onClick={() => setRemoteOpen(value => !value)}>{remoteOpen ? t("ปิดก้านโดรน", "Hide joysticks") : t("เปิดก้านโดรน", "Show joysticks")}</Button>}
            {placementSpot && <Button size="sm" onClick={placeByHand}>T · วางตรงที่มอง</Button>}
            {!flightInProgress && !requiresPickup && <Button type="button" size="sm" className="min-h-10" disabled={!holdingDrone && !pickupNearby} onClick={openPlacement} title="F">{launch ? t("ปรับจุดวาง", "Adjust start position") : t("จัดจุดวาง", "Set start position")}</Button>}
            {view === 'walk' && canRecover && <Button type="button" size="sm" className="min-h-10" disabled={!pickupNearby} onClick={pickUpDrone} title="G">{flightInProgress ? t("จับแล้วพลิก", "Catch and flip") : t("G · เก็บโดรน", "G · Pick up")}</Button>}
          </div>
          <p className="pointer-events-none absolute bottom-3 left-3 z-20 hidden max-w-48 squircle-xl border border-line bg-surface/90 px-2 py-1 text-[11px] leading-5 text-foreground lg:block">WASD เดิน · G จับโดรนกลางอากาศ<br />T วางตรงที่มอง · F ปรับตำแหน่ง · E ฉุกเฉิน · R เริ่มใหม่</p>
        </>}

        {!dedicatedRemote && !keyboardFlying && !studioMode && expanded && fullHeightField && view !== 'walk' && !placing && <p className="pointer-events-none absolute bottom-3 left-3 z-20 hidden squircle-xl border border-line bg-surface/90 px-2 py-1 text-[11px] text-foreground lg:block">1–9 สั่ง KEY · K เลือก KEY · R เริ่มใหม่ · Esc ย่อ</p>}

        {placing && draftLaunch && <div className="absolute left-3 bottom-3 z-40 grid max-h-[calc(100%-4rem)] overflow-y-auto w-[min(20rem,calc(100%-1.5rem))] gap-1.5 squircle-2xl border border-line bg-surface/95 p-2.5 text-sm text-foreground shadow-xl md:w-80" role="dialog" aria-label={t("จัดจุดวางโดรน", "Set drone start position")}>
          <div className="flex items-center justify-between gap-2"><h3 className="font-bold">{t("จัดจุดวางโดรน", "Set drone start position")}</h3><span className="shrink-0 text-xs font-semibold">{t("หัว", "Heading")}{Math.round(draftLaunch.yaw)}°</span></div>
          <label className="flex items-center justify-between gap-2 text-sm">
            {t('มุมหัวโดรน (°)', 'Heading (°)')}
            <input type="number" min={0} max={360} step={1} className="w-24 squircle-lg border border-line bg-canvas px-2 py-1"
              value={Number(draftLaunch.yaw.toFixed(3))}
              onFocus={e=>e.currentTarget.select()}
              onChange={e=>{
                const yaw=e.currentTarget.valueAsNumber;
                if(Number.isFinite(yaw)&&yaw>=0&&yaw<=360) setDraftLaunch(current=>current?{...current,yaw}:current);
              }}/>
            <Button type="button" variant="outline" size="sm" onClick={()=>setDraftLaunch({...draftLaunch,yaw:180})}>180°</Button>
          </label>
          {placementReturnViewRef.current==='walk' && <div role="group" aria-label={t("มุมมองจัดวาง", "Placement view")} className="flex items-center gap-1">
            <Button type="button" size="sm" variant={view === 'walk' ? 'default' : 'outline'} aria-pressed={view === 'walk'} className="flex-1" onClick={() => changePlacementView('walk')}><Footprints className="size-4" />{t("มุมคนยืน", "Standing")}</Button>
            <Button type="button" size="sm" variant={view === 'top' ? 'default' : 'outline'} aria-pressed={view === 'top'} className="flex-1" onClick={() => changePlacementView('top')}><Layers className="size-4" />{t("มุมบน", "Overhead")}</Button>
            <kbd className="px-1 text-xs text-muted-foreground" title={t("สลับมุมมอง", "Switch view")}>V</kbd>
          </div>}
          <p className="text-xs text-muted-foreground">{t("จุด ", "Position ")}{((draftLaunch.x - 500) / 100).toFixed(2)}, {((500 - draftLaunch.y) / 100).toFixed(2)}{t("ม. · ลากหรือใช้ลูกศร · Q/E หมุนหัว", "m · Drag or use arrows · Q/E to turn")}</p>
          <div className="flex gap-1">
            <Button type="button" size="sm" variant="outline" className="flex-1 px-1" onClick={() => focusPlacement(placementOptions.ahead)}>{t(placementReturnViewRef.current==='walk'?'ตรงหน้า':'จุดเดิม', "In front")}</Button>
            {placementOptions.pad && <Button type="button" size="sm" variant="outline" className="flex-1 px-1" onClick={() => focusPlacement(placementTarget)}>{t("กลางฐาน", "Pad center")}</Button>}
            <Button type="button" size="sm" variant="outline" className="px-2" aria-label={t("หมุนหัวซ้าย 5 องศา", "Turn left 5°")} onClick={() => moveDraft(0, 0, -5)}>↶</Button><Button type="button" size="sm" variant="outline" className="px-2" aria-label={t("หมุนหัวขวา 5 องศา", "Turn right 5°")} onClick={() => moveDraft(0, 0, 5)}>↷</Button></div>
          {(rescueStatus.startsWith('เดินเข้าใกล้ตำแหน่ง') || rescueStatus.startsWith('วางโดรนให้ห่าง')) && <p role="alert" className="text-xs text-destructive">{rescueStatus}</p>}
          <div className="flex gap-1.5"><Button type="button" size="sm" className="flex-1" title="F" onClick={confirmPlacement}>{t("ยืนยันวาง", "Place drone")}</Button><Button type="button" size="sm" variant="outline" onClick={cancelPlacement}>{t("ยกเลิก", "Cancel")}</Button></div>
        </div>}

        {dedicatedRemote && !placing && <div className="absolute inset-x-2 bottom-2 z-20 grid gap-2 sm:inset-x-3 sm:bottom-3">
          {mode==='3d' && view==='walk' && !flightInProgress && (holdingDrone || canRecover) && <div className="w-fit squircle-xl bg-surface/95 p-2 text-sm">
            {holdingDrone ? placementSpot ? <Button size="sm" onClick={placeByHand}>T · วางตรงที่มอง</Button> : 'ใช้ WASD เดิน แล้วคลิกสนามและก้มมองพื้นโล่งใกล้ตัว'
              : pickupNearby ? <Button size="sm" onClick={pickUpDrone}>G · เก็บโดรน</Button> : 'ใช้ WASD เดินเข้าใกล้โดรนในระยะ 1.5 ม.'}
          </div>}
          {canPlaceByHand && !requiresPickup && (holdingDrone || pickupNearby) && <Button className="w-fit" size="sm" onClick={openPlacement}>F · จัดจุดวาง</Button>}
          {radioFlying && <div className="pointer-events-none flex flex-wrap gap-1.5">
            <span className="squircle-xl border border-line bg-surface/95 px-2 py-1 text-xs font-semibold">{radioStatus}</span>
            {radioTelemetry && <span className="squircle-xl border border-line bg-surface/95 px-2 py-1 font-mono text-xs tabular-nums">{(radioTelemetry.z / 100).toFixed(2)} m · HDG {String(((Math.round(radioTelemetry.yaw) % 360) + 360) % 360).padStart(3, '0')}°</span>}
            {(cfg.hoops?.length || cfg.waypoints?.length) ? <span className="squircle-xl border border-line bg-surface/95 px-2 py-1 text-xs">{t("ผ่าน", "Passed")}{result.visits.filter(visit => visit.t <= now).length}/{(cfg.hoops?.length ?? 0) + (cfg.waypoints?.length ?? 0)}</span> : null}
          </div>}
          <div className="flex flex-wrap items-center gap-1.5 squircle-xl border border-line bg-surface/95 p-1.5 shadow-lg">
            {!studioMode && <PhoneRemoteHost
              capture={capturePhone}
              display={{ mode: radioMode ? 'manual' : 'code', hint: radioStatus }}
              locked={flightInProgress}
              onConnection={onPhoneConnection}
              onStick={stick => {
                phoneReadout.current = { ...phoneReadout.current, axes: stick };
                if (radioMode && radioReady && playing) handleRadioStick(stick);
              }}
              onKey={key => {
                phoneReadout.current = { ...phoneReadout.current, lastKey: key };
                radioKey(key);
              }}
            />}
            <Button size="sm" variant="outline" disabled={!canSwitch} onClick={() => switchRadioMode(!radioMode)}>{modeSwitchName === 'K1' ? 'K1 · ' : ''}{radioMode ? 'Coding' : 'Manual'}</Button>
            {radioMode && hardwareConnected && !radioFlying && <>
              <Button size="sm" variant="outline" disabled={!hardwareConnected || calibration === 'running'} onClick={calibrateRadio}>{calibrateName} · {t("ตั้งศูนย์", "Calibrate")}</Button>
            <Button size="sm" disabled={!hardwareConnected || calibration !== 'ready' || !radioCalibrated || needsPlacementAfterRecovery || requiresPickup} onClick={startRadio}>{takeoffName} · ขึ้นบิน</Button>
            </>}
            {radioFlying && <Button size="sm" variant="outline" disabled={!radioReady || radioEnding.current} onClick={() => landRadio()}>{radioMode ? keyboardFlying || usingE01 ? t("ลงจอดอัตโนมัติ", "Auto land") : 'K8 · ลงจอดอัตโนมัติ' : t("ลงจอด", "Land")}</Button>}
            {radioReady && radioMode && (cfg.initialPayload || cfg.platforms.length > 0) && <Button size="sm" variant="outline" disabled={!PAYLOAD_CHANNELS.some(channel => countsFor(loaded)[channel] > 0)} onClick={() => recordAction({ t: 0, type: 'radio-drop' })}>{t("ปล่อยบอล", "Drop ball")}</Button>}
            <span role="status" className="text-xs font-medium text-muted-foreground sm:ml-auto">
              {requiresPickup ? 'เดินไปเก็บโดรนด้วย G ก่อนบินต่อ'
                : needsPlacementAfterRecovery ? 'วางโดรนด้วย T ก่อนบินต่อ'
                : done && radioMode && launch && radioCalibrated ? `กด ${takeoffName} เพื่อขึ้นจากจุดที่จอด`
                : radioStatus}
            </span>
          </div>
        </div>}

        {reloadPrompt && <div className="absolute bottom-16 left-3 z-40 flex items-center gap-2 squircle-xl bg-surface p-2">
          <Button size="sm" onClick={openReload}>เติมบอลที่ Reload <kbd className="ml-1">Shift+S</kbd></Button>
          <Button size="sm" variant="ghost" onClick={() => finishReload(false)}>ข้าม</Button>
        </div>}
        <Dialog open={reloadOpen && !!reloadPrompt} onOpenChange={setReloadOpen}>
          <DialogContent data-payload-dialog className="z-[110] max-h-[92dvh] overflow-y-auto sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>เติมบอลที่ Reload</DialogTitle>
              <DialogDescription>กรอกจำนวนลูกที่ต้องการเพิ่ม แยกฝั่งซ้ายและขวา</DialogDescription>
            </DialogHeader>
            {reloadPrompt && <>
              {cfg.singleGate ? <SingleGate playback fan={cfg.fan}
                stock={[reloadPrompt.L + reloadDraft.left, reloadPrompt.R + reloadDraft.right].flatMap(count => [Math.floor(count / 2), Math.ceil(count / 2)])}
                port={`PORT${cfg.singleGate}`} angle={cfg.fan?.closed ?? 90} curves={null} live={false} change={() => {}} test={() => {}} />
                : <div className="h-56"><GateAssembly pair={cfg.servoGates} open={[0, 0]}
                    counts={[reloadPrompt.L + reloadDraft.left, reloadPrompt.R + reloadDraft.right]} /></div>}
              <div className="grid grid-cols-2 gap-3">
                {([['left', 1, 'ซ้าย'], ['right', 4, 'ขวา']] as const).map(([side, channel, label]) => {
                  const max = refillRoom(reloadPrompt, channel);
                  return <label key={side} className="grid gap-1 text-sm">
                    เพิ่มฝั่ง{label} · สูงสุด {max} ลูก
                    <input type="number" min={0} max={max} step={1} value={reloadDraft[side]}
                      className="w-full squircle-xl border border-line bg-canvas px-2 py-1"
                      onChange={event => {
                        const value = event.currentTarget.valueAsNumber;
                        setReloadDraft(current => ({ ...current, [side]: Number.isInteger(value) ? Math.max(0, Math.min(max, value)) : 0 }));
                      }} />
                  </label>;
                })}
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => finishReload(false)}>ข้ามแล้วบินต่อ</Button>
                <Button onClick={() => finishReload(true)}>เติมแล้วบินต่อ</Button>
              </div>
            </>}
          </DialogContent>
        </Dialog>

        {/* HUD เวลา/คะแนน */}
        <div className={`pointer-events-none absolute left-3 flex flex-wrap items-center gap-2 text-white ${studioMode && !expanded && mode==='3d' ? 'top-16' : expanded ? 'top-14 max-w-[calc(100%-8rem)] sm:top-3 sm:max-w-[calc(100%-17rem)] lg:max-w-[calc(100%-32rem)]' : 'top-3 max-w-[calc(100%-5.75rem)]'}`}>
          <span className="squircle-sm bg-black/65 px-2.5 py-1 font-mono text-sm">{fmtTime(Math.max(0,now-countdownStart)+timeCarry)} / {fmtTime(cfg.duel || cfg.missionRules ? flightLimit : event.durationSec * 1000)}</span>
          {cfg.missionRules && <span className="rounded-md bg-black/65 px-2 py-1 text-xs">{missionPoints(cfg, customProgress)}/100 คะแนน</span>}
          {cfg.stage8Rig ? <span className="rounded-md bg-black/65 px-2 py-1 text-xs" title={t("ปรับคะแนนดิบของโหมดฝึกให้เต็ม 100", "Practice score scaled to 100")}>{stagePoints}/100 คะแนนฝึก</span> : cfg.duel && <span className="squircle-xl bg-surface/95 px-2 py-1 text-xs text-foreground">
            {Math.max(0, rawDuelScore)}/{maxPoints} คะแนน · {progress.at(-1)?.text??'เริ่มที่ RCSA'}
          </span>}
          {!cfg.duel && !cfg.missionRules && (done && result || scoreCarry > 0) && <span className="squircle-sm bg-brand-blue px-2.5 py-1 text-sm font-semibold">{t("คะแนน", "Score")}{done && result ? result.score : scoreCarry}</span>}
          {!studioMode && fullHeightField && done && launch && !placing && !requiresPickup && <span className="squircle-sm bg-black/65 px-2.5 py-1 text-xs">{t("บินต่อจากจุดนี้ · R กลับจุดเริ่มต้น", "Resume here · R to reset")}</span>}
          {!studioMode && !dedicatedRemote && manualActive && !needsPlacementAfterRecovery && <span className="squircle-sm bg-black/65 px-2.5 py-1 text-sm font-semibold">{directFlight ? t("พร้อมบิน", "Ready to fly") : t("พร้อมรอคำสั่ง KEY", "Waiting for a key")}</span>}
          {!dedicatedRemote && !placing && holdingDrone && <span className="squircle-sm bg-black/65 px-2.5 py-1 text-xs">{t("ถือโดรนอยู่ · ก้มมองพื้นแล้วกด T หรือกด F จัดจุดวาง", "Holding the drone. Place it to continue.")}</span>}
          {holding && <span className="squircle-sm bg-brand-red px-2.5 py-1 text-sm font-semibold motion-safe:animate-pulse">{t("◎ POSHOLD · หยุดนิ่ง", "◎ Position hold")}</span>}
          {view === 'walk' && <span className="squircle-sm bg-black/65 px-2.5 py-1 text-xs">{walkPosition.x.toFixed(1)}, {walkPosition.y.toFixed(1)} ม. · สายตา 1.70 ม.</span>}
          {hazard && <span role="alert" className="squircle-sm bg-destructive px-2.5 py-1 text-xs font-bold text-destructive-foreground">{hazard}</span>}
          {!cfg.stage8Rig && completedDuel.length>0 && <span className="squircle-xl bg-surface/95 px-2 py-1 text-xs text-foreground">
            ✓ {completedDuel.join(' · ')}
          </span>}
          {!cfg.stage8Rig && cfg.platforms.some(p => p.reload) && <span className="squircle-sm bg-surface/95 px-2 py-1 text-xs text-foreground">บอล {loaded.L + loaded.R} ลูก</span>}
          {rescueStatus && <span role="status" className="squircle-sm bg-black/75 px-2.5 py-1 text-xs">{rescueStatus}</span>}
        </div>

        {!previewKey && !placing && mode === '3d' && <div className="absolute right-3 top-3 z-30 flex max-w-[calc(100%-1.5rem)] items-center gap-1 squircle-xl border border-line bg-surface/95 p-1 shadow-lg" aria-label={t("ควบคุมมุมสนาม", "Field camera controls")}>
          {(expanded || studioMode) && <div role="group" aria-label={t("เลือกมุมมอง", "Camera view")} className="flex items-center gap-1 border-r border-line pr-1">
            {VIEWS.filter(item => (fullHeightField && (!dedicatedRemote && !keyboardFlying || !flightInProgress) || item.id !== 'walk')).map(({ id, label, Icon }) => <Button key={id} type="button" size="sm" variant={view === id ? 'default' : 'ghost'} className="h-9 min-w-9 gap-1 px-2" aria-label={t(label[0], label[1])} aria-pressed={view === id} disabled={placing || replaying && id === 'walk'} onClick={() => chooseView(id)} title={t(label[0], label[1])}><Icon className="size-4" aria-hidden /><span className={expanded?'hidden lg:inline':view===id?'hidden sm:inline':'hidden'}>{t(label[0], label[1])}</span></Button>)}
          </div>}
          {!directFlight && !dedicatedRemote && expanded && fullHeightField && <Button type="button" size="sm" variant={keyPickerOpen ? 'default' : 'ghost'} className="h-9 min-w-9 gap-1 px-2" aria-label={t("เลือกปุ่ม KEY", "Choose a key")} aria-expanded={keyPickerOpen} aria-controls="fullscreen-key-picker" title={remoteManual ? t("สลับกลับ coding ก่อนเลือก KEY", "Switch to coding mode to run a key.") : t("เลือกปุ่ม KEY · K", "Choose a key")} disabled={radioMode || remoteManual || placing} onClick={() => { if (document.pointerLockElement) document.exitPointerLock(); setLightsOpen(false); setKeyPickerOpen(current => !current); }}><Keyboard className="size-4" aria-hidden /><span className="hidden lg:inline">KEY</span></Button>}
          {expanded && fullHeightField && <Button type="button" size="sm" variant={lightsOpen ? 'default' : 'ghost'} className="h-9 min-w-9 gap-1 px-2" aria-label={t("ตั้งไฟสนาม", "Field lighting")} aria-expanded={lightsOpen} aria-controls="fullscreen-lights" title={t("ตั้งไฟพื้นและไฟด้านบน", "Adjust floor and overhead lights")} disabled={placing} onClick={() => { if (document.pointerLockElement) document.exitPointerLock(); setKeyPickerOpen(false); setLightsOpen(current => !current); }}><Lightbulb aria-hidden /><span className="hidden lg:inline">{t("ไฟสนาม", "Field lights")}</span></Button>}
          {!dedicatedRemote && (!studioMode || view==='walk') && fullHeightField && <Button type="button" size="sm" variant="ghost" className="h-9 min-w-9 gap-1 px-2" aria-label={t("วิธีเดินและบังคับ", "Movement and controls")} title={t("วิธีเดินและบังคับ", "Movement and controls")} onClick={openWalkGuide}><CircleHelp className="size-4" aria-hidden /><span className="hidden lg:inline">{t("วิธีเดิน", "Movement controls")}</span></Button>}
          {expanded && studioMode && <>
            <Button type="button" size="icon-sm" variant="ghost" onClick={toggleMute} aria-label={soundLabel} title={soundLabel}>
              {muted || needsSoundActivation ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
            </Button>
            <Button type="button" size="icon-sm" variant="ghost" aria-controls="studio-mission-dock" aria-expanded={showMissionDock}
              aria-label={showMissionDock ? t('ซ่อนแถบภารกิจ', 'Hide mission bar') : t('แสดงแถบภารกิจ', 'Show mission bar')}
              onClick={() => setShowMissionDock(show => !show)}><PanelBottom aria-hidden /></Button>
          </>}
          <Button type="button" size="sm" variant="ghost" className="h-9 min-w-9 gap-1 px-2" aria-label={expanded ? t("ย่อสนาม 3 มิติ", "Exit full screen") : t("ขยายสนาม 3 มิติ", "Expand 3D field")} title={expanded ? t("ย่อสนาม", "Exit full screen") : t("ขยายสนาม", "Expand field")} onClick={() => { if (document.pointerLockElement) document.exitPointerLock(); setLightsOpen(false); setExpanded(current => !current); }}>
            {expanded ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}{!expanded && <span className="text-xs sm:hidden">{t("เต็มจอ", "Full screen")}</span>}
          </Button>
        </div>}
        {lightsOpen && expanded && fullHeightField && mode === '3d' && <div id="fullscreen-lights" className="absolute right-3 top-14 z-40 grid w-[min(19rem,calc(100%-1.5rem))] gap-2 squircle-2xl border border-line bg-surface/95 p-3 text-sm text-foreground shadow-xl" role="dialog" aria-label={t("ตั้งไฟสนาม", "Field lighting")}>
          <div className="flex items-center justify-between gap-2"><h3 className="font-bold">{t("ไฟสนาม", "Field lights")}</h3><Button type="button" size="sm" variant="ghost" onClick={() => setLightsOpen(false)}>{t("ปิด", "Close")}</Button></div>
          <p className="text-xs text-muted-foreground">{lightsLocked ? t("ระดับยากบังคับเปิดไฟพื้น 4 มุม", "Hard mode keeps all four floor lights on.") : t("ด้านบนสาดทั่วสนาม · พื้นสาดเฉพาะแนว", "Overhead lights cover the field. Floor lights are directional.")}</p>
          <p className="text-xs font-semibold">{t("ด้านบน 4 มุม", "Overhead lights")}</p>
          <div className="grid grid-cols-2 gap-1">{ceilingLights.map((enabled, index) => <Button key={index} type="button" size="sm" variant={enabled ? 'default' : 'outline'} aria-pressed={enabled} onClick={() => setCeilingLights(previous => previous.map((value, i) => i === index ? !value : value) as CeilingLights)}>{[t("ซ้ายบน", "Top left"), t("ขวาบน", "Top right"), t("ซ้ายล่าง", "Bottom left"), t("ขวาล่าง", "Bottom right")][index]}</Button>)}</div>
          <p className="text-xs font-semibold">{t("ติดพื้น 4 มุม", "Floor lights")}</p>
          <div className="grid grid-cols-2 gap-1">{lights.map((light, index) => <Button key={index} type="button" size="sm" variant={light.enabled ? 'default' : 'outline'} aria-pressed={light.enabled} disabled={lightsLocked} onClick={() => setLights(previous => previous.map((value, i) => i === index ? { ...value, enabled: !value.enabled } : value) as FieldLights)}>{[t("ซ้ายบน", "Top left"), t("ขวาบน", "Top right"), t("ซ้ายล่าง", "Bottom left"), t("ขวาล่าง", "Bottom right")][index]}</Button>)}</div>
        </div>}
        {keyPickerOpen && expanded && mode === '3d' && <div id="fullscreen-key-picker" className="absolute inset-0 z-40 grid place-items-center bg-canvas/85 p-3" role="dialog" aria-modal="true" aria-label={t("เลือกปุ่ม KEY", "Choose a key")}>
          <div className="grid max-h-[85dvh] w-full max-w-xl gap-3 overflow-y-auto squircle-3xl border border-line bg-surface p-4 text-foreground shadow-xl sm:p-6">
            <div className="flex items-center justify-between gap-3"><div><h3 className="text-lg font-bold">Choose a key to run</h3><p className="text-xs text-muted-foreground">คลิกปุ่มด้วยเมาส์ หรือกดเลข 1–9 ได้ทันทีในเต็มจอ</p></div><Button type="button" size="sm" variant="outline" onClick={() => setKeyPickerOpen(false)}>{t("ปิด", "Close")}</Button></div>
            <div className="grid max-h-72 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">{keyBindings.map(binding => <Button key={binding.key} type="button" variant="outline" className="min-h-16 flex-col items-start gap-0 px-3 text-left" disabled={rescued || remoteManual || !!codeErrors.length || timeCarry >= flightLimit} onClick={() => { if (!flightInProgress) setKeyPickerOpen(false); pressKey(binding.key); }}><span className="font-bold">KEY {binding.key}</span><span className="max-w-full truncate text-xs opacity-75">{blockCommandCounts ? `${blockCommandCounts[binding.key]} ${blockCommandCounts[binding.key] === 1 ? 'command' : 'commands'}` : `${binding.functionName}()`}</span></Button>)}</div>
            {!keyBindings.length && <p className="text-sm text-muted-foreground">{blockCommandCounts ? 'No KEY blocks have commands yet' : t("ยังไม่มี KEY ที่ผูกกับฟังก์ชันในโค้ด", "No keys are bound in the sketch yet.")}</p>}
            <p role="status" className="text-sm text-muted-foreground">{remoteStatus}{(rescueStatus.startsWith('KEY ') || rescueStatus.startsWith(t("เดินไปแท่น", "Walk to pad"))) && <><br />{rescueStatus}</>}</p>
          </div>
        </div>}
        {walkGuideOpen && mode === '3d' && fullHeightField && <WalkGuide onClose={closeWalkGuide} />}
        {!previewKey && mode === '3d' && showDimensions && dimensionOptions.length > 1 && <div className="absolute right-3 top-14 z-20 grid max-w-[min(19rem,calc(100%-1.5rem))] gap-1.5 squircle-xl border border-white/25 bg-black/80 p-2 text-xs font-semibold text-white shadow-lg">
          <span>{t("วัดระหว่างจุดในสนาม", "Measure distance between field points")}</span>
          <div className="grid grid-cols-2 gap-1.5">
            <label className="grid min-w-0 gap-0.5">{t("จาก", "From")}<Select value={dimensionFrom.id} onValueChange={(value) => { if (value) setDimensionFromId(value); }}>
                <SelectTrigger aria-label={t("วัดระยะจาก", "Measure from")} className="w-full min-w-0 border-white/25 bg-[#202735] text-white"><SelectValue>{dimensionFrom.label}</SelectValue></SelectTrigger>
                <SelectContent>{dimensionOptions.map((target) => <SelectItem key={target.id} value={target.id}>{target.label}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            <label className="grid min-w-0 gap-0.5">{t("ถึง", "To")}<Select value={dimensionTo?.id ?? ''} onValueChange={(value) => { if (value) setDimensionToId(value); }}>
                <SelectTrigger aria-label={t("วัดระยะถึง", "Measure to")} className="w-full min-w-0 border-white/25 bg-[#202735] text-white"><SelectValue>{dimensionTo?.label ?? 'เลือกปลายทาง'}</SelectValue></SelectTrigger>
                <SelectContent>{dimensionOptions.filter((target) => target.id !== dimensionFrom.id).map((target) => <SelectItem key={target.id} value={target.id}>{target.label}</SelectItem>)}</SelectContent>
              </Select>
            </label>
          </div>
          {dimensionTo && <span className="font-mono text-xs text-cyan-200">Δx {(dimensionTo.x - dimensionFrom.x).toFixed(2)}{t("ม. · Δy", "m · Δy")}{(dimensionTo.y - dimensionFrom.y).toFixed(2)}{t("ม.", "m")}</span>}
        </div>}

        <div className="pointer-events-none absolute inset-x-0 top-[12%] z-10 flex justify-center px-4" aria-live="polite">
          {shotCallout && (
            <div key={shotCallout.id} className={`flight-shot-pop min-w-48 border px-6 py-3 text-center shadow-[0_18px_60px_rgba(0,0,0,.65)] squircle-2xl backdrop-blur-xl ${shotCallout.ok ? 'border-amber-300/70 bg-[#171e22]/90 text-amber-100 shadow-amber-500/20' : 'border-rose-400/60 bg-[#25191d]/90 text-rose-100 shadow-rose-500/20'}`}>
              <div className="text-sm font-semibold opacity-80">{shotCallout.ok ? 'ยิงถูกเป้า' : 'ยิงพลาด'}</div>
              <div className="mt-1 text-2xl font-bold sm:text-3xl">{shotCallout.ok ? `+${shotCallout.points} คะแนน` : 'พลาดเป้า'}</div>
              {shotCallout.ok && shotCallout.target && <div className="mt-1 text-xs font-semibold opacity-80">{shotCallout.target}</div>}
            </div>
          )}
        </div>
        <div className="pointer-events-none absolute inset-x-0 top-[25%] z-10 flex justify-center px-4" aria-live="polite">
          {popCallout && (
            <div key={popCallout.id} className="flight-shot-pop border border-rose-300/70 bg-[#29151c]/90 px-5 py-2 text-center text-white squircle-2xl shadow-[0_14px_50px_rgba(244,63,94,.35)] backdrop-blur-xl">
              <div className="text-xs font-black text-rose-200">BALLOON POP!</div>
              <div className="text-2xl font-black text-amber-200 sm:text-3xl">+{popCallout.points}{t("คะแนน", "Score")}</div>
              <div className="text-xs font-semibold text-rose-100">{popCallout.target}</div>
            </div>
          )}
        </div>
        <div className="pointer-events-none absolute inset-x-0 top-[25%] z-10 flex justify-center px-4" aria-live="polite">
          {dropCallout && (
            <div key={dropCallout.id} className="flight-shot-pop border border-emerald-300/70 bg-[#10261d]/90 px-5 py-2 text-center text-white squircle-2xl shadow-[0_14px_50px_rgba(52,211,153,.35)] backdrop-blur-xl">
              <div className="text-xs font-black text-emerald-200">BALL IN!</div>
              <div className="text-2xl font-black text-amber-200 sm:text-3xl">{dropCallout.points !== 0
                ? `${dropCallout.points > 0 ? '+' : ''}${dropCallout.points} ${cfg.stage8Rig ? 'คะแนนดิบ' : 'คะแนน'}`
                : 'ไม่ได้คะแนน'}</div>
              <div className="text-xs font-semibold text-emerald-100">{t("บอล", "Balls")}{dropCallout.balls} ลูก · {dropCallout.target}</div>
            </div>
          )}
        </div>
        <div className="pointer-events-none absolute inset-x-0 top-[25%] z-10 flex justify-center px-4" aria-live="polite">
          {landingCallout && (
            <div key={landingCallout.id} className="flight-shot-pop border border-sky-300/70 bg-[#102338]/90 px-5 py-2 text-center text-white squircle-2xl shadow-[0_14px_50px_rgba(56,189,248,.35)] backdrop-blur-xl">
              <div className="text-xs font-black text-sky-200">CHECKPOINT LANDED</div>
              <div className="text-2xl font-black text-amber-200 sm:text-3xl">+{landingCallout.points}{t("คะแนน", "Score")}</div>
              <div className="text-xs font-semibold text-sky-100">{landingCallout.target}</div>
            </div>
          )}
        </div>

        {/* ปุ่มเริ่มบินของตัวจำลองหลัก: อยู่ในสนามที่ตาจ้องอยู่ ไม่ต้องไปหาแผ่น KEY ใต้สนาม
            ถ้าโค้ดผิดหรือยังไม่ผูก KEY ก็บอกเหตุผลตรงนี้ */}
        {directFlight && expanded && !flightInProgress && <div className="pointer-events-none absolute inset-x-0 bottom-14 z-30 flex justify-center px-3">
          <Button className="pointer-events-auto" disabled={!canStartDirect} onClick={startDirect}><Play aria-hidden />{startLabel}</Button>
        </div>}
        {!directFlight && !dedicatedRemote && !previewKey && !bigPlay && !flightInProgress && (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center px-3">
            {codeErrors.length > 0 ? (
              <p role="status" className="pointer-events-auto max-w-full squircle-xl bg-black/80 px-3 py-2 text-sm font-semibold text-rose-200">{t("แก้โค้ดก่อนบิน:", "Fix the code before flying:")}{codeErrors[0].text}</p>
            ) : readyKey ? null : (
              <p role="status" className="pointer-events-auto max-w-full squircle-xl bg-black/80 px-3 py-2 text-sm text-white">{remoteStatus}</p>
            )}
          </div>
        )}

        {/* ปุ่มเล่นใหญ่กลางสนาม: สิ่งเดียวที่ต้องกดตอนเริ่ม */}
        {bigPlay && !started && (
          <div className="absolute inset-0 grid place-items-center bg-black/30">
          <Button autoFocus={focusPlay} size="lg" className="h-14 gap-2 bg-brand-blue px-8 text-lg text-white shadow-lg hover:bg-brand-blue/90" onClick={() => play(previewKey)}><Play className="size-6 fill-current" /> {playLabel}</Button>
          </div>
        )}
      </div>

      {studioMode && (missionControls || quickControls) && (!expanded || showMissionDock) && (
        <div id="studio-mission-dock" className={expanded ? 'flex max-h-[25dvh] shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 overflow-y-auto border-t border-line bg-surface px-2 py-1' : 'grid gap-2'}>
          {missionControls}
          {quickControls}
        </div>
      )}
      </div>
      {dedicatedRemote && (cfg.stage8Rig || cfg.missionRules) && readyLoad && (
        <Button size="sm" onClick={loadBalls} title="Shift+S">{cfg.missionRules ? t('เติมบอลที่ Reload', 'Refill at Reload') : t('Load 40 ลูก', 'Load 40 balls')}</Button>
      )}
      {dedicatedRemote && (touchControls === false || phoneConnected) && <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" aria-expanded={radioSetup} aria-controls="sim-usb-setup" onClick={() => setRadioSetup(value => !value)}><Gamepad2 className="size-4" />{t("ดูก้านและปุ่ม", "View sticks and buttons")}</Button>
          <p role="status" className="text-xs leading-5 text-muted-foreground">{phoneConnected ? t("กำลังใช้ก้านจากมือถือ", "Using phone joysticks") : hardwareConnected ? t("กำลังใช้รีโมท USB", "Using USB remote") : studioMode ? t("เชื่อม LiteBee C05 หรือ RCSA E01 ทาง USB", "Connect a LiteBee C05 or RCSA E01 via USB") : t("เชื่อมมือถือหรือเสียบรีโมท USB เพื่อดูก้าน", "Connect a phone or USB remote to view its controls.")}</p>
        </div>
        <div id="sim-usb-setup" hidden={!radioSetup}>
          <RemotePanel phoneReadout={phoneConnected ? phoneReadout : undefined} active={!phoneConnected && radioReady && playing && radioMode} locked={flightInProgress}
            calibration={phoneConnected ? 'idle' : calibration} calibrated={!phoneConnected && radioCalibrated} autoConnect={touchControls === false}
            onConnectionChange={connected => {
              usbLinked.current = connected;
              if (phoneLinked.current) return;
              setHardwareConnected(connected);
              if (!connected) resetRemoteCalibration();
            }}
            onCalibrationComplete={calibrated => { if (!phoneLinked.current) setRadioCalibrated(calibrated); }}
            onStick={stick => { if (!phoneLinked.current) handleRadioStick(stick); }}
            onLost={() => {
              if (phoneLinked.current) return;
              if (keyboardRun.current) return;
              if (radioRun.current) landRadio(true);
              else updateStick(NEUTRAL_STICK);
            }}
            onKey={key => { if (!phoneLinked.current) radioKey(key); }}
            onRemoteMode={setE01Manual} />
        </div>
      </div>}

      {dedicatedRemote && !radioMode && <section className="grid gap-2 squircle-2xl border border-line bg-surface p-3" aria-label={t("คำสั่งบนรีโมท", "Remote commands")}>
        <h3 className="text-sm font-bold">{t("ฟังก์ชันที่ผูกกับ", "Function bound to")} {previewKey ? `K${previewKey}` : 'K2–K10'}</h3>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {Array.from({ length: 9 }, (_, index) => {
            const key = index + 2;
            const binding = keyBindings.find(item => item.key === key);
            const disabled = !binding || placing || holdingDrone || requiresPickup || !!codeErrors.length || flightInProgress && (!radioRun.current || radioMode || (!keyboardFlying && !hardwareConnected));
            return <Button key={key} type="button" variant="outline" className={`h-auto min-h-12 min-w-0 flex-col items-start gap-1 px-2 py-2 text-left text-xs ${activeKey === key ? 'border-emphasis bg-emphasis text-emphasis-foreground' : 'bg-surface-2'}`} disabled={disabled} onClick={() => flightInProgress ? radioKey(key) : pressKey(key)}>
              <kbd className="font-bold">K{key}</kbd><span className="w-full truncate font-mono">{binding ? (blockCommandCounts ? `${blockCommandCounts[key]} ${blockCommandCounts[key] === 1 ? 'command' : 'commands'}` : `${binding.functionName}()`) : blockCommandCounts?.[key] === 0 ? t('ยังไม่มีคำสั่ง', 'No commands') : t("ยังไม่ผูก", "Unbound")}</span>
            </Button>;
          })}
        </div>
        <p className="text-xs leading-5 text-muted-foreground">{`เริ่มจากพื้น: ฟังก์ชันต้องมี calibration และ take_off · ถ้าขึ้นบิน Manual แล้วค่อยกด ${modeSwitchName} เข้า Coding ให้ใช้เฉพาะคำสั่งกลางอากาศ`}</p>
        {rescueStatus && <p role="status" className="text-xs text-destructive">{rescueStatus}</p>}
      </section>}
      {studioMode && !dedicatedRemote && !previewKey && <div className="flex flex-wrap items-center gap-2 text-xs">
        <span>ความเร็ว</span>
        {[1,2,4].map(rate=><Button size="sm" key={rate} variant={rate===speed?'secondary':'ghost'} aria-pressed={rate===speed} onClick={()=>setSpeed(rate)}>{rate}×</Button>)}
        <Button className="ml-auto" variant="ghost" size="sm" onClick={toggleMute}>{soundLabel}</Button>
        {soundState === 'blocked' && !muted && <span role="status">{t('กดลองเปิดเสียงอีกครั้ง', 'Select Retry audio to resume sound.')}</span>}
        {soundState === 'unavailable' && !muted && <span role="status">{t('เปิดระบบเสียงของแอปไม่ได้', 'Could not start audio.')}</span>}
      </div>}
      <details open={!studioMode || dedicatedRemote || !cfg.stage8Rig} className={!studioMode || dedicatedRemote || !cfg.stage8Rig?'contents':'text-sm'}>
      <summary className={!studioMode || dedicatedRemote || !cfg.stage8Rig?'hidden':'cursor-pointer py-1 text-muted-foreground'}>ปุ่มอื่นและการบังคับเอง</summary>
      {!studioMode && missionControls}
      {!dedicatedRemote && !bigPlay && <section className="grid gap-2">
        {fullHeightField && <div className={directFlight ? "grid gap-2" : "grid gap-2 border-t border-line pt-2"}>
          <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant={remoteManual ? 'default' : 'outline'} aria-pressed={remoteManual} disabled={!started || rescued || done} onClick={toggleManual}>{remoteManual ? t("กลับไปบินตามโค้ด", "Return to code") : t("บังคับเอง", "Fly manually")}</Button><Button type="button" size="sm" variant="outline" disabled={!flightInProgress || rescued || emergencyRequested} onClick={emergencyLand} title="E">{t("ลงฉุกเฉิน", "Emergency land")}</Button>{view === 'walk' && canRecover && <Button type="button" size="sm" disabled={!pickupNearby} onClick={pickUpDrone} title="G">{flightInProgress ? t("จับแล้วพลิก", "Catch and flip") : t("G · เก็บโดรน", "G · Pick up")}</Button>}</div>
          {remoteManual && <div className="flex flex-wrap items-center gap-4"><TouchStick label={t("ก้านเดินหน้าและด้านข้าง", "Horizontal joystick")} onMove={(x, y) => updateStick({ right: x, forward: y })} /><TouchStick label={t("ก้านขึ้นลงและหมุนหัว", "Altitude and yaw joystick")} onMove={(x, y) => updateStick({ yaw: x, up: y })} /><p className="max-w-56 text-xs leading-5 text-muted-foreground">WASD เคลื่อนที่ · ↑↓ ขึ้นลง · ←→ หมุนหัว</p></div>}
        </div>}
      </section>}

      </details>
      <details open={!studioMode || dedicatedRemote} className={studioMode && !dedicatedRemote?'text-sm':'contents'}>
      <summary className={studioMode && !dedicatedRemote?'cursor-pointer py-1 text-muted-foreground':'hidden'}>วัดระยะและทบทวนการบิน</summary>
      {/* แถบควบคุม: ซ้าย = เล่น/หยุด/เริ่มใหม่ · ขวา = มุมมอง เสียง 2D/3D (ทุกปุ่มมีข้อความ) */}
      <div className="flex flex-wrap items-center gap-2">
        {started && !done && (
          <Button variant="outline" className="h-11 px-5 text-base" onClick={togglePause}>{playing ? <><Pause className="size-4" />{t("หยุดชั่วคราว", "Pause")}</> : <><Play className="size-4 fill-current" />{t("เล่นต่อ", "Resume")}</>}</Button>
        )}
        {bigPlay && done && (
          <Button className="h-11 px-5 text-base" onClick={() => play(previewKey)}><RotateCcw className="size-4" />{t("เล่นซ้ำ", "Replay")}</Button>
        )}
        {started && <Button variant="ghost" className="h-11 px-4 text-base" onClick={reset} title="R">{t("รีเซ็ตเที่ยวบิน", "Reset flight")}</Button>}
        {!dedicatedRemote && !previewKey && done && <Button variant="outline" className="h-11 px-4 text-base" onClick={randomizeConditions}>{difficulty==='hard'?t("บินซ้ำ · ค่าคลาดเดิม","Repeat with same bias"):t("บินใหม่ · สภาพใหม่", "New flight conditions")}</Button>}
        {!previewKey && mode === '3d' && <Button type="button" variant="outline" aria-pressed={showDimensions} className="h-11 px-3 text-base" onClick={() => setShowDimensions((current) => !current)}><Ruler className="size-4" /> {showDimensions ? t("ซ่อนเส้นระยะ", "Hide measurements") : t("แสดงเส้นระยะ", "Show measurements")}</Button>}
        {!previewKey && <Button type="button" variant="outline" className="h-11 px-3 text-base" onClick={() => setMeasureOpen(true)}><Ruler className="size-4" />{t("เปิดแผนวัดใหญ่", "Open measuring tools")}</Button>}
        {!studioMode && !dedicatedRemote && <Select value={String(speed)} onValueChange={(value) => { if (value) setSpeed(Number(value)); }}>
          <SelectTrigger aria-label={t("ความเร็วการเล่นภาพจำลอง", "Simulation playback rate")} className="h-11 squircle-xl border-line bg-surface px-3 text-sm hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-brand-blue">
            <span className="text-muted-foreground">{t("ความเร็วภาพ", "Playback speed")}</span>
            <SelectValue className="font-semibold">{speed}×</SelectValue>
          </SelectTrigger>
          <SelectContent align="start">
            <SelectItem value="1">{t("1× · ปกติ", "1× · Normal")}</SelectItem>
            <SelectItem value="2">{t("2× · เร็ว", "2× · Fast")}</SelectItem>
            <SelectItem value="4">{t("4× · เร็วมาก", "4× · Very fast")}</SelectItem>
          </SelectContent>
        </Select>}
        <div data-tour={previewKey ? undefined : "sim-camera"} className="ml-auto flex flex-wrap items-center gap-2">
          {!studioMode && mode === '3d' && (
            <div role="group" aria-label={t("เลือกมุมมอง", "Camera view")} className="flex gap-1 squircle-xl border border-line bg-surface p-1">
              {VIEWS.filter(item => (fullHeightField && (!dedicatedRemote && !keyboardFlying || !flightInProgress) || item.id !== 'walk')).map(({ id, label, Icon }) => (
                <Button key={id} variant={view === id ? 'default' : 'ghost'} className="h-9 px-3 text-base" aria-pressed={view === id} disabled={replaying && id === 'walk'} onClick={() => chooseView(id)}><Icon className="size-4" /> <span className="max-sm:hidden">{t(label[0], label[1])}</span><span className="sm:hidden sr-only">{t(label[0], label[1])}</span></Button>
              ))}
            </div>
          )}
          <Button variant="outline" className="h-10 px-3 text-base" onClick={toggleMute} aria-label={soundLabel}>{muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />} <span className="max-sm:hidden">{muted ? t("เปิดเสียง", "Unmute") : t("ปิดเสียง", "Mute")}</span></Button>
          {!studioMode && <Button variant="outline" className="h-10 px-3 text-base" onClick={() => {
            if (view === 'walk') chooseView('chase');
            setMode(mode === '3d' ? '2d' : '3d');
          }} disabled={placing || rescued || mode === 'pending' || !supports3d}>{mode === 'pending' ? t("กำลังเตรียมสนาม", "Loading field") : !supports3d ? t("สนาม 2D · เครื่องนี้ใช้ 3D ไม่ได้", "2D field · 3D unavailable") : mode === '3d' ? t("สลับเป็น 2D", "Switch to 2D") : t("สลับเป็น 3D", "Switch to 3D")}</Button>}
        </div>
      </div>

      </details>
      {!previewKey && <Dialog open={measureOpen} onOpenChange={setMeasureOpen}>
        <DialogContent className="max-h-[96svh] w-[min(98vw,86rem)] max-w-[min(98vw,86rem)] gap-3 overflow-y-auto p-4 sm:max-w-[min(98vw,86rem)] sm:p-6">
          <DialogHeader><DialogTitle>{t("วัดระยะและพื้นที่ในสนาม", "Measure distance and area")}</DialogTitle><DialogDescription>{t("สร้างเส้นวัดได้หลายชุด ลากจุดเพื่อปรับตำแหน่ง แล้วดูผลบนสนาม 3D ได้ทันที", "Drag the points to measure distances and areas in the 3D field.")}</DialogDescription></DialogHeader>
          <FieldMeasure event={event} scene={spec2d} measurements={measurements} onChange={setMeasurements} activeId={activeMeasureId} onActiveChange={setActiveMeasureId} />
        </DialogContent>
      </Dialog>}

      {previewKey && result?.events.some((event) => event.kind === 'error') && (
        <p role="status" className="squircle-xl border border-line p-2 text-sm text-destructive">
          {result.events.find((event) => event.kind === 'error')?.text}
        </p>
      )}

      {!previewKey && (done || events.length > 0) && (
        <details className="min-w-0 max-h-[min(48svh,32rem)] overflow-y-auto overscroll-contain squircle-xl border border-line bg-surface">
          <summary className="sticky top-0 z-10 cursor-pointer border-b border-line bg-surface px-3 py-2 text-sm font-semibold hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-brand-blue">
            {done && flightError ? t("ดูข้อผิดพลาดของเที่ยวบิน", "View flight errors") : done && result ? `ดูผลเที่ยวบิน · ${displayScore(result.score)} คะแนน` : t("ดูบันทึกการบิน", "View flight log")}
          </summary>
          <div className="grid min-w-0 gap-3 border-t border-line p-3">
      {!previewKey && done && result && plannedResult && (() => {
        const sample = (frames: Frame[]) => {
          const stride = Math.max(1, Math.ceil(frames.length / 120));
          return frames.filter((_, i) => i % stride === 0 || i === frames.length - 1).map((frame) => {
            const p = toField(frame.x, frame.y);
            return `${200 + clamp(p.x, -4.7, 4.7) * 38},${120 - clamp(p.y, -4.7, 4.7) * 38}`;
          }).join(' ');
        };
        const actual = result.finalPosition;
        const planned = plannedResult.finalPosition;
        const drift = Math.hypot(actual.x - planned.x, actual.y - planned.y);
        const c = result.conditions;
        return <details className="squircle-2xl border border-line bg-surface" aria-label={t("ทบทวนสภาพการบิน", "Review flight")}>
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">{t("ดูเส้นทางบินและสภาพรอบนี้ · KEY", "Review flight path and conditions · KEY")}{activeKey ?? '-'} · seed {flightSeed}</summary>
          <div className="grid gap-3 border-t border-line p-4">
          <div className="flex flex-wrap items-start gap-2"><p className="min-w-0 flex-1 text-sm text-muted-foreground">{t("เส้นฟ้า = แผน · เส้นแดง = บินจริง · บันทึกการกระทำ", "Blue line: planned. Red line: actual.")}{actionsRef.current.length} ครั้ง</p><Button size="sm" variant="outline" onClick={() => play(activeKey ?? undefined, actionsRef.current)}>{t("เล่นซ้ำสภาพเดิม", "Replay same conditions")}</Button></div>
          <svg viewBox="0 0 400 240" role="img" aria-label={`เส้นทางวางแผนเทียบกับเส้นทางจริง ปลายทางต่างกัน ${drift.toFixed(1)} เซนติเมตร`} className="h-48 w-full squircle-xl border border-line bg-canvas">
            <defs><pattern id="flight-grid" width="38" height="38" patternUnits="userSpaceOnUse"><path d="M 38 0 L 0 0 0 38" fill="none" stroke="currentColor" strokeOpacity=".12" strokeWidth="1" /></pattern></defs>
            <rect width="400" height="240" fill="url(#flight-grid)" />
            <polyline className="text-brand-blue" points={sample(plannedResult.frames)} fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray="7 5" strokeLinejoin="round" strokeLinecap="round" />
            <polyline className="text-destructive" points={sample(result.frames)} fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
            <circle cx="200" cy="120" r="5" fill="currentColor" /><text x="208" y="115" fontSize="11" fill="currentColor">{t("ฐาน", "Pad")}</text>
          </svg>
          <div className="grid gap-2 text-sm sm:grid-cols-2">
            <p className="squircle-xl border border-line bg-surface-2 p-2.5">{difficulty === 'hard' ? 'ระดับยากใช้ความคลาดเดิมทุกเที่ยว จุดอ้างอิงต่างกันไม่เกิน 1 ซม. แสงและเงายังมีผล' : difficulty === 'easy' ? 'ระดับง่าย: ระยะเคลื่อนที่หยุดตามคำสั่ง' : `ความคลาดพื้นฐาน ${Math.hypot(c.driftX, c.driftY).toFixed(1)} ซม. ต่อเที่ยว`}</p>
            <p className="squircle-xl border border-line bg-surface-2 p-2.5">{t("แบตเตอรี่", "Battery")}{c.batteryPercent}{t("% · ปลายทางต่างจากแผน", "% · Final position error")}{drift.toFixed(1)}{t("ซม.", "cm")}</p>
            <p className="squircle-xl border border-line bg-surface-2 p-2.5">ถ้าโดรนชนหรือตก เส้นทางจริงจะหยุดก่อนแผนที่เขียนไว้</p>
            <p className="squircle-xl border border-line bg-surface-2 p-2.5">ลองแก้: ดูจุดที่เริ่มพลาดจากเส้นทาง แล้วปรับคำสั่งช่วงนั้นทีละอย่าง</p>
          </div>
          </div>
        </details>;
      })()}

      {/* สถานะการบิน: ตก/ชน/พัง หรือบินสำเร็จ */}
      {!previewKey && done && result && (() => {
        const crash = result.events.find((e) => e.kind === 'error' && e.t > 0);
        const crashed = !!crash && /ตก|ชน|นอกสนาม|ยังไม่ได้ขึ้นบิน/.test(crash.text);
        const grounded = !!crash && /บินไม่ขึ้น/.test(crash.text);
        const first = result.events.find((e) => e.kind === 'error');
        const warns = result.events.filter((e) => e.kind === 'warn').length;
        const tone = first ? 'border-brand-red/50 bg-brand-red/10 text-brand-red' : warns ? 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300' : 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
        return (
          <div role="status" className={`flex items-start gap-3 squircle-xl border px-4 py-3 ${tone}`}>
            <span aria-hidden className="text-2xl leading-none">{first ? (crashed ? '💥' : grounded ? '🛑' : '⚠️') : warns ? '⚠️' : '✅'}</span>
            <div className="min-w-0 text-base">
              <p className="font-bold">{first ? (crashed ? t("โดรนตก / ชน / พัง", "Drone crashed") : grounded ? t("โดรนบินไม่ขึ้น", "Takeoff failed") : t("โค้ดมีข้อผิดพลาด", "Code errors")) : warns ? t("บินจบ แต่มีคำเตือน", "Flight finished with warnings") : t("บินสำเร็จ ไม่ตก ไม่ชน", "Flight completed")}</p>
              {first && <p className="mt-0.5 text-sm">{first.text}</p>}
              {!first && warns > 0 && <p className="mt-0.5 text-sm">{t("ดูรายละเอียดในบันทึกการบินด้านล่าง", "See details in the flight log.")}</p>}
            </div>
          </div>
        );
      })()}

      {/* บันทึกการบิน + สรุปคะแนน */}
      {(!previewKey && (events.length > 0 || (done && result))) && (
        <div className="grid gap-3 lg:grid-cols-2">
          <ul className="grid max-h-56 content-start gap-1 overflow-auto squircle-xl border border-line bg-surface p-3 text-sm" role="log" aria-label={t("บันทึกการบิน", "Flight log")}>
            {events.slice(-30).map((e, i) => (
              <li key={i} className={e.kind === 'error' ? 'text-brand-red' : e.kind === 'warn' || e.ok === false ? 'text-brand-red/80' : e.ok ? 'text-brand-blue' : 'text-muted-foreground'}>
                {e.kind === 'error' ? '✕' : e.kind === 'warn' || e.ok === false ? '⚠' : e.ok ? '●' : '·'} {e.text}
              </li>
            ))}
          </ul>
          {done && result && (
            <div className="grid content-start gap-2 squircle-xl border border-line bg-surface p-4" role="status">
              <div className="flex items-baseline justify-between"><span className="font-display text-lg font-semibold">{t("สรุปคะแนน", "Score summary")}</span><Badge>{displayScore(result.score)}{cfg.stage8Rig ? ' / 100' : cap !== null ? ` / ${cap}` : ' คะแนน'}</Badge></div>
              {requiredWaypoints.length > 0 && <p className={`text-sm font-semibold ${requiredWaypoints.every((point) => visitedWaypointIds.has(point.id)) ? 'text-emerald-500' : 'text-amber-500'}`}>{t("จุดที่ต้องผ่าน", "Checkpoints")}{visitedWaypointIds.size}/{requiredWaypoints.length} · {requiredWaypoints.every((point) => visitedWaypointIds.has(point.id)) ? t("ผ่านครบแล้ว", "All checkpoints reached") : `ยังขาด ${requiredWaypoints.filter((point) => !visitedWaypointIds.has(point.id)).map((point) => point.order ? `จุด ${point.order}` : point.id).join(', ')}`}
              </p>}
              {cfg.stage8Rig && <p className="text-xs text-muted-foreground">{t('คะแนนดิบตามรายการด้านล่าง', 'Raw points appear in the breakdown below.')} · {result.score}</p>}
              <ul className="grid gap-1 text-sm">
                {result.breakdown.map((b, index) => <li key={index} className="flex justify-between gap-3"><span className="text-muted-foreground">{b.label}</span><span className="font-medium">{b.points > 0 ? '+' : ''}{b.points}</span></li>)}
                {result.breakdown.length === 0 && <li className="text-muted-foreground">{t("ยังไม่ได้คะแนน", "No points yet")}</li>}
              </ul>
              <p className="text-xs text-muted-foreground">
                {result.stopTime !== null ? `หยุดเวลาที่ ${fmtTime(timeCarry + result.stopTime-countdownStart)}` : t("ยังไม่ได้หยุดเวลา (ต้องลงจอดบนแท่น Takeoff)", "Land on the takeoff pad to stop the timer.")}
                {result.timedOut ? t(" · หมดเวลา", " · Time expired") : ''}
              </p>
            </div>
          )}
        </div>
      )}
          </div>
        </details>
      )}
    </div></DroneRuntimeContext.Provider>
  );
}
