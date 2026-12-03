'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  ArrowDown, ArrowDownToLine, ArrowLeft, ArrowLeftRight, ArrowRight, BookOpen, Box, Circle, CircleCheck, Crosshair, Diamond, FilePlus2, FolderOpen,
  Grid3X3, ImagePlus, Keyboard, Layers3, Magnet, Maximize, MousePointer2, Move, Pause, Play, Redo2, RotateCw, Scan,
  ShieldCheck, Sparkles, Undo2, WandSparkles, X, ZoomIn,
} from 'lucide-react';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type ChangeEvent, type PointerEvent, type ReactNode, type SetStateAction } from 'react';
import { Matrix4, Vector3 } from 'three';
import { ThemeToggle } from '@/components/ThemeToggle';
import {
  applyMotion, applyWorldDelta, blankProject, colorFadeStart, editTransform, evaluate, flightVolume, formation, frameLimit, heart, inspectShow, ledOff,
  axisIndices, gridSnapStep, newObject, objectLimit, placeDronesOnGrid, placementFields, planDroneNames, referencePosition, referenceViews, reparent, sameFlightData, sampleColor, sampleTransform, sceneHierarchy, setColorKey, setKey, snapGridCoordinate, validateProject, viewGridAxes, withFlightExtent, workPlaneOffset,
  type Finding, type Channel, type Interpolation, type MotionEffect, type ShowObject, type ShowProject, type Vec,
} from './project';
import { download, exportBlender, readShow, writeWorkspace, writeScriptDraft, writeShow, type LessonDrafts, type LessonProgress, type SavedShow, type SaveSlot, type StudioDraft, type Workspace } from './files';
import { demoProject, hasWingPoseKeys, heartCueCatchup, heartDrones, heartMoveProgress, heartPointStatus, heartRevealFrames, heartTip, isLesson, lessons, seesHeartReveal, tracePointCount, trainingProject, updateLegacyDemo, wingMotionGroup, wingPoseBones, type LessonAction, type LessonId, type LessonStep, type LessonTarget } from './lessons';
import { createLedEffect, fadeBetweenColors, fadeLedInByFrame, ledEndRequired, ledFadeInFrames, turnOffLeds, type LedCue, type LedSettings } from './led';
import { applyShowScript, heartScript, scriptExamples, ShowScriptError } from './script';
import { completedSteps, exitLessonReview, goBackInLesson, moveLessonForward, resetShowReview, restoreLessonProgress, reviewSkippedStep } from './lesson-progress';
import { editTimelineKeys, resolveTimelineKey, retimedFrame, type TimelineKey, type TimelineTiming } from './timeline-keys';
import { SafetyReport } from './SafetyReport';
import { safetyAtFrame, safetyAtPose, safetyMarks } from './safety-visuals';
import { MotionPreviewSafety } from './MotionPreviewSafety';
import { LessonInsights } from './LessonInsights';
import { emptyInsights, insightStorage, readInsights, recordInsight, type InsightAction, type SkipReason } from './lesson-insights';
import { LessonCatalog, LessonCoach, LessonSpotlight } from './LessonCoach';
import { LessonMascot } from './LessonMascot';
import { CameraGesturePreview } from './CameraGesturePreview';
import { HeartKeyMovePreview } from './HeartKeyMovePreview';
import { ViewportSkeleton } from './ViewportSkeleton';
import { LedPreviewTable } from './LedPreviewTable';
import { defaultWorkspaceTools, readWorkspaceTools, type WorkspaceTools } from './workspace-tools';
import { ShortcutGuide, type ShortcutGroup } from './ShortcutGuide';
import { control, field, FrameTimeField, NumberField, Timeline, type TimelineShortcuts } from './Timeline';
import type { Axis, CameraFeedback, CameraFit, CameraNavigation, CameraPose, CameraPractice, PointerMovement, PointerPosition, ProjectionMode, Tool, TransformPreview, View, ViewportStatus } from './Viewport';

const Viewport = dynamic(() => import('./Viewport').then(module => module.Viewport), {
  ssr: false,
});
const cameraCues = {
  introOrbit: { icon: RotateCw, mouse: 'กดล้อเมาส์ค้างแล้วลาก', touch: 'ลากสองนิ้วพร้อมกัน', retry: 'ลองหมุนให้เห็นอีกด้านของฉาก' },
  orbitSide: { icon: ArrowLeftRight, mouse: 'กดล้อ หรือ Alt + เมาส์ซ้าย แล้วลากซ้าย–ขวา', touch: 'ลากสองนิ้วซ้าย–ขวา', retry: 'ลองลากไปด้านซ้ายหรือขวา' },
  orbitUp: { icon: ArrowDown, mouse: 'กดล้อ หรือ Alt + เมาส์ซ้าย แล้วลากลง', touch: 'ลากสองนิ้วลง', retry: 'ลองลากลงเพื่อยกกล้องขึ้น' },
  panCamera: { icon: Move, mouse: 'กด Shift กับล้อเมาส์ค้าง แล้วลาก', touch: 'ลากนิ้วเดียวเพื่อเลื่อนฉาก', retry: 'ลองเลื่อนทั้งฉากไปด้านข้าง' },
  zoomCamera: { icon: ZoomIn, mouse: 'หมุนล้อไปข้างหน้า หรือปัดแทร็กแพดขึ้น', touch: 'ถ่างสองนิ้วเพื่อซูมเข้า', retry: 'ลองซูมเข้าให้จุดใหญ่ขึ้น' },
} satisfies Record<CameraPractice, { icon: typeof ArrowDown; mouse: string; touch: string; retry: string }>;
const cameraFeedbackLabels: Record<CameraFeedback, string> = {
  pan: 'ตอนนี้กำลังเลื่อนฉาก',
  zoomIn: 'ตอนนี้กำลังซูมเข้า',
  zoomOut: 'ตอนนี้กำลังซูมออก',
  side: 'ตอนนี้กล้องกำลังหมุนด้านข้าง',
  up: 'ตอนนี้กล้องกำลังยกขึ้น',
  down: 'ตอนนี้กล้องกำลังลดลง',
  raiseLimit: 'กล้องอยู่บนสุดแล้ว ลองลดมุมลงก่อน แล้วค่อยยกขึ้นอีกครั้ง',
};

const axes = ['x', 'y', 'z'] as const;
const orbitKeys = new Map<string, [number, number]>([
  ['Numpad4', [-1, 0]], ['Numpad6', [1, 0]],
  ['Numpad8', [0, 1]], ['Numpad2', [0, -1]],
]);
const transformChannels = ['position', 'rotation', 'scale'] as const;
const labels = { position: 'ตำแหน่ง', rotation: 'หมุน', scale: 'ขนาด' } as const;
const objectLabels = { drone: 'Sphere', empty: 'Empty', bone: 'Bone' };
const viewLabels: Record<View, string> = { perspective: 'มุมอิสระ', front: 'มุมหน้า', side: 'มุมขวา', top: 'มุมบน', back: 'มุมหลัง', left: 'มุมซ้าย', bottom: 'มุมล่าง' };
const viewAxisLabels: Record<Exclude<View, 'perspective'>, string> = { front: '−Y', back: '+Y', side: '+X', left: '−X', top: '+Z', bottom: '−Z' };
const gridLabels: Record<Axis, string> = { x: 'YZ', y: 'XZ', z: 'XY' };
const heartPointLabels = ['ปลายล่าง', 'เฉียงซ้ายล่าง', 'ขอบซ้ายล่าง', 'ขอบซ้ายบน', 'ยอดซ้าย', 'ร่องกลาง', 'ยอดขวา', 'ขอบขวาบน', 'ขอบขวาล่าง', 'เฉียงขวาล่าง'];
const tools = [
  { mode: 'select', label: 'เลือก', icon: MousePointer2 },
  { mode: 'translate', label: 'ย้าย G', icon: Move },
  { mode: 'rotate', label: 'หมุน R', icon: RotateCw },
  { mode: 'scale', label: 'ขนาด S', icon: Scan },
] as const;
const safetyLabels = { distance: 'ระยะขั้นต่ำ (ม.)', speed: 'เร็วสูงสุด (ม./วิ)' } as const;
const extentLabels = ['กว้าง X ± (ม.)', 'ลึก Y ± (ม.)', 'สูง Z ± (ม.)'] as const;
const extentTargets = ['safetyX', 'safetyY', 'safetyZ'] as const;
const warningFix: Record<Finding['kind'], string> = {
  'ระยะห่าง': 'ดูชื่อโดรนทั้งสองลำ แล้วเลือกแก้พิกัดของลำที่ต้องการแยกออก',
  'ความเร็ว': 'เทียบพิกัดที่เฟรมต้นและเฟรมปลายของช่วงที่เตือน ลองลดระยะที่ขยับหรือเว้นคีย์ให้ห่างขึ้น',
  'ความสูง': 'เลือกแก้พิกัดของลำที่เตือน แล้วปรับค่า Z ให้อยู่ในกรอบ',
  'ขอบเขต': 'เลือกแก้พิกัดของลำที่เตือน แล้วดูว่าแกน X หรือ Y เกินกรอบด้านไหน',
};
type Pane = 'properties' | 'coordinates' | 'safety' | 'motion' | 'lesson' | 'script';
type TrackValue = { channel: Channel; value: string | Vec; interpolation: Interpolation; fadeIn?: number };
type StudioNotice = { message: string; kind: 'success' | 'warning' };
type ModalTransform = { mode: Exclude<Tool, 'select'>; axis: Axis | null; gridAxis: Axis; delta: number; movement: Vec; fineMovement: Vec; pivot: Vec; input: string; targets: Set<string>; duplicatedScene?: ShowProject };
const mainButton = control + ' bg-emphasis! text-emphasis-foreground hover:opacity-90';
const marked = ' border-brand-blue! bg-brand-blue/10! text-brand-blue';
const storageLimit = 64_000_000;

function validWorkspace(value: Workspace | undefined): value is Workspace {
  return Boolean(value && Number.isInteger(value.frame) && Object.hasOwn(viewLabels, value.view) && Array.isArray(value.selection));
}

function validCameraPose(pose: CameraPose | undefined): CameraPose | undefined {
  const validPoint = (point: Vec) => Array.isArray(point) && point.length === 3 && point.every(Number.isFinite);
  return pose && validPoint(pose.position) && validPoint(pose.target) &&
    pose.position.some((coordinate, index) => coordinate !== pose.target[index]) &&
    (pose.projection === undefined || pose.projection === 'perspective' || pose.projection === 'orthographic') &&
    Number.isFinite(pose.zoom) && pose.zoom > 0 && Number.isFinite(pose.extent) && pose.extent > 0 ? pose : undefined;
}

function trainingView(lesson: LessonId): View {
  return lesson === 'heart' || lesson === 'controls' || lesson === 'show' ? 'perspective' : 'front';
}

function verifyStoredShow(saved: SavedShow) {
  const checkProject = (value: unknown) => {
    try { return validateProject(value); } catch { return null; }
  };
  const checkDraft = (value: StudioDraft | null | undefined) => {
    if (!value) return null;
    const project = checkProject(value.project);
    const progress = restoreLessonProgress(value.progress);
    return project && validWorkspace(value) &&
      (!progress || (isLesson(progress.lesson) && Number.isInteger(progress.step) &&
        progress.step >= 0 && progress.step <= lessons[progress.lesson].steps.length))
      ? { ...value, project, progress } : null;
  };
  const main = checkProject(saved?.project);
  const work = checkDraft(saved?.workDraft);
  const practice = checkDraft(saved?.practiceDraft);
  const lessonDrafts: LessonDrafts = {};
  let damagedLesson = false;
  for (const [id, stored] of Object.entries(saved?.lessonDrafts ?? {})) {
    const lesson = checkDraft(stored);
    if (isLesson(id) && lesson?.progress?.lesson === id) lessonDrafts[id] = lesson;
    else damagedLesson = true;
  }
  const migratedLesson = practice?.progress?.lesson;
  if (practice && migratedLesson && !lessonDrafts[migratedLesson]) lessonDrafts[migratedLesson] = practice;
  const recentLesson = isLesson(saved?.recentLesson) && lessonDrafts[saved.recentLesson] ? saved.recentLesson : migratedLesson;
  const practiceData = { practiceDraft: migratedLesson ? null : practice, lessonDrafts, recentLesson };
  const progress = restoreLessonProgress(saved.progress);
  const heartProgress = [progress, lessonDrafts.heart?.progress].some(lesson => lesson?.lesson === 'heart' &&
    lesson.step === lessons.heart.steps.length && completedSteps(lesson).length === lessons.heart.steps.length);
  const completed = Array.isArray(saved.completed) ? saved.completed.filter(isLesson) : [];
  if (heartProgress && !completed.includes('heart')) completed.push('heart');
  return {
    damaged: !main || damagedLesson || Boolean(saved?.workDraft && !work) || Boolean(saved?.practiceDraft && !practice),
    usable: main ? { ...saved, ...practiceData, project: main, progress, completed, workDraft: work }
      : work ? { ...practiceData, project: work.project, progress: null, workspace: work, completed, scriptDraft: work.scriptDraft }
        : undefined,
  };
}

function Panel({ title, children, target }: { title: string; children: ReactNode; target?: LessonTarget }) {
  return <section data-coach={target} className="grid content-start gap-3 p-3"><h2 className="text-sm font-extrabold">{title}</h2>{children}</section>;
}

function editColor(object: ShowObject, frame: number, color: string, force: boolean) {
  const key = object.keys.color.find(k => k.frame === frame);
  return object.keys.color.length || force
    ? { ...object, keys: { ...object.keys, color: setColorKey(object.keys.color, frame, color, key?.interpolation ?? 'linear', key?.fadeIn) } }
    : { ...object, color };
}

function putKey(object: ShowObject, frame: number, key: TrackValue) {
  const { channel, value, interpolation } = key;
  return channel === 'color'
    ? { ...object, keys: { ...object.keys, color: setColorKey(object.keys.color, frame, value as string, interpolation, key.fadeIn) } }
    : { ...object, keys: { ...object.keys, [channel]: setKey(object.keys[channel], frame, value as Vec, interpolation) } };
}

function canLink(objects: ShowObject[], object: ShowObject, id: string) {
  if (!id) return true;
  let parent = objects.find(o => o.id === id);
  if (!parent || parent.kind === 'drone' || (object.kind === 'bone' && parent.kind !== 'bone')) return false;
  while (parent) {
    if (parent.id === object.id) return false;
    const next: string | null = parent.parent;
    parent = objects.find(o => o.id === next);
  }
  return true;
}

function withMovement(command: ModalTransform, delta: Pick<ModalTransform, 'movement' | 'fineMovement'>): ModalTransform {
  return {
    ...command,
    movement: command.movement.map((value, i) => value + delta.movement[i]) as Vec,
    fineMovement: command.fineMovement.map((value, i) => value + delta.fineMovement[i]) as Vec,
  };
}

function shortcutDelta(command: ModalTransform, snap: boolean) {
  const axis = command.axis ?? (command.mode === 'translate' ? 'x' : 'z');
  const index = axes.indexOf(axis);
  const matrix = new Matrix4();
  const typed = command.input.trim() ? Number(command.input) : NaN;
  const raw = Number.isFinite(typed) ? typed : command.delta;
  const increment = command.mode === 'rotate' ? 15 : .1;
  const projected = !Number.isFinite(typed) && snap ? Math.round(raw / increment) * increment : raw;
  const amount = Math.min(1000, Math.max(-1000, projected));
  const direction = new Vector3(index === 0 ? 1 : 0, index === 1 ? 1 : 0, index === 2 ? 1 : 0);
  if (command.mode === 'translate') {
    if (Number.isFinite(typed)) return matrix.makeTranslation(...direction.multiplyScalar(amount).toArray());
    const offset = command.movement.map((n, i) => {
      if (command.axis ? i !== index : i === axisIndices[command.gridAxis]) return 0;
      const coarse = snap && Math.abs(n) > 1e-6 ? snapGridCoordinate(command.pivot[i] + n) - command.pivot[i] : n;
      return Math.min(1000, Math.max(-1000, coarse + command.fineMovement[i]));
    }) as Vec;
    return matrix.makeTranslation(...offset);
  }
  if (command.mode === 'rotate') matrix.makeRotationAxis(direction, amount * Math.PI / 180);
  else {
    const scale = Math.max(.01, Number.isFinite(typed) ? amount : 1 + amount);
    matrix.makeScale(...(command.axis ? axes.map(a => a === axis ? scale : 1) as Vec : [scale, scale, scale] as Vec));
  }
  const pivot = new Vector3(...command.pivot);
  return matrix.premultiply(new Matrix4().makeTranslation(...pivot.toArray()))
    .multiply(new Matrix4().makeTranslation(...pivot.negate().toArray()));
}

export function Studio() {
  const [project, setProject] = useState<ShowProject>(blankProject);
  const [flightProject, setFlightProject] = useState<ShowProject>(blankProject);
  const projectRef = useRef(project);
  const history = useRef<{ past: ShowProject[]; future: ShowProject[] }>({ past: [], future: [] });
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [frame, setFrame] = useState(1);
  const [view, setView] = useState<View>('perspective');
  const [projectionOverride, setProjectionOverride] = useState<ProjectionMode>();
  const projectionMode = projectionOverride ?? (view === 'perspective' ? 'perspective' : 'orthographic');
  const [restoredCamera, setRestoredCamera] = useState<CameraPose>();
  const [cameraPose, setCameraPose] = useState<CameraPose>();
  const [oblique, setOblique] = useState(true);
  const [fitTarget, setFitTarget] = useState<CameraFit>('bounds');
  const cameraNavigation = useRef<CameraNavigation | null>(null);
  const [fit, setFit] = useState(0);
  const [tool, setTool] = useState<Tool>('select');
  const [axis, setAxis] = useState<Axis | null>(null);
  const [grid, setGrid] = useState(true);
  const [gridPlane, setGridPlane] = useState<Axis | 'auto'>('auto');
  const [autoGridAxis, setAutoGridAxis] = useState<Axis>('z');
  const [referenceOpen, setReferenceOpen] = useState(false);
  const [tracing, setTracing] = useState(false);
  const [placingOnGrid, setPlacingOnGrid] = useState(false);
  const [readingImage, setReadingImage] = useState(false);
  const [snap, setSnap] = useState(false);
  const [colorMode, setColorMode] = useState(true);
  const [showPlayback, setShowPlayback] = useState(false);
  const [bloom, setBloom] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [pane, setPane] = useState<Pane>('properties');
  const [mobileTree, setMobileTree] = useState(false);
  const [multiSelect, setMultiSelect] = useState(false);
  const [command, setRenderedCommand] = useState<ModalTransform | null>(null);
  const commandRef = useRef<ModalTransform | null>(null);
  const setCommand = useCallback((action: SetStateAction<ModalTransform | null>) => {
    // Consecutive keys can arrive before React paints the current command.
    const next = typeof action === 'function' ? action(commandRef.current) : action;
    commandRef.current = next;
    setRenderedCommand(next);
  }, []);
  const [gizmoPreview, setGizmoPreview] = useState<TransformPreview | null>(null);
  const pendingMove = useRef<{ movement: Vec; fineMovement: Vec } | null>(null);
  const moveFrame = useRef(0);
  const cursor = useRef<PointerPosition | null>(null);
  const pointsInView = useRef<(() => { id: string; x: number; y: number }[]) | null>(null);
  const [touchSelect, setTouchSelect] = useState(false);
  const [touchGuide, setTouchGuide] = useState(false);
  useEffect(() => {
    const pointer = window.matchMedia('(pointer: coarse)');
    const update = () => setTouchGuide(pointer.matches);
    update();
    pointer.addEventListener('change', update);
    return () => pointer.removeEventListener('change', update);
  }, []);
  const [selectionShape, setSelectionShape] = useState<'box' | 'lasso'>('box');
  const drag = useRef<{ pointer: number; points: PointerPosition[] } | null>(null);
  const suppressClick = useRef(false);
  const [outline, setOutline] = useState('');
  const pointerMovement = useRef<PointerMovement | null>(null);
  const [insights, setInsights] = useState(emptyInsights);
  const insightVisit = useRef('');
  const insightClock = useRef<{ key: string; elapsed: number; started: number | null } | null>(null);
  const [progress, setProgress] = useState<LessonProgress | null>(null);
  const [workDraft, setWorkDraft] = useState<StudioDraft | null>(null);
  const [practiceDraft, setPracticeDraft] = useState<StudioDraft | null>(null);
  const [lessonDrafts, setLessonDrafts] = useState<LessonDrafts>({});
  const [recentLesson, setRecentLesson] = useState<LessonId | null>(null);
  const workHistory = useRef<typeof history.current | null>(null);
  const practiceHistory = useRef<typeof history.current | null>(null);
  const lessonHistories = useRef<Partial<Record<LessonId, typeof history.current>>>({});
  const [lessonChoice, setLessonChoice] = useState<LessonId>('controls');
  const [coachOpen, setCoachOpen] = useState(true);
  const [completedLessons, setCompletedLessons] = useState<LessonId[]>([]);
  const [mounted, setMounted] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [saveState, setSaveState] = useState('กำลังเปิดงาน');
  const [saveSlot, setSaveSlot] = useState<SaveSlot>('current');
  const [originalSave, setOriginalSave] = useState<{ data: SavedShow } | null>(null);
  const [notice, setStudioNotice] = useState<StudioNotice | null>(null);
  const noticeClose = useRef<HTMLButtonElement>(null);
  const setNotice = useCallback((message: string, kind: StudioNotice['kind'] = 'warning') => {
    setStudioNotice(message ? { message, kind } : null);
  }, []);
  useEffect(() => {
    if (notice?.kind !== 'success') return;
    const timeout = window.setTimeout(() => {
      if (document.activeElement === noticeClose.current) return;
      setStudioNotice(current => current === notice ? null : current);
    }, 6500);
    return () => window.clearTimeout(timeout);
  }, [notice]);
  const [channel, setChannel] = useState(defaultWorkspaceTools.channel);
  const [interpolation, setInterpolation] = useState(defaultWorkspaceTools.interpolation);
  const [clipboard, setClipboard] = useState<TrackValue | Map<string, TrackValue> | null>(null);
  const [colorA, setColorA] = useState(defaultWorkspaceTools.colorA);
  const [ledCueFrame, setLedCueFrame] = useState(defaultWorkspaceTools.ledCueFrame);
  const [ledCueDuration, setLedCueDuration] = useState(defaultWorkspaceTools.ledCueDuration);
  const [colorB, setColorB] = useState(defaultWorkspaceTools.colorB);
  const [fadeEnd, setFadeEnd] = useState(defaultWorkspaceTools.fadeEnd);
  const [ledEffectEnd, setLedEffectEnd] = useState(defaultWorkspaceTools.ledEffectEnd);
  const [led, setLed] = useState<LedSettings>(defaultWorkspaceTools.led);
  const [ledPreview, setLedPreview] = useState<{
    base: ShowProject; result: ShowProject; selected: Set<string>; settings: LedSettings;
    colorA: string; colorB: string; start: number; end: number; frame: number; cues: LedCue[]; playingFrom?: number;
    inScene?: boolean; seenEarly?: boolean; seenLate?: boolean;
  } | null>(null);
  const currentLedPreview = ledPreview?.base === project && ledPreview.selected === selection &&
    ledPreview.settings === led && ledPreview.colorA === colorA && ledPreview.colorB === colorB && ledPreview.end === ledEffectEnd
    ? ledPreview : null;
  const selectedLedDrones = useMemo(() => project.objects.filter(object => object.kind === 'drone' && selection.has(object.id)),
    [project.objects, selection]);
  const selectedDrones = selectedLedDrones.length;
  const ledSelection = selectedDrones > 0;
  const hasSelectedLedKeys = selectedLedDrones.some(object => object.keys.color.length > 0);
  const canClearAndDarken = selectedLedDrones.some(object => object.keys.color.length > 0 || object.color !== ledOff);
  const [captured, setCaptured] = useState(false);
  const capturePending = useRef(false);
  const moveCanvas = useRef<HTMLCanvasElement | null>(null);
  const shiftHeld = useRef(false);
  const [shape, setShape] = useState(defaultWorkspaceTools.shape);
  const [count, setCount] = useState(defaultWorkspaceTools.count);
  const [formationSize, setFormationSize] = useState(defaultWorkspaceTools.formationSize);
  const [height, setHeight] = useState(defaultWorkspaceTools.height);
  const [effect, setEffect] = useState<MotionEffect>(defaultWorkspaceTools.effect);
  const workspaceTools = useMemo<WorkspaceTools>(() => ({
    channel, interpolation, colorA, colorB, ledCueFrame, ledCueDuration, fadeEnd, ledEffectEnd, led,
    effect, shape, count, formationSize, height,
  }), [channel, interpolation, colorA, colorB, ledCueFrame, ledCueDuration, fadeEnd, ledEffectEnd, led, effect, shape, count, formationSize, height]);
  const [motionPreview, setMotionPreview] = useState<{ start: number; frame: number; playingFrom?: number; viewed?: boolean; inScene?: boolean } | null>(null);
  const [previewWarning, setPreviewWarning] = useState<{ project: ShowProject; finding: Finding } | null>(null);
  const [motionSafety, setMotionSafety] = useState<{ project: ShowProject; report: Awaited<ReturnType<typeof inspectShow>> } | null>(null);
  const [report, setReport] = useState<{ project: ShowProject; result: Awaited<ReturnType<typeof inspectShow>> } | null>(null);
  const [reviewedFlight, setReviewedFlight] = useState<ShowProject | null>(null);
  const [warningFocus, setWarningFocus] = useState<{ project: ShowProject; finding: Finding } | null>(null);
  const [checking, setChecking] = useState(false);
  const inspection = useRef<Worker | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [draftSaveFailed, setDraftSaveFailed] = useState(false);
  const [draftWriter] = useState(() => crypto.randomUUID());
  const getScriptDraft = useEffectEvent(() => draft ?? undefined);
  const [scriptError, setScriptError] = useState<{ message: string; line?: number } | null>(null);
  const [scriptExample, setScriptExample] = useState<keyof typeof scriptExamples>('heart');
  const [beforeScriptExample, setBeforeScriptExample] = useState<{ project: ShowProject; draft: string | null } | null>(null);
  const scriptEditor = useRef<HTMLTextAreaElement>(null);
  const source = draft ?? project.script ?? heartScript;
  const selectedScriptExample = scriptExamples[scriptExample];
  const canRestoreScript = beforeScriptExample?.project === project;
  const scriptDrones = useMemo(() => project.objects.filter(object => object.id.startsWith('py-drone-')).length, [project.objects]);
  const importInput = useRef<HTMLInputElement>(null);
  const referenceInput = useRef<HTMLInputElement>(null);
  const [info, setInfo] = useState<'keys' | 'blender' | 'new' | 'lesson' | 'rename' | null>(null);
  const [shortcutGuide, setShortcutGuide] = useState<{ group: ShortcutGroup; keyboard: boolean }>({ group: 'all', keyboard: false });
  const [dronePrefix, setDronePrefix] = useState('Drone');
  const renamePlan = info === 'rename' ? planDroneNames(project.objects, selection, dronePrefix) : null;
  const dronePrefixInput = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const studio = useRef<HTMLDivElement>(null);
  const shortcutArea = useRef<'timeline' | 'viewport' | null>(null);
  const timelineShortcuts = useRef<TimelineShortcuts | null>(null);
  const showPlaybackButton = useRef<HTMLButtonElement>(null);
  const viewportStage = useRef<HTMLDivElement>(null);
  const [viewportStatus, setViewportStatus] = useState<ViewportStatus>('loading');
  const ledPreviewButton = useRef<HTMLButtonElement>(null);
  const effectPreviewPanel = useRef<HTMLDivElement>(null);
  const effectPreviewReturn = useRef<HTMLButtonElement>(null);
  const safeFrame = Math.max(project.start, Math.min(project.end, frame));
  const savedFrame = playing ? null : safeFrame;
  const getWorkspace = useEffectEvent(() => captureWorkspace());
  const id = [...selection].at(-1);
  const active = project.objects.find(o => o.id === id);
  const emptySelection = selection.size === 1 && active?.kind === 'empty' ? active : undefined;
  const sceneRows = useMemo(() => sceneHierarchy(project.objects), [project.objects]);
  const activeRow = active ? sceneRows.findIndex(row => row.object.id === active.id) : -1;
  const groupEnd = sceneRows[activeRow]?.groupEnd ?? 0;
  const groupCount = activeRow >= 0 ? groupEnd - activeRow : 0;
  const cueFrame = ledCueFrame === null ? safeFrame : Math.max(project.start, Math.min(project.end, ledCueFrame));
  const cueDuration = ledCueDuration ?? active?.keys.color.find(key => key.frame === cueFrame)?.fadeIn ?? ledFadeInFrames;
  const previousCue = selectedDrones === 1 && active?.kind === 'drone'
    ? active.keys.color.findLast(key => key.frame < cueFrame)?.frame
    : undefined;
  const cueStart = colorFadeStart(project.start, cueFrame, cueDuration, previousCue);
  const effectiveChannel = (!active ||
    (channel === 'color' && !ledSelection) ||
    (channel === 'scale' && !project.objects.some(o => selection.has(o.id) && o.kind !== 'bone')))
    ? 'position' : channel;
  const keyUnderPlayhead = useMemo(() => resolveTimelineKey(project.objects, selection, active, { channel: effectiveChannel, frame: safeFrame }),
    [project.objects, selection, active, effectiveChannel, safeFrame]);
  const droneCount = project.objects.filter(o => o.kind === 'drone').length;
  const volume = flightVolume(project.safety);
  const picture = project.reference;
  const pictureAxis = picture?.axis ?? 'y';
  const pictureCenter = picture ? referencePosition(picture) : null;
  const gridAxis = tracing && picture ? pictureAxis : gridPlane === 'auto' ? autoGridAxis : gridPlane;
  const gridIndex = axisIndices[gridAxis];
  const gridAxisLabel = gridAxis.toUpperCase();
  const gridLabel = gridLabels[gridAxis];
  const fixedGridAxis = gridPlane === 'auto' || tracing ? undefined : gridPlane;
  const gridOffset = tracing && pictureCenter ? pictureCenter[gridIndex] : workPlaneOffset(project, gridAxis);
  const gridCoordinate = `${gridAxisLabel} = ${Number(gridOffset.toFixed(3))} ม.`;
  const shapeHeight = height ?? (shape !== 'sphere' && gridAxis === 'z' ? gridOffset : 6);
  const shapePlane = { axis: gridAxis, offset: gridAxis === 'z' ? shapeHeight : gridOffset };
  const step: LessonStep | undefined = progress ? lessons[progress.lesson].steps[progress.step] : undefined;
  const inCapstone = progress?.lesson === 'show';
  const capstoneReview = inCapstone && step?.target === 'showPlayback';
  const ledPlaybackLesson = progress?.lesson === 'effects' && step?.target === 'timeline';
  const ledPlaybackEnd = useMemo(() => ledPlaybackLesson ? heartRevealFrames(project)?.end : undefined, [ledPlaybackLesson, project]);
  const passedSteps = progress ? completedSteps(progress) : [];
  const stepAlreadyPassed = Boolean(progress && passedSteps.includes(progress.step));
  const lessonReady = stepAlreadyPassed || Boolean(step?.check({
    project, view, oblique, active, frame: safeFrame, visibleGridAxis: grid ? gridAxis : undefined, fixedGridAxis,
    actions: progress?.actions ?? [],
    checked: report?.project === flightProject && report.result.total === 0 && (!capstoneReview || reviewedFlight === flightProject),
  }));
  const inWingLesson = progress?.lesson === 'wings';
  const cameraPractice = coachOpen && (!inWingLesson || view === 'perspective') ? step?.camera : undefined;
  const showCameraSample = Boolean(cameraPractice && droneCount === 0);
  const [cameraAttempt, setCameraAttempt] = useState<{ action: CameraPractice; value: number; feedback: CameraFeedback | null } | null>(null);
  const [cameraDemo, setCameraDemo] = useState<CameraPractice | null>(null);
  const touchSelectActive = touchSelect && tool === 'select' && !tracing && !placingOnGrid && !cameraPractice;
  let coachTarget = touchGuide ? step?.touchTarget ?? step?.target : step?.target;
  let coachInstructions = touchGuide ? step?.touchInstructions ?? step?.instructions : step?.instructions;
  if (touchGuide && cameraPractice) {
    coachInstructions = [cameraCues[cameraPractice].touch, 'ขยับจนแถบเต็ม แล้วปล่อยนิ้วเพื่อผ่านขั้นนี้'];
  }
  if (inWingLesson && cameraPractice) {
    coachTarget = 'viewport';
    coachInstructions = [touchGuide ? cameraCues[cameraPractice].touch : cameraCues[cameraPractice].mouse,
      'ลากจนแถบเต็มแล้วปล่อย ลองมองช่องว่างระหว่างจุดปีกด้านหน้าและด้านหลัง'];
  }
  if (touchGuide && step?.touchTarget === 'duplicateObject' && active?.kind === 'drone' && droneCount >= 2) {
    coachTarget = 'positionValues';
    coachInstructions = ['กรอก 3 ในช่องตำแหน่ง Y ของจุดที่ทำสำเนา แล้วแตะนอกช่อง'];
  }
  if (touchGuide && !lessonReady && step?.target === 'undo' && progress?.actions?.includes('undo')) {
    coachTarget = 'redo';
    coachInstructions = ['แตะ “ทำซ้ำ” เพื่อคืนตำแหน่งที่เพิ่งแก้'];
  }
  if (touchGuide && !lessonReady && step?.selectionPractice) {
    if (tool !== 'select') {
      coachTarget = 'select';
      coachInstructions = ['แตะ “เลือก” เพื่อกลับเข้าโหมดเลือกจุด'];
    } else if (!touchSelectActive) {
      coachTarget = 'touchSelect';
      coachInstructions = ['แตะ “ลากเลือกด้วยนิ้ว” เพื่อใช้หนึ่งนิ้วเลือกจุดในฉาก'];
    } else if (selectionShape !== step.selectionPractice) {
      coachTarget = 'selectionShape';
      coachInstructions = [step.selectionPractice === 'box' ? 'เปลี่ยนวิธีเลือกเป็น “ลากกรอบ”' : 'เปลี่ยนวิธีเลือกเป็น “ลากบ่วงอิสระ”'];
    }
  }
  const heartColorCue = step?.heartColorCue;
  const timingLessonDrone = step?.target === 'ledTiming' ? heartTip(project) : undefined;
  const wholeHeartExercise = Boolean(step?.heartGroup || step?.ledEffect);
  const heartGroup = wholeHeartExercise ? heartDrones(project) : [];
  const heartCatchup = step?.heartGroup && !lessonReady && passedSteps.includes(3) ? heartCueCatchup(heartGroup) : undefined;
  const wholeHeartSelected = heartGroup.length === heart.length && heartGroup.every(drone => selection.has(drone.id)) && selection.size === heartGroup.length;
  const heartGroupSelected = Boolean(step?.heartGroup && wholeHeartSelected);
  const heartMove = step?.target === 'timelineMulti' ? heartMoveProgress(heartGroup) : undefined;
  const heartMoveFrames = heartMove?.filter(pair => pair.remaining.length || pair.overlapping.length).map(pair => pair.from);
  const teachingLedEffect = coachOpen ? step?.ledEffect : undefined;
  const ledPracticePreviewBlocked = Boolean(teachingLedEffect &&
    (!wholeHeartSelected || safeFrame !== project.start || led.effect !== teachingLedEffect ||
      (teachingLedEffect === 'gradient'
        ? led.order !== 'x' || led.step !== 0 || led.fade !== 0 || colorA !== '#ff3e94' || colorB !== '#3ccaff'
        : led.order !== '-z' || led.step <= 0 || colorA === ledOff)));
  const ledPracticeApplyBlocked = Boolean(teachingLedEffect && (ledPracticePreviewBlocked || !currentLedPreview ||
    (teachingLedEffect === 'reveal' && (!currentLedPreview.seenEarly || !currentLedPreview.seenLate))));
  const wingPractice = step?.motion;
  const wingPlan = wingPractice ? wingMotionGroup(project, wingPractice) : [];
  const wingGroup = wingPlan.filter(drone => drone !== undefined);
  const wingGroupComplete = wingGroup.length > 0 && wingGroup.length === wingPlan.length;
  const wingGroupSelected = wingGroupComplete && selection.size === wingGroup.length && wingGroup.every(drone => selection.has(drone.id));
  const wingSelectLabel = wingPractice === 'bird' ? 'เลือกปลายปีกทั้งสองข้าง' : 'เลือกสามจุดสำหรับทำคลื่น';
  const wingMotionLabel = wingPractice === 'bird' ? 'Bird Flap · กระพือปีก' : 'Sine Wave · คลื่น';
  const wingMotionBlocked = Boolean(coachOpen && wingPractice &&
    (!wingGroupSelected || effect.kind !== wingPractice || effect.amplitude <= 0 || safeFrame !== project.start));
  const practicingWingPose = Boolean(inWingLesson && step?.target === 'poseKey');
  const poseBones = practicingWingPose ? wingPoseBones(project) : [];
  const poseBone = poseBones.find(bone => bone.id === active?.id);
  const wingPosePinned = Boolean(progress?.actions?.includes('pinWingPose') && poseBones.some(hasWingPoseKeys));
  const ringGroup = step?.showStage ? project.objects.filter(object => object.kind === 'drone') : [];
  const ringSelected = ringGroup.length === 8 && selection.size === 8 && ringGroup.every(drone => selection.has(drone.id));
  const capstoneWaveBlocked = Boolean(coachOpen && step?.showStage === 'wave' &&
    (!ringSelected || safeFrame !== project.start || effect.kind !== 'sine' || effect.frames !== 30 ||
      Math.abs(effect.amplitude - .5) >= .001 || effect.cycles !== 1));
  if (inCapstone && !lessonReady && step?.target === 'safety') {
    const side = volume.max.findIndex(extent => Math.abs(extent - 12) >= .01);
    if (side >= 0) {
      coachTarget = extentTargets[side];
      coachInstructions = [`กรอก 12 ในช่อง ${extentLabels[side]} แล้วกด Enter หรือแตะนอกช่อง กรอบจะครอบตั้งแต่ −12 ถึง +12 เมตร`];
    }
  }
  if (inCapstone && !lessonReady && step?.target === 'timeline') {
    if (project.fps !== 10) {
      coachTarget = 'fps';
      coachInstructions = ['ตั้ง FPS เป็น 10 เพื่อให้โชว์เล่น 10 เฟรมต่อวินาที'];
    } else if (project.start !== 1) {
      coachTarget = 'startFrame';
      coachInstructions = ['ตั้งช่อง “เริ่ม” เป็นเฟรม 1'];
    } else {
      coachTarget = 'showDuration';
      coachInstructions = ['กรอก 4 ในช่อง “เวลาโชว์ (วิ)” แล้วกด Enter หรือแตะนอกช่อง เฟรมสุดท้ายจะเป็น 41'];
    }
  }
  if (step?.showStage && !lessonReady) {
    if (ringGroup.length !== 8) {
      coachTarget = 'objects';
      coachInstructions = ['ฉากนี้ต้องใช้ 8 ลำ ลองกดย้อนกลับให้ครบ หรือกลับไปที่ขั้นจัดวงแหวน'];
    } else if (!ringSelected) {
      coachTarget = 'objects';
      coachInstructions = ['กด “เลือกวงแหวนทั้ง 8 ลำ” เพื่อทำพร้อมกันทั้งวง'];
    } else if (safeFrame !== project.start) {
      coachTarget = 'firstFrame';
      coachInstructions = ['กด “เฟรมแรก” เพื่อให้เอฟเฟกต์เริ่มที่ต้นโชว์'];
    } else if (step.showStage === 'fade') {
      if (colorA.toLowerCase() !== '#ff3e94') {
        coachTarget = 'colorA';
        coachInstructions = ['ตั้งสีหลักเป็นชมพู #ff3e94 ให้ไฟเริ่มจากสีนี้'];
      } else if (colorB.toLowerCase() !== '#3ccaff') {
        coachTarget = 'colorB';
        coachInstructions = ['ตั้งสีถัดไปเป็นฟ้า #3ccaff ให้ไฟไล่ไปถึงสีนี้'];
      } else if (fadeEnd !== 21) {
        coachTarget = 'fadeRange';
        coachInstructions = ['ตั้ง “ไล่สีถึงเฟรม” เป็น 21 เพื่อให้ได้สีฟ้าเต็มที่เมื่อผ่าน 2 วินาที'];
      } else {
        coachTarget = 'fadeApply';
        coachInstructions = ['กด “ไล่สี · Fade to” เพื่อบันทึกสีทั้งสองจังหวะให้ทั้งวง'];
      }
    } else if (effect.kind !== 'sine') {
      coachTarget = 'motionKind';
      coachInstructions = ['เลือก “Sine Wave · คลื่น” เพื่อให้จุดขึ้นลงต่อกันรอบวง'];
    } else if (effect.frames !== 30) {
      coachTarget = 'motionFrames';
      coachInstructions = ['กรอก 30 ในช่องจำนวนช่วงเฟรม คลื่นจะใช้เวลา 3 วินาทีที่ 10 FPS'];
    } else if (Math.abs(effect.amplitude - .5) >= .001) {
      coachTarget = 'motionAmplitude';
      coachInstructions = ['กรอก 0.5 ในช่องแอมพลิจูด เพื่อให้จุดขึ้นลงจากตำแหน่งเดิมครึ่งเมตร'];
    } else if (effect.cycles !== 1) {
      coachTarget = 'motionCycles';
      coachInstructions = ['ตั้งจำนวนรอบเป็น 1 เพื่อให้คลื่นครบหนึ่งจังหวะ'];
    } else if (!motionPreview) {
      coachTarget = 'motionPreviewStart';
      coachInstructions = ['กด “ดูตัวอย่าง” ก่อนบันทึกการขยับลงไทม์ไลน์'];
    } else if (motionPreview.inScene) {
      coachTarget = 'motionScene';
      coachInstructions = motionPreview.viewed
        ? ['ดูคลื่นในฉาก แล้วกด “กลับแผง Motion” เมื่อพร้อมบันทึก']
        : ['กด “เล่นตัวอย่าง” แล้วสังเกตว่าจุดข้าง ๆ เริ่มขยับตามกันอย่างไร'];
    } else {
      coachTarget = motionPreview.viewed ? 'motionApply' : 'motionView';
      coachInstructions = motionPreview.viewed
        ? ['กด “ใช้กับวัตถุที่เลือก” เมื่อเห็นคลื่นที่ต้องการในตัวอย่าง']
        : ['กด “ดูในฉาก” แล้วกด “เล่นตัวอย่าง” หรือเลื่อนแถบเฟรมเพื่อดูคลื่นก่อนบันทึก'];
    }
  }
  if (wingPractice && !lessonReady) {
    if (!wingGroupComplete) {
      coachTarget = 'objects';
      coachInstructions = ['จุดฝึกบนปีกยังไม่ครบ ลองกดย้อนกลับให้จุดกลับมาที่ตำแหน่งเดิม'];
    } else if (!wingGroupSelected) {
      coachTarget = 'objects';
      coachInstructions = ['กด “' + wingSelectLabel + '” เพื่อเริ่มฝึกกับ ' + wingGroup.map(drone => drone.name).join(', ')];
    } else if (safeFrame !== project.start) {
      coachTarget = 'firstFrame';
      coachInstructions = ['กด “เฟรมแรก” เพื่อให้เอฟเฟกต์เริ่มพร้อมฉาก'];
    } else if (effect.kind !== wingPractice) {
      coachTarget = 'motionKind';
      coachInstructions = ['เลือก “' + wingMotionLabel + '” ในช่องเอฟเฟกต์'];
    } else if (effect.amplitude === 0) {
      coachTarget = 'motionAmplitude';
      coachInstructions = ['ตั้งแอมพลิจูดเป็น 1.5 เมตร เพื่อให้เห็นจุดขยับขึ้นลง'];
    } else if (!motionPreview) {
      coachTarget = 'motionPreviewStart';
      coachInstructions = ['กด “ดูตัวอย่าง” เพื่อดูท่าทางก่อนบันทึกลงไทม์ไลน์'];
    } else if (motionPreview.inScene) {
      coachTarget = 'motionScene';
      coachInstructions = motionPreview.viewed
        ? ['ดูการขยับในฉาก แล้วกด “กลับแผง Motion” เมื่อพร้อมบันทึก']
        : ['กด “เล่นตัวอย่าง” แล้วดูว่าจุดบนปีกขยับพร้อมกันหรือต่างจังหวะ'];
    } else if (motionPreview.viewed) {
      coachTarget = 'motionApply';
      coachInstructions = ['ดูการขยับแล้ว กด “ใช้กับวัตถุที่เลือก” เพื่อบันทึกคีย์ของทั้งกลุ่ม'];
    } else {
      coachTarget = 'motionView';
      coachInstructions = ['กด “ดูในฉาก” แล้วกด “เล่นตัวอย่าง” หรือเลื่อนเฟรมเพื่อเทียบการขยับของแต่ละจุด'];
    }
  }
  if (step?.heartGroup && !lessonReady) {
    if (heartGroup.length !== heart.length) {
      coachTarget = 'coordinates';
      coachInstructions = [droneCount >= heart.length
        ? `ฉากมี ${droneCount} ลำ แต่พบ ${heartGroup.length} จาก 10 จุดที่ตรงกับตารางหัวใจ ลองเทียบตำแหน่งในฉากที่เฟรมแรกหรือย้อนดูตารางในขั้น “วางให้ครบหัวใจ”`
        : `ฉากมีโดรน ${droneCount} ลำ บทนี้ใช้หัวใจ 10 จุด ย้อนดูตารางในขั้น “วางให้ครบหัวใจ” เพื่อเติมจุดที่ขาด`];
    } else if (!heartGroupSelected) {
      coachTarget = 'objects';
      coachInstructions = ['กด “เลือกหัวใจทั้ง 10 ลำ” แล้วคงการเลือกไว้ตลอดช่วงฝึกไฟ'];
    } else if (heartColorCue) {
      const { frame, color } = heartColorCue;
      if (safeFrame !== frame) {
        coachTarget = 'timeline';
        coachInstructions = ['ตอนนี้อยู่เฟรม ' + safeFrame + (frame === 1 ? ' กด “เฟรมแรก” หรือกรอก 1 ในช่องเฟรม' : ' กรอก ' + frame + ' ในช่องเฟรม แล้วกด Enter')];
      } else if (colorA.toLowerCase() === color) {
        coachTarget = 'ledPin';
        coachInstructions = ['กด “ปักคีย์สี” เพื่อบันทึกสี ' + color + ' ที่เฟรม ' + frame + ' ให้ทั้ง 10 ลำ'];
      } else {
        coachTarget = 'material';
        coachInstructions = ['ในวัสดุ LED เลือกสี ' + color + ' จากพาเลตต์ แล้วกด “ปักคีย์สี”'];
      }
    }
  }
  if (coachTarget === 'showPlayback' && progress?.actions?.includes('play')) {
    const currentWarning = warningFocus?.project === flightProject && !playing &&
      (safeFrame === warningFocus.finding.frame || safeFrame === warningFocus.finding.frame - 1) ? warningFocus.finding : undefined;
    if (!lessonReady && currentWarning) {
      coachTarget = pane === 'coordinates' && active?.kind === 'drone' ? 'positionValues' : 'warningFocus';
      coachInstructions = [warningFix[currentWarning.kind]];
    } else if (!lessonReady && reviewedFlight === flightProject && report?.project === flightProject && report.result.total) {
      coachTarget = 'safetyLead';
      coachInstructions = ['กดรายการที่ไฮไลต์เพื่อไปยังโดรนและช่วงเฟรมที่ต้องแก้'];
    } else {
      coachTarget = 'safetyCheck';
      coachInstructions = lessonReady ? ['ตรวจฉากล่าสุดแล้ว กด “ไปต่อ” เพื่อเก็บไฟล์']
        : ['กด “ตรวจทั้งช่วงเฟรม” เพื่อดูผลล่าสุดของทุกลำ'];
    }
  } else if (coachTarget === 'showPlayback' && warningFocus && warningFocus.project !== flightProject) {
    coachInstructions = ['ฉากเปลี่ยนแล้ว กด “ดูโชว์” เพื่อดูผลหลังแก้ แล้วกลับมาตรวจทั้งช่วงอีกครั้ง'];
  }
  if (step?.ledEffect && !lessonReady) {
    const requiredEnd = ledEndRequired(safeFrame, selectedDrones, led);
    if (heartGroup.length !== heart.length) {
      coachTarget = 'objects';
      coachInstructions = ['รูปหัวใจต้องมี 10 จุด ลองกดย้อนกลับเพื่อคืนจุดที่หายไป'];
    } else if (!wholeHeartSelected) {
      coachTarget = 'objects';
      coachInstructions = ['กด “เลือกหัวใจทั้ง 10 ลำ” เพื่อใช้เอฟเฟกต์กับทั้งรูป'];
    } else if (safeFrame !== project.start) {
      coachTarget = 'firstFrame';
      coachInstructions = ['กด “เฟรมแรก” เพื่อเริ่มเอฟเฟกต์พร้อมกับฉาก'];
    } else if (step.ledEffect === 'gradient' && led.effect !== 'gradient') {
      coachTarget = 'ledKind';
      coachInstructions = ['เลือก “Gradient · ไล่สีตามตำแหน่ง” เพื่อแบ่งเฉดจากซ้ายไปขวา'];
    } else if (step.ledEffect === 'gradient' && led.order !== 'x') {
      coachTarget = 'ledDirection';
      coachInstructions = ['เลือก “ซ้ายไปขวา (X)” ให้สีชมพูเริ่มทางซ้ายและไล่ไปเป็นสีฟ้าทางขวา'];
    } else if (step.ledEffect === 'gradient' && led.step !== 0) {
      coachTarget = 'ledSpacing';
      coachInstructions = ['ตั้ง “เว้นเฟรมระหว่างลำ” เป็น 0 เพื่อให้ทั้งรูปเริ่มพร้อมกัน'];
    } else if (step.ledEffect === 'gradient' && led.fade !== 0) {
      coachTarget = 'ledFade';
      coachInstructions = ['ตั้ง “ค่อย ๆ สว่าง (เฟรม)” เป็น 0 เพื่อเห็นสองสีเต็มตั้งแต่เฟรมแรก'];
    } else if (step.ledEffect === 'gradient' && (colorA !== '#ff3e94' || colorB !== '#3ccaff')) {
      coachTarget = colorA !== '#ff3e94' ? 'colorA' : 'colorB';
      coachInstructions = [colorA !== '#ff3e94' ? 'ตั้งสีหลักเป็นชมพู #ff3e94' : 'ตั้งสีถัดไปเป็นฟ้า #3ccaff'];
    } else if (step.ledEffect === 'reveal' && (led.effect !== 'reveal' || led.order !== '-z' || !led.step)) {
      coachTarget = 'ledPreset';
      coachInstructions = ['กด “ตั้งค่าเปิดไฟจากบนลงล่าง” เพื่อให้ยอดติดก่อน แล้วค่อยไล่ลงมาถึงปลายหัวใจ'];
    } else if (step.ledEffect === 'reveal' && colorA === ledOff) {
      coachTarget = 'colorA';
      coachInstructions = ['เลือกสีหลักที่ต้องการให้ไฟติด เช่น ชมพู #ff3e94'];
    } else if (requiredEnd > frameLimit) {
      coachTarget = 'ledSpacing';
      coachInstructions = ['ลดจำนวนเฟรมระหว่างลำเพื่อให้จังหวะไฟอยู่ในช่วงที่ฉากรองรับ'];
    } else if (ledEffectEnd < requiredEnd || ledEffectEnd > project.end) {
      coachTarget = 'ledRange';
      coachInstructions = [ledEffectEnd > project.end
        ? `ตั้งเฟรมจบเอฟเฟกต์ให้ไม่เกินเฟรม ${project.end}`
        : `กดปุ่มที่ไฮไลต์เพื่อให้เอฟเฟกต์มีเวลาพอถึงเฟรม ${requiredEnd}`];
    } else if (!currentLedPreview) {
      coachTarget = 'ledPreviewStart';
      coachInstructions = ['กด “ดูตัวอย่างไฟ” เพื่อดูสีและจังหวะก่อนบันทึก'];
    } else if (currentLedPreview.inScene) {
      coachTarget = 'ledScene';
      coachInstructions = ['ดูการเปลี่ยนไฟในฉาก แล้วกด “กลับแผงไฟ” เพื่อเทียบจังหวะหรือบันทึก'];
    } else if (step.ledEffect === 'reveal' && (!currentLedPreview.seenEarly || !currentLedPreview.seenLate)) {
      if (!currentLedPreview.seenEarly) {
        coachTarget = 'ledEarly';
        coachInstructions = ['กด “ลำแรกสว่างเต็มที่” แล้วดูยอดสว่างขณะที่ปลายหัวใจยังดับ'];
      } else {
        coachTarget = 'ledLate';
        coachInstructions = ['กด “ลำสุดท้ายสว่างเต็มที่” แล้วดูว่าปลายหัวใจติดครบ'];
      }
    } else {
      coachTarget = 'ledApply';
      coachInstructions = [step.ledEffect === 'reveal' ? 'กด “ใช้เอฟเฟกต์ LED” เพื่อบันทึกจังหวะที่เพิ่งเทียบ'
        : 'ดูขอบซ้ายสีชมพูกับขอบขวาสีฟ้า แล้วกด “ใช้เอฟเฟกต์ LED”'];
    }
  }
  if (ledPlaybackLesson && !lessonReady) {
    coachTarget = playing ? 'viewport' : safeFrame !== project.start ? 'firstFrame' : 'timelinePlay';
    coachInstructions = [!ledPlaybackEnd ? 'ย้อนกลับไปบันทึกการทยอยเปิดไฟก่อน แล้วจึงลองเล่นในฉาก'
      : playing ? 'ดูยอดหัวใจติดก่อน รอให้ไฟติดถึงปลายล่าง'
      : safeFrame !== project.start ? 'กด “เฟรมแรก” เพื่อกลับไปดูตั้งแต่ไฟยังดับ' : 'กด “เล่น” แล้วดูไฟไล่จากยอดลงมาถึงปลาย'];
  }
  if (!lessonReady && (step?.target === 'trace' || step?.target === 'referenceOpacity' || step?.target === 'referenceVisibility') && !picture) {
    coachTarget = 'referenceExample';
    coachInstructions = ['แนบภาพก่อน หรือกด “ใช้ภาพตัวอย่างหัวใจ”'];
  } else if (!lessonReady && (step?.target === 'trace' || step?.target === 'referenceOpacity') && !picture?.visible) {
    coachTarget = 'referenceVisibility';
    coachInstructions = ['กด “แสดงภาพ” เพื่อให้เห็นรูปในฉาก'];
  } else if (!lessonReady && step?.target === 'trace') {
    if (pictureAxis !== 'y') {
      coachTarget = 'referencePlane';
      coachInstructions = ['เลือก “XZ · มุมหน้า” เพื่อให้รูปอยู่ในแนวตั้ง'];
    } else if (Math.abs(pictureCenter?.[1] ?? 0) >= .01) {
      coachTarget = 'referenceDepth';
      coachInstructions = ['ตั้งตำแหน่งภาพ Y เป็น 0 ให้รูปอยู่ตรงกลางความลึก'];
    } else if (tracing) {
      coachTarget = 'viewport';
      coachInstructions = [`${touchGuide ? 'แตะ' : 'คลิก'}ตำแหน่งต่าง ๆ ภายในขอบภาพ ตอนนี้วางแล้ว ${tracePointCount(project)} จาก 3 จุด`];
    }
  }
  if (lessonReady && ((step?.target === 'trace' && tracing) || (step?.target === 'grid' && placingOnGrid))) {
    coachTarget = 'viewport';
    coachInstructions = ['กด “ไปต่อ” ในคู่มือเพื่อออกจากโหมดวางจุด'];
  }
  if (!lessonReady && step?.ringHeight) {
    const height = step.ringHeight;
    if (gridAxis !== 'z') {
      coachTarget = 'gridPlane';
      coachInstructions = ['เลือก “XY · มองตาม Z” ในระนาบกริด เพื่อให้วงแหวนนอนราบ'];
    } else if (shape !== 'ring') {
      coachTarget = 'formationShape';
      coachInstructions = ['เลือกรูปทรง “วงแหวน”'];
    } else if (count !== 8) {
      coachTarget = 'formationCount';
      coachInstructions = ['กรอก 8 ในช่องจำนวนจุด แล้วแตะนอกช่องหรือกด Enter'];
    } else if (Math.abs(formationSize - 5) >= .01) {
      coachTarget = 'formationSize';
      coachInstructions = ['ตั้งรัศมีเป็น 5 เมตร'];
    } else if (Math.abs(shapeHeight - height) >= .01) {
      coachTarget = 'formationHeight';
      coachInstructions = [`กรอก ${height} ในช่องสูง Z เพื่อให้ได้วงแหวนชั้น${height === 6 ? 'ล่าง' : 'บน'}`];
    } else {
      coachTarget = 'formationAdd';
      coachInstructions = [`กด “เพิ่มจุดตามรูปทรง” เพื่อวางวงแหวน 8 จุดที่ความสูง ${height} เมตร`];
    }
  }
  if (lessonReady && step?.ringHeight) coachTarget = 'formationAdd';
  if (!lessonReady && step?.target === 'grid') {
    if (fixedGridAxis !== 'z') {
      coachTarget = 'gridPlane';
      coachInstructions = ['เลือก “XY · มองตาม Z” เพื่อยึดกริดไว้ แม้หมุนกล้องไปมุมอื่น'];
    } else if (!grid) {
      coachTarget = 'gridVisible';
      coachInstructions = ['กด “กริด” เพื่อแสดงตารางในฉาก'];
    } else if (Math.abs(gridOffset - 12) >= .01) {
      coachTarget = 'gridOffset';
      coachInstructions = ['กรอก 12 ในช่องระนาบ Z เพื่อยกกริดขึ้นสูง 12 เมตร'];
    } else if (!placingOnGrid) {
      coachTarget = 'gridPlace';
      coachInstructions = ['กด “วางบนกริด” เพื่อเปิดโหมดวางจุด'];
    } else {
      coachTarget = 'viewport';
      coachInstructions = oblique
        ? [`ป้ายในฉากควรขึ้น “ยึดกริด XY · Z = 12 ม.” ${touchGuide ? 'แตะ' : 'คลิก'}บนกริดในกรอบสีฟ้า`]
        : [touchGuide
          ? 'วางสองนิ้วในฉากแล้วลากขึ้นพร้อมกัน เพื่อเอียงกล้องออกจากมุมบน'
          : 'กดล้อเมาส์ค้างแล้วลากขึ้นในฉาก เพื่อเอียงกล้องออกจากมุมบน'];
    }
  }
  if (coachTarget === 'ledTiming') {
    if (lessonReady) {
      coachTarget = 'timeline';
      coachInstructions = ['ลองกรอก 40, 43 และ 45 ในช่องเฟรม เพื่อดูไฟจากดับ ค่อย ๆ สว่าง ไปจนถึงสว่างเต็มที่'];
    } else if (!timingLessonDrone) {
      coachTarget = 'objects';
      coachInstructions = ['จุดปลายหัวใจหายไป ลองกดย้อนกลับเพื่อคืนจุดนี้'];
    } else if (selection.size !== 1 || active?.id !== timingLessonDrone.id) {
      coachTarget = 'ledDrone';
      coachInstructions = ['กด “เลือกจุดปลายหัวใจ” เพื่อตั้งเวลาให้ ' + timingLessonDrone.name + ' ลำเดียว'];
    } else if (timingLessonDrone.keys.color.some(key => !key.fadeIn) || timingLessonDrone.keys.color.length > 1) {
      coachTarget = 'ledClear';
      coachInstructions = ['กด “ล้างคีย์สี” ของ ' + timingLessonDrone.name + ' เพื่อให้ตั้งเวลาเปิดไฟใหม่ได้'];
    } else if (colorA === ledOff) {
      coachTarget = 'colorA';
      coachInstructions = ['เลือกสีหลักที่ต้องการให้ปลายหัวใจติด เช่น ชมพู #ff3e94'];
    } else if (project.end < 45) {
      coachTarget = 'endFrame';
      coachInstructions = ['ตั้งช่อง “จบ” ในไทม์ไลน์ให้ถึงอย่างน้อยเฟรม 45 ก่อนตั้งเวลาเปิดไฟ'];
    } else if (cueFrame !== 45) {
      coachTarget = 'ledCueTime';
      coachInstructions = [`ตั้งเวลาที่สว่างเต็มที่เป็น ${((45 - project.start) / project.fps).toFixed(2)} วินาที หรือกรอก 45 ในช่องเฟรมที่สว่างเต็มที่`];
    } else if (cueDuration !== 5) {
      coachTarget = 'ledCueFade';
      coachInstructions = [`ตั้งระยะไล่ไฟเป็น ${(5 / project.fps).toFixed(2)} วินาที หรือกรอก 5 ในช่องระยะไล่ไฟ (เฟรม)`];
    } else {
      coachTarget = 'ledCueSave';
      coachInstructions = ['อ่านบรรทัดสรุปว่าเริ่มเฟรม 40 และสว่างเต็มที่เฟรม 45 แล้วกด “บันทึกเวลาเปิดไฟ”'];
    }
  }
  const practiceEmpty = step?.target === 'empty' ? project.objects.find(o => o.kind === 'empty') : undefined;
  const practiceEmptyDrone = practiceEmpty && active?.kind !== 'drone' ? project.objects.find(o => o.kind === 'drone') : undefined;
  if (practiceEmpty && !lessonReady) {
    if (active?.kind === 'drone') {
      coachTarget = 'parent';
      coachInstructions = [`ในช่องวัตถุแม่ของ ${active.name} เลือก “${practiceEmpty.name}” เพื่อให้จุดนี้ขยับตามจุดยึด`];
    } else {
      coachTarget = 'objects';
      coachInstructions = ['เลือกจุดโดรนหนึ่งจุดจากรายการ หรือใช้ปุ่มเลือกจุดฝึกด้านล่าง'];
    }
  }
  const wingBones = inWingLesson && (step?.target === 'bone' || step?.target === 'parent')
    ? project.objects.filter(o => o.kind === 'bone') : [];
  let wingPick: ShowObject | undefined;
  if (inWingLesson && !lessonReady && step?.target === 'bone') {
    if (wingBones.length < 2) {
      coachInstructions = [wingBones.length ? 'กด Bone อีกครั้งเพื่อเพิ่มกระดูกที่ปลายปีก' : 'กด Bone เพื่อเพิ่มจุดหมุนที่โคนปีก'];
    } else {
      const [root, child] = wingBones;
      if (active?.id !== child.id) {
        coachTarget = 'objects';
        wingPick = child;
        coachInstructions = [`เลือก ${child.name} เพื่อผูกกับกระดูกโคนปีก`];
      } else {
        coachTarget = 'parent';
        coachInstructions = [`ที่วัตถุแม่ เลือก “${root.name}” ให้ปลายปีกขยับตามโคนปีก`];
      }
    }
  }
  if (inWingLesson && !lessonReady && step?.target === 'parent') {
    if (!wingBones.length) {
      coachTarget = 'bone';
      coachInstructions = ['กด Bone เพื่อสร้างกระดูกสำหรับผูกจุดปีก'];
    } else if (active?.kind !== 'drone') {
      coachTarget = 'objects';
      wingPick = project.objects.find(o => o.kind === 'drone' && o.name === 'Drone_03') ?? project.objects.find(o => o.kind === 'drone');
      coachInstructions = ['เลือกจุดปีกหนึ่งจุดจากรายการวัตถุ หรือใช้ปุ่มเลือกจุดฝึกด้านล่าง'];
    } else {
      coachInstructions = [`ในช่องวัตถุแม่ของ ${active.name} เลือก “${wingBones[0].name}” จุดนี้จะขยับตามกระดูก`];
    }
  }
  if (practicingWingPose && !lessonReady) {
    if (wingPosePinned) {
      coachTarget = playing ? 'viewport' : safeFrame !== 1 ? 'firstFrame' : 'timelinePlay';
      coachInstructions = [playing ? 'ดูจุดปีกค่อย ๆ เอียงตามกระดูกจนถึงเฟรม 21'
        : safeFrame !== 1 ? 'กด “เฟรมแรก” เพื่อกลับไปดูท่าเริ่ม' : 'กด “เล่น” แล้วดูจุดปีกเอียงตามกระดูก'];
    } else if (!poseBone) {
      coachTarget = 'objects';
      wingPick = poseBones[0];
      coachInstructions = [wingPick ? `เลือก ${wingPick.name} กระดูกที่มีจุดปีกผูกอยู่` : 'ย้อนกลับไปผูกจุดปีกกับกระดูกก่อนตั้งท่า'];
    } else if (!poseBone.keys.rotation.some(key => key.frame === 1)) {
      coachTarget = safeFrame === 1 ? 'poseKey' : 'firstFrame';
      coachInstructions = [safeFrame === 1 ? 'กด “ปักคีย์ท่าทาง” เพื่อเก็บท่าเริ่มที่เฟรม 1' : 'กด “เฟรมแรก” เพื่อไปตั้งท่าเริ่ม'];
    } else if (safeFrame !== 21) {
      coachTarget = 'playhead';
      coachInstructions = ['กรอก 21 ในช่องเฟรม แล้วกด Enter หรือแตะนอกช่อง'];
    } else if (!hasWingPoseKeys(poseBone)) {
      coachTarget = 'rotationValues';
      const angle = sampleTransform(poseBone, 1).rotation[1] * 180 / Math.PI;
      coachInstructions = [`กรอก ${Math.abs(angle - 35) < .1 ? 0 : 35} ในช่องหมุน Y แล้วกด Enter หรือแตะนอกช่อง เพื่อให้ปีกเอียง`];
    } else {
      coachTarget = 'poseKey';
      coachInstructions = ['กด “ปักคีย์ท่าทาง” ที่เฟรม 21 เพื่อเก็บท่าปีกเอียง'];
    }
  }
  if (practicingWingPose && lessonReady) coachTarget = 'viewport';

  const put = useCallback((next: ShowProject, record = true) => {
    if (next === projectRef.current) return;
    if (record) {
      history.current.past = [...history.current.past.slice(-39), projectRef.current];
      history.current.future = [];
      setWelcomeOpen(false);
      setProgress(resetShowReview);
    }
    if (!sameFlightData(projectRef.current, next)) setFlightProject(next);
    projectRef.current = next;
    setProject(next);
    setMotionPreview(null);
    setLedPreview(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    try { setInsights(readInsights(localStorage.getItem(insightStorage))); } catch {}
    readShow().then(async stored => {
      if (cancelled) return;
      let saved: SavedShow | undefined;
      if (stored === undefined) setWelcomeOpen(true);
      if (stored !== undefined) {
        const checked = verifyStoredShow(stored);
        saved = checked.usable;
        if (checked.damaged) {
          const recovery = await readShow('recovery').catch(() => undefined);
          if (cancelled) return;
          if (recovery !== undefined) saved = verifyStoredShow(recovery).usable ?? saved;
          setOriginalSave({ data: stored });
          setSaveSlot('recovery');
        }
      }
      const lesson = saved?.progress;
      const restored = saved?.project ?? demoProject();
      const initial = saved && !lesson ? updateLegacyDemo(restored) : restored;
      setFrame(initial.start);
      if (typeof saved?.scriptDraft === 'string') {
        setDraft(saved.scriptDraft);
        if (!lesson) setPane('script');
      }
      if (lesson && isLesson(lesson.lesson) && Number.isInteger(lesson.step) &&
          lesson.step >= 0 && lesson.step <= lessons[lesson.lesson].steps.length) {
        setProgress(lesson);
        if (validWorkspace(lesson.paused)) {
          setCoachOpen(false);
          setPane('lesson');
        }
        setView(trainingView(lesson.lesson));
      }
      const workspace = validWorkspace(saved?.workspace) ? saved.workspace : lesson?.paused;
      if (validWorkspace(workspace)) restoreWorkspace(workspace, initial);
      if (saved?.workDraft) setWorkDraft(saved.workDraft);
      if (saved?.practiceDraft) setPracticeDraft(saved.practiceDraft);
      if (saved?.lessonDrafts) setLessonDrafts(saved.lessonDrafts);
      if (saved?.recentLesson) setRecentLesson(saved.recentLesson);
      if (Array.isArray(saved?.completed)) setCompletedLessons([...new Set(saved.completed.filter(isLesson))]);
      put(initial, false);
      setSaveState('บันทึกในเครื่อง');
    }).catch(() => {
      if (cancelled) return;
      put(demoProject(), false);
      setSaveSlot('recovery');
      setSaveState('อ่านงานเดิมไม่ได้');
    }).finally(() => { if (!cancelled) setMounted(true); });
    return () => { cancelled = true; inspection.current?.terminate(); };
  }, [put]);

  useEffect(() => {
    if (!mounted) return;
    // Issue each write in commit order. Debouncing can lose the last edit on a quick reload.
    let current = true;
    writeShow({ project, progress, completed: completedLessons, workDraft, practiceDraft, lessonDrafts, recentLesson,
      workspace: getWorkspace(), scriptDraft: getScriptDraft() }, saveSlot, draftWriter)
      .then(() => { if (current) setSaveState(saveSlot === 'recovery' ? 'บันทึกฉากกู้คืนในเครื่อง' : 'บันทึกในเครื่อง'); })
      .catch(() => { if (current) setSaveState('บันทึกไม่ได้ · ดาวน์โหลดสำรอง'); });
    return () => { current = false; };
  }, [mounted, project, progress, completedLessons, workDraft, practiceDraft, lessonDrafts, recentLesson, saveSlot, draftWriter]);

  useEffect(() => {
    if (!mounted || savedFrame === null) return;
    // Tool inputs, scrubbing and camera presets update only the small workspace record.
    void writeWorkspace(getWorkspace(), saveSlot, draftWriter)
      .catch(() => setSaveState('บันทึกไม่ได้ · ดาวน์โหลดสำรอง'));
  }, [mounted, savedFrame, view, selection, cameraPose, grid, gridPlane, snap, workspaceTools, saveSlot, draftWriter]);

  useEffect(() => {
    if (!mounted) return;
    let current = true;
    writeScriptDraft(draft ?? undefined, saveSlot, draftWriter)
      .then(() => { if (current) setDraftSaveFailed(false); })
      .catch(() => { if (current) setDraftSaveFailed(true); });
    return () => { current = false; };
  }, [draft, mounted, saveSlot, draftWriter]);

  useEffect(() => {
    if (info && !dialog.current?.open) {
      dialog.current?.showModal();
      if (info === 'keys' && shortcutGuide.keyboard) dialog.current?.querySelector<HTMLInputElement>('[data-shortcut-search]')?.focus();
    }
    if (!info && dialog.current?.open) dialog.current.close();
    if (info === 'rename') {
      dronePrefixInput.current?.focus();
      dronePrefixInput.current?.select();
    }
  }, [info, shortcutGuide.keyboard]);

  const onPlaybackCycle = useEffectEvent(() => {
    if (coachOpen && ((capstoneReview && showPlayback) || ledPlaybackLesson)) markLessonAction('play');
  });
  const lessonPlaybackEnd = capstoneReview && showPlayback ? project.end : ledPlaybackEnd;
  useEffect(() => {
    if (!playing || project.start === project.end) return;
    let request = 0;
    let started: number | null = null;
    let last = safeFrame;
    const initial = safeFrame >= project.end ? project.start : safeFrame;
    const span = project.end - project.start + 1;
    let reachedEnd = false;
    const play = (time: number) => {
      started ??= time;
      const elapsedFrames = Math.floor((time - started) * project.fps / 1000);
      if (!reachedEnd && initial === project.start && lessonPlaybackEnd !== undefined && initial + elapsedFrames >= lessonPlaybackEnd) {
        reachedEnd = true;
        onPlaybackCycle();
      }
      const next = project.start + ((initial - project.start + elapsedFrames) % span);
      if (last !== next) { setFrame(next); last = next; }
      request = requestAnimationFrame(play);
    };
    request = requestAnimationFrame(play);
    return () => cancelAnimationFrame(request);
    // Playback owns the frame until paused; the current frame is captured when Play starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, showPlayback, project.start, project.end, project.fps, lessonPlaybackEnd]);

  function goTo(next: number) {
    setPlaying(false);
    setLedPreview(null);
    setMotionPreview(null);
    setFrame(Math.max(project.start, Math.min(project.end, next)));
  }

  function replace(next: ShowProject, record = true) {
    if (record) {
      archiveLesson();
      restoreTools(defaultWorkspaceTools);
    }
    setShowPlayback(false);
    setBeforeScriptExample(null);
    setDraft(null); setScriptError(null);
    put(next, record);
    setSelection(new Set());
    setFrame(next.start);
    setPlaying(false);
    setCommand(null);
    setProgress(null);
    setTracing(false);
    setPlacingOnGrid(false);
  }

  function changeActive(change: (object: ShowObject) => ShowObject) {
    if (!active) return;
    put({ ...project, objects: project.objects.map(o => o.id === active.id ? change(o) : o) });
  }

  function select(id: string, additive = false) {
    if (playing) setPlaying(false);
    setMotionPreview(null);
    setSelection(previous => {
      const next = new Set(additive ? previous : []);
      if (additive && next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function append(kind: ShowObject['kind'], points: Vec[]) {
    if (!points.length) return;
    if (project.objects.length + points.length > objectLimit) {
      setNotice('เพิ่มได้สูงสุด ' + objectLimit + ' วัตถุต่อฉาก');
      return;
    }
    let number = project.objects.filter(o => o.kind === kind).length;
    const names = new Set(project.objects.map(o => o.name));
    const prefix = kind === 'drone' ? 'Drone' : objectLabels[kind];
    const objects = points.map(point => {
      do { number++; } while (names.has(prefix + '_' + String(number).padStart(2, '0')));
      const object = newObject(kind, prefix + '_' + String(number).padStart(2, '0'), point);
      if (progress?.lesson === 'heart' && kind === 'drone') object.color = colorA;
      return object;
    });
    put({ ...project, objects: [...project.objects, ...objects] });
    setSelection(new Set(objects.map(o => o.id)));
    if (points.length > 1) {
      setFitTarget(target => target === 'reference' ? 'scene' : target);
      setFit(n => n + 1);
    }
  }

  function duplicate(move = false) {
    const chosen = project.objects.filter(o => selection.has(o.id));
    if (!chosen.length) return;
    if (chosen.length + project.objects.length > objectLimit) {
      setNotice('จำนวนวัตถุเกินขีดจำกัด ' + objectLimit);
      return;
    }
    const map = new Map(chosen.map(o => [o.id, crypto.randomUUID()]));
    const prefix = progress?.lesson === 'heart' ? 'Drone_' : '';
    const names = new Set(project.objects.map(o => o.name));
    let number = project.objects.filter(o => o.kind === 'drone').length;
    const copies = chosen.map(object => {
      let name: string;
      if (prefix && object.kind === 'drone') {
        do { number++; name = prefix + String(number).padStart(2, '0'); } while (names.has(name));
      } else {
        const base = object.name.replace(/ · สำเนา(?: \d+)?$/, '');
        let copyNumber = 1;
        do {
          const suffix = copyNumber === 1 ? ' · สำเนา' : ' · สำเนา ' + copyNumber;
          name = base.slice(0, 80 - suffix.length) + suffix;
          copyNumber++;
        } while (names.has(name));
      }
      names.add(name);
      return { ...object, id: map.get(object.id)!, name, parent: map.get(object.parent ?? '') ?? object.parent };
    });
    const next = { ...project, objects: [...project.objects, ...copies] };
    const targets = new Set(copies.map(o => o.id));
    const activeCopy = copies.find(object => object.id === map.get(active?.id ?? '')) ?? copies[copies.length - 1];
    targets.delete(activeCopy.id);
    targets.add(activeCopy.id);
    put(next);
    setSelection(targets);
    if (move) startMotion('translate', activeCopy, next, targets, next);
  }

  function remove() {
    if (!selection.size) return;
    markLessonAction('deleteObjects');
    put({ ...project, objects: project.objects.filter(o => !selection.has(o.id)).map(o => o.parent && selection.has(o.parent)
      ? reparent(project, o, null, safeFrame) : o) });
    setSelection(new Set());
  }

  function restore(from: 'past' | 'future') {
    const last = history.current[from].pop();
    if (!last) return;
    const other = from === 'past' ? 'future' : 'past';
    history.current[other].push(projectRef.current);
    put(last, false);
    setProgress(resetShowReview);
    markLessonAction(from === 'past' ? 'undo' : 'redo');
    setSelection(previous => new Set([...previous].filter(value => last.objects.some(o => o.id === value))));
    setCommand(null);
  }

  function linkParent(parent: string) {
    if (!active || !canLink(project.objects, active, parent) || active.parent === (parent || null)) return;
    const attachUnanimated = active.kind === 'drone' && project.objects.some(object => object.id === parent && object.kind === 'empty');
    const updated = reparent(project, active, parent || null, safeFrame, { attachUnanimated });
    changeActive(() => updated);
  }

  function linkSelectedToEmpty(parent: string) {
    const empty = project.objects.find(object => object.id === parent && object.kind === 'empty');
    if (!empty) return;
    const worlds = evaluate(project.objects, safeFrame);
    const frames = new Map([[safeFrame, worlds]]);
    function worldsAt(at: number) {
      const cached = frames.get(at);
      if (cached) return cached;
      const result = evaluate(project.objects, at);
      frames.set(at, result);
      return result;
    }
    const inverse = worlds.get(parent)!.clone().invert();
    let radius = empty.emptyDisplay === 'cube' ? empty.length : .6;
    let linked = 0;
    const objects = project.objects.map(object => {
      if (object.kind !== 'drone' || !selection.has(object.id) || object.parent === parent) return object;
      linked++;
      const local = new Vector3().setFromMatrixPosition(worlds.get(object.id)!).applyMatrix4(inverse);
      radius = Math.max(radius, Math.abs(local.x) + .5, Math.abs(local.y) + .5, Math.abs(local.z) + .5);
      return reparent(project, object, parent, safeFrame, { worldsAt, attachUnanimated: true });
    });
    if (!linked) return;
    setPlaying(false);
    put({ ...project, objects: objects.map(object => object.id === parent
      ? { ...object, emptyDisplay: 'cube', length: Math.min(100, radius) } : object) });
    setNotice('ผูกโดรน ' + linked + ' ลำกับ ' + empty.name, 'success');
  }

  function configure(values: Partial<ShowProject>) {
    const next = { ...project, ...values };
    put(next);
    setFrame(Math.min(next.end, Math.max(next.start, safeFrame)));
    setPlaying(false);
  }

  function setTransform(key: keyof typeof labels, i: number, value: number) {
    if (!active || command || gizmoPreview || motionPreview) return;
    const vector = [...sampleTransform(active, safeFrame)[key]] as Vec;
    vector[i] = key === 'rotation' ? value * Math.PI / 180 : value;
    changeActive(o => editTransform(o, safeFrame, { [key]: vector }, false, interpolation));
  }

  function selectView(next: View, target: CameraFit = 'scene') {
    setView(next);
    setAutoGridAxis(viewGridAxes[next]);
    if (next !== 'perspective') {
      setGrid(true);
      setGridPlane(plane => plane === viewGridAxes[next] ? plane : 'auto');
    }
    setProjectionOverride(undefined);
    setRestoredCamera(undefined);
    setCameraPose(undefined);
    setFitTarget(target);
    setFit(n => n + 1);
    if (next !== referenceViews[pictureAxis]) setTracing(false);
  }

  function toggleProjection() {
    const next = projectionMode === 'perspective' ? 'orthographic' : 'perspective';
    const pose = cameraNavigation.current?.projectAs(next);
    if (!pose) return;
    setProjectionOverride(next);
    setRestoredCamera(pose);
    setCameraPose(pose);
  }

  const markLessonAction = useCallback((action: LessonAction) => {
    setProgress(previous => {
      if (!previous || previous.actions?.includes(action)) return previous;
      if (previous.lesson === 'show' && (action === 'play' || action === 'save' || action === 'export')) {
        const target = action === 'play' ? 'showPlayback' : action;
        if (lessons.show.steps[previous.step]?.target !== target) return previous;
      }
      return { ...previous, actions: [...(previous.actions ?? []), action] };
    });
  }, []);
  useEffect(() => {
    if (coachOpen && practicingWingPose && wingPosePinned && playing && safeFrame >= 21 && !lessonReady) {
      markLessonAction('playWingPose');
    }
  }, [coachOpen, practicingWingPose, wingPosePinned, playing, safeFrame, lessonReady, markLessonAction]);

  const measureCameraPractice = useCallback((action: CameraPractice, value: number, feedback: CameraFeedback | null, committed: boolean) => {
    setCameraAttempt(previous => previous?.action === action && previous.value === value && previous.feedback === feedback
      ? previous : { action, value, feedback });
    if (committed && value >= 100) markLessonAction(action);
  }, [markLessonAction]);

  const onOrbit = useCallback((isOblique: boolean, rotated: boolean, nextGridAxis: Axis) => {
    setOblique(isOblique);
    setAutoGridAxis(nextGridAxis);
    if (isOblique) setTracing(false);
    if (rotated) markLessonAction('orbit');
  }, [markLessonAction]);

  function togglePlayback() {
    setMotionPreview(null);
    setLedPreview(null);
    if (!playing && project.start < project.end && progress?.lesson !== 'show' && !ledPlaybackLesson) markLessonAction('play');
    if (ledPlaybackLesson) setColorMode(true);
    setPlaying(!playing);
  }

  function closeShowPlayback() {
    setShowPlayback(false);
    setPlaying(false);
    showPlaybackButton.current?.focus({ preventScroll: true });
  }

  function openShowPlayback() {
    setShowPlayback(true);
    setTracing(false);
    setPlacingOnGrid(false);
    setCommand(null);
    setMotionPreview(null);
    setLedPreview(null);
    requestAnimationFrame(() => viewportStage.current?.scrollIntoView({ block: 'nearest' }));
    if (project.start < project.end) {
      if ((capstoneReview || ledPlaybackLesson) && coachOpen && !progress?.actions?.includes('play')) setFrame(project.start);
      else markLessonAction('play');
      setPlaying(true);
    }
  }

  function saveProject() {
    download('drone-show.json', JSON.stringify(project), 'application/json');
    markLessonAction('save');
  }

  function frameObjects(selected = false) {
    setFitTarget(selected ? 'selected' : 'scene');
    setFit(n => n + 1);
  }

  function clearPendingMove() {
    cancelAnimationFrame(moveFrame.current);
    moveFrame.current = 0;
    pendingMove.current = null;
  }

  function queueMove(previous: PointerPosition, next: PointerPosition, fine: boolean) {
    const command = commandRef.current;
    if (command?.mode !== 'translate' || command.input) return;
    const offset = pointerMovement.current?.(previous, next, command.pivot, command.axis, command.gridAxis);
    if (!offset?.some(Boolean)) return;
    const pending = pendingMove.current ?? { movement: [0, 0, 0], fineMovement: [0, 0, 0] };
    const field = fine ? 'fineMovement' : 'movement';
    pending[field] = pending[field].map((value, i) => value + offset[i] * (fine ? .1 : 1)) as Vec;
    pendingMove.current = pending;
    if (moveFrame.current) return;
    moveFrame.current = requestAnimationFrame(() => {
      const delta = pendingMove.current;
      clearPendingMove();
      if (delta) setCommand(current => current?.mode === 'translate' ? withMovement(current, delta) : current);
    });
  }

  const onLockedMove = useEffectEvent((event: MouseEvent, canvas: HTMLCanvasElement) => {
    if (document.pointerLockElement !== canvas || (!event.movementX && !event.movementY)) return;
    const bounds = canvas.getBoundingClientRect();
    const center = { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
    queueMove(center, { x: center.x + event.movementX, y: center.y + event.movementY }, shiftHeld.current || event.shiftKey);
  });

  const captureMovePointer = useCallback((explicit = false) => {
    const canvas = moveCanvas.current;
    if (!canvas?.requestPointerLock) {
      if (explicit) setNotice('เบราว์เซอร์นี้จับเมาส์ไม่ได้ ใช้ Shift เพื่อขยับละเอียดได้');
      return;
    }
    if (document.pointerLockElement || capturePending.current) return;
    capturePending.current = true;
    const reportDenied = () => {
      if (explicit) setNotice('จับเมาส์ไม่ได้ ลองคลิกปุ่มอีกครั้ง ใช้ Shift เพื่อขยับละเอียดได้');
    };
    try {
      Promise.resolve(canvas.requestPointerLock()).then(() => {
        if (moveCanvas.current !== canvas && document.pointerLockElement === canvas) document.exitPointerLock();
      }, reportDenied).finally(() => { capturePending.current = false; });
    } catch {
      capturePending.current = false;
      reportDenied();
    }
  }, []);

  function startMotion(mode: Exclude<Tool, 'select'>, object = active, scene = project, targets = selection, duplicatedScene?: ShowProject) {
    clearPendingMove();
    setLedPreview(null);
    setTool(mode);
    setTracing(false);
    setPlacingOnGrid(false);
    setPlaying(false);
    setMotionPreview(null);
    if (!object) {
      setNotice('เลือกจุดโดรนหรือวัตถุในฉากก่อนเริ่มย้าย');
      return;
    }
    const position = evaluate(scene.objects, safeFrame).get(object.id)!;
    const pivot = new Vector3().setFromMatrixPosition(position).toArray();
    setCommand({ mode, axis: null, gridAxis, delta: 0, movement: [0, 0, 0], fineMovement: [0, 0, 0], pivot, input: '', targets, duplicatedScene });
  }

  function chooseTransformAxis(axis: Axis) {
    const pending = pendingMove.current;
    clearPendingMove();
    setCommand(current => {
      if (!current) return current;
      const latest = pending ? withMovement(current, pending) : current;
      return { ...latest, axis: current.axis === axis ? null : axis };
    });
  }

  function confirmMotion() {
    const command = commandRef.current;
    if (!command) return;
    const latest = pendingMove.current ? withMovement(command, pendingMove.current) : command;
    clearPendingMove();
    const delta = shortcutDelta(latest, snap);
    if (!delta.equals(new Matrix4())) {
      const current = projectRef.current;
      put(applyWorldDelta(current, command.targets, safeFrame, delta, command.mode), command.duplicatedScene !== current);
    }
    setAxis(command.axis);
    setCommand(null);
  }

  function addKey(all = false) {
    if (!selection.size) return;
    put({ ...project, objects: project.objects.map(object => {
      if (!selection.has(object.id)) return object;
      const values = sampleTransform(object, safeFrame);
      if (all) return editTransform(object, safeFrame, values, true, interpolation);
      if (effectiveChannel === 'color') return object.kind === 'drone' ? editColor(object, safeFrame, sampleColor(object, safeFrame, project.start), true) : object;
      if (effectiveChannel === 'scale' && object.kind === 'bone') return object;
      return editTransform(object, safeFrame, { [effectiveChannel]: values[effectiveChannel] }, true, interpolation);
    }) });
  }

  function pinPose() {
    if (!selection.size || command || gizmoPreview || motionPreview) return;
    setPlaying(false);
    addKey(true);
    if (coachOpen && practicingWingPose && poseBone && safeFrame === 21 && hasWingPoseKeys(poseBone)) {
      markLessonAction('pinWingPose');
    }
    setNotice('ปักคีย์ท่าทางที่เฟรม ' + safeFrame, 'success');
  }

  function pinTimelineKey() {
    if (!selection.size || commandRef.current || gizmoPreview || motionPreview) return;
    setPlaying(false);
    addKey();
  }

  function copyKey() {
    if (heartGroupSelected && effectiveChannel === 'color') {
      const keys = new Map<string, TrackValue>();
      for (const drone of heartGroup) {
        const key = drone.keys.color.find(key => key.frame === safeFrame);
        if (key) keys.set(drone.id, { ...key, channel: 'color' });
      }
      if (!keys.size) {
        setNotice('เลือกเฟรมที่มีคีย์ก่อนคัดลอก');
        return;
      }
      setClipboard(keys);
      setNotice('คัดลอกคีย์สีของโดรน ' + keys.size + ' ลำแล้ว', 'success');
      return;
    }
    const { source, ambiguous } = keyUnderPlayhead;
    if (!source) {
      setNotice(ambiguous ? 'เฟรมนี้มีหลายเจ้าของ เลือกวัตถุหนึ่งชิ้นก่อนคัดลอก' : 'เลือกเฟรมที่มีคีย์ก่อนคัดลอก');
      return;
    }
    setClipboard({ ...source.key, channel: effectiveChannel });
    setNotice('คัดลอกคีย์ของ ' + source.object.name + ' แล้ว', 'success');
  }

  function pasteKey() {
    if (!active || !clipboard) return;
    if (clipboard instanceof Map) {
      if (!heartGroupSelected) {
        setNotice('เลือกหัวใจทั้ง 10 ลำก่อนวางคีย์ชุดนี้');
        return;
      }
      put({ ...project, objects: project.objects.map(object => {
        const key = clipboard.get(object.id);
        return key ? putKey(object, safeFrame, key) : object;
      }) });
      setChannel('color');
      return;
    }
    if ((clipboard.channel === 'color' && active.kind !== 'drone') || (clipboard.channel === 'scale' && active.kind === 'bone')) return;
    changeActive(object => putKey(object, safeFrame, clipboard));
    setChannel(clipboard.channel);
  }

  function moveKeys(marks: readonly TimelineKey[], timing: TimelineTiming, anchor: TimelineKey, copy = false) {
    if (timing === 0) return false;
    const result = editTimelineKeys(project, selection, marks, timing, copy);
    if ('blockedFrame' in result) return result;
    if (result.project === project) return false;
    put(result.project);
    setChannel(anchor.channel);
    goTo(typeof timing === 'number' ? retimedFrame(anchor.frame, timing) : timing.pivot);
    return true;
  }

  function deleteFrameKeys(marks: readonly TimelineKey[]) {
    const result = editTimelineKeys(project, selection, marks);
    if (!('project' in result) || result.project === project) return;
    setPlaying(false);
    const objects = result.project.objects.map((object, index) => {
      const previous = project.objects[index];
      if (object.kind !== 'drone' || object.keys.color.length || !previous.keys.color.length) return object;
      return { ...object, color: sampleColor(previous, safeFrame, project.start) };
    });
    put({ ...result.project, objects });
    markLessonAction('deleteKey');
  }

  function deleteAllKeys(mode: 'all' | 'color' | 'dark' = 'all') {
    let count = 0;
    const objects = project.objects.map(object => {
      if (!selection.has(object.id)) return object;
      if (mode !== 'all') {
        if (object.kind !== 'drone' || (!object.keys.color.length && (mode === 'color' || object.color === ledOff))) return object;
        count++;
        const color = mode === 'dark' ? ledOff : sampleColor(object, safeFrame, project.start);
        return { ...object, color, keys: { ...object.keys, color: [] } };
      }
      if (!Object.values(object.keys).some(keys => keys.length)) return object;
      count++;
      const color = sampleColor(object, safeFrame, project.start);
      return {
        ...object, color, transform: sampleTransform(object, safeFrame),
        keys: { position: [], rotation: [], scale: [], color: [] },
      };
    });
    if (!count) return;
    setPlaying(false);
    if (mode === 'dark') setColorMode(true);
    put({ ...project, objects });
    const message = mode === 'all' ? 'ล้างคีย์ทั้งหมดของวัตถุ ' + count + ' ชิ้น'
      : mode === 'dark' ? 'ล้างคีย์สีและดับไฟ ' + count + ' ลำ' : 'ล้างคีย์สีและคงสีที่เฟรม ' + safeFrame + ' ของ ' + count + ' ลำ';
    setNotice(message, 'success');
  }

  function keyInterpolation(mode: Interpolation) {
    if (heartGroupSelected && effectiveChannel === 'color') {
      put({ ...project, objects: project.objects.map(object => {
        const key = selection.has(object.id) ? object.keys.color.find(key => key.frame === safeFrame) : undefined;
        return key ? putKey(object, safeFrame, { ...key, channel: 'color', interpolation: mode }) : object;
      }) });
      return;
    }
    const { source, ambiguous } = keyUnderPlayhead;
    if (ambiguous) {
      setNotice('เฟรมนี้มีหลายเจ้าของ เลือกวัตถุหนึ่งชิ้นก่อนเปลี่ยนคีย์');
      return;
    }
    if (effectiveChannel !== 'color') setInterpolation(mode);
    if (source) {
      put({ ...project, objects: project.objects.map(object => object === source.object
        ? putKey(object, safeFrame, { ...source.key, channel: effectiveChannel, interpolation: mode }) : object) });
    }
  }

  function applyColor(color: string, force = false) {
    if (!project.objects.some(o => selection.has(o.id) && o.kind === 'drone')) return;
    put({ ...project, objects: project.objects.map(o => selection.has(o.id) && o.kind === 'drone' ? editColor(o, safeFrame, color, force) : o) });
  }

  const ledStep = led.effect === 'gradient' || led.effect === 'reveal' ? led.step : Math.max(1, led.step || 5);
  const ledSettings = { ...led, step: ledStep };
  const ledStart = currentLedPreview?.start ?? safeFrame;
  const minimumLedEnd = ledEndRequired(ledStart, selectedDrones, ledSettings);
  const ledFits = ledEffectEnd >= minimumLedEnd && ledEffectEnd <= project.end;
  const replacedLedKeys = useMemo(() => {
    if (!ledFits) return 0;
    let count = 0;
    for (const drone of selectedLedDrones) {
      for (const key of drone.keys.color) {
        if (key.frame > ledEffectEnd) break;
        if (key.frame >= ledStart) count++;
      }
    }
    return count;
  }, [selectedLedDrones, ledStart, ledEffectEnd, ledFits]);

  function extendLedRange() {
    if (minimumLedEnd > frameLimit) return;
    if (minimumLedEnd > project.end) configure({ end: minimumLedEnd });
    setLedEffectEnd(minimumLedEnd);
  }

  function createLedPreview() {
    if (!ledFits) {
      setNotice('ตั้งเฟรมสุดท้ายของเอฟเฟกต์ให้อยู่ระหว่างเฟรมปัจจุบันกับเฟรมจบ');
      return null;
    }
    const colors = led.effect === 'cycle' && project.palette.length ? project.palette : [colorA, colorB];
    const preview = createLedEffect(project, selection, ledStart, ledEffectEnd, { ...ledSettings, colors });
    return { ...preview, base: project, selected: selection, settings: led, colorA, colorB, start: ledStart, end: ledEffectEnd, frame: ledStart };
  }

  function closeLedPreview() {
    setLedPreview(null);
    ledPreviewButton.current?.focus({ preventScroll: true });
  }

  function seekLedPreview(frame: number) {
    setLedPreview(current => current && {
      ...current, frame, playingFrom: undefined,
      seenEarly: current.seenEarly || (teachingLedEffect === 'reveal' && seesHeartReveal(current.result, frame)),
      seenLate: current.seenLate || (teachingLedEffect === 'reveal' && frame >= (current.cues.at(-1)?.end ?? Infinity)),
    });
  }

  function toggleLedPreview() {
    setLedPreview(current => {
      if (!current || current.start === current.end) return current;
      if (current.playingFrom !== undefined) return { ...current, playingFrom: undefined };
      const frame = current.frame === current.end ? current.start : current.frame;
      return { ...current, frame, playingFrom: frame };
    });
  }

  function fade() {
    if (fadeEnd <= safeFrame || fadeEnd > project.end) {
      setNotice('เฟรมปลายทางต้องอยู่หลังเฟรมปัจจุบันและอยู่ในช่วงเล่น');
      return;
    }
    setPlaying(false);
    setColorMode(true);
    setChannel('color');
    put(fadeBetweenColors(project, selection, safeFrame, fadeEnd, colorA, colorB));
  }

  const motionPreviewStart = motionPreview?.start;
  const motionStart = motionPreviewStart ?? safeFrame;
  const motionEnd = Math.min(project.end, motionStart + effect.frames);
  const motionCheckStart = Math.max(project.start, motionStart - 1);
  const motionCheckEnd = Math.min(project.end, motionEnd + 1);
  const motionAvailable = selection.size > 0 && motionStart < project.end;
  const motionProject = useMemo(() => motionPreviewStart === undefined ? null : applyMotion(project, selection, motionPreviewStart, effect),
    [effect, motionPreviewStart, project, selection]);
  useEffect(() => { setPreviewWarning(null); }, [motionProject]);
  const motionWarning = motionProject && previewWarning?.project === motionProject ? previewWarning.finding : null;
  const visibleMotionWarning = motionPreview?.frame === motionWarning?.frame ? motionWarning : null;
  const motionPreviewFrame = motionPreview
    ? visibleMotionWarning?.frame ?? Math.max(motionStart, Math.min(motionPreview.frame, motionEnd))
    : null;
  const motionWarningPoints = useMemo(() => {
    if (!motionProject || !motionWarning) return [];
    if (motionWarning.closestPoints) return motionWarning.closestPoints;
    const positions = evaluate(motionProject.objects, motionWarning.frame);
    return [motionWarning.id, motionWarning.other].flatMap(id => {
      const point = id ? positions.get(id) : undefined;
      return point ? [new Vector3().setFromMatrixPosition(point).toArray()] : [];
    });
  }, [motionProject, motionWarning]);

  const isMotionPreview = Boolean(motionPreview);
  const previewPlayingFrom = motionPreview ? motionPreview.playingFrom : currentLedPreview?.playingFrom;
  const previewEnd = motionPreview ? motionEnd : currentLedPreview?.end;
  const previewResult = motionPreview ? motionProject : currentLedPreview?.result;
  useEffect(() => {
    if (previewPlayingFrom === undefined || previewEnd === undefined || !previewResult) return;
    let request = 0;
    let started: number | undefined;
    let last: number | undefined;
    const play = (now: number) => {
      started ??= now;
      const frame = Math.min(previewEnd, previewPlayingFrom + Math.floor((now - started) * project.fps / 1000));
      if (frame !== last) {
        last = frame;
        const playingFrom = frame < previewEnd ? previewPlayingFrom : undefined;
        if (isMotionPreview) {
          setMotionPreview(current => current?.playingFrom === previewPlayingFrom
            ? { ...current, frame, playingFrom, viewed: current.viewed || frame > current.start } : current);
        } else {
          setLedPreview(current => current?.result === previewResult && current.playingFrom === previewPlayingFrom
            ? { ...current, frame, playingFrom,
              seenEarly: current.seenEarly || (teachingLedEffect === 'reveal' && seesHeartReveal(current.result, frame)),
              seenLate: current.seenLate || (teachingLedEffect === 'reveal' && frame >= (current.cues.at(-1)?.end ?? Infinity)),
            } : current);
        }
      }
      if (frame < previewEnd) request = requestAnimationFrame(play);
    };
    request = requestAnimationFrame(play);
    return () => cancelAnimationFrame(request);
  }, [previewPlayingFrom, previewEnd, previewResult, isMotionPreview, project.fps, teachingLedEffect]);

  function toggleMotionPreview() {
    setPreviewWarning(null);
    setMotionPreview(current => {
      if (!current || current.start === motionEnd) return current;
      if (current.playingFrom !== undefined) return { ...current, playingFrom: undefined };
      const frame = current.frame >= motionEnd ? current.start : Math.max(current.start, current.frame);
      return { ...current, frame, playingFrom: frame };
    });
  }

  function focusPreview(target: HTMLDivElement | HTMLButtonElement | null) {
    target?.scrollIntoView({ block: 'center' });
    target?.focus({ preventScroll: true });
  }

  function locateMotionWarning(finding: Finding) {
    if (!motionProject) return;
    setPreviewWarning({ project: motionProject, finding });
    setMotionPreview(current => current && { ...current, frame: finding.frame, playingFrom: undefined, inScene: true });
    frameObjects(true);
    focusPreview(effectPreviewReturn.current);
  }

  const runCheck = useCallback((manual = false) => {
    inspection.current?.terminate();
    const worker = new Worker(new URL('./safety.worker.ts', import.meta.url), { type: 'module' });
    inspection.current = worker;
    setChecking(true);
    function finish() {
      worker.terminate();
      if (inspection.current === worker) { inspection.current = null; setChecking(false); }
    }
    worker.onmessage = event => {
      if (inspection.current === worker) {
        setReport({ project: flightProject, result: event.data });
        if (manual) setReviewedFlight(flightProject);
      }
      finish();
    };
    worker.onerror = () => { setNotice('ตรวจฉากไม่สำเร็จ กดตรวจอีกครั้งใน Drone Safety'); finish(); };
    worker.postMessage(flightProject);
  }, [flightProject]);

  useEffect(() => {
    setChecking(false);
    if (!mounted || !flightProject.objects.some(o => o.kind === 'drone')) return;
    const timer = setTimeout(() => { if (!inspection.current) runCheck(); }, 300);
    return () => { clearTimeout(timer); inspection.current?.terminate(); inspection.current = null; };
  }, [mounted, flightProject, runCheck]);

  useEffect(() => {
    const update = (event: KeyboardEvent) => { shiftHeld.current = event.shiftKey; };
    const clear = () => { shiftHeld.current = false; };
    window.addEventListener('keydown', update);
    window.addEventListener('keyup', update);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('keydown', update);
      window.removeEventListener('keyup', update);
      window.removeEventListener('blur', clear);
    };
  }, []);

  const translating = command?.mode === 'translate';
  useEffect(() => {
    if (!translating) return;
    const canvas = studio.current?.querySelector('canvas');
    if (!canvas) return;
    moveCanvas.current = canvas;
    let wasCaptured = false;
    function change() {
      cursor.current = null;
      const locked = document.pointerLockElement === canvas;
      if (wasCaptured && !locked) setCommand(null);
      wasCaptured = locked;
      setCaptured(locked);
    }
    // Shift+D starts the move. Only a new Shift press in move mode captures the pointer.
    function onPress(event: KeyboardEvent) { if (event.key === 'Shift' && !event.repeat) captureMovePointer(); }
    const move = (event: MouseEvent) => onLockedMove(event, canvas);
    document.addEventListener('mousemove', move);
    document.addEventListener('pointerlockchange', change);
    window.addEventListener('keydown', onPress);
    return () => {
      clearPendingMove();
      document.removeEventListener('mousemove', move);
      document.removeEventListener('pointerlockchange', change);
      window.removeEventListener('keydown', onPress);
      moveCanvas.current = null;
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      setCaptured(false);
    };
  }, [translating, captureMovePointer]);

  async function openFile(event: ChangeEvent<HTMLInputElement>, type: 'project' | 'image') {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (type === 'project' && file.size > storageLimit) {
      setNotice('ไฟล์ใหญ่เกิน 64 MB ลองเปิดไฟล์ขนาดเล็กกว่านี้');
      return;
    }
    try {
      if (type === 'project') {
        const incoming = validateProject(JSON.parse(await file.text()));
        replace(incoming);
        setFitTarget(target => target === 'reference' ? 'scene' : target);
        setFit(n => n + 1);
        setNotice('เปิดโปรเจกต์แล้ว กดย้อนกลับได้', 'success');
      } else {
        await useReference(file, file.name);
      }
    } catch (error) {
      setNotice(type === 'project' ? 'เปิดไฟล์ไม่ได้ ใช้ไฟล์ JSON ที่บันทึกจากหน้านี้' : error instanceof Error ? error.message : 'อ่านภาพไม่ได้');
    }
  }

  async function useReference(file: Blob, name: string, example = false) {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 20_000_000) {
      throw new Error('ใช้ PNG, JPG หรือ WebP ไม่เกิน 20 MB');
    }
    setReadingImage(true);
    const source = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = source;
      await image.decode();
      const scale = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('เบราว์เซอร์ไม่รองรับการเตรียมภาพ');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL('image/webp', .86);
      if (url.length > 1_500_000) throw new Error('ภาพยังใหญ่เกินพื้นที่บันทึก ลองย่อภาพแล้วแนบใหม่');
      put({ ...projectRef.current, reference: { url, name: name.slice(0, 160), size: example ? 13.5 : 10,
        aspect: canvas.width / canvas.height, x: 0, z: 6, opacity: .55, visible: true } });
      setReferenceOpen(true);
      setCommand(null);
      setTool('select');
      selectView('front', 'reference');
    } finally {
      URL.revokeObjectURL(source);
      setReadingImage(false);
    }
  }

  async function attachExample() {
    setReadingImage(true);
    try {
      const response = await fetch('/docs/heart-10-preview.webp');
      if (!response.ok) throw new Error('โหลดภาพตัวอย่างไม่ได้');
      await useReference(await response.blob(), 'หัวใจ 10 จุด', true);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'โหลดภาพตัวอย่างไม่ได้');
    } finally { setReadingImage(false); }
  }

  function updatePicture(values: Partial<NonNullable<ShowProject['reference']>>) {
    if (picture) configure({ reference: { ...picture, ...values } });
  }

  function placeOnGrid(point: Vec | null) {
    if (!point) {
      setNotice(tracing ? 'เลือกจุดภายในขอบภาพอ้างอิง' : 'เลือกจุดบนกริดภายในกรอบบินสีฟ้า');
      return;
    }
    setNotice('');
    append('drone', [point]);
    if (step?.target === 'grid' && placingOnGrid && grid && fixedGridAxis === 'z' && oblique &&
        Math.abs(point[2] - 12) < .01 && project.objects.length < objectLimit) markLessonAction('placeFixedGrid');
  }

  function addSphere() {
    const point: Vec = [0, 0, 2];
    point[gridIndex] = gridOffset;
    append('drone', [point]);
  }

  function setGridOffset(offset: number) {
    configure({ [placementFields[gridAxis]]: offset });
    setTracing(false);
    setGrid(true);
  }

  function useSelectedPlane() {
    if (active?.kind !== 'drone') return;
    const coordinate = evaluate(project.objects, safeFrame).get(active.id)!.elements[12 + gridIndex];
    setGridOffset(Math.min(volume.max[gridIndex], Math.max(volume.min[gridIndex], coordinate)));
  }

  function placeSelectionOnGrid() {
    goTo(safeFrame);
    setGrid(true);
    setPlacingOnGrid(false);
    setTracing(false);
    const next = placeDronesOnGrid(project, selection, safeFrame, gridAxis);
    if (next !== project) put(next);
  }

  function captureWorkspace(): Workspace {
    return { view, frame: safeFrame, selection: [...selection], camera: cameraPose, grid: { plane: gridPlane, visible: grid, snap }, tools: workspaceTools };
  }

  function restoreTools(tools: WorkspaceTools) {
    setChannel(tools.channel);
    setInterpolation(tools.interpolation);
    setColorA(tools.colorA);
    setColorB(tools.colorB);
    setLedCueFrame(tools.ledCueFrame);
    setLedCueDuration(tools.ledCueDuration);
    setFadeEnd(tools.fadeEnd);
    setLedEffectEnd(tools.ledEffectEnd);
    setLed(tools.led);
    setEffect(tools.effect);
    setShape(tools.shape);
    setCount(tools.count);
    setFormationSize(tools.formationSize);
    setHeight(tools.height);
  }

  function restoreWorkspace(saved: Workspace, scene: ShowProject) {
    setView(saved.view);
    setAutoGridAxis(viewGridAxes[saved.view]);
    const pose = validCameraPose(saved.camera);
    setProjectionOverride(pose?.projection);
    setRestoredCamera(pose);
    setCameraPose(pose);
    setFrame(Math.max(scene.start, Math.min(scene.end, saved.frame)));
    const ids = new Set(scene.objects.map(object => object.id));
    setSelection(new Set(saved.selection.filter(id => ids.has(id))));
    const plane = saved.grid?.plane;
    setGridPlane(plane && plane !== 'auto' && axes.includes(plane) ? plane : 'auto');
    setGrid(saved.grid?.visible !== false);
    setSnap(saved.grid?.snap === true);
    restoreTools(readWorkspaceTools(saved.tools));
  }

  function captureDraft(): StudioDraft {
    return { ...captureWorkspace(), project, progress, scriptDraft: draft ?? undefined };
  }

  function openDraft(saved: StudioDraft, savedHistory: typeof history.current | null, showCoach: boolean) {
    history.current = savedHistory ?? { past: [], future: [] };
    const scene = saved.progress ? saved.project : updateLegacyDemo(saved.project);
    replace(scene, false);
    selectView(saved.view);
    restoreWorkspace(saved, scene);
    setProgress(saved.progress && { ...saved.progress, paused: undefined });
    setDraft(saved.scriptDraft ?? null);
    setPane('properties');
    setCoachOpen(showCoach);
  }

  function archiveLesson() {
    if (!progress) return;
    const id = progress.lesson;
    const saved = captureDraft();
    setLessonDrafts(current => ({ ...current, [id]: saved }));
    lessonHistories.current[id] = history.current;
    setRecentLesson(id);
  }

  function removeLessonDraft(id: LessonId) {
    setLessonDrafts(current => {
      if (!current[id]) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
    delete lessonHistories.current[id];
  }

  function saveWorkForPractice() {
    if (workDraft || progress) return;
    setWorkDraft(captureDraft());
    workHistory.current = history.current;
  }

  function returnToWork() {
    if (!workDraft) return;
    if (progress) archiveLesson();
    else {
      setPracticeDraft(captureDraft());
      practiceHistory.current = history.current;
    }
    openDraft(workDraft, workHistory.current, false);
    setWorkDraft(null);
    workHistory.current = null;
    setNotice('กลับมาที่งานของคุณแล้ว ฉากฝึกยังอยู่ในเมนูบทฝึก', 'success');
  }

  function returnToPractice(lesson?: LessonId) {
    const saved = lesson ? lessonDrafts[lesson] : practiceDraft;
    if (!saved) return;
    saveWorkForPractice();
    archiveLesson();
    openDraft(saved, lesson ? lessonHistories.current[lesson] ?? null : practiceHistory.current, Boolean(saved.progress));
    if (lesson) removeLessonDraft(lesson);
    else {
      setPracticeDraft(null);
      practiceHistory.current = null;
    }
    setInfo(null);
  }

  function beginLesson(lesson: LessonId) {
    saveWorkForPractice();
    if (progress?.lesson !== lesson) archiveLesson();
    removeLessonDraft(lesson);
    history.current = { past: [], future: [] };
    setWelcomeOpen(false);
    replace(trainingProject(lesson), false);
    setProgress({ lesson, step: 0 });
    setCoachOpen(true);
    setPane('lesson');
    setGridPlane('auto');
    setGrid(true);
    setSnap(false);
    restoreTools({ ...defaultWorkspaceTools, height: 6 });
    selectView(trainingView(lesson));
    setInfo(null);
  }

  function completeHeart() {
    append('drone', heart.filter((_, index) => !heartPlaced[index]));
  }

  function chooseLesson(lesson: LessonId) {
    if (progress?.lesson === lesson) {
      resumeLesson();
      return;
    }
    setLessonChoice(lesson);
    setInfo('lesson');
  }

  function trackLesson(action: InsightAction, reason?: SkipReason) {
    if (!progress || !step) return;
    const clock = insightClock.current;
    const seconds = (action === 'pass' || action === 'skip') && clock?.key === insightKey
      ? Math.round((clock.elapsed + (clock.started === null ? 0 : performance.now() - clock.started)) / 1000)
      : undefined;
    const recovered = action === 'pass' && progress.skipped?.includes(progress.step);
    setInsights(current => recordInsight(current, progress.lesson, progress.step, action, reason, seconds, recovered));
  }

  const insightLesson = progress?.lesson;
  const insightStep = progress?.step;
  const insightKey = insights.enabled && step && insightLesson && insightStep !== undefined ? insightLesson + ':' + insightStep : '';
  useEffect(() => {
    if (!insightKey) {
      insightClock.current = null;
      return;
    }
    if (insightClock.current?.key !== insightKey) insightClock.current = { key: insightKey, elapsed: 0, started: null };
    const clock = insightClock.current;
    function stop() {
      if (clock.started === null) return;
      clock.elapsed += performance.now() - clock.started;
      clock.started = null;
    }
    function update() {
      stop();
      if (coachOpen && !showPlayback && !document.hidden) clock.started = performance.now();
    }
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      stop();
    };
  }, [insightKey, coachOpen, showPlayback]);
  useEffect(() => {
    const key = coachOpen && insights.enabled && insightLesson && insightStep !== undefined ? insightLesson + ':' + insightStep : '';
    if (insightVisit.current === key) return;
    insightVisit.current = key;
    if (key && insightLesson && insightStep !== undefined) {
      setInsights(current => recordInsight(current, insightLesson, insightStep, 'open'));
    }
  }, [coachOpen, insights.enabled, insightLesson, insightStep]);

  useEffect(() => {
    if (!mounted) return;
    try { localStorage.setItem(insightStorage, JSON.stringify(insights)); } catch {}
  }, [insights, mounted]);

  function advanceLesson(skip: boolean, reason?: SkipReason) {
    if (!progress || !step || (!skip && !lessonReady)) return;
    const stepCount = lessons[progress.lesson].steps.length;
    const next = moveLessonForward(progress, stepCount, lessonReady);
    if (!stepAlreadyPassed) trackLesson(lessonReady ? 'pass' : 'skip', reason);
    if (step.target === 'trace') setTracing(false);
    if (step.target === 'grid') setPlacingOnGrid(false);
    if (practicingWingPose || ledPlaybackLesson) setPlaying(false);
    setProgress(next);
    if (next.step === stepCount && completedSteps(next).length === stepCount) {
      setCompletedLessons(prior => prior.includes(progress.lesson) ? prior : [...prior, progress.lesson]);
    }
  }

  const openLessonTool = useCallback((target: LessonTarget) => {
    if (target === 'coordinates' || target === 'poseKey' || target.endsWith('Values')) setPane('coordinates');
    else if ((target.startsWith('led') && target !== 'ledDrone') || target === 'fadeRange' || target === 'fadeApply' || target === 'colorA' || target === 'colorB' || target === 'material' || target === 'parent' || target.startsWith('formation')) setPane('properties');
    else if (target.startsWith('motion')) setPane('motion');
    else if (target.startsWith('safety')) setPane('safety');
    else if (target.startsWith('reference') || target === 'trace') setReferenceOpen(true);
    else if (target === 'objects' || target === 'ledDrone' || target === 'duplicateObject' || target === 'deleteObject') setMobileTree(true);
  }, []);

  useEffect(() => {
    if (coachOpen && coachTarget && !showPlayback) openLessonTool(coachTarget);
  }, [coachOpen, coachTarget, showPlayback, step, openLessonTool]);

  function pauseLesson() {
    const workspace = captureWorkspace();
    setProgress(current => current ? { ...current, paused: workspace } : current);
    setPlaying(false);
    setCoachOpen(false);
    setPane('lesson');
  }

  const mostRecentPractice = (recentLesson && lessonDrafts[recentLesson]) || Object.values(lessonDrafts)[0];
  const chosenLessonDraft = lessonDrafts[lessonChoice];

  function resumeLesson() {
    if (!progress && mostRecentPractice?.progress) {
      returnToPractice(mostRecentPractice.progress.lesson);
      return;
    }
    setProgress(current => current ? { ...current, paused: undefined } : current);
    setCoachOpen(true);
    showLessonTool();
  }

  function showLessonTool() {
    if (!coachTarget) return;
    openLessonTool(coachTarget);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const target = studio.current?.querySelector<HTMLElement>('[data-coach="' + coachTarget + '"]');
      target?.scrollIntoView({ block: 'center' });
      if (target?.matches('button, select, input')) target.focus({ preventScroll: true });
    }));
  }

  function trackShortcutArea(event: PointerEvent) {
    const target = event.target;
    shortcutArea.current = event.pointerType === 'touch' || !(target instanceof Element) ? null
      : target.closest('[data-coach="timeline"]') ? 'timeline'
      : target.closest('[data-coach="viewport"]') ? 'viewport' : null;
  }

  useEffect(() => {
    function key(event: KeyboardEvent) {
      const target = event.target;
      if (event.key === 'Tab') shortcutArea.current = null;
      if (!mounted || info || event.isComposing || (target instanceof HTMLElement && (target.matches('input, textarea, select, [contenteditable]') || (event.code === 'Space' && target.closest('button,a'))))) return;
      const key = event.key.toLowerCase();
      if (showPlayback) {
        if (key === 'escape') closeShowPlayback();
        else if (event.code === 'Space') togglePlayback();
        else if (key === 'arrowright' || key === 'arrowleft') goTo(safeFrame + (key === 'arrowright' ? 1 : -1));
        else return;
        event.preventDefault();
        return;
      }
      const physical = event.code.startsWith('Key') ? event.code.slice(3).toLowerCase() : key;
      const command = commandRef.current;
      const inTimeline = shortcutArea.current === 'timeline' ||
        (shortcutArea.current === null && target instanceof Element && target.closest('[data-coach="timeline"]'));
      const timeline = timelineShortcuts.current;
      if ((key === '?' || (event.shiftKey && event.code === 'Slash')) &&
          !event.ctrlKey && !event.metaKey && !event.altKey && !command && !timeline?.active()) {
        setShortcutGuide({ group: inTimeline ? 'timeline' : 'all', keyboard: true });
        setInfo('keys');
        event.preventDefault();
        return;
      }
      if (!command && (inTimeline || timeline?.active()) && timeline?.handle(event)) {
        event.preventDefault();
        return;
      }
      if (!command && inTimeline && !event.ctrlKey && !event.metaKey && !event.altKey &&
          (physical === 'r' || (event.shiftKey && physical === 'a'))) {
        event.preventDefault();
        if (!event.repeat) setNotice(physical === 'r'
          ? 'ชี้เมาส์ที่ฉาก 3 มิติแล้วกด R เพื่อหมุนวัตถุ'
          : 'ชี้เมาส์ที่ฉาก 3 มิติแล้วกด Shift+A เพื่อเพิ่มจุด');
        return;
      }
      if (key === 'escape') {
        setCommand(null); setMotionPreview(null); setLedPreview(null); setTool('select'); setTracing(false); setPlacingOnGrid(false);
        drag.current = null; setOutline(''); event.preventDefault(); return;
      }
      if (command) {
        if (key === 'enter') confirmMotion();
        else if (axes.includes(physical as Axis)) chooseTransformAxis(physical as Axis);
        else if (/^[\d.\-]$/.test(key)) setCommand({ ...command, input: command.input + key });
        else if (key === 'backspace') setCommand({ ...command, input: command.input.slice(0, -1) });
        else return;
        event.preventDefault();
        return;
      }
      const meta = event.ctrlKey || event.metaKey;
      const orbitDelta = orbitKeys.get(event.code);
      if (meta && event.code === 'Numpad1') selectView('back');
      else if (meta && event.code === 'Numpad3') selectView('left');
      else if (meta && event.code === 'Numpad7') selectView('bottom');
      else if (meta && physical === 'z') restore(event.shiftKey ? 'future' : 'past');
      else if (meta && physical === 'y') restore('future');
      else if (meta && physical === 's') saveProject();
      else if (meta && event.code === 'F2' && selectedDrones > 1) setInfo('rename');
      else if (meta || event.altKey) return;
      else if (event.shiftKey && (physical === 'a' || physical === 'd')) {
        if (!event.repeat) {
          if (physical === 'a') addSphere();
          else duplicate(true);
        }
      }
      else if (physical === 'g' || physical === 'r' || physical === 's') startMotion(physical === 'g' ? 'translate' : physical === 'r' ? 'rotate' : 'scale');
      else if (axes.includes(physical as Axis) && tool !== 'select') setAxis(previous => previous === physical ? null : physical as Axis);
      else if (physical === 'i') pinPose();
      else if (key === 'delete') {
        if (inTimeline) return;
        remove();
      }
      else if (physical === 'a') setSelection(new Set(project.objects.map(o => o.id)));
      else if (event.code === 'Space') togglePlayback();
      else if (key === 'arrowright') goTo(safeFrame + 1);
      else if (key === 'arrowleft') goTo(safeFrame - 1);
      else if (event.code === 'Numpad1') selectView('front');
      else if (event.code === 'Numpad3') selectView('side');
      else if (event.code === 'Numpad7') selectView('top');
      else if (event.code === 'Numpad5') { if (!event.repeat) toggleProjection(); }
      else if (event.code === 'Numpad0') selectView('perspective');
      else if (orbitDelta) cameraNavigation.current?.nudge({ mode: 'rotate', x: orbitDelta[0], y: orbitDelta[1] });
      else if (event.code === 'NumpadDecimal') frameObjects(true);
      else if (key === 'home') frameObjects();
      else return;
      event.preventDefault();
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const displayedFrame = motionPreviewFrame ?? currentLedPreview?.frame ?? safeFrame;
  const transformPreview = useMemo(() => command
    ? { matrix: shortcutDelta(command, snap), mode: command.mode }
    : gizmoPreview, [command, snap, gizmoPreview]);
  const visualProject = useMemo(() => transformPreview
    ? applyWorldDelta(project, command?.targets ?? selection, safeFrame, transformPreview.matrix, transformPreview.mode)
    : motionProject ?? currentLedPreview?.result ?? project, [transformPreview, project, command?.targets, selection, safeFrame, motionProject, currentLedPreview?.result]);
  const liveObject = visualProject.objects.find(o => o.id === id);
  const liveLedColor = liveObject?.kind === 'drone' ? sampleColor(liveObject, displayedFrame, visualProject.start) : null;
  const moveTarget = liveObject ? sampleTransform(liveObject, displayedFrame) : null;
  const previewMove = transformPreview?.mode === 'translate';
  const needsWorldPositions = pane === 'coordinates' || previewMove;
  const worldPositions = useMemo(() => needsWorldPositions ? evaluate(visualProject.objects, displayedFrame) : null,
    [needsWorldPositions, visualProject.objects, displayedFrame]);
  const previewing = Boolean(transformPreview || motionPreview || currentLedPreview);
  const caption = command ? labels[command.mode === 'translate' ? 'position' : command.mode === 'rotate' ? 'rotation' : 'scale'] : null;
  const focusedWarning = warningFocus?.project === flightProject && !playing && !previewing &&
    (safeFrame === warningFocus.finding.frame || safeFrame === warningFocus.finding.frame - 1)
    ? warningFocus.finding : null;
  const warningPoints = visibleMotionWarning ? motionWarningPoints : focusedWarning?.closestPoints ?? [];
  const safetyVisuals = transformPreview ? undefined
    : motionProject ? motionSafety?.project === motionProject ? motionSafety.report.visuals : undefined
    : report?.project === flightProject ? report.result.visuals : undefined;
  const safetyDistance = project.safety.distance;
  const safety = useMemo(() => previewMove && worldPositions
    ? safetyAtPose(visualProject.objects, worldPositions, safetyDistance)
    : safetyAtFrame(safetyVisuals, displayedFrame),
  [previewMove, worldPositions, visualProject.objects, safetyDistance, safetyVisuals, displayedFrame]);
  const fastCount = [...safety.marks.values()].filter(mark => mark & safetyMarks.fast).length;
  const outsideCount = [...safety.marks.values()].filter(mark => mark & safetyMarks.boundary).length;

  function locateWarning(finding: Finding) {
    goTo(finding.frame);
    setCommand(null);
    setMotionPreview(null);
    setWarningFocus({ project: flightProject, finding });
    setTracing(false);
    setPlacingOnGrid(false);
    setSelection(new Set(finding.other ? [finding.id, finding.other] : [finding.id]));
    frameObjects(true);
    studio.current?.querySelector('[data-coach="viewport"]')?.scrollIntoView({ block: 'nearest' });
  }

  function openSafetyPanel() {
    setPane('safety');
    requestAnimationFrame(() => studio.current?.querySelector('[data-coach="safety"]')?.scrollIntoView({ block: 'nearest' }));
  }

  function openCoordinates() {
    setPane('coordinates');
    requestAnimationFrame(() => studio.current?.querySelector('[data-coach="coordinates"]')?.scrollIntoView({ block: 'nearest' }));
  }

  function runScript() {
    try {
      const next = applyShowScript(project, source);
      put(next);
      setDraft(null);
      setBeforeScriptExample(null);
      setScriptError(null);
      setPlaying(false);
      setCommand(null);
      const formation = next.objects.find(object => object.id.startsWith('py-empty-'));
      setSelection(new Set(formation ? [formation.id] : []));
      setFrame(next.start);
      if (next.objects.some(object => object.id.startsWith('py-drone-') && object.keys.color.length)) setColorMode(true);
      if (formation) {
        setMobileTree(true);
        selectView(formation.keys.rotation.length ? 'perspective' : 'front', 'bounds');
      } else {
        setFitTarget('bounds');
        setFit(n => n + 1);
      }
      setNotice('');
    } catch (error) {
      setScriptError({
        message: error instanceof Error ? error.message : 'ตรวจโค้ดอีกครั้ง',
        line: error instanceof ShowScriptError ? error.line : undefined,
      });
    }
  }

  function loadScriptExample() {
    if (source === selectedScriptExample.source) return;
    if (!canRestoreScript || !Object.values(scriptExamples).some(example => example.source === source)) {
      setBeforeScriptExample({ project, draft });
    }
    setDraft(selectedScriptExample.source);
    setScriptError(null);
  }

  function focusScriptLine(line: number) {
    const editor = scriptEditor.current;
    if (!editor) return;
    const lines = editor.value.split('\n');
    const start = lines.slice(0, line - 1).reduce((total, text) => total + text.length + 1, 0);
    editor.focus();
    editor.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
    const lineHeight = Number.parseFloat(getComputedStyle(editor).lineHeight);
    if (Number.isFinite(lineHeight)) editor.scrollTop = Math.max(0, (line - 3) * lineHeight);
  }

  const cameraCue = cameraPractice ? cameraCues[cameraPractice] : null;
  const cameraPercent = cameraAttempt?.action === cameraPractice ? cameraAttempt?.value ?? 0 : 0;
  const cameraFeedback = cameraAttempt?.action === cameraPractice ? cameraAttempt?.feedback : null;
  const cameraCorrection = cameraFeedback && cameraCue
    ? cameraFeedbackLabels[cameraFeedback] + (cameraFeedback === 'raiseLimit' ? '' : ' · ' + cameraCue.retry)
    : undefined;
  const visibleReport = report?.project === flightProject ? report.result : null;
  const heartPlaced = progress?.lesson === 'heart' && progress.step === 2 ? heartPointStatus(project) : [];
  const nextHeartPoint = heartPlaced.indexOf(false);

  return (
    <main ref={studio} onPointerMoveCapture={trackShortcutArea}
      onPointerDownCapture={event => {
        trackShortcutArea(event);
        if (notice?.kind === 'success' && event.target instanceof Element &&
          event.target.closest('button, input, select, canvas') && !noticeClose.current?.contains(event.target)) {
          setStudioNotice(null);
        }
      }}
      onPointerLeave={() => { shortcutArea.current = null; }}
      className="[&_[data-coach-highlight]]:outline-2 [&_[data-coach-highlight]]:outline-offset-2 [&_[data-coach-highlight]]:outline-brand-blue [&_[data-coach-highlight]]:scroll-my-56 mx-auto grid max-w-[100rem] min-w-0 gap-3 px-3 pb-6 pt-4 sm:px-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/docs/dronelightshow" aria-label="กลับบทเรียนโดรนแปรอักษร" className={control}><ArrowLeft size={16} /></Link>
          <div className="min-w-0">
            <h1 className="font-display text-xl font-extrabold leading-tight sm:text-2xl">สตูดิโอโดรนแปรอักษร</h1>
            <p className="mt-1 text-xs text-muted-foreground" aria-live="polite">{workDraft ? 'ฉากฝึก · ' : ''}{saveState}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button className={control} disabled={!mounted} onClick={() => setInfo('new')}><FilePlus2 size={15} />งานใหม่</button>
          <button className={control} disabled={!mounted} onClick={() => importInput.current?.click()}><FolderOpen size={15} />เปิดไฟล์</button>
          <button data-coach="save" className={control} disabled={!mounted} onClick={saveProject}><ArrowDownToLine size={15} />บันทึก JSON</button>
          <button data-coach="export" className={control} disabled={!mounted} onClick={() => setInfo('blender')}>ส่งไป Blender<ArrowRight size={15} /></button>
          <ThemeToggle className={control + ' size-9 px-0'} />
          {workDraft && <button className={control} disabled={!mounted} onClick={returnToWork}><ArrowLeft size={15} />กลับไปงานของฉัน</button>}
          <button className={mainButton} disabled={!mounted} onClick={() => { setWelcomeOpen(false); setCoachOpen(false); setPane('lesson'); requestAnimationFrame(() => studio.current?.querySelector('[aria-label="เครื่องมือและบทฝึก"]')?.scrollIntoView({ block: 'nearest' })); }}><BookOpen size={15} />บทฝึก</button>
        </div>
      </header>
      {mounted && welcomeOpen && <section aria-labelledby="lightshow-welcome" className="flex flex-wrap items-center justify-between gap-3 squircle-2xl border border-line bg-surface-2 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <LessonMascot />
          <div className="min-w-0">
            <h2 id="lightshow-welcome" className="text-sm font-bold">จุดไฟชวนลองหมุนกล้อง</h2>
            <p className="text-xs leading-5 text-muted-foreground">
              <span className="[@media(pointer:coarse)]:hidden">กดล้อเมาส์ค้างแล้วลากบนฉาก หรือกด Alt ค้างแล้วลากด้วยคลิกซ้าย</span>
              <span className="hidden [@media(pointer:coarse)]:inline">วางสองนิ้วบนฉากแล้วลากพร้อมกันเพื่อหมุนดูหัวใจ</span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button className={mainButton} onClick={() => beginLesson('controls')}>เริ่มฝึกหมุนกล้อง</button>
          <button className={control} onClick={() => {
            setWelcomeOpen(false);
            requestAnimationFrame(() => {
              const target = studio.current?.querySelector<HTMLElement>('[data-coach="viewport"]');
              target?.focus({ preventScroll: true });
              target?.scrollIntoView({ block: 'nearest' });
            });
          }}>จัดฉากเอง</button>
        </div>
      </section>}
      {originalSave && <div role="status" className="flex flex-wrap items-center justify-between gap-2 squircle-2xl border border-line bg-surface-2 p-2.5 text-xs">
        <p>ข้อมูลที่บันทึกไว้เดิมเปิดได้ไม่ครบ การแก้ไขต่อจากนี้จะเก็บในฉากกู้คืนแยกต่างหาก</p>
        <button className={control} onClick={() => {
          try { download('drone-show-original.json', JSON.stringify(originalSave.data), 'application/json'); }
          catch { setNotice('ดาวน์โหลดข้อมูลเดิมไม่สำเร็จ'); }
        }}>ดาวน์โหลดข้อมูลเดิม</button>
      </div>}
      {droneCount > 0 && <button className={control + ' justify-self-start'} aria-live="polite" onClick={openSafetyPanel}><ShieldCheck size={16} />ตรวจแบบ · {visibleReport ? visibleReport.total ? 'ดูจุดที่ต้องแก้' : 'ผ่านเกณฑ์ฝึก' : checking ? 'กำลังตรวจ' : 'รอตรวจ'}</button>}
      <input ref={importInput} type="file" accept="application/json,.json" className="hidden" onChange={e => void openFile(e, 'project')} />
      <input ref={referenceInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e => void openFile(e, 'image')} />

      {progress && coachOpen && !showPlayback && <>
        <LessonSpotlight scope={studio} target={coachTarget} step={progress.step} />
        <LessonCoach key={progress.lesson} progress={progress} ready={lessonReady} alreadyPassed={stepAlreadyPassed} instructions={coachInstructions}
          feedback={cameraCorrection}
          onHint={() => trackLesson('hint')} onLocate={() => { trackLesson('locate'); showLessonTool(); }}
          collectSkipReason={insights.enabled} onNext={() => advanceLesson(false)} onSkip={reason => advanceLesson(true, reason)}
          onBack={() => setProgress(goBackInLesson(progress, lessons[progress.lesson].steps.length))}
          onReview={step => setProgress(current => current && reviewSkippedStep(current, lessons[current.lesson].steps.length, step))}
          onExitReview={() => setProgress(current => current && exitLessonReview(current, lessons[current.lesson].steps.length))}
          onExit={pauseLesson} onCatalog={() => { setCoachOpen(false); setPane('lesson'); }} onNextLesson={chooseLesson}>
          {wholeHeartExercise && coachTarget === 'objects' && (
            <button type="button" className={control + ' mt-2'} onClick={() => setSelection(new Set(heartGroup.map(drone => drone.id)))}>เลือกหัวใจทั้ง 10 ลำ</button>
          )}
          {heartMove && <>
            <ul className="mt-2 grid gap-1 squircle-xl bg-surface-2 p-2 text-xs" aria-label="ตรวจคีย์ของหัวใจทั้ง 10 ลำ">
              {heartMove.map(({ from, to, moved, remaining, overlapping, missing }) => (
                <li key={from}>
                  <span className="font-semibold">เฟรม {from} → {to} · ย้ายแล้ว {moved.length}/{heart.length} ลำ</span>
                  {remaining.length > 0 && <p className="break-words text-muted-foreground">
                    ยังอยู่เฟรม {from} {remaining.length === heart.length ? 'ทั้ง 10 ลำ' : remaining.join(', ')}
                  </p>}
                  {missing.length > 0 && <p className="break-words text-muted-foreground">ไม่มีคีย์ที่เฟรม {from} หรือ {to} {missing.join(', ')}</p>}
                  {overlapping.length > 0 && <p className="break-words text-muted-foreground">มีคีย์ทั้งสองเฟรม {overlapping.join(', ')} ลองตรวจคีย์ปลายทางก่อนลบคีย์เก่า</p>}
                </li>
              ))}
            </ul>
            <HeartKeyMovePreview />
          </>}
          {timingLessonDrone && coachTarget === 'ledDrone' && (
            <button type="button" className={control + ' mt-2'} onClick={() => select(timingLessonDrone.id)}>เลือกจุดปลายหัวใจ</button>
          )}
          {wingPractice && wingGroupComplete && coachTarget === 'objects' && (
            <button type="button" className={control + ' mt-2'} onClick={() => {
              setPlaying(false);
              setMotionPreview(null);
              setSelection(new Set(wingGroup.map(drone => drone.id)));
            }}>{wingSelectLabel}</button>
          )}
          {practiceEmptyDrone && coachTarget === 'objects' && (
            <button type="button" className={control + ' mt-2'} onClick={() => select(practiceEmptyDrone.id)}>เลือกจุดฝึก {practiceEmptyDrone.name}</button>
          )}
          {wingPick && coachTarget === 'objects' && (
            <button type="button" className={control + ' mt-2'} onClick={() => select(wingPick.id)}>เลือก {wingPick.name}</button>
          )}
          {step?.showStage && ringGroup.length === 8 && coachTarget === 'objects' && (
            <button type="button" className={control + ' mt-2'} onClick={() => {
              setPlaying(false);
              setMotionPreview(null);
              setSelection(new Set(ringGroup.map(drone => drone.id)));
            }}>เลือกวงแหวนทั้ง 8 ลำ</button>
          )}
          {heartCatchup && (
            <div className="mt-2 grid gap-1 squircle-xl bg-surface-2 p-2 text-xs">
              <p>ฉากนี้มีบางลำที่ยังใช้คีย์ไม่ครบ ใช้จังหวะไฟจากจุดปลายหัวใจกับอีก {heartCatchup.targets.size} ลำเพื่อเรียนต่อได้</p>
              <button type="button" className={control + ' justify-self-start'} onClick={() => {
                setPlaying(false);
                setColorMode(true);
                setChannel('color');
                setSelection(new Set(heartGroup.map(drone => drone.id)));
                put({ ...project, objects: project.objects.map(object => heartCatchup.targets.has(object.id)
                  ? { ...object, keys: { ...object.keys, color: heartCatchup.keys } } : object) });
                setNotice('เติมคีย์สีให้ ' + heartCatchup.targets.size + ' ลำแล้ว', 'success');
              }}>เติมคีย์สีจากจุดปลายหัวใจ</button>
            </div>
          )}
          {progress.lesson === 'heart' && progress.step === 2 && <details className="mt-2 text-xs text-muted-foreground"
            onToggle={event => {
              const table = event.currentTarget;
              const panel = table.parentElement;
              if (table.open && panel) panel.scrollTop += table.getBoundingClientRect().top - panel.getBoundingClientRect().top;
            }}>
            <summary className="cursor-pointer py-1 font-semibold">
              <span>ดูตารางพิกัดหัวใจ</span> <span aria-live="polite">· วางแล้ว {heartPlaced.filter(Boolean).length}/{heart.length}</span>
            </summary>
            <p className="py-1">ตั้ง Y = 0 ทุกจุด ค่า X ติดลบอยู่ฝั่งซ้าย ส่วน Z คือความสูง</p>
            <table className="w-full text-left tabular-nums">
              <thead><tr><th scope="col">จุดบนหัวใจ</th><th scope="col">X (ม.)</th><th scope="col">Z (ม.)</th><th scope="col">สถานะ</th></tr></thead>
              <tbody>{heart.map(([x, , z], i) => <tr key={i} aria-current={i === nextHeartPoint ? 'step' : undefined}
                className={'border-t border-line ' + (i === nextHeartPoint ? 'bg-brand-blue/10 font-semibold text-brand-blue' : '')}>
                <th scope="row" className="py-1 text-left">{heartPointLabels[i]}</th><td>{x}</td><td>{z}</td>
                <td>{heartPlaced[i] ? 'วางแล้ว' : i === nextHeartPoint ? 'จุดถัดไป' : 'ยังไม่วาง'}</td>
              </tr>)}</tbody>
            </table>
            <button className={control + ' mt-1'} onClick={completeHeart} disabled={nextHeartPoint < 0}>เติมจุดที่เหลือให้ครบ</button>
          </details>}
        </LessonCoach>
      </>}

      <div className="flex flex-wrap items-center gap-1.5 squircle-2xl border border-line bg-surface p-2">
        <button data-coach="undo" className={control} aria-label="ย้อนกลับ" disabled={!history.current.past.length} onClick={() => restore('past')}><Undo2 size={15} /></button>
        <button data-coach="redo" className={control} aria-label="ทำซ้ำ" disabled={!history.current.future.length} onClick={() => restore('future')}><Redo2 size={15} /></button>
        <span className="mx-0.5 h-6 border-l border-line" />
        {([
          ['drone', Circle], ['empty', Crosshair], ['bone', Diamond],
        ] as const).map(([kind, Icon]) => (
          <button key={kind} data-tool={kind} data-coach={kind === 'drone' ? 'sphere' : kind} aria-keyshortcuts={kind === 'drone' ? 'Shift+A' : undefined} title={kind === 'drone' ? 'เพิ่ม Sphere (Shift+A)' : undefined} className={control} disabled={!mounted}
            onClick={() => kind === 'drone' ? addSphere() : append(kind, [[0, 0, kind === 'bone' ? 5 : 2]])}><Icon size={15} />{objectLabels[kind]}</button>
        ))}
        <span className="mx-0.5 h-6 border-l border-line" />
        {tools.map(item => <button key={item.mode} data-coach={item.mode === 'translate' ? 'move' : item.mode} className={control + (tool === item.mode ? marked : '')} aria-pressed={tool === item.mode} onClick={() => { setTool(item.mode); setTracing(false); setPlacingOnGrid(false); setAxis(null); setCommand(null); setLedPreview(null); }}><item.icon size={15} />{item.label}</button>)}
        {tool === 'select' && <select data-coach="selectionShape" aria-label="วิธีลากเลือก" className={control} value={selectionShape} onChange={e => setSelectionShape(e.target.value === 'lasso' ? 'lasso' : 'box')}>
          <option value="box">ลากกรอบ</option><option value="lasso">ลากบ่วงอิสระ</option>
        </select>}
        {tool === 'select' && <button data-coach="touchSelect" type="button" aria-pressed={touchSelectActive} disabled={Boolean(cameraPractice)}
          title={cameraPractice ? 'พักการลากเลือกชั่วคราวระหว่างฝึกกล้อง' : undefined}
          className={control + ' hidden [@media(any-pointer:coarse)]:inline-flex' + (touchSelectActive ? marked : '')}
          onClick={() => setTouchSelect(value => !value)}>ลากเลือกด้วยนิ้ว</button>}
        {tool !== 'select' && axes.map(item => <button key={item} aria-label={'จำกัดแกน ' + item.toUpperCase()} aria-pressed={axis === item} className={control + (axis === item ? marked : '')} onClick={() => setAxis(axis === item ? null : item)}>{item.toUpperCase()}</button>)}
        <button className={control + ' ml-auto'} aria-label="คู่มือคีย์ลัด" aria-keyshortcuts="?" onClick={() => {
          setShortcutGuide({ group: 'all', keyboard: false });
          setInfo('keys');
        }}><Keyboard size={16} aria-hidden />คีย์ลัด</button>
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_19rem] xl:grid-cols-[12rem_minmax(0,1fr)_20rem]">
        <aside className={'min-w-0 squircle-3xl border border-line bg-surface xl:block ' + (mobileTree ? '' : 'hidden')} aria-label="รายการวัตถุ" data-coach="objects">
          <div className="border-b border-line p-3">
            <h2 className="flex items-center gap-2 text-sm font-extrabold"><Layers3 size={16} />วัตถุในฉาก</h2>
            <label className="mt-3 block text-xs text-muted-foreground">ชื่อโปรเจกต์<input className={field + ' mt-1'} key={project.title} defaultValue={project.title} maxLength={80} onBlur={e => { const title = e.target.value.trim(); if (title && title !== project.title) configure({ title }); else e.target.value = project.title; }} /></label>
          </div>
          <div className="max-h-64 overflow-auto p-2 xl:max-h-[26rem]">
            <button className="mb-1 flex min-h-9 w-full items-center gap-2 squircle-xl px-2 text-left text-xs font-semibold text-brand-blue hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-brand-blue"
              onClick={() => setPane('safety')} title="ปรับกรอบบินในแท็บตรวจแบบ"><Box size={14} aria-hidden />Empty · พื้นที่บิน</button>
            {project.objects.length === 0 && <p className="p-2 text-xs leading-5 text-muted-foreground">กด Sphere, Empty หรือ Bone เพื่อเริ่มจัดฉาก</p>}
            {sceneRows.map(({ object: o, depth, parentName }) => (
              <button key={o.id} title={o.name} data-coach={o.id === timingLessonDrone?.id ? 'ledDrone' : undefined} aria-pressed={selection.has(o.id)}
                aria-description={parentName ? 'อยู่ใต้ ' + parentName : undefined} onClick={e => select(o.id, multiSelect || e.shiftKey || e.ctrlKey || e.metaKey)}
                className={'flex min-h-8 w-full items-center gap-2 squircle-xl px-2 text-left text-xs hover:bg-surface-2 ' + (selection.has(o.id) ? 'bg-brand-blue/10 text-brand-blue' : '')}
                style={{ paddingInlineStart: (8 + Math.min(depth, 4) * 10) + 'px' }}>
                {parentName && <span aria-hidden="true" className="text-muted-foreground">↳</span>}
                <span aria-hidden className={'size-2 shrink-0 ' + (o.kind === 'drone' ? 'rounded-full' : 'rotate-45')} style={{ background: o.kind === 'drone' ? o.color : o.kind === 'empty' ? '#53c8a2' : '#aa8dee' }} />
                <span className="min-w-0 flex-1 truncate">{o.name}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1 border-t border-line p-2">
            <button className={control + (multiSelect ? marked : '')} aria-pressed={multiSelect} onClick={() => setMultiSelect(!multiSelect)}>เลือกหลายจุด</button>
            <button className={control} onClick={() => setSelection(new Set(project.objects.map(o => o.id)))}>เลือกทั้งหมด</button>
            {active && groupCount > 1 && <button className={control} title={'เลือก ' + active.name + ' และวัตถุที่อยู่ใต้กลุ่ม รวม ' + groupCount + ' ชิ้น'}
              onClick={() => {
                setPlaying(false);
                setMotionPreview(null);
                setSelection(new Set([...sceneRows.slice(activeRow + 1, groupEnd).map(row => row.object.id), active.id]));
              }}>เลือกทั้งกลุ่ม</button>}
            <button className={control} disabled={selectedDrones < 2} aria-keyshortcuts="Control+F2 Meta+F2" onClick={() => setInfo('rename')}>ตั้งชื่อหลายลำ</button>
            <button data-coach="duplicateObject" className={control} disabled={!selection.size} onClick={() => duplicate()}>ทำสำเนา</button>
            <button data-coach="deleteObject" className={control} disabled={!selection.size} onClick={remove}>ลบ</button>
          </div>
        </aside>

        <section className="flex min-w-0 flex-col self-start overflow-hidden squircle-3xl border border-line bg-surface" aria-label="หน้าต่างจัดฉาก">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 border-b border-line p-2">
            <button className={control + ' xl:hidden'} aria-expanded={mobileTree} onClick={() => setMobileTree(!mobileTree)}><Layers3 size={14} />วัตถุ</button>
            <select data-coach="view" aria-label="มุมมอง 3 มิติ" className={control + (step?.target === 'view' ? marked : '')} value={view} onChange={e => selectView(e.target.value as View)}>
              {(Object.keys(viewLabels) as View[]).map(value => <option value={value} key={value}>
                {value === 'perspective' ? viewLabels[value] : viewLabels[value] + ' · ' + viewAxisLabels[value]}
              </option>)}
            </select>
            <button type="button" className={control} aria-label="สลับภาพฉาย" aria-keyshortcuts="Numpad5" title="สลับภาพฉายโดยเก็บมุมเดิม"
              aria-pressed={projectionMode === 'orthographic'} disabled={!cameraPose || Boolean(command)} onClick={toggleProjection}>
              {projectionMode === 'orthographic' ? 'Orthographic' : 'Perspective'}
            </button>
            <button className={control} aria-label="จัดมุมให้เห็นวัตถุทั้งหมด" onClick={() => frameObjects()}><Maximize size={14} />จัดมุม</button>
            <button className={control} onClick={() => selectView('perspective', 'bounds')}><Box size={14} />มองกรอบบิน</button>
            <button data-coach="gridVisible" className={control + (grid ? marked : '')} aria-pressed={grid} onClick={() => { setGrid(!grid); if (grid) setPlacingOnGrid(false); }}><Grid3X3 size={14} />กริด</button>
            <button className={control + (snap ? marked : '')} aria-pressed={snap} title={'จับพิกัดทุก ' + gridSnapStep + ' เมตรเมื่อวางจุดหรือลากย้าย'} onClick={() => setSnap(!snap)}><Magnet size={14} />จับช่อง</button>
            <button className={control + (colorMode ? marked : '')} aria-pressed={colorMode} onClick={() => setColorMode(!colorMode)}>สี LED</button>
            <button className={control + (bloom && (colorMode || showPlayback) ? marked : '')} aria-pressed={bloom && (colorMode || showPlayback)} disabled={!colorMode && !showPlayback} onClick={() => setBloom(!bloom)}>แสงฟุ้ง (Bloom)</button>
            <button className={control + (referenceOpen ? marked : '')} aria-expanded={referenceOpen} aria-controls="lightshow-reference" onClick={() => setReferenceOpen(!referenceOpen)}><ImagePlus size={14} />ภาพอ้างอิง</button>
            <button ref={showPlaybackButton} data-coach="showPlayback" className={control + (showPlayback ? marked : '')} aria-pressed={showPlayback} disabled={!droneCount} onClick={showPlayback ? closeShowPlayback : openShowPlayback}><Play size={14} />ดูโชว์</button>
          </div>
          <div data-coach="grid" className="flex flex-wrap items-end gap-1.5 border-b border-line bg-surface-2 px-2.5 py-2">
            <label className="grid min-w-32 gap-1 text-xs font-medium text-muted-foreground">
              ระนาบกริด
              <select data-coach="gridPlane" className={field} title="ตามมุมมองจะเปลี่ยนกริดเมื่อหมุนไปอีกด้าน เลือกชื่อระนาบเพื่อยึดกริดไว้ขณะหมุน" value={tracing ? pictureAxis : gridPlane} onChange={event => {
                const plane = event.target.value as Axis | 'auto';
                if (plane !== 'auto') selectView(referenceViews[plane]);
                setGridPlane(plane);
                setTracing(false);
                setGrid(true);
              }}>
                <option value="auto">ตามมุมมอง ({gridLabels[autoGridAxis]})</option>
                <option value="z">XY · มองตาม Z</option>
                <option value="y">XZ · มองตาม Y</option>
                <option value="x">YZ · มองตาม X</option>
              </select>
            </label>
            <div data-coach="gridOffset" className="w-24">
              <NumberField label={'ระนาบ ' + gridAxisLabel + ' (ม.)'} value={gridOffset} min={volume.min[gridIndex]} max={volume.max[gridIndex]} step={.1} onValue={setGridOffset} readOnly={tracing} />
            </div>
            <button type="button" className={control} disabled={showPlayback || Boolean(command || motionPreview)}
              title={'ตั้งกล้องให้มองตรงเข้าหากริด ' + gridLabel} onClick={() => {
                setGrid(true);
                selectView(referenceViews[gridAxis]);
              }}>มองตรงกริด {gridLabel}</button>
            <button data-coach="gridPlace" className={control + (placingOnGrid ? marked : '')} aria-pressed={placingOnGrid} onClick={() => {
              setPlacingOnGrid(!placingOnGrid);
              setGrid(true);
              setTracing(false);
              setCommand(null);
              setMotionPreview(null);
              setTool('select');
            }}><Crosshair size={14} />วางบนกริด</button>
            <button className={control} disabled={tracing || active?.kind !== 'drone'} onClick={useSelectedPlane}>ใช้ {gridAxisLabel} ของจุดที่เลือก</button>
            <button className={control} disabled={tracing || !ledSelection || Boolean(command || motionPreview)} onClick={placeSelectionOnGrid}>วางจุดที่เลือกลงกริด {gridLabel}</button>
          </div>
          {referenceOpen && <section id="lightshow-reference" data-coach="reference" className="grid min-w-0 gap-2 border-b border-line bg-surface-2 p-2.5" aria-label="ตั้งค่าภาพอ้างอิง">
            <div className="flex flex-wrap items-center gap-1.5">
              <button className={control} disabled={readingImage || !mounted} onClick={() => referenceInput.current?.click()}><ImagePlus size={14} />{project.reference ? 'เปลี่ยนภาพ' : 'อัปโหลดภาพ'}</button>
              <button data-coach="referenceExample" className={control} disabled={readingImage || !mounted} onClick={() => void attachExample()}>ใช้ภาพตัวอย่างหัวใจ</button>
              {picture && <>
                <button className={control} disabled={!picture.visible} onClick={() => selectView(referenceViews[pictureAxis], 'reference')}>
                  <Maximize size={14} />จัดมุมให้เห็นทั้งภาพ
                </button>
                <button data-coach="trace" className={control + (tracing ? marked : '')} aria-pressed={tracing} disabled={!picture.visible} onClick={() => {
                  selectView(referenceViews[pictureAxis], 'reference');
                  setTool('select');
                  setCommand(null);
                  setMotionPreview(null);
                  setGrid(true);
                  setTracing(!tracing);
                  setPlacingOnGrid(false);
                }}>คลิกวางตามภาพ</button>
                <button data-coach="referenceVisibility" className={control} onClick={() => {
                  updatePicture({ visible: !picture.visible });
                  setTracing(false);
                }}>{picture.visible ? 'ซ่อนภาพ' : 'แสดงภาพ'}</button>
                <button className={control} onClick={() => { configure({ reference: null }); setTracing(false); }}>เอาภาพออก</button>
              </>}
            </div>
            {picture && pictureCenter ? <>
              <p className="break-all text-xs text-muted-foreground">{picture.name ?? 'ภาพที่แนบ'}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <label className="grid gap-1 text-xs font-medium text-muted-foreground">ระนาบภาพ
                  <select data-coach="referencePlane" className={field} value={pictureAxis} onChange={event => {
                    const axis = event.target.value as Axis;
                    updatePicture({ axis });
                    setTracing(false);
                    setPlacingOnGrid(false);
                    selectView(referenceViews[axis], 'reference');
                  }}>
                    <option value="y">XZ · มุมหน้า</option>
                    <option value="z">XY · มุมบน</option>
                    <option value="x">YZ · มุมขวา</option>
                  </select>
                </label>
                <NumberField label="ความกว้างภาพ" value={picture.size} min={1} max={100} step={.1} onValue={size => updatePicture({ size })} />
                <NumberField coach="referenceOpacity" label="ความทึบ" value={picture.opacity} min={0} max={1} step={.05} onValue={opacity => updatePicture({ opacity })} />
                {axes.map((axis, index) => <NumberField key={axis} coach={axis === 'y' ? 'referenceDepth' : undefined} label={'ตำแหน่งภาพ ' + axis.toUpperCase()} value={pictureCenter[index]} min={-100} max={100} step={.1} onValue={value => updatePicture({ [axis]: value })} />)}
              </div>
            </> : <p className="text-xs text-muted-foreground">เลือก PNG, JPG หรือ WebP แล้วเลือกระนาบภาพก่อนวางจุดทับภาพ</p>}
          </section>}
          <div ref={viewportStage} data-coach="viewport" data-viewport-status={viewportStatus} data-show-playback={showPlayback || undefined} tabIndex={-1} className={'relative isolate h-[22rem] min-w-0 overflow-hidden bg-canvas text-foreground sm:h-[28rem] lg:h-[clamp(26rem,55vh,44rem)] ' + (showPlayback ? 'dark' : tracing || placingOnGrid ? 'cursor-crosshair' : '')}
            onPointerDownCapture={event => {
              if (showPlayback) return;
              if (event.pointerType === 'touch' && !event.isPrimary) {
                if (drag.current) {
                  drag.current = null;
                  setOutline('');
                  suppressClick.current = true;
                }
                return;
              }
              suppressClick.current = false;
              if (event.button !== 0 || event.altKey || (event.pointerType === 'touch' && !touchSelectActive) || tool !== 'select' || command || motionPreview || tracing || placingOnGrid || !(event.target instanceof HTMLCanvasElement)) return;
              const bounds = event.currentTarget.getBoundingClientRect();
              drag.current = { pointer: event.pointerId, points: [{ x: event.clientX - bounds.left, y: event.clientY - bounds.top }] };
              event.target.setPointerCapture(event.pointerId);
            }}
            onPointerMoveCapture={event => {
              const gesture = drag.current;
              if (!gesture || gesture.pointer !== event.pointerId) return;
              const bounds = event.currentTarget.getBoundingClientRect();
              const point = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
              const start = gesture.points[0];
              if (!suppressClick.current && Math.hypot(point.x - start.x, point.y - start.y) < 5) return;
              suppressClick.current = true;
              if (selectionShape === 'box') gesture.points = [start, {x: point.x, y: start.y}, point, {x: start.x, y: point.y}];
              else gesture.points.push(point);
              setOutline(gesture.points.map(p => p.x + ',' + p.y).join(' '));
            }}
            onPointerCancel={() => { drag.current = null; setOutline(''); }}
            onPointerUpCapture={event => {
              const gesture = drag.current;
              if (!gesture || gesture.pointer !== event.pointerId) return;
              drag.current = null; setOutline('');
              if (!suppressClick.current) return;
              const path = new Path2D();
              gesture.points.forEach((p, i) => i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y));
              path.closePath();
              const ctx = document.createElement('canvas').getContext('2d');
              const ids = pointsInView.current?.().filter(p => ctx?.isPointInPath(path, p.x, p.y, 'evenodd')).map(p => p.id) ?? [];
              setSelection(new Set(event.shiftKey ? [...selection, ...ids] : ids));
              if (ids.length) markLessonAction(selectionShape);
            }}
            onClickCapture={event => { if (suppressClick.current) { event.stopPropagation(); suppressClick.current = false; } }}
            onPointerDown={event => {
              if (event.target instanceof HTMLCanvasElement) event.currentTarget.focus({ preventScroll: true });
            }}
            onPointerLeave={() => { cursor.current = null; }}
            onPointerMove={event => {
              if (!(event.target instanceof HTMLCanvasElement)) {
                cursor.current = null;
                return;
              }
              if (document.pointerLockElement === event.target) return;
              const next = { x: event.clientX, y: event.clientY };
              const previous = cursor.current;
              cursor.current = next;
              const command = commandRef.current;
              if (!previous || !command || command.input) return;
              if (command.mode === 'translate') {
                queueMove(previous, next, shiftHeld.current || event.shiftKey);
              } else {
                const pixels = command.axis === 'z' ? previous.y - next.y : next.x - previous.x;
                const delta = pixels * (command.mode === 'rotate' ? .45 : .008);
                if (delta) setCommand(current => current && { ...current, delta: current.delta + delta });
              }
            }}
            onClick={e => { if (commandRef.current && !e.altKey && e.button === 0 && e.target instanceof HTMLCanvasElement) confirmMotion(); }}>
            {mounted && <Viewport project={visualProject} frame={displayedFrame} evaluatedWorlds={worldPositions} selection={selection} view={view} projectionMode={projectionMode} fit={fit} fitTarget={fitTarget} restoredCamera={restoredCamera} onCameraPose={setCameraPose} cameraNavigation={cameraNavigation} touchSelect={!showPlayback && !isMotionPreview && touchSelectActive} tool={tool} axis={axis}
              grid={grid} gridAxis={gridAxis} gridOffset={gridOffset} pointsInView={pointsInView} pointerMovement={pointerMovement} onPlace={!showPlayback && !motionPreview && (placingOnGrid || (tracing && picture?.visible)) ? placeOnGrid : undefined} tracePlacement={tracing} snap={snap} modal={Boolean(command)} readOnly={isMotionPreview} colorMode={showPlayback || colorMode} bloom={bloom} showPlayback={showPlayback} warningPoints={warningPoints} safety={safety} cameraSample={showCameraSample} onView={selectView} onOrbit={onOrbit} cameraPractice={showPlayback || lessonReady ? undefined : cameraPractice} onCameraPractice={measureCameraPractice}
              onStatusChange={setViewportStatus} onOpenCoordinates={openCoordinates} onSelect={(key, additive) => select(key, additive || multiSelect)} onClear={() => setSelection(new Set())}
              onTransformPreview={setGizmoPreview} onTransform={(matrix, mode) => {
                if (!matrix.equals(new Matrix4())) put(applyWorldDelta(project, selection, safeFrame, matrix, mode));
              }} />}
            {viewportStatus === 'ready' && !!safety.marks.size && <div aria-label="สถานะโดรนที่เฟรมปัจจุบัน"
              className="pointer-events-none absolute bottom-14 left-3 right-3 flex flex-wrap gap-1.5 text-xs font-semibold">
              {safety.pairs.length > 0 && command?.mode !== 'translate' && <span className="flex items-center gap-1.5 squircle-xl border border-line bg-surface px-2 py-1">
                <span aria-hidden className="size-2 rounded-full bg-red-600 dark:bg-red-400" />ใกล้เกิน {safety.pairs.length} คู่
              </span>}
              {fastCount > 0 && <span className="flex items-center gap-1.5 squircle-xl border border-line bg-surface px-2 py-1">
                <span aria-hidden className="size-2 rounded-full bg-yellow-600 dark:bg-yellow-300" />เร็วเกิน {fastCount} ลำ
              </span>}
              {outsideCount > 0 && <span className="flex items-center gap-1.5 squircle-xl border border-line bg-surface px-2 py-1">
                <span aria-hidden className="size-2 rounded-full bg-violet-600 dark:bg-violet-400" />นอกกรอบ {outsideCount} ลำ
              </span>}
            </div>}
            {viewportStatus === 'ready' && !showPlayback && <div className="pointer-events-none absolute left-3 right-32 top-3 grid justify-items-start gap-2 text-[11px] font-semibold">
              <div className="flex flex-wrap gap-2">
                <span className="squircle-xl border border-line bg-surface/95 px-2.5 py-1.5">{oblique ? 'มุมอิสระ' : viewLabels[view]}</span>
                {grid && <span className="squircle-xl border border-line bg-surface/95 px-2.5 py-1.5">
                  {tracing ? 'ตามภาพ' : fixedGridAxis ? 'ยึดกริด' : 'กริด'} {gridLabel} · {gridCoordinate}{snap && ' · ช่องละ ' + gridSnapStep + ' ม.'}
                </span>}
              </div>
              {cameraCue && cameraPractice && <div data-camera-cue className="grid max-w-full gap-1.5 squircle-xl border border-brand-blue bg-surface px-2.5 py-1.5 text-xs font-semibold text-brand-blue sm:absolute sm:-right-29 sm:top-26">
                {lessonReady ? <p className="flex items-center gap-1.5">
                  <CircleCheck aria-hidden size={15} className="shrink-0" />ทำได้แล้ว กดไปต่อในคู่มือ
                </p> : <><div className="flex items-center gap-1.5">
                  <cameraCue.icon aria-hidden size={15} className="shrink-0" />
                  <span className="[@media(pointer:coarse)]:hidden">{cameraCue.mouse}</span>
                  <span className="hidden [@media(pointer:coarse)]:inline">{cameraCue.touch}</span>
                </div>
                <div className="flex items-center gap-2">
                  <progress aria-label="ความคืบหน้าการขยับกล้อง" className="h-1.5 min-w-0 flex-1 accent-brand-blue" max={100} value={cameraPercent} />
                  <span aria-hidden className="tabular-nums">{cameraPercent}%</span>
                  <button type="button" className={control + ' pointer-events-auto min-h-7! whitespace-nowrap px-1.5! text-[10px]!'}
                    aria-expanded={cameraDemo === cameraPractice}
                    aria-label={cameraDemo === cameraPractice ? 'ซ่อนตัวอย่างท่าลาก' : 'ดูตัวอย่างท่าลาก'}
                    onClick={() => setCameraDemo(current => current === cameraPractice ? null : cameraPractice)}>
                    {cameraDemo === cameraPractice ? 'ซ่อน' : 'ตัวอย่าง'}
                  </button>
                </div>
                <div role="status" className="max-w-56 font-medium text-foreground empty:sr-only">{cameraPercent === 100
                  ? 'ถึงมุมที่ต้องการแล้ว ปล่อยมือเพื่อจบการขยับ'
                  : cameraCorrection}</div>
                {cameraDemo === cameraPractice && <CameraGesturePreview action={cameraPractice} />}
                </>}
              </div>}
            </div>}
            {!showPlayback && outline && <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full text-brand-blue"><polygon points={outline} fill="currentColor" fillOpacity=".14" fillRule="evenodd" stroke="currentColor" strokeWidth="2" /></svg>}
            {showPlayback ? <div className="absolute inset-x-2 bottom-2 flex flex-wrap items-center gap-1.5 sm:inset-x-3 sm:bottom-3">
              <button className={control} onClick={togglePlayback} disabled={project.start === project.end}>
                {playing ? <Pause size={14} /> : <Play size={14} />}{playing ? 'พักโชว์' : 'เล่นโชว์'}
              </button>
              <span className="squircle-xl bg-surface px-2.5 py-1.5 text-xs tabular-nums">{((safeFrame - project.start) / project.fps).toFixed(2)} วิ</span>
              {coachOpen && capstoneReview && <span className="squircle-xl bg-surface px-2.5 py-1.5 text-xs font-semibold" role="status">
                {progress?.actions?.includes('play') ? 'ดูครบแล้ว กลับไปตรวจแบบได้' : 'ดูให้จบหนึ่งรอบ แล้วกลับไปตรวจแบบ'}
              </span>}
              <button className={control + ' ml-auto'} onClick={closeShowPlayback}>กลับไปแก้ฉาก</button>
            </div> : command ? <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-center gap-2 squircle-xl bg-surface p-2 text-foreground">
              <span className="px-1 text-xs">{command.duplicatedScene ? 'ย้ายสำเนา ' + command.targets.size + ' ชิ้น' : caption} {command.axis?.toUpperCase() ?? (command.mode === 'scale' ? 'ทุกแกน' : command.mode === 'rotate' ? 'Z' : 'บนระนาบ ' + gridLabels[command.gridAxis])} · {command.input || (command.mode === 'translate' ? transformPreview?.matrix.elements.slice(12, 15).map(value => value.toFixed(2)).join(', ') : command.delta.toFixed(2))}</span>
              {axes.map(item => <button key={item} aria-pressed={command.axis === item} title="กดแกนเดิมอีกครั้งเพื่อปลดล็อก"
                className={control + (command.axis === item ? marked : '')} onClick={() => chooseTransformAxis(item)}>{item.toUpperCase()}</button>)}
              <button className={mainButton} onClick={confirmMotion}>ยืนยัน</button><button className={control} onClick={() => setCommand(null)}>{command.duplicatedScene ? 'วางที่เดิม' : 'ยกเลิก'}</button>
              {command.mode === 'translate' && <>
                {droneCount > 1 && <span role="status" aria-label="ตรวจระยะระหว่างย้าย"
                  className={'basis-full px-1 text-xs font-semibold ' + (safety.pairs.length ? 'text-destructive' : 'text-foreground')}>
                  {safety.pairs.length ? `ใกล้เกิน ${safety.pairs.length} คู่ · ต้องห่างอย่างน้อย ${safetyDistance} ม.` : 'ระยะผ่านเกณฑ์'}
                </span>}
                {!captured && <button className={control + ' hidden [@media(pointer:fine)]:inline-flex'} onClick={() => captureMovePointer(true)}>จับเมาส์</button>}
                <span className="hidden px-1 text-xs text-muted-foreground [@media(pointer:fine)]:inline">กด Shift ค้างเพื่อขยับละเอียด{captured ? ' · ลากต่อได้ที่ขอบจอ' : ' · จับเมาส์เพื่อลากต่อที่ขอบจอ'}</span>
              </>}
            </div> : (currentLedPreview || motionPreview) ? <div data-coach={motionPreview ? 'motionScene' : 'ledScene'} className="absolute inset-x-3 bottom-3 flex flex-wrap items-center gap-1.5" aria-label={motionPreview ? 'ควบคุมตัวอย่างการเคลื่อนไหวในฉาก' : 'ควบคุมตัวอย่างไฟในฉาก'} role="group">
              <span className="pointer-events-none squircle-xl border border-line bg-surface/95 px-2.5 py-1.5 text-xs font-medium tabular-nums">{motionPreview ? 'เฟรมตัวอย่าง' : 'ตัวอย่างไฟเฟรม'} {displayedFrame}{visibleMotionWarning && ' · เตือน' + visibleMotionWarning.kind}</span>
              <button type="button" className={control} disabled={(motionPreview?.start ?? currentLedPreview?.start) === previewEnd} onClick={motionPreview ? toggleMotionPreview : toggleLedPreview}>
                {previewPlayingFrom !== undefined ? <Pause size={14} /> : <Play size={14} />}{previewPlayingFrom !== undefined ? 'พักตัวอย่าง' : 'เล่นตัวอย่าง'}
              </button>
              <button ref={effectPreviewReturn} type="button" className={control} onClick={() => {
                if (motionPreview) setMotionPreview(current => current && { ...current, inScene: false });
                else setLedPreview(current => current && { ...current, inScene: false });
                focusPreview(effectPreviewPanel.current);
              }}>{motionPreview ? 'กลับแผง Motion' : 'กลับแผงไฟ'}</button>
            </div> : <div className="pointer-events-none absolute bottom-3 left-3 squircle-xl border border-line bg-surface/95 px-2.5 py-1.5 text-xs font-medium">{droneCount} ลำ · เลือก {selection.size} · เฟรม {displayedFrame}</div>}
            {viewportStatus === 'loading' && <ViewportSkeleton />}
          </div>
          {focusedWarning && <section data-coach="warningFocus" aria-label="แก้คำเตือนในฉาก" className="grid gap-1.5 border-t border-line bg-surface-2 p-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="font-semibold">คำเตือน{focusedWarning.kind} · {focusedWarning.fraction !== undefined
                ? focusedWarning.fraction === 1 ? 'จุดใกล้สุดอยู่ก่อนเข้าเฟรม ' + focusedWarning.frame
                  : 'จุดใกล้สุดอยู่ราวเฟรม ' + (focusedWarning.frame - 1 + focusedWarning.fraction).toFixed(2)
                : focusedWarning.kind === 'ความเร็ว' ? 'เฟรม ' + (focusedWarning.frame - 1) + '–' + focusedWarning.frame : 'เฟรม ' + focusedWarning.frame}</p>
              <button className={control} aria-label="ปิดรายละเอียดจุดนี้" onClick={() => setWarningFocus(null)}><X size={14} /></button>
            </div>
            {focusedWarning.fraction !== undefined && <p className="text-muted-foreground">สองลำเข้าใกล้กันระหว่างเฟรม เลือกเฟรมด้านล่างเพื่อแก้คีย์ข้างใดข้างหนึ่ง</p>}
            <div className="flex flex-wrap gap-1.5">
              {(focusedWarning.fraction !== undefined || focusedWarning.kind === 'ความเร็ว') &&
                [focusedWarning.frame - 1, focusedWarning.frame].map(target => <button key={target} className={control + (safeFrame === target ? marked : '')} aria-pressed={safeFrame === target} onClick={() => goTo(target)}>เฟรม {target}</button>)}
              {[focusedWarning.id, focusedWarning.other].map(key => {
                const object = project.objects.find(item => item.id === key);
                return object && <button key={object.id} className={control + ' max-w-full whitespace-normal text-left'} onClick={() => {
                  setSelection(new Set([object.id]));
                  setPane('coordinates');
                }}>แก้พิกัด {object.name}</button>;
              })}
            </div>
          </section>}
          <div className="flex flex-wrap items-center justify-between gap-1 border-t border-line px-3 py-2 text-xs text-muted-foreground">
            <span>{project.title}</span><span>{showCameraSample ? 'จุดหัวใจสำหรับฝึกหมุนกล้อง' : tracing ? 'วางจุดภายในขอบภาพ' : placingOnGrid ? 'วางจุดภายในกรอบบิน' : touchSelectActive ? 'ลากนิ้วเดียวเพื่อเลือก ใช้สองนิ้วหมุนหรือซูม' : 'กดล้อเมาส์แล้วลาก หรือใช้สองนิ้วหมุนฉาก'}</span>
            {(tracing || placingOnGrid) && !showPlayback && <button type="button" className={control} aria-keyshortcuts="Escape" onClick={() => {
              setTracing(false);
              setPlacingOnGrid(false);
            }}>หยุดวางจุด</button>}
          </div>
        </section>

        <aside className="min-w-0 overflow-hidden squircle-3xl border border-line bg-surface lg:max-h-[clamp(31rem,64vh,50rem)] lg:overflow-y-auto" aria-label="เครื่องมือและบทฝึก">
          <div className="sticky top-0 z-10 flex flex-wrap gap-1 border-b border-line bg-surface p-2">
            {([['properties','วัตถุ'], ['coordinates','พิกัด'], ['motion','Motion'], ['script','Python'], ['safety','ตรวจแบบ'], ['lesson','บทฝึก']] as const).map(([value,label]) => (
              <button key={value} className={control + (pane === value ? marked : '')} aria-pressed={pane === value}
                onClick={() => { setPane(value); if (value === 'lesson') setCoachOpen(false); if (value !== 'motion') setMotionPreview(null); if (value !== 'properties') setLedPreview(null); }}>{label}</button>
            ))}
          </div>

          {pane === 'properties' && (emptySelection ? <Panel title={emptySelection.name}>
            <NumberField key={emptySelection.id} label="ขนาดที่แสดง" value={emptySelection.length}
              min={.1} max={100} step={.1} onValue={length => changeActive(object => ({ ...object, length }))} />
          </Panel> : <Panel title={active ? active.name : 'จัดวัตถุและวัสดุ'}>
            {active && <>
              <label className="grid gap-1 text-xs text-muted-foreground">ชื่อวัตถุ<input className={field} key={active.id + active.name} defaultValue={active.name} maxLength={80} onBlur={e => {
                const name = e.target.value.trim();
                if (name && name !== active.name) changeActive(o => ({ ...o, name }));
                else e.target.value = active.name;
              }} /></label>
              <label className="grid gap-1 text-xs text-muted-foreground">วัตถุแม่
                <select data-coach="parent" aria-label="วัตถุแม่" className={field} value={active.parent ?? ''} onChange={e => linkParent(e.target.value)}>
                  <option value="">ไม่มี</option>
                  {project.objects.filter(o => canLink(project.objects, active, o.id)).map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
              </label>
              {active.kind === 'bone' && <NumberField label="ความยาวกระดูก (ม.)" value={active.length} min={.1} max={100} step={.1} onValue={length => changeActive(o => ({ ...o, length }))} />}
              <button className={control} onClick={() => setPane('coordinates')}><Crosshair size={15} />แก้พิกัดและการหมุน</button>
            </>}

            {selectedDrones > 0 && project.objects.some(object => object.kind === 'empty') && (
              <label className="grid gap-1 text-xs text-muted-foreground">
                ผูกโดรนที่เลือก {selectedDrones} ลำกับ Empty
                <select aria-label="ผูกโดรนที่เลือกกับ Empty" aria-describedby="lightshow-empty-link-help"
                  className={field} value="" onChange={e => linkSelectedToEmpty(e.target.value)}>
                  <option value="" disabled>เลือก Empty ที่จะควบคุมฝูง</option>
                  {project.objects.filter(object => object.kind === 'empty').map(object => <option key={object.id} value={object.id}>{object.name}</option>)}
                </select>
                <span id="lightshow-empty-link-help">โดรนที่มีวัตถุแม่หรือคีย์ท่าทางจะคงเส้นทางเดิม ลำที่ยังไม่มีทั้งสองอย่างจะขยับตาม Empty ตัวใหม่</span>
              </label>
            )}
            <div data-coach="material" className="grid gap-2 border-t border-line pt-3">
              <h3 data-coach-anchor className="flex items-center gap-2 text-sm font-bold"><Sparkles size={15} />วัสดุ LED</h3>
              <div className="flex flex-wrap gap-2">
                {project.palette.map((color, i) => <button key={i} aria-label={'สีพาเลตต์ ' + color} title={color} className="size-8 squircle-xl border border-line focus-visible:outline-2 focus-visible:outline-brand-blue" style={{ background: color }} onClick={() => { setColorA(color); if (!heartColorCue && step?.showStage !== 'fade') applyColor(color); }} />)}
                <button className={control} disabled={project.palette.length >= 16 || project.palette.includes(colorA)} onClick={() => configure({ palette: [...project.palette, colorA] })}>เก็บสี</button>
                <button className={control} disabled={!project.palette.includes(colorA)} onClick={() => configure({ palette: project.palette.filter(c => c !== colorA) })}>ลบสี</button>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                <label data-coach="colorA" className="grid gap-1">สีหลัก<input type="color" aria-label="สีหลัก" className={field + ' h-9'} value={colorA} onChange={e => setColorA(e.target.value)} /></label>
                <label data-coach="colorB" className="grid gap-1">สีถัดไป<input type="color" aria-label="สีถัดไป" className={field + ' h-9'} value={colorB} onChange={e => setColorB(e.target.value)} /></label>
              </div>
              {liveObject && liveLedColor && <p className="text-xs text-muted-foreground">{liveObject.name} · เฟรม {displayedFrame} · {liveLedColor === ledOff ? 'ไฟดับ' : 'สี ' + liveLedColor}</p>}
              <div className="flex flex-wrap gap-1.5">
                <button className={control} disabled={!ledSelection} onClick={() => applyColor(colorA)}>ลงสีหลัก</button>
                <button className={control} disabled={!ledSelection} aria-label="ปิด LED" onClick={() => {
                  setPlaying(false);
                  setColorMode(true);
                  setChannel('color');
                  put(turnOffLeds(project, selection, safeFrame));
                  setNotice('ปิด LED ' + selectedDrones + ' ลำที่เฟรม ' + safeFrame, 'success');
                }}>ปิด LED{selectedDrones > 1 ? ' ' + selectedDrones + ' ลำ' : ''}</button>
                <button data-coach="ledPin" className={control} disabled={!ledSelection} onClick={() => {
                  setPlaying(false);
                  setColorMode(true);
                  setChannel('color');
                  applyColor(colorA, true);
                  setNotice('ปักคีย์สีเฟรม ' + safeFrame + ' ให้โดรน ' + selectedDrones + ' ลำแล้ว', 'success');
                }}>ปักคีย์สี</button>
                <button className={control} onClick={() => { setColorA(colorB); setColorB(colorA); }}>สลับสี</button>
              </div>
              <fieldset data-coach="ledTiming" className="grid min-w-0 gap-2 squircle-2xl border border-line p-2">
                <legend className="px-1 text-xs font-semibold">ตั้งเวลาเปิดไฟ</legend>
                <div data-coach-anchor className="grid grid-cols-2 gap-2">
                  <FrameTimeField coach="ledCueTime" label="เวลาที่สว่างเต็มที่ (วิ)" frame={cueFrame} start={project.start} end={project.end} fps={project.fps} onFrame={setLedCueFrame} />
                  <FrameTimeField coach="ledCueFade" label="ระยะไล่ไฟ (วิ)" frame={cueDuration} start={0} end={frameLimit} fps={project.fps} onFrame={setLedCueDuration} />
                  <NumberField label="เฟรมที่สว่างเต็มที่" value={cueFrame} min={project.start} max={project.end} onValue={setLedCueFrame} />
                  <NumberField label="ระยะไล่ไฟ (เฟรม)" value={cueDuration} min={0} max={frameLimit} onValue={setLedCueDuration} />
                </div>
                <p className="text-xs text-muted-foreground" aria-live="polite">{cueStart === cueFrame
                  ? 'ติดทันทีที่เฟรม ' + cueFrame
                  : 'เริ่มไล่ที่เฟรม ' + cueStart + ' · สว่างเต็มที่เฟรม ' + cueFrame + ' · ' + ((cueFrame - cueStart) / project.fps).toFixed(2) + ' วิ'}</p>
                <div className="flex flex-wrap gap-1.5">
                  <button data-coach="ledCueSave" className={control} disabled={!ledSelection || colorA === ledOff} onClick={() => {
                    goTo(cueFrame);
                    setColorMode(true);
                    setChannel('color');
                    put(fadeLedInByFrame(project, selection, cueFrame, colorA, cueDuration));
                    setLedCueFrame(null);
                    setLedCueDuration(null);
                    setNotice('บันทึกเวลาเปิดไฟ ' + selectedDrones + ' ลำที่เฟรม ' + cueFrame, 'success');
                  }}>บันทึกเวลาเปิดไฟ</button>
                  {ledCueFrame !== null && cueFrame !== safeFrame && <button className={control} onClick={() => setLedCueFrame(null)}>ใช้เฟรมปัจจุบัน</button>}
                </div>
              </fieldset>
              <div className="grid grid-cols-[1fr_auto] items-end gap-2">
                <div data-coach="fadeRange"><NumberField label="ไล่สีถึงเฟรม" value={fadeEnd} min={project.start} max={project.end} onValue={setFadeEnd} /></div>
                <button data-coach="fadeApply" className={control} disabled={!ledSelection} onClick={fade}>ไล่สี · Fade to</button>
                <p className="col-span-2 text-xs text-muted-foreground">ถ้าลำนั้นไม่มีคีย์สีหลังเฟรมนี้ จะคงสีปลายทางไปจนจบโชว์</p>
              </div>
              <details data-coach="ledEffects" className="grid gap-2 border-t border-line pt-2 sm:open:block" open>
                <summary data-coach-anchor className="cursor-pointer text-sm font-bold">เอฟเฟกต์ LED</summary>
                <div className="mt-2 grid gap-2">
                  <label className="grid gap-1 text-xs">เอฟเฟกต์
                    <select data-coach="ledKind" aria-label="เอฟเฟกต์ LED" className={field} value={led.effect} onChange={e => {
                      const effect = e.target.value as LedSettings['effect'];
                      const spatial = effect === 'gradient' || effect === 'reveal';
                      setLed({ ...led, effect, step: spatial ? led.step : led.step || 5 });
                    }}>
                      <option value="gradient">Gradient · ไล่สีตามตำแหน่ง</option>
                      <option value="reveal">ทยอยเปิดไฟ</option>
                      <option value="chase">Chase / Ripple · ไฟวิ่ง</option>
                      <option value="cycle">RGB Cycle · วนสีในพาเลตต์</option>
                      <option value="sparkle">Sparkle · ระยิบระยับ</option>
                      <option value="random">Random LED · สุ่มเปิดปิด</option>
                    </select>
                  </label>
                  {['gradient','reveal','chase'].includes(led.effect) && <label data-coach="ledDirection" className="grid gap-1 text-xs">ทิศทาง
                    <select aria-label="ทิศทางเปิดไฟ" className={field} value={led.order} onChange={e => setLed({ ...led, order: e.target.value as LedSettings['order'] })}>
                      <option value="-z">บนลงล่าง</option><option value="z">ล่างขึ้นบน</option>
                      <option value="x">ซ้ายไปขวา (X)</option><option value="-x">ขวาไปซ้าย (X)</option>
                      <option value="y">ตามแกน +Y</option><option value="-y">ตามแกน −Y</option>
                    </select>
                  </label>}
                  <div className="grid grid-cols-2 gap-2">
                    <NumberField label="เฟรมจบเอฟเฟกต์" value={ledEffectEnd} min={project.start} max={project.end} onValue={setLedEffectEnd} />
                    <div data-coach="ledSpacing">
                      <NumberField label={['gradient','reveal','chase'].includes(led.effect) ? 'เว้นเฟรมระหว่างลำ' : 'เปลี่ยนทุกกี่เฟรม'} value={led.step} min={['gradient','reveal'].includes(led.effect) ? 0 : 1} max={120} onValue={step => setLed({ ...led, step })} />
                    </div>
                    {['gradient','reveal'].includes(led.effect) && <NumberField coach="ledFade" label="ค่อย ๆ สว่าง (เฟรม)" value={led.fade} min={0} max={120} onValue={fade => setLed({ ...led, fade })} />}
                    {['sparkle','random'].includes(led.effect) && <NumberField label="โอกาสติด (%)" value={led.chance * 100} min={0} max={100} onValue={chance => setLed({ ...led, chance: chance / 100 })} />}
                  </div>
                  <p className="text-xs text-muted-foreground">{ledSelection ? 'ใช้เฟรมปัจจุบันเป็นจุดเริ่ม สีดำคือดับไฟ' : 'เลือกโดรนในฉากหรือจากรายการวัตถุเพื่อเริ่มตั้งเอฟเฟกต์'}</p>
                  {ledSelection && <div className="grid gap-1 squircle-xl bg-surface-2 p-2 text-xs">
                    <p className="font-semibold">เฟรม {ledStart}–{ledEffectEnd} · {selectedDrones} ลำ</p>
                    <p className="break-words text-muted-foreground">{selectedLedDrones.slice(0, 3).map(drone => drone.name).join(', ')}
                      {selectedDrones > 3 && ' และอีก ' + (selectedDrones - 3) + ' ลำ'}</p>
                    {replacedLedKeys > 0 && <p className="text-muted-foreground">ถ้ากดใช้ จะเขียนทับคีย์สีเดิม {replacedLedKeys} คีย์ในช่วงนี้</p>}
                    {!ledFits && <>
                      <p>{minimumLedEnd > frameLimit
                        ? 'ช่วงที่ต้องใช้เกินขีดจำกัดของฉาก ลองลดจำนวนเฟรมระหว่างลำหรือลดเวลาค่อย ๆ สว่าง'
                        : ledEffectEnd > project.end
                          ? 'เฟรมจบเอฟเฟกต์เกินเฟรมสุดท้ายของฉาก (' + project.end + ')'
                          : 'จังหวะนี้ต้องใช้ถึงเฟรม ' + minimumLedEnd + ' เป็นอย่างน้อย'}</p>
                      {minimumLedEnd <= frameLimit && <button data-coach="ledRange" type="button" className={control + ' justify-self-start'} onClick={extendLedRange}>
                        {minimumLedEnd > project.end ? 'ขยายฉากถึงเฟรม ' : 'ใช้เฟรมจบ '}{minimumLedEnd}
                      </button>}
                    </>}
                  </div>}
                  {currentLedPreview && <div data-coach="ledPreview" ref={effectPreviewPanel} tabIndex={-1} className="grid gap-2 squircle-xl border border-line bg-surface-2 p-2 focus-visible:outline-2 focus-visible:outline-brand-blue" role="group" aria-label="แผงตัวอย่างไฟ">
                    <p data-coach-anchor className="text-xs" role="status" aria-live={previewPlayingFrom !== undefined ? 'off' : 'polite'}>ตัวอย่างไฟ เฟรม {currentLedPreview.frame} จากช่วง {currentLedPreview.start}–{currentLedPreview.end}</p>
                    <input type="range" className="w-full accent-brand-blue" aria-label="เลื่อนเฟรมตัวอย่างไฟ"
                      min={currentLedPreview.start} max={currentLedPreview.end}
                      value={currentLedPreview.frame}
                      onKeyDown={event => {
                        if (event.key !== 'Escape') return;
                        event.preventDefault();
                        event.stopPropagation();
                        closeLedPreview();
                      }}
                      onChange={event => seekLedPreview(+event.target.value)} />
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" className={control} disabled={currentLedPreview.start === currentLedPreview.end} onClick={toggleLedPreview}>
                        {previewPlayingFrom !== undefined ? <Pause size={14} /> : <Play size={14} />}{previewPlayingFrom !== undefined ? 'พักตัวอย่าง' : 'เล่นตัวอย่าง'}
                      </button>
                      <button type="button" className={control} onClick={() => {
                        setLedPreview(current => current && { ...current, inScene: true });
                        focusPreview(effectPreviewReturn.current);
                      }}>ดูในฉาก</button>
                    </div>
                    <LedPreviewTable result={currentLedPreview.result} selected={currentLedPreview.selected} cues={currentLedPreview.cues}
                      chase={led.effect === 'chase'} frame={currentLedPreview.frame} onFrame={seekLedPreview} />
                    <button className={control + ' justify-self-start'} onClick={closeLedPreview}>ปิดตัวอย่างไฟ</button>
                  </div>}
                  <div className="flex flex-wrap gap-1.5">
                    <button data-coach="ledPreset" className={control} disabled={!ledSelection} onClick={() => {
                      const fade = Math.max(1, Math.round(project.fps / 4));
                      const step = Math.max(1, Math.round(project.fps / 5));
                      setLed({ ...led, effect: 'reveal', order: '-z', step, fade });
                      setLedEffectEnd(Math.min(project.end, ledEndRequired(safeFrame, selectedDrones, { effect: 'reveal', step, fade })));
                    }}>ตั้งค่าเปิดไฟจากบนลงล่าง</button>
                    <button data-coach="ledPreviewStart" ref={ledPreviewButton} className={control} disabled={!ledSelection || !ledFits || ledPracticePreviewBlocked} onClick={() => {
                      const preview = createLedPreview();
                      if (!preview) return;
                      setMotionPreview(null);
                      setPlaying(false);
                      setColorMode(true);
                      setLedPreview(preview);
                    }}>ดูตัวอย่างไฟ</button>
                    <button data-coach="ledApply" className={mainButton} disabled={!ledSelection || !ledFits || ledPracticeApplyBlocked} onClick={() => {
                      const preview = currentLedPreview ?? createLedPreview();
                      if (!preview) return;
                      setPlaying(false);
                      setColorMode(true);
                      put(preview.result);
                      if (teachingLedEffect) markLessonAction(teachingLedEffect === 'gradient' ? 'previewLed' : 'previewReveal');
                      setChannel('color');
                      setNotice('ใช้เอฟเฟกต์ LED กับ ' + selectedDrones + ' ลำ · เฟรม ' + preview.start + '–' + preview.end, 'success');
                    }}>ใช้เอฟเฟกต์ LED</button>
                  </div>
                  <div className="grid gap-1.5 border-t border-line pt-2">
                    <div className="flex flex-wrap gap-1.5">
                      <button data-coach="ledClear" className={control} disabled={!hasSelectedLedKeys} onClick={() => deleteAllKeys('color')}>ล้างคีย์สี</button>
                      <button className={control} disabled={!canClearAndDarken} onClick={() => deleteAllKeys('dark')}>ล้างคีย์สีและดับไฟ</button>
                    </div>
                    {hasSelectedLedKeys && <p className="text-xs text-muted-foreground">ล้างคีย์สีจะหยุดการเปลี่ยนสีและเก็บสีที่เห็นในเฟรมปัจจุบันไว้</p>}
                  </div>
                </div>
              </details>
            </div>
            <div data-coach="formation" className="grid gap-2 border-t border-line pt-3">
              <h3 className="flex items-center gap-2 text-sm font-bold"><Box size={15} />รูปทรงสำเร็จ</h3>
              <label className="grid gap-1 text-xs text-muted-foreground">รูปทรง
                <select data-coach="formationShape" aria-label="รูปทรง" value={shape} className={field} onChange={e => setShape(e.target.value as typeof shape)}>
                  <option value="row">แถวตรง</option><option value="ring">วงแหวน</option><option value="sphere">ทรงกลม 3 มิติ</option>
                </select>
              </label>
              <div className="grid grid-cols-3 gap-2">
                <NumberField coach="formationCount" label="จำนวนจุด" value={count} min={1} max={objectLimit} onValue={setCount} />
                <NumberField coach="formationSize" label={shape === 'row' ? 'ระยะ (ม.)' : 'รัศมี (ม.)'} value={formationSize} min={.1} max={100} step={.1} onValue={setFormationSize} />
                <NumberField coach="formationHeight" label={shape !== 'sphere' && gridAxis === 'z' ? 'สูง Z' : 'จุดกลาง Z'} value={shapeHeight} min={volume.min[2]} max={volume.max[2]} step={.1} onValue={setHeight} />
              </div>
              {shape !== 'sphere' && <p className="text-xs text-muted-foreground">กริด {gridLabel} · {gridAxisLabel} = {Number(shapePlane.offset.toFixed(3))} ม.</p>}
              <button data-coach="formationAdd" className={control} disabled={!mounted} onClick={() =>
                append('drone', formation(shape, count, formationSize, shapeHeight, shapePlane))
              }>เพิ่มจุดตามรูปทรง</button>
            </div>

          </Panel>)}

          {pane === 'coordinates' && <Panel title="พิกัดและการหมุน" target="coordinates">
            {active && moveTarget ? <>
              <p className="text-xs text-muted-foreground">{active.name} · พิกัด{active.parent ? 'เทียบกับวัตถุแม่' : 'โลก'} · เฟรม {displayedFrame}</p>
              <button data-coach="poseKey" className={control + ' justify-self-start'} aria-keyshortcuts="I" disabled={previewing} onClick={pinPose}>
                <Diamond size={14} aria-hidden />ปักคีย์ท่าทาง
              </button>
              {previewing && <p className="text-xs font-semibold text-brand-blue">กำลังแสดงพิกัดในฉาก</p>}
              {transformChannels.filter(key => key !== 'scale' || active.kind !== 'bone').map(key => (
                <fieldset key={key} data-coach={key + 'Values'} className="grid grid-cols-3 gap-2 border-b border-line pb-2">
                  <legend className="pb-1 text-xs font-semibold">{labels[key]} {key === 'rotation' ? '(องศา)' : key === 'position' ? '(ม.)' : ''}</legend>
                  {axes.map((axis, i) => <NumberField key={active.id + axis} label={labels[key] + ' ' + axis.toUpperCase()} min={key === 'scale' ? .01 : -1000} max={key === 'scale' ? 100 : 1000} step={.01} readOnly={previewing} value={moveTarget[key][i] * (key === 'rotation' ? 180 / Math.PI : 1)} onValue={v => setTransform(key, i, v)} />)}
                </fieldset>
              ))}
            </> : <p className="text-xs text-muted-foreground">เลือกวัตถุจากฉากหรือตารางก่อนแก้พิกัด</p>}
            <div className="max-h-64 overflow-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <caption className="pb-1 text-left text-xs text-muted-foreground">พิกัดโลก (ม.)</caption>
                <thead className="sticky top-0 bg-surface"><tr><th scope="col" className="py-1">วัตถุ</th>{axes.map(a => <th scope="col" className="text-right" key={a}>{a.toUpperCase()}</th>)}</tr></thead>
                <tbody>{visualProject.objects.map(o => <tr key={o.id} className={'border-t border-line ' + (selection.has(o.id) ? 'text-brand-blue' : '')}>
                  <th scope="row" className="max-w-28 truncate py-1 font-medium"><button className="w-full truncate text-left hover:underline" title={o.name} onClick={e => select(o.id, multiSelect || e.shiftKey)}>{o.name}</button></th>
                  {worldPositions?.get(o.id)?.elements.slice(12, 15).map((v, i) => <td key={i} className="pl-1 text-right">{Number(v.toFixed(3))}</td>)}
                </tr>)}</tbody>
              </table>
            </div>
          </Panel>}

          {pane === 'motion' && <Panel title="แอนิเมชันตามรูปแบบ RCSA" target="motion">
            <label className="grid gap-1 text-xs text-muted-foreground">เอฟเฟกต์
              <select data-coach="motionKind" aria-label="เอฟเฟกต์การเคลื่อนไหว" className={field} value={effect.kind} onChange={e => {
                setEffect({ ...effect, kind: e.target.value as MotionEffect['kind'] });
                if (wingPractice) setMotionPreview(current => current && { ...current, viewed: false, frame: current.start, playingFrom: undefined });
              }}>
                <option value="sine">Sine Wave · คลื่น</option><option value="bird">Bird Flap · กระพือปีก</option>
              </select>
            </label>
            <p className="text-xs leading-5 text-muted-foreground">{effect.kind === 'sine' ? 'จุดขึ้นลงเป็นคลื่นตามตำแหน่งแกน X' : 'จุดที่อยู่ไกลจากกลางฝูงขยับขึ้นลงมากขึ้น'} เครื่องมือสร้างคีย์ตำแหน่งให้วัตถุที่เลือก</p>
            <label className="flex items-start gap-2 text-xs">
              <input type="checkbox" className="mt-0.5 accent-brand-blue" checked={effect.followPath ?? false}
                onChange={event => setEffect({ ...effect, followPath: event.target.checked })} />
              ซ้อนบนเส้นทางเดิม
            </label>
            <div className="grid grid-cols-2 gap-2">
              <NumberField coach="motionFrames" label="จำนวนช่วงเฟรม" value={effect.frames} min={1} max={180} onValue={frames => setEffect({ ...effect, frames })} />
              <NumberField coach="motionAmplitude" label="แอมพลิจูด" value={effect.amplitude} min={0} max={10} step={.1} onValue={amplitude => setEffect({ ...effect, amplitude })} />
              <NumberField coach="motionCycles" label="จำนวนรอบ" value={effect.cycles} min={.25} max={10} step={.25} onValue={cycles => setEffect({ ...effect, cycles })} />
              <NumberField label="กระจายคลื่น" value={effect.spread} min={0} max={5} step={.01} onValue={spread => setEffect({ ...effect, spread })} />
            </div>
            <p className="text-xs font-semibold">ช่วงเอฟเฟกต์ เฟรม {motionStart}–{motionEnd}</p>
            {motionPreview && motionPreviewFrame !== null ? <div data-coach="motionView" ref={effectPreviewPanel} tabIndex={-1} className="grid gap-2 squircle-xl border border-line bg-surface-2 p-2 focus-visible:outline-2 focus-visible:outline-brand-blue" role="group" aria-label="แผงตัวอย่างการเคลื่อนไหว">
              <label data-coach-anchor className="grid gap-1 text-xs text-muted-foreground">เฟรมตัวอย่าง {motionPreviewFrame}
                <input type="range" aria-label="เลื่อนเฟรมตัวอย่างการเคลื่อนไหว" min={Math.min(motionStart, motionPreviewFrame)}
                  max={Math.max(motionEnd, motionPreviewFrame)} value={motionPreviewFrame} className="accent-brand-blue"
                  onChange={e => {
                    setPreviewWarning(null);
                    const frame = +e.target.value;
                    setMotionPreview({ ...motionPreview, frame, playingFrom: undefined, viewed: motionPreview.viewed || frame > motionPreview.start });
                  }} />
              </label>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className={control} disabled={motionStart === motionEnd} onClick={toggleMotionPreview}>
                  {previewPlayingFrom !== undefined ? <Pause size={14} /> : <Play size={14} />}{previewPlayingFrom !== undefined ? 'พักตัวอย่าง' : 'เล่นตัวอย่าง'}
                </button>
                <button type="button" className={control} onClick={() => {
                  setMotionPreview(current => current && { ...current, inScene: true });
                  focusPreview(effectPreviewReturn.current);
                }}>ดูในฉาก</button>
              </div>
              <div className="flex flex-wrap gap-2">
                <button data-coach="motionApply" className={mainButton} disabled={!motionProject || !motionAvailable || wingMotionBlocked || capstoneWaveBlocked ||
                  Boolean(coachOpen && !motionPreview.viewed &&
                    ((wingPractice === effect.kind && wingGroupSelected) || (step?.showStage === 'wave' && ringSelected)))} onClick={() => {
                  if (!motionProject) return;
                  if (coachOpen && wingPractice === effect.kind && wingGroupSelected && motionPreview.viewed && effect.amplitude > 0 &&
                      motionProject.objects.some((object, index) => object.kind === 'drone' && object !== project.objects[index])) {
                    markLessonAction(effect.kind === 'bird' ? 'applyBird' : 'applySine');
                  }
                  put(motionProject);
                }}>ใช้กับวัตถุที่เลือก</button>
                <button className={control} onClick={() => setMotionPreview(null)}>ยกเลิกตัวอย่าง</button>
              </div>
              {motionProject && <MotionPreviewSafety project={motionProject} start={motionCheckStart} end={motionCheckEnd} onLocate={locateMotionWarning} onResult={setMotionSafety} />}
            </div> : <button data-coach="motionPreviewStart" className={mainButton} disabled={!motionAvailable || wingMotionBlocked || capstoneWaveBlocked} onClick={() => { setPlaying(false); setLedPreview(null); setMotionPreview({ start: safeFrame, frame: safeFrame }); }}><WandSparkles size={15} />ดูตัวอย่าง</button>}
            <p className="text-xs leading-5 text-muted-foreground">{effect.followPath
              ? 'โดรนจะยังเคลื่อนตามเส้นทางเดิม พร้อมขยับขึ้นลงระหว่างทาง'
              : 'เอฟเฟกต์จะแทนที่การเคลื่อนไหวในช่วงนี้ แล้วกลับสู่เส้นทางเดิมในเฟรมถัดไป'} ย้อนกลับด้วย Undo ได้</p>
          </Panel>}

          {pane === 'safety' && <Panel title="Empty · พื้นที่บิน" target="safety">
            <p className="text-xs leading-5 text-muted-foreground">กรอกระยะจากจุดศูนย์กลางต่อหนึ่งด้าน เช่น X = 50 จะครอบตั้งแต่ −50 ถึง +50 เมตร</p>
            <div className="grid grid-cols-3 gap-2">
              {axes.map((axis, i) => (
                <NumberField key={axis} coach={extentTargets[i]} label={extentLabels[i]} value={volume.max[i]} min={.5} max={axis === 'z' ? 1000 : 500} step={.1}
                  onValue={value => configure({ safety: withFlightExtent(project.safety, axis, value) })} />
              ))}
            </div>
            <dl className="grid gap-1 squircle-xl bg-surface-2 p-2 text-xs tabular-nums" aria-label="ขอบกรอบบิน">
              {axes.map((axis, i) => <div key={axis} className="flex justify-between gap-2">
                <dt className="font-semibold">{axis.toUpperCase()}</dt>
                <dd>{volume.min[i]} ถึง +{volume.max[i]} ม.</dd>
              </div>)}
            </dl>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(safetyLabels) as (keyof typeof safetyLabels)[]).map(key => (
                <NumberField key={key} label={safetyLabels[key]} value={project.safety[key]} step={.01} min={.01} max={100}
                  onValue={value => configure({ safety: { ...project.safety, [key]: value } })} />
              ))}
            </div>
            <button data-coach="safetyCheck" className={mainButton} disabled={checking || !droneCount} onClick={() => runCheck(true)}><ShieldCheck size={15} />{checking ? 'กำลังตรวจ…' : 'ตรวจทั้งช่วงเฟรม'}</button>

            <p className="text-xs leading-5 text-muted-foreground">แดงพร้อมเส้นเชื่อมคือคู่ที่ใกล้กันเกินไป เหลืองคือบินเร็วเกิน ม่วงคือออกนอกกรอบ</p>
            {report && !visibleReport && <p className="text-xs text-muted-foreground">กำลังอัปเดตผลตรวจตามฉากล่าสุด</p>}
            {visibleReport && <SafetyReport project={project} report={visibleReport} onLocate={locateWarning} />}
          </Panel>}

          {pane === 'script' && <Panel title="เขียนโชว์ด้วย Python">
            <div className="grid gap-1.5 squircle-xl border border-line bg-surface-2 p-2">
              <label className="grid gap-1 text-xs font-semibold">ตัวอย่าง Python
                <select className={field} value={scriptExample} onChange={event => setScriptExample(event.target.value as typeof scriptExample)}>
                  {Object.entries(scriptExamples).map(([id, example]) => <option key={id} value={id}>{example.title}</option>)}
                </select>
              </label>
              <p className="text-xs leading-5 text-muted-foreground">{selectedScriptExample.tip}</p>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className={control} onClick={loadScriptExample}>{scriptExample === 'heart' ? 'โหลดตัวอย่างหัวใจพร้อม Empty' : 'โหลดตัวอย่างนี้'}</button>
                {canRestoreScript && <button type="button" className={control} onClick={() => {
                  setDraft(beforeScriptExample.draft);
                  setBeforeScriptExample(null);
                  setScriptError(null);
                }}>คืนโค้ดก่อนโหลดตัวอย่าง</button>}
              </div>
            </div>
            <textarea ref={scriptEditor} aria-label="โค้ด Blender Python" aria-invalid={Boolean(scriptError)} aria-describedby={scriptError ? 'lightshow-script-error' : undefined}
              className={field + ' min-h-72 w-full resize-y font-mono text-xs leading-5'} wrap="off" spellCheck={false} value={source} maxLength={32000}
              onChange={event => { setDraft(event.target.value); setScriptError(null); }}
              onKeyDown={event => {
                if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                  event.preventDefault();
                  runScript();
                }
              }} />
            {scriptError && <div className="grid gap-2 squircle-xl border border-line bg-surface-2 p-2 text-xs">
              <p role="alert" id="lightshow-script-error">{scriptError.message}</p>
              {scriptError.line !== undefined && <button className={control + ' justify-self-start'} onClick={() => focusScriptLine(scriptError.line!)}>ไปที่บรรทัด {scriptError.line}</button>}
            </div>}
            {draftSaveFailed && draft !== null && <p role="status" className="text-xs text-muted-foreground">เก็บร่างโค้ดในเบราว์เซอร์ไม่ได้ คัดลอกโค้ดไว้ก่อนปิดหน้านี้</p>}
            <p className="text-xs leading-5 text-muted-foreground"><code>drone.parent = formation</code> ผูกโดรนกับ Empty ส่วน <code>keyframe_insert</code> เก็บท่าหรือสีที่แต่ละเฟรม โหลดตัวอย่างแล้วกดรันเพื่อเปลี่ยนกลุ่มจากโค้ดในฉาก</p>
            <div className="flex flex-wrap gap-1.5">
              <button className={mainButton} aria-keyshortcuts="Control+Enter Meta+Enter" onClick={runScript}>รันโค้ดในฉาก</button>
            </div>
            {scriptDrones > 0 && <div className="grid gap-1.5 squircle-xl bg-surface-2 p-2">
              <p role="status" className="text-xs font-semibold">ผลล่าสุดในฉาก · โดรนจากโค้ด {scriptDrones} ลำ</p>
              <button type="button" className={control + ' justify-self-start'} onClick={() => {
                setFrame(project.start);
                openShowPlayback();
              }}><Play size={14} aria-hidden />เล่นโชว์จากฉาก</button>
            </div>}
          </Panel>}

          {pane === 'lesson' && <Panel title="เส้นทางเรียนทำโดรนแปรอักษร">
            {practiceDraft && !workDraft && <button type="button" className={control + ' justify-self-start'} onClick={() => returnToPractice()}>
              เปิดฉากฝึกที่พักไว้
            </button>}
            <LessonCatalog completed={completedLessons} current={progress ?? mostRecentPractice?.progress ?? null} drafts={lessonDrafts} disabled={!mounted}
              onStart={chooseLesson} onResume={resumeLesson} />
            <LessonInsights data={insights} onChange={enabled => setInsights(current => ({ ...current, enabled }))} />
            <details className="border-t border-line pt-2 text-xs leading-5 text-muted-foreground">
              <summary className="cursor-pointer font-semibold text-foreground">เทียบคำสั่งกับ RCSA บน Blender</summary>
              <ul className="mt-2 grid gap-1">
                <li><b>RCSA Tool</b> → Create Drone, Rename, Add Pictures, Set Keyframe</li>
                <li><b>Light Effects</b> → Apply Color, Fade to, Separate Materials, Bloom</li>
                <li><b>Sine Wave / Bird Flap</b> → สร้างคีย์เฟรมการขยับจากค่าที่ตั้ง</li>
                <li><b>Safety Check</b> → Check Distance, Check Speed, Check Area Flight</li>
              </ul>
              <p className="mt-2">ชื่อเมนูอ้างอิงจาก RCSA Drone Show Beginner 5.4.34 ในไฟล์ของชมรม รุ่นนี้ระบุ Blender 5.1 ในข้อมูลส่วนเสริม</p>
              <Link className="mt-2 block font-semibold text-brand-blue hover:underline" href="/docs/dronelightshow/rcsa-addon">ดูคู่มือติดตั้งส่วนเสริมของชมรม</Link>
            </details>
          </Panel>}
        </aside>
      </div>

      <Timeline shortcuts={timelineShortcuts} project={project} object={active} selection={selection} frame={safeFrame} playing={playing} onPlay={togglePlayback}
        heartMoveFrames={coachOpen && heartGroupSelected && !lessonReady ? heartMoveFrames : undefined}
        onFrame={goTo} onSettings={configure} mode={keyUnderPlayhead.source?.key.interpolation ?? (effectiveChannel === 'color' ? 'linear' : interpolation)}
        keyOwner={heartGroupSelected && effectiveChannel === 'color' && keyUnderPlayhead.source ? 'หัวใจทั้ง 10 ลำ' : keyUnderPlayhead.source?.object.name} onMode={keyInterpolation}
        channel={effectiveChannel} onChannel={setChannel} onSelectObject={key => select(key)} canPaste={Boolean(clipboard)}
        onKeyframe={pinTimelineKey} onCopy={copyKey} onPaste={pasteKey} onDelete={deleteFrameKeys} onDeleteAll={() => deleteAllKeys()} onMove={moveKeys} />
      <div className={notice
        ? (progress && coachOpen ? 'right-3 top-3 ' : 'bottom-3 left-3 ') + 'pointer-events-none fixed z-40 flex max-w-[calc(100%-1.5rem)] items-center gap-2 squircle-xl border border-line bg-surface px-3 py-2 text-sm shadow-lg'
        : 'sr-only'}>
        <span role="status" aria-atomic="true">{notice?.message}</span>
        {notice && <button ref={noticeClose} className={control + ' pointer-events-auto'} aria-label="ปิดข้อความ" onClick={() => setNotice('')}><X size={14} /></button>}
      </div>

      <dialog ref={dialog} onClose={() => setInfo(null)} className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[min(28rem,calc(100%-2rem))] overflow-y-auto overscroll-contain squircle-3xl border border-line bg-surface p-5 text-foreground shadow-xl backdrop:bg-black/50" aria-labelledby="studio-dialog-title">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="studio-dialog-title" className="text-lg font-extrabold">{info === 'keys' ? 'คีย์ลัดในตัวจำลอง' : info === 'blender' ? 'นำโชว์ไปเปิดใน Blender' : info === 'lesson' ? lessons[lessonChoice].title : info === 'rename' ? 'ตั้งชื่อโดรนหลายลำ' : 'สร้างโปรเจกต์ใหม่'}</h2>
          <button className={control} aria-label="ปิดหน้าต่าง" onClick={() => setInfo(null)}><X size={16} /></button>
        </div>
        {info === 'keys' && <ShortcutGuide initialGroup={shortcutGuide.group} />}
        {renamePlan && <form className="grid gap-3" onSubmit={event => {
          event.preventDefault();
          if (!renamePlan.size) return;
          let changed = 0;
          const objects = project.objects.map(object => {
            const name = renamePlan.get(object.id);
            if (!name || name === object.name) return object;
            changed++;
            return { ...object, name };
          });
          if (changed) put({ ...project, objects });
          setNotice(changed ? 'ตั้งชื่อใหม่ ' + changed + ' ลำ' : 'ชื่อที่เลือกตรงกับตัวอย่างแล้ว', 'success');
          setInfo(null);
        }}>
          <label className="grid gap-1 text-sm font-medium">คำขึ้นต้นชื่อ
            <input ref={dronePrefixInput} className={field} maxLength={64} value={dronePrefix} onChange={event => setDronePrefix(event.target.value)} />
          </label>
          <p className="text-xs text-muted-foreground">เรียงเลขตามรายการวัตถุ ถ้าชื่อซ้ำกับวัตถุอื่น ระบบจะข้ามเลขนั้น</p>
          {renamePlan.size > 0 && <ul aria-label="ตัวอย่างชื่อใหม่" className="grid gap-1 squircle-xl bg-surface-2 p-2 text-sm">
            {[...renamePlan].slice(0, 4).map(([key, name]) => <li key={key} className="break-all">{name}</li>)}
            {renamePlan.size > 4 && <li className="text-xs text-muted-foreground">และอีก {renamePlan.size - 4} ลำ</li>}
          </ul>}
          <button className={mainButton + ' justify-self-start'} type="submit" disabled={!renamePlan.size}>ตั้งชื่อ {selectedDrones} ลำ</button>
        </form>}
        {info === 'blender' && <>
          <p className="mb-3 text-sm font-semibold">โดรน {droneCount} ลำ · เฟรม {project.start}–{project.end} · {project.fps} FPS</p>
          <ol className="grid list-decimal gap-2 ps-5 text-sm leading-6 text-muted-foreground">
            <li>ดาวน์โหลด <code>drone-show.py</code> แล้วเปิดไฟล์ใหม่ใน Blender 4.5 LTS</li>
            <li>ไปที่แท็บ <b>Scripting</b> ด้านบน แล้วกด <b>Open</b> ในช่อง <b>Text Editor</b> เพื่อเปิดไฟล์ที่ดาวน์โหลด</li>
            <li>กด <b>Run Script</b> เพื่อเพิ่มชุดโดรนลงฉาก จากนั้นไปที่ <b>Layout</b> แล้วกดเล่นใน Timeline เพื่อดูโชว์</li>
            <li>เลือก <b>File → Save As</b> เพื่อเก็บฉากเป็นไฟล์ <code>.blend</code></li>
          </ol>
          <p className="mt-3 text-xs leading-5 text-muted-foreground">สคริปต์ตั้ง Solid ให้แสดงสีไฟตามเฟรมให้อัตโนมัติ ดูไฟผ่าน Material Preview ได้ด้วย กด Run Script แต่ละครั้งจะเพิ่มชุดโดรนอีกชุด</p>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">ไฟล์นี้ใช้แก้ฉากต่อใน Blender ถ้าจะส่งงาน ให้ตรวจรูปแบบไฟล์กับผู้จัดกิจกรรม</p>
          <div className="mt-3 grid gap-2 squircle-xl border border-line bg-surface-2 p-2.5 text-xs">
            <p role="status">{!droneCount ? 'ยังไม่มีโดรนในฉาก'
              : checking ? 'กำลังตรวจฉาก…'
              : !visibleReport ? 'ต้องตรวจความเร็วก่อนดาวน์โหลด'
              : visibleReport.counts['ความเร็ว'] ? 'พบโดรนบินเร็วเกินเกณฑ์ ' + visibleReport.counts['ความเร็ว'] + ' จุด เปิดผลตรวจเพื่อดูเฟรมที่ต้องแก้'
              : visibleReport.total ? 'ผ่านเกณฑ์ความเร็ว · มีคำเตือนอื่น ' + visibleReport.total + ' จุด'
              : 'ผ่านเกณฑ์ตรวจแบบ พร้อมดาวน์โหลด'}</p>
            {droneCount > 0 && !visibleReport && !checking && <button type="button" className={control + ' justify-self-start'} onClick={() => runCheck(true)}>ตรวจฉากตอนนี้</button>}
          </div>
          {visibleReport?.total ? <button type="button" className={control + ' mt-3'} onClick={() => { setInfo(null); openSafetyPanel(); }}>
            เปิดผลตรวจแบบ
          </button> : null}
          <button className={mainButton + ' mt-4'} disabled={!project.objects.length || (droneCount > 0 && (!visibleReport || visibleReport.counts['ความเร็ว'] > 0))} onClick={() => { try { download('drone-show.py', exportBlender(project)); markLessonAction('export'); } catch { setNotice('สร้างสคริปต์ไม่สำเร็จ ลองลดช่วงเฟรมก่อนส่งออก'); } }}><ArrowDownToLine size={15} />ดาวน์โหลดสคริปต์ Blender</button>
        </>}
        {(info === 'new' || info === 'lesson') && <>
          <p className="text-sm leading-6 text-muted-foreground">{info === 'lesson'
            ? chosenLessonDraft
              ? 'เรียนต่อจากฉากและขั้นที่บันทึกไว้ได้ หากเริ่มบทนี้ใหม่ ฉากฝึกของบทนี้จะเริ่มจากตัวอย่างเดิม'
              : 'ระบบเก็บงานหลักและฉากฝึกของแต่ละบทไว้ในเครื่อง สลับบทแล้วกลับมาเรียนต่อจากขั้นเดิมได้'
            : 'ฉากปัจจุบันจะถูกแทนที่ ดาวน์โหลด JSON เพื่อเก็บสำเนาก่อน หรือกดย้อนกลับหลังเริ่มใหม่ได้'}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className={control} onClick={() => download('drone-show.json', JSON.stringify(project), 'application/json')}>{info === 'lesson' ? 'ดาวน์โหลดฉากที่เปิดอยู่' : 'ดาวน์โหลดงานเดิม'}</button>
            {info === 'lesson' ? chosenLessonDraft ? <>
              <button className={mainButton} onClick={() => returnToPractice(lessonChoice)}>เรียนบทนี้ต่อ</button>
              <button className={control} onClick={() => download('drone-practice.json', JSON.stringify(chosenLessonDraft.project), 'application/json')}>ดาวน์โหลดฉากฝึกที่พักไว้</button>
              <button className={control} onClick={() => beginLesson(lessonChoice)}>เริ่มบทนี้ใหม่</button>
            </> : <button className={mainButton} onClick={() => beginLesson(lessonChoice)}>เริ่ม {lessons[lessonChoice].title}</button> : <>
              <button className={mainButton} onClick={() => { replace(blankProject); setInfo(null); }}>เริ่มฉากเปล่า</button>
              <button className={control} onClick={() => { replace(demoProject()); selectView('perspective'); setGrid(true); setInfo(null); }}>เปิดตัวอย่างหัวใจ</button>
            </>}
          </div>
        </>}
      </dialog>
    </main>
  );
}
