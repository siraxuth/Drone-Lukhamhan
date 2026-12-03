import { blankProject, evaluate, formation, heart, newObject, sampleColor, sampleTransform, setKey, validateProject, wings, workPlaneHeight, type MotionEffect, type ShowObject, type ShowProject, type Vec, type WorldAxis } from './project';
import type { CameraPractice, View } from './Viewport';

export type LessonTarget = 'view' | 'viewport' | 'sphere' | 'move' | 'rotate' | 'scale' | 'objects' | 'undo' | 'redo' |
  'select' | 'touchSelect' | 'selectionShape' | 'duplicateObject' | 'deleteObject' | 'positionValues' | 'rotationValues' | 'scaleValues' |
  'grid' | 'gridPlane' | 'gridVisible' | 'gridOffset' | 'gridPlace' | 'coordinates' | 'poseKey' | 'material' | 'timeline' | 'playhead' | 'firstFrame' | 'timelinePlay' | 'timelineMulti' | 'safety' |
  'reference' | 'referenceExample' | 'referenceOpacity' | 'referencePlane' | 'referenceDepth' | 'referenceVisibility' | 'trace' |
  'formation' | 'formationShape' | 'formationCount' | 'formationSize' | 'formationHeight' | 'formationAdd' |
  'safetyX' | 'safetyY' | 'safetyZ' | 'safetyCheck' | 'safetyLead' | 'warningFocus' | 'fps' | 'startFrame' | 'endFrame' | 'showDuration' |
  'motionFrames' | 'motionCycles' | 'colorA' | 'colorB' |
  'empty' | 'parent' | 'bone' | 'motion' | 'motionKind' | 'motionAmplitude' | 'motionPreviewStart' | 'motionView' | 'motionScene' | 'motionApply' |
  'ledEffects' | 'ledKind' | 'ledDirection' | 'ledSpacing' | 'ledFade' | 'ledPreset' | 'ledRange' | 'ledPreviewStart' | 'ledPreview' | 'ledScene' | 'ledEarly' | 'ledLate' | 'ledApply' |
  'ledDrone' | 'ledClear' | 'ledTiming' | 'ledCueTime' | 'ledCueFade' | 'ledCueSave' | 'ledPin' | 'fadeRange' | 'fadeApply' | 'showPlayback' | 'save' | 'export';
export type LessonAction = CameraPractice | 'orbit' | 'placeFixedGrid' | 'play' | 'undo' | 'redo' | 'save' | 'export' | 'deleteKey' | 'box' | 'lasso' | 'deleteObjects' | 'previewLed' | 'previewReveal' | 'pinWingPose' | 'playWingPose' | 'applyBird' | 'applySine';
type Context = {
  project: ShowProject;
  view: View;
  oblique: boolean;
  visibleGridAxis?: WorldAxis;
  fixedGridAxis?: WorldAxis;
  active?: ShowObject;
  frame: number;
  checked: boolean;
  actions: readonly LessonAction[];
};
export type LessonStep = {
  title: string;
  camera?: CameraPractice;
  motion?: MotionEffect['kind'];
  heartColorCue?: { frame: number; color: string };
  heartGroup?: true;
  ledEffect?: 'gradient' | 'reveal';
  showStage?: 'fade' | 'wave';
  instructions: readonly string[];
  touchInstructions?: readonly string[];
  touchTarget?: LessonTarget;
  selectionPractice?: 'box' | 'lasso';
  ringHeight?: 6 | 9;
  success: string;
  hint: string;
  target: LessonTarget;
  check: (context: Context) => boolean;
};

const near = (a: number, b: number) => Math.abs(a - b) < .01;
const drones = (project: ShowProject) => project.objects.filter(object => object.kind === 'drone');
const matchesPoint = (object: ShowObject, point: Vec) => object.transform.position.every((value, index) => near(value, point[index]));
function heartSlots(project: ShowProject) {
  const worlds = evaluate(project.objects, project.start);
  const points = drones(project).map(object => ({
    object, position: worlds.get(object.id)!.elements.slice(12, 15),
  }));
  const at = (x: number, y: number, z: number) => points.find(({ position }) =>
    near(position[0], x) && near(position[1], y) && near(position[2], z))?.object;
  const exact = heart.map(([x, y, z]) => at(x, y, z));
  if (exact.every(Boolean) || points.length < heart.length) return exact;

  // A complete heart keeps the same shape when an Empty places it away from the origin.
  const [tipX, tipY, tipZ] = heart[0];
  for (const { position } of points) {
    const offsetX = position[0] - tipX, offsetY = position[1] - tipY, offsetZ = position[2] - tipZ;
    const group: ShowObject[] = [];
    for (const [x, y, z] of heart) {
      const object = at(x + offsetX, y + offsetY, z + offsetZ);
      if (!object) break;
      group.push(object);
    }
    if (group.length === heart.length) return group;
  }
  return exact;
}
export const heartPointStatus = (project: ShowProject) => heartSlots(project).map(Boolean);
export const heartTip = (project: ShowProject) => heartSlots(project)[0];
const wingMotionPoints = { bird: [3, 6], sine: [1, 4, 5] } as const;
export function wingMotionGroup(project: ShowProject, kind: MotionEffect['kind']) {
  const objects = drones(project);
  return wingMotionPoints[kind].map(index => objects.find(object => matchesPoint(object, wings[index])));
}
export function heartDrones(project: ShowProject) {
  return heartSlots(project).filter(drone => drone !== undefined);
}
export function heartCueCatchup(group: readonly ShowObject[]) {
  const [tip, ...rest] = group;
  if (group.length !== heart.length || !tip?.keys.color.length) return;
  const keys = tip.keys.color;
  const targets = rest.filter(drone => {
    const track = drone.keys.color;
    if (!track.length) return drone.color.toLowerCase() === '#ff3e94';
    if (track.length === 1 && track[0].frame === 1 && track[0].value.toLowerCase() === '#ff3e94' &&
        track[0].interpolation === 'linear' && !track[0].fadeIn && keys[0].frame > 1 &&
        keys[0].value.toLowerCase() === '#ff3e94') return true;
    if (track.length >= keys.length) return false;
    return track.every(key => keys.some(cue =>
      cue.frame === key.frame && cue.value.toLowerCase() === key.value.toLowerCase() &&
      cue.interpolation === key.interpolation && cue.fadeIn === key.fadeIn));
  });
  if (targets.length) return { keys, targets: new Set(targets.map(drone => drone.id)) };
}
function everyHeartDrone(project: ShowProject, check: (drone: ShowObject) => boolean) {
  const objects = heartDrones(project);
  return objects.length === heart.length && objects.every(check);
}
export const heartMovePairs = [[1, 3], [21, 23]] as const;
export function heartMoveProgress(group: readonly ShowObject[]) {
  return heartMovePairs.map(([from, to]) => {
    const moved: string[] = [], remaining: string[] = [], missing: string[] = [], overlapping: string[] = [];
    for (const drone of group) {
      const source = hasColor(drone, from);
      const destination = hasColor(drone, to);
      (source && destination ? overlapping : source ? remaining : destination ? moved : missing).push(drone.name);
    }
    return { from, to, moved, remaining, missing, overlapping };
  });
}
const hasColor = (object: ShowObject | undefined, end: number, value?: string) =>
  Boolean(object?.keys.color.some(key => key.frame === end && (!value || key.value.toLowerCase() === value)));
const linked = (project: ShowProject, kind: 'empty' | 'bone') =>
  drones(project).some(object => project.objects.some(parent => parent.id === object.parent && parent.kind === kind));
export const wingPoseBones = (project: ShowProject) =>
  project.objects.filter(o => o.kind === 'bone' && project.objects.some(child => child.kind === 'drone' && child.parent === o.id));
export const hasWingPoseKeys = (bone: ShowObject) =>
  bone.keys.rotation.some(k => k.frame === 1) && bone.keys.rotation.some(k => k.frame === 21) &&
  !near(sampleTransform(bone, 1).rotation[1], sampleTransform(bone, 21).rotation[1]);
const hasPracticeRing = (project: ShowProject, z: number) => {
  const points = drones(project);
  return formation('ring', 8, 5, z).every(position => points.some(point => matchesPoint(point, position)));
};
export function tracePointCount(project: ShowProject) {
  const points: Vec[] = [];
  for (const object of drones(project)) {
    const position = object.transform.position;
    if (near(position[1], 0) && !points.some(point => matchesPoint(object, point))) points.push(position);
    if (points.length === 3) break;
  }
  return points.length;
}
const action = (kind: LessonAction) => (context: Context) => context.actions.includes(kind);
export function seesHeartReveal(project: ShowProject, frame: number) {
  const group = heartSlots(project);
  const tip = group[0];
  return Boolean(tip && sampleColor(tip, frame, project.start) === '#000000' &&
    [group[4], group[6]].some(drone => drone && sampleColor(drone, frame, project.start) !== '#000000'));
}
export function heartRevealFrames(project: ShowProject) {
  const group = heartDrones(project);
  if (group.length !== heart.length) return;
  const [tip] = group;
  const lit = group.map(drone => drone.keys.color.find(key => key.value.toLowerCase() !== '#000000')?.frame ?? Infinity);
  const early = Math.min(lit[4], lit[6]);
  const end = lit[0];
  if (early < end && end <= project.end && seesHeartReveal(project, early) &&
      group.every(drone => sampleColor(drone, end, project.start) !== '#000000') &&
      sampleColor(tip, early, project.start) === '#000000') return { early, end };
}

export const lessons = {
  controls: {
    title: 'รู้จักฉากและคีย์ลัด',
    summary: 'หมุนกล้อง เพิ่มจุด ย้าย หมุน ย่อขยาย และย้อนกลับ',
    steps: [
      { title: 'หมุนดูฉากจากมุมอื่น', target: 'viewport', camera: 'introOrbit',
        instructions: ['กดล้อเมาส์ค้างแล้วลากบนรูปหัวใจ ถ้าใช้จอสัมผัสให้ลากสองนิ้วพร้อมกัน', 'ลองลากสั้น ๆ ได้หลายครั้งจนแถบเต็ม แล้วสังเกตว่ามุมของรูปหัวใจเปลี่ยนไปอย่างไร'],
        success: 'หมุนเห็นหัวใจจากอีกมุมแล้ว', hint: 'ลากพื้นที่ว่างรอบปุ่ม X Y Z ที่มุมขวาบน หรือกด Tab ไปที่ตัวชี้แกนแล้วใช้ลูกศร ถ้าใช้เมาส์ซ้ายในฉากให้กด Alt ค้าง', check: action('introOrbit') },
      { title: 'เพิ่ม Sphere ลำแรก', target: 'sphere',
        instructions: ['กด Shift+A หรือปุ่ม Sphere', 'เลือกจุดจากฉากหรือชื่อในรายการ จุดหนึ่งจุดแทนไฟของโดรนหนึ่งลำ'],
        touchInstructions: ['แตะ “Sphere” เพื่อเพิ่มจุดแรก จุดหนึ่งจุดแทนไฟของโดรนหนึ่งลำ'],
        success: 'มี Sphere ในฉากและเลือกจุดนั้นอยู่', hint: 'จุดใหม่อยู่บนระนาบที่เขียนไว้บนป้ายในฉาก เช่น กริด XY · Z = 2 ม.', check: c => c.active?.kind === 'drone' },
      { title: 'ย้ายไป X = 2 เมตร', target: 'move',
        instructions: ['ขณะเลือกจุด กด G → X → 2 → Enter', 'ถ้าใช้จอสัมผัส เปิดแท็บพิกัดแล้วกรอก 2 ในช่องตำแหน่ง X'],
        touchTarget: 'positionValues', touchInstructions: ['กรอก 2 ในช่องตำแหน่ง X แล้วแตะนอกช่อง จุดจะขยับไปทางขวา'],
        success: 'จุดแรกมีตำแหน่ง X = 2', hint: 'ลองกด G แล้วขยับเมาส์ เปิดแท็บพิกัดเพื่อดูตัวเลขขณะย้าย กด Esc ถ้ายังไม่อยากวางจุด', check: c => near(drones(c.project)[0]?.transform.position[0] ?? 0, 2) },
      { title: 'หมุนวัตถุ 45 องศา', target: 'rotate',
        instructions: ['กด R → Z → 4 → 5 → Enter หรือเปิดแท็บพิกัดแล้วกรอก 45 ในช่องหมุน Z', 'Sphere กลมจึงดูหมุนยาก ให้ดูช่ององศาเพื่อยืนยัน'],
        touchTarget: 'rotationValues', touchInstructions: ['กรอก 45 ในช่องหมุน Z แล้วแตะนอกช่อง จุดกลมดูหมุนยาก ให้ดูตัวเลของศาเพื่อยืนยัน'],
        success: 'จุดที่เลือกหมุนแกน Z 45°', hint: 'R ใช้หมุนวัตถุ กดล้อเมาส์ค้างจะหมุนกล้อง', check: c => Boolean(c.active && near(sampleTransform(c.active, c.frame).rotation[2], Math.PI / 4)) },
      { title: 'ขยายจุดให้เห็นง่าย', target: 'scale',
        instructions: ['กด S → 2 → Enter แล้วดูขนาดเปลี่ยน', 'ถ้าใช้จอสัมผัส เปิดแท็บพิกัด ใส่ 2 ในช่องขนาด X, Y และ Z'],
        touchTarget: 'scaleValues', touchInstructions: ['กรอก 2 ให้ครบทั้งขนาด X, Y และ Z แล้วแตะนอกช่อง จุดจะใหญ่ขึ้นเท่ากันทุกด้าน'],
        success: 'จุดที่เลือกมีขนาด 2 เท่า', hint: 'เครื่องมือขนาดปรับวัตถุในฉาก ระยะตรวจใช้ตำแหน่งศูนย์กลางจุด', check: c => Boolean(c.active && sampleTransform(c.active, c.frame).scale.every(size => near(size, 2))) },
      { title: 'ทำสำเนาแล้วแยกจุด', target: 'objects',
        instructions: ['กด Shift+D แล้วกด Y → 3 → Enter เพื่อวางสำเนาลึกไป 3 เมตร', 'ถ้าใช้จอสัมผัส กดทำสำเนาในรายการวัตถุ แล้วกรอกตำแหน่ง Y เป็น 3 ในแท็บพิกัด'],
        touchTarget: 'duplicateObject', touchInstructions: ['แตะ “ทำสำเนา” เพื่อสร้างจุดอีกลำจากจุดที่เลือก'],
        success: 'มีสองจุดและจุดหนึ่งอยู่ที่ Y = 3', hint: 'กดมุมบนเพื่อเห็นว่าจุดที่มองด้านหน้าเหมือนอยู่ทับกัน แท้จริงอยู่คนละตำแหน่งบนแกน Y', check: c => drones(c.project).length >= 2 && drones(c.project).some(o => near(o.transform.position[1], 3)) },
      { title: 'ย้อนการแก้ไขแล้วทำซ้ำ', target: 'undo',
        instructions: ['กดปุ่มย้อนกลับหรือ Ctrl/⌘+Z แล้วสังเกตว่าจุดล่าสุดกลับตำแหน่งเดิม', 'กดทำซ้ำ หรือ Ctrl/⌘+Shift+Z เพื่อคืนการแก้ไข'],
        touchInstructions: ['แตะ “ย้อนกลับ” แล้วดูจุดกลับตำแหน่งเดิม จากนั้นแตะ “ทำซ้ำ” เพื่อคืนตำแหน่งล่าสุด'],
        success: 'ลองทั้งย้อนกลับและทำซ้ำแล้ว', hint: 'การเลื่อนกล้องไม่เปลี่ยนพิกัด จึงใช้ Undo กับการแก้ฉากเท่านั้น', check: c => action('undo')(c) && action('redo')(c) },
      { title: 'ลากกรอบเลือกจุด', target: 'viewport', selectionPractice: 'box', instructions: ['กด Esc เพื่อเข้าโหมดเลือก แล้วตั้งวิธีลากเลือกเป็นลากกรอบ', 'กดเมาส์ซ้ายค้างแล้วลากกรอบครอบจุด ปล่อยเมาส์เพื่อเลือก'], touchInstructions: ['ใช้นิ้วเดียวลากกรอบครอบจุด แล้วปล่อยนิ้วเพื่อเลือก'], success: 'เลือกจุดด้วยกรอบแล้ว', hint: 'กด Shift ค้างเพื่อเพิ่มจุดเข้ากลุ่มเดิม บนจอสัมผัสเปิดลากเลือกด้วยนิ้วแล้วลากนิ้วเดียว', check: action('box') },
      { title: 'วาดบ่วงรอบจุด', target: 'viewport', selectionPractice: 'lasso', instructions: ['เปลี่ยนจากลากกรอบเป็นลากบ่วงอิสระ', 'ลากเมาส์ซ้ายวาดรอบจุดที่ต้องการ แล้วปล่อยเพื่อปิดบ่วง'], touchInstructions: ['ใช้นิ้วเดียววาดเส้นรอบจุดที่ต้องการ แล้วปล่อยนิ้วเพื่อปิดบ่วง'], success: 'เลือกจุดด้วยบ่วงแล้ว', hint: 'บนจอสัมผัสเปิดลากเลือกด้วยนิ้ว วาดเส้นรอบจุดแล้วปล่อยนิ้ว', check: action('lasso') },
      { title: 'ลบจุดที่เลือก', target: 'viewport', touchTarget: 'deleteObject', instructions: ['ดูจำนวนจุดที่เลือกใต้ฉาก แล้วกด Delete', 'ถ้าลบผิด กด Ctrl/⌘+Z เพื่อเรียกจุดกลับมา'], touchInstructions: ['แตะ “ลบ” ในรายการวัตถุ จุดที่เลือกจะหายไป หากลบผิดให้แตะ “ย้อนกลับ”'], success: 'ลบวัตถุที่เลือกแล้ว', hint: 'ปุ่มลบในรายการวัตถุใช้แทนปุ่ม Delete ได้', check: action('deleteObjects') },
      { title: 'หมุนกล้องไปด้านข้าง', target: 'viewport', camera: 'orbitSide',
        instructions: ['กดล้อเมาส์ลงค้าง แล้วลากซ้ายหรือขวาในฉาก', 'ลากต่อให้แถบในฉากเต็ม กล้องจะหันไปประมาณ 15°'],
        success: 'กล้องหันออกด้านข้างแล้ว', hint: 'ลากพื้นที่ว่างรอบตัวชี้แกนไปทางซ้ายหรือขวา หรือโฟกัสตัวชี้แกนแล้วกดลูกศรซ้ายหรือขวา', check: action('orbitSide') },
      { title: 'ยกมุมกล้องขึ้น', target: 'viewport', camera: 'orbitUp',
        instructions: ['กดล้อเมาส์ค้าง แล้วลากเมาส์ลงจนแถบเต็ม', 'จะเห็นพื้นกริดมากขึ้น เหมือนยกกล้องขึ้นเหนือฉาก'],
        success: 'มุมกล้องสูงขึ้นอย่างน้อย 10°', hint: 'ลากพื้นที่ว่างรอบตัวชี้แกนลง หรือกดลูกศรขึ้นที่ตัวชี้แกน ถ้ากล้องอยู่บนสุด ให้ลดมุมลงก่อนแล้วลองอีกครั้ง', check: action('orbitUp') },
      { title: 'เลื่อนฉากข้าง ๆ', target: 'viewport', camera: 'panCamera',
        instructions: ['กด Shift กับล้อเมาส์ค้าง แล้วลากสั้น ๆ', 'สังเกตว่าทั้งกรอบเลื่อนบนจอโดยยังเห็นจากด้านเดิม'],
        success: 'จุดที่กล้องมองเลื่อนแล้ว', hint: 'ที่ตัวชี้แกนกด Shift พร้อมลูกศร บนจอสัมผัสให้ลากนิ้วเดียว', check: action('panCamera') },
      { title: 'ซูมเข้าให้เห็นใกล้ขึ้น', target: 'viewport', camera: 'zoomCamera',
        instructions: ['วางเมาส์บนฉาก แล้วหมุนล้อไปข้างหน้า', 'ดูช่องกริดขยาย ถ้าใช้จอสัมผัส ให้ถ่างสองนิ้วออกจากกัน'],
        success: 'กล้องซูมเข้าแล้ว', hint: 'ที่ตัวชี้แกนกดบวกเพื่อซูมเข้า กดลบเพื่อซูมออก ปุ่มจัดมุมพากลับไปเห็นภาพรวม', check: action('zoomCamera') },
      { title: 'กลับมุมบน', target: 'view',
        instructions: ['กด Z ที่ตัวชี้แกนมุมขวาบน หรือกด Numpad 7', 'ดูป้ายกริด XY ในฉาก มุมนี้ใช้จัดตำแหน่งซ้าย–ขวาและหน้า–หลัง'],
        touchInstructions: ['แตะเมนู “มุมมอง 3 มิติ” แล้วเลือก “มุมบน · +Z”', 'ดูป้ายกริด XY มุมนี้ใช้จัดตำแหน่งซ้าย–ขวาและหน้า–หลัง'],
        success: 'อยู่มุมบนและเห็นกริด XY', hint: 'ถ้าไม่มีแป้นตัวเลข ให้เลือก “มุมบน · +Z” ในเมนูมุมมอง 3 มิติ', check: c => c.view === 'top' && !c.oblique && c.visibleGridAxis === 'z' },
    ] satisfies LessonStep[],
  },
  heart: {
    title: 'หัวใจ 10 จุดและไฟ LED',
    summary: 'วางรูปจากพิกัด ตั้งคีย์สี เล่น และตรวจระยะ',
    steps: [
      { title: 'ตั้งมุมมองจากด้านหน้า', target: 'view', instructions: ['เลือก “มุมหน้า · −Y” หรือกด Numpad 1', 'ดูป้ายกริด XZ ในฉาก เราจะวางรูปหัวใจซ้าย–ขวาตาม X และขึ้น–ลงตาม Z'], success: 'อยู่มุมหน้าและเห็นกริด XZ', hint: 'กด −Y ที่ตัวชี้แกนมุมขวาบน หรือเลือก “XZ · มองตาม Y” ในช่องระนาบกริด', check: c => c.view === 'front' && !c.oblique && c.visibleGridAxis === 'y' },
      { title: 'วางปลายหัวใจ', target: 'sphere', instructions: ['กด Sphere หรือ Shift+A', 'ในแท็บพิกัด ตั้ง X = 0, Y = 0, Z = 2'], success: 'มีจุดที่ (0, 0, 2)', hint: 'Sphere ลำแรกในมุมหน้าถูกวางตรงพิกัดนี้ได้ทันที', check: c => Boolean(heartTip(c.project)) },
      { title: 'วางให้ครบหัวใจ', target: 'coordinates', instructions: ['เปิดตารางพิกัด แล้วดูแถวที่ระบุ “จุดถัดไป”', 'กด Sphere แล้วกรอก X และ Z ตามแถวนั้นในแท็บพิกัด ตั้ง Y เป็น 0 ทุกจุด'], success: 'วางครบทั้ง 10 จุดตามตารางหัวใจ', hint: 'ถ้าจุดยังไม่ถูกนับ ให้เทียบทั้ง X, Y และ Z ถ้าอยากดูรูปที่เสร็จแล้ว กดเติมจุดที่เหลือให้ครบ', check: c => heartPointStatus(c.project).every(Boolean) },
      { title: 'ใส่สีชมพูที่เฟรม 1', target: 'material', heartGroup: true, heartColorCue: { frame: 1, color: '#ff3e94' }, instructions: ['เลือกโดรนทั้ง 10 ลำในรูปหัวใจ', 'ที่เฟรม 1 เลือกสีชมพู #ff3e94 แล้วกด “ปักคีย์สี”'], success: 'หัวใจทั้ง 10 ลำมีคีย์สีชมพูที่เฟรม 1', hint: 'จุดที่ดูเป็นสีชมพูอาจยังไม่มีคีย์สี กด “ปักคีย์สี” แล้วดูหมุดที่เฟรม 1 ในแถวสี LED', check: c => everyHeartDrone(c.project, drone => hasColor(drone, 1, '#ff3e94')) },
      { title: 'เปลี่ยนเป็นสีฟ้าในสองวินาที', target: 'timeline', heartColorCue: { frame: 21, color: '#3ccaff' }, heartGroup: true, instructions: ['คงการเลือกทั้งรูปไว้ ไปที่เฟรม 21', 'เลือกสีฟ้า #3ccaff แล้วกด “ปักคีย์สี”'], success: 'หัวใจทั้งรูปมีคีย์สีฟ้าที่เฟรม 21', hint: 'ที่ 10 FPS เฟรม 1 ถึง 21 ห่างกัน 20 ช่วงเฟรม หรือ 2 วินาที', check: c => everyHeartDrone(c.project, drone => hasColor(drone, 21, '#3ccaff')) },
      { title: 'ตรวจระยะของรูปหัวใจ', target: 'safety', instructions: ['เปิดตรวจแบบ แล้วกดตรวจทั้งช่วงเฟรม', 'อ่านค่าระยะใกล้สุดในผลตรวจ หัวใจตามตารางมีระยะใกล้สุด 2 เมตร'], success: 'ตรวจฉากล่าสุดแล้วและไม่พบคำเตือน', hint: 'ถ้ามีจุดซ้อน ให้เลือกผลเตือนเพื่อไปยังจุดและแก้พิกัด แล้วกดตรวจใหม่', check: c => c.checked },
      { title: 'เล่นแอนิเมชันจากต้น', target: 'timeline', instructions: ['กดเฟรมแรก แล้วกดเล่นหรือ Space', 'สังเกตว่าหัวใจทั้งรูปค่อย ๆ เปลี่ยนจากชมพูเป็นฟ้า'], success: 'ลองเล่นไทม์ไลน์แล้ว', hint: 'ลากแถบเฟรมกลับมาที่ 1 และ 21 เพื่อเทียบสีสองจังหวะได้', check: action('play') },
      { title: 'คัดลอกคีย์สีไปใช้เฟรมอื่น', target: 'timeline', heartGroup: true, instructions: ['คลิกหมุดสี LED ที่เฟรม 21 โดยเลือกหัวใจทั้งรูปอยู่', 'กดคัดลอกคีย์ ไปเฟรม 31 แล้วกดวางคีย์'], success: 'หัวใจทั้งรูปมีคีย์สีฟ้าที่เฟรม 31', hint: 'ก่อนคัดลอก ต้องเลือกทั้งแถวสี LED และเฟรมที่มีหมุด', check: c => everyHeartDrone(c.project, drone => hasColor(drone, 31, '#3ccaff')) },
      { title: 'เลื่อนคีย์สีให้ช้าลง', target: 'timeline', heartGroup: true, instructions: ['จับหมุดสี LED ที่เฟรม 31 แล้วลากไปทางขวา', 'ปล่อยเมื่อป้ายระบุเฟรม 41 หรือคลิกหมุดแล้วกรอก 41 ในช่องย้ายคีย์ไปเฟรม'], success: 'คีย์สีฟ้าย้ายจากเฟรม 31 ไปเฟรม 41', hint: 'ถ้าปลายทางมีคีย์ของแทร็กนั้นอยู่แล้ว ให้เลือกเฟรมว่าง', check: c => everyHeartDrone(c.project, drone => hasColor(drone, 41, '#3ccaff') && !hasColor(drone, 31)) },
      { title: 'ลองค้างสีไว้ก่อนเปลี่ยน', target: 'timeline', heartGroup: true, instructions: ['เลือกคีย์สี LED เฟรม 1', 'ในช่วงเปลี่ยนค่า เลือกค้างค่า แล้วเลื่อนดูเฟรมก่อน 21 เพื่อเทียบกับตอนใช้แบบสม่ำเสมอ'], success: 'คีย์สีของทั้ง 10 ลำที่เฟรม 1 ตั้งเป็นค้างค่า', hint: 'ตัวเลือกนี้มีผลจากคีย์ที่เลือกไปถึงคีย์ถัดไป', check: c => everyHeartDrone(c.project, drone => drone.keys.color.some(key => key.frame === 1 && key.interpolation === 'hold')) },
      { title: 'ลบคีย์ที่ใช้ทดลอง', target: 'timeline', heartGroup: true, instructions: ['เลือกหมุดสี LED เฟรม 41 แล้วกดลบคีย์', 'ตรวจว่าเฟรม 1 และ 21 ยังอยู่ หากกดผิดใช้ Ctrl/⌘+Z'], success: 'คีย์ทดลองถูกลบและคีย์เดิมยังอยู่', hint: 'ลบคีย์มีผลกับช่องที่เลือก ส่วนปุ่มลบในรายการวัตถุจะลบจุดทั้งลำ', check: c => action('deleteKey')(c) && everyHeartDrone(c.project, drone => !hasColor(drone, 41) && hasColor(drone, 1) && hasColor(drone, 21)) },
      { title: 'เลื่อนจังหวะไฟทั้งช่วง', target: 'timelineMulti', heartGroup: true,
        instructions: ['เลือกหมุด LED ทั้งสอง หรือใช้ปุ่มช่วยเลือกเหนือไทม์ไลน์', 'ย้ายให้หมุด 1 ไป 3 และหมุด 21 ไป 23 ทั้ง 10 ลำ'],
        success: 'ทั้ง 10 ลำมีคีย์ LED ที่เฟรม 3 และ 23',
        hint: 'ถ้าใช้เมาส์ กด Shift พร้อมคลิกเพื่อเลือกเพิ่ม แล้วกด G พิมพ์ 2 และ Enter ได้',
        check: c => heartMoveProgress(heartDrones(c.project)).every(pair => pair.moved.length === heart.length) },
    ] satisfies LessonStep[],
  },
  spatial: {
    title: 'จากภาพต้นแบบเป็นรูปสามมิติ',
    summary: 'แนบภาพ วางทับภาพ จัดตามกริด และรวมกลุ่มด้วย Empty',
    steps: [
      { title: 'แนบภาพอ้างอิง', target: 'referenceExample', instructions: ['กด “ใช้ภาพตัวอย่างหัวใจ” หรืออัปโหลดภาพจากเครื่อง', 'ภาพจะขึ้นในฉาก ให้ใช้เป็นแบบวางจุดโดรน'], success: 'มีภาพอ้างอิงที่เปิดแสดงอยู่', hint: 'ถ้าจะวาดรูปให้ราบเมื่อมองจากด้านบน ให้เลือก XY ในช่องระนาบภาพ', check: c => Boolean(c.project.reference?.visible) },
      { title: 'ลดความทึบเพื่อเห็นจุดที่วาง', target: 'referenceOpacity', instructions: ['กรอก 0.35 ในช่องความทึบ แล้วกด Enter หรือแตะนอกช่อง', 'ภาพจะจางลงเพื่อให้เห็นจุดที่วางทับได้ง่ายขึ้น'], success: 'ตั้งความทึบภาพไว้ที่ 0.35', hint: 'ค่า 0 ทำให้ภาพโปร่งใส ส่วน 1 ทำให้ภาพทึบเต็มที่', check: c => Boolean(c.project.reference?.visible && near(c.project.reference.opacity, .35)) },
      { title: 'วางจุดทับภาพ', target: 'trace', instructions: ['กด “คลิกวางตามภาพ” เพื่อหันฉากเข้าหาภาพ', 'วางสามจุดบนรูป เช่น ขอบซ้าย ขอบขวา และปลายหัวใจ'], success: 'มีจุดสามตำแหน่งบนระนาบ Y = 0', hint: 'ถ้าแตะแล้วจุดไม่ขึ้น ให้ลองเลือกตำแหน่งภายในขอบภาพ', check: c => tracePointCount(c.project) === 3 },
      { title: 'ซ่อนภาพแล้วตรวจจุดที่วาง', target: 'referenceVisibility', instructions: ['กด “ซ่อนภาพ” แล้วดูจุดที่วางไว้ในฉาก', 'ถ้าจะดูภาพอีกครั้ง กด “แสดงภาพ”'], success: 'ซ่อนภาพแล้วและจุดที่วางยังอยู่', hint: 'ใช้ซ่อนภาพเมื่อวางเสร็จ ถ้ากดเอาภาพออกจะต้องแนบไฟล์ใหม่', check: c => c.project.reference?.visible === false && drones(c.project).length >= 3 },
      { title: 'วางวงแหวนชั้นแรก', target: 'formation', ringHeight: 6, instructions: ['ใช้กริด XY วางวงแหวน 8 จุด รัศมี 5 เมตร ที่ความสูง 6 เมตร'], success: 'ได้วงแหวน 8 จุดที่ความสูง 6 เมตร', hint: 'กริด XY ทำให้วงแหวนนอนราบ เหมือนวางบนพื้นชั้นที่ยกขึ้นมา', check: c => hasPracticeRing(c.project, 6) },
      { title: 'ซ้อนวงแหวนชั้นที่สอง', target: 'formation', ringHeight: 9, instructions: ['ใช้วงแหวน 8 จุด รัศมี 5 เมตรเหมือนเดิม เปลี่ยนความสูงเป็น 9 เมตร'], success: 'ได้วงแหวนสองชั้น สูง 6 และ 9 เมตร', hint: 'หมุนกล้องด้วยล้อเมาส์หรือลากสองนิ้วเพื่อดูช่องว่างระหว่างชั้น', check: c => hasPracticeRing(c.project, 6) && hasPracticeRing(c.project, 9) },
      { title: 'ยึดกริดแล้ววางจุดจากมุมเฉียง', target: 'grid', instructions: ['ในช่องระนาบกริด เลือก “XY · มองตาม Z” แล้วกรอกระนาบ Z เป็น 12', 'กดวางบนกริด'], success: 'วางจุดที่ Z = 12 จากมุมเฉียงแล้ว', hint: 'เลือกชื่อระนาบเพื่อให้กริดอยู่ที่เดิมขณะหมุน ถ้าเลือก “ตามมุมมอง” กริดจะเปลี่ยนได้เมื่อหันไปมองอีกด้าน', check: c => c.oblique && c.visibleGridAxis === 'z' && c.fixedGridAxis === 'z' && near(workPlaneHeight(c.project), 12) && c.active?.kind === 'drone' && near(c.active.transform.position[2], 12) && action('placeFixedGrid')(c) },
      { title: 'ผูกโดรนกับ Empty', target: 'empty', instructions: ['กด Empty เพื่อเพิ่มจุดยึด จากนั้นเลือกจุดโดรนหนึ่งจุด', 'เปิดแผงวัตถุ แล้วเลือก Empty_01 ในช่องวัตถุแม่ ลองย้าย Empty เพื่อดูว่าจุดที่ผูกไว้ตามไปด้วย'], success: 'มีโดรนผูกกับ Empty หนึ่งลำขึ้นไป', hint: 'ถ้าต้องการคัดลอกทั้งกลุ่ม เลือก Empty ที่สร้างไว้ กด “เลือกทั้งกลุ่ม” ในรายการวัตถุ แล้วกด Shift+D', check: c => linked(c.project, 'empty') },
    ] satisfies LessonStep[],
  },
  wings: {
    title: 'ปีกสามมิติและคีย์เฟรมท่าทาง',
    summary: 'ผูกกระดูก ตั้งสองท่า และลอง Bird Flap กับ Sine Wave',
    steps: [
      { title: 'ดูความลึกจากมุมเฉียง', target: 'view', camera: 'orbitSide', instructions: ['เลือก “มุมอิสระ” ในเมนูมุมมอง 3 มิติ'], success: 'หมุนเห็นความลึกของปีกแล้ว', hint: 'การหมุนจากด้านข้างทำให้เห็นว่าจุดบนปีกอยู่สูงเท่ากันและลึกต่างกัน', check: c => c.view === 'perspective' && action('orbitSide')(c) },
      { title: 'สร้างกระดูกแม่และลูก', target: 'bone', instructions: ['กด Bone เพื่อเพิ่มจุดหมุนของปีก'], success: 'มีกระดูกตัวหนึ่งอยู่ใต้กระดูกอีกตัว', hint: 'กระดูกลูกจะขยับตามกระดูกแม่ เหมือนปลายปีกขยับตามโคนปีก', check: c => c.project.objects.some(o => o.kind === 'bone' && c.project.objects.some(parent => parent.id === o.parent && parent.kind === 'bone')) },
      { title: 'ผูกจุดปีกกับกระดูก', target: 'parent', instructions: ['เลือกจุดปีกด้านนอก แล้วเลือกกระดูกในช่องวัตถุแม่'], success: 'มีอย่างน้อยหนึ่งโดรนผูกกับกระดูก', hint: 'พิกัดในแผงจะแสดงเทียบกับกระดูก ตารางพิกัดโลกยังอ่านตำแหน่งในฉากได้', check: c => linked(c.project, 'bone') },
      { title: 'ปักท่าปีกสองท่า', target: 'poseKey', instructions: ['เก็บท่าเริ่มที่เฟรม 1 กับท่าปีกเอียงที่เฟรม 21 แล้วลองเล่นดูว่าปีกขยับอย่างไร'], success: 'ปีกเล่นผ่านท่าที่บันทึกไว้ทั้งสองเฟรม', hint: 'คีย์เฟรมเก็บท่าที่เลือกไว้ โปรแกรมค่อย ๆ เปลี่ยนท่าระหว่างคีย์ทั้งสอง', check: c => action('playWingPose')(c) && wingPoseBones(c.project).some(hasWingPoseKeys) },
      { title: 'ลองให้จุดกระพือปีกด้วย Bird Flap', target: 'motion', motion: 'bird', instructions: ['เลือกปลายปีกทั้งสองข้าง แล้วกลับเฟรมแรก', 'เลือก Bird Flap · กระพือปีก กดดูตัวอย่างแล้วลองเล่นก่อนกดใช้'], success: 'เห็นตัวอย่างและใช้ Bird Flap กับปลายปีกทั้งสองข้างแล้ว', hint: 'กดดูในฉากแล้วหมุนกล้องเพื่อดูปลายซ้ายและขวาขยับขึ้นลงพร้อมกัน', check: action('applyBird') },
      { title: 'ลองสร้างคลื่นด้วย Sine Wave', target: 'motion', motion: 'sine', instructions: ['เลือกสามจุดสำหรับทำคลื่น แล้วกลับเฟรมแรก', 'เลือก Sine Wave · คลื่น กดดูตัวอย่าง และดูสามจุดขยับต่างจังหวะก่อนกดใช้'], success: 'เห็นตัวอย่างและใช้ Sine Wave กับสามจุดแล้ว', hint: 'ลองเพิ่มกระจายคลื่นเพื่อเห็นจังหวะต่างกันชัดขึ้น คีย์กระพือปีกอยู่ที่จุดปลายอีกสองลำ', check: action('applySine') },
    ] satisfies LessonStep[],
  },
  effects: {
    title: 'จัดจังหวะไฟให้ทั้งรูป',
    summary: 'ไล่สีตามตำแหน่ง เปิดไฟจากยอดลงมา และตั้งเวลาเปิดไฟรายลำ',
    steps: [
      { title: 'เทียบสองสีบนรูปหัวใจ', target: 'ledEffects', ledEffect: 'gradient',
        instructions: ['กด “เลือกหัวใจทั้ง 10 ลำ” แล้วเลือก Gradient ในเอฟเฟกต์ LED', 'เลือกทิศซ้ายไปขวา ตั้งเว้นเฟรมระหว่างลำเป็น 0 แล้วกด “ดูตัวอย่างไฟ”'],
        success: 'จุดซ้ายและขวามีสีคนละสี', hint: 'Gradient ใช้ตำแหน่งจัดสี ส่วน Fade to เปลี่ยนสีตามเวลา', check: c => {
          const group = heartDrones(c.project);
          return action('previewLed')(c) && group.length === heart.length &&
            hasColor(group[2], 1, '#ff3e94') && hasColor(group[8], 1, '#3ccaff');
        } },
      { title: 'ทำให้ไฟเปิดจากยอดลงมา', target: 'ledEffects', ledEffect: 'reveal',
        instructions: ['กลับเฟรม 1 แล้วกด “ตั้งค่าเปิดไฟจากบนลงล่าง”', 'กด “ดูตัวอย่างไฟ” เพื่อดูจังหวะก่อนบันทึก'],
        success: 'บันทึกแล้ว ไฟยอดหัวใจติดก่อน และปลายหัวใจติดเป็นลำสุดท้าย', hint: 'ปุ่ม “ลำแรกสว่างเต็มที่” พาไปดูตอนยอดติด ปุ่ม “ลำสุดท้ายสว่างเต็มที่” พาไปดูตอนปลายติด', check: c => action('previewReveal')(c) && Boolean(heartRevealFrames(c.project)) },
      { title: 'ดูจังหวะไฟตั้งแต่ต้น', target: 'timeline',
        instructions: ['กดเฟรมแรกแล้วกดเล่น', 'ลองดูจังหวะที่ไฟเริ่มติดจากยอดทั้งสองข้างและจบที่ปลายหัวใจ'],
        success: 'เล่นเอฟเฟกต์ไฟในฉากแล้ว', hint: 'เปิดแสงฟุ้ง (Bloom) เหนือฉากเพื่อดูวงแสงรอบจุดที่ติดไฟ ถ้าจังหวะเร็วไป ให้เพิ่มเฟรมระหว่างลำ', check: action('play') },
      { title: 'ตั้งเวลาเปิดไฟให้ปลายหัวใจ', target: 'ledTiming',
        instructions: ['ใส่ 4.4 ในช่องเวลาที่สว่างเต็มที่ และ 0.5 ในช่องระยะไล่ไฟ แล้วกดบันทึกเวลาเปิดไฟ'],
        success: 'ไฟปลายหัวใจเริ่มไล่ที่เฟรม 40 และสว่างเต็มที่เฟรม 45',
        hint: 'ถ้าปุ่มบันทึกใช้ไม่ได้ ให้เลือกสีหลักที่ไม่ใช่สีดำ ที่ 10 FPS ระยะ 0.5 วิคือ 5 ช่วงเฟรม',
        check: c => {
          const drone = heartTip(c.project);
          return Boolean(drone?.keys.color.some(key => key.frame === 45 && key.fadeIn === 5 && key.value !== '#000000') &&
            sampleColor(drone, 40, c.project.start) === '#000000' &&
            sampleColor(drone, 43, c.project.start) !== '#000000');
        } },
    ] satisfies LessonStep[],
  },
  show: {
    title: 'โปรเจกต์จบ ทำโชว์วงแหวน',
    summary: 'ตั้งสนาม ออกแบบการเคลื่อนที่ ใส่สี ตรวจ และส่งไฟล์',
    steps: [
      { title: 'กำหนดพื้นที่โชว์', target: 'safety', instructions: ['เปิด Empty · พื้นที่บิน กรอก X = 12, Y = 12, Z = 12', 'กรอบครอบทั้งด้านบวกและลบของแต่ละแกน'], success: 'กรอบเป็น ±12 เมตรทั้งสามแกน', hint: 'กรอกระยะต่อด้าน ค่า 12 จึงได้ความกว้างรวม 24 เมตร', check: c => c.project.safety.areaX === 24 && c.project.safety.areaY === 24 && c.project.safety.maxHeight === 12 },
      { title: 'ตั้งเวลาของโชว์', target: 'timeline', instructions: ['ในไทม์ไลน์ ตั้ง FPS เป็น 10 และช่องเริ่มเป็น 1', 'กรอก 4 ในช่องเวลาโชว์ (วิ) แล้วกด Enter ช่องจบจะเปลี่ยนเป็นเฟรม 41'], success: 'ฉากเล่นที่ 10 FPS ช่วงเฟรม 1–41', hint: 'เฟรมแรกคือวินาทีที่ 0 ทุก ๆ 10 ช่วงเฟรมจะผ่านไป 1 วินาที', check: c => c.project.fps === 10 && c.project.start === 1 && c.project.end === 41 },
      { title: 'จัดวงแหวนแปดจุด', target: 'formation', ringHeight: 6, instructions: ['ใช้กริด XY วางวงแหวน 8 จุด รัศมี 5 เมตร ที่ความสูง 6 เมตร'], success: 'มี 8 จุดกระจายรอบวงแหวนที่ความสูง 6 เมตร', hint: 'วงแหวนกระจายจุดตาม X/Y ในชั้น Z เดียวกัน', check: c => drones(c.project).length === 8 && hasPracticeRing(c.project, 6) },
      { title: 'ไล่สีทั้งวงจากชมพูเป็นฟ้า', target: 'material', showStage: 'fade', instructions: ['เลือกวงแหวนทั้ง 8 ลำแล้วกลับเฟรมแรก', 'ตั้งสีหลักชมพู สีถัดไปฟ้า และไล่สีถึงเฟรม 21'], success: 'ทั้ง 8 ลำมีคีย์สีชมพูที่เฟรม 1 และฟ้าที่เฟรม 21', hint: 'เมื่อไล่เสร็จ วงแหวนจะคงสีฟ้าจนจบโชว์', check: c => drones(c.project).length === 8 && drones(c.project).every(o => hasColor(o, 1, '#ff3e94') && hasColor(o, 21, '#3ccaff')) },
      { title: 'ใส่คลื่นเบา ๆ ให้โชว์', target: 'motion', showStage: 'wave', instructions: ['ให้ทั้งวงยังถูกเลือกอยู่ที่เฟรมแรก แล้วเลือก Sine Wave', 'ตั้ง 30 ช่วงเฟรม ขึ้นลง 0.5 เมตร และ 1 รอบ จากนั้นเล่นตัวอย่างก่อนกดใช้'], success: 'ทุกลำมีคีย์ตำแหน่งระหว่างเฟรม 1 ถึง 31', hint: 'ถ้าตรวจแล้วเร็วเกิน ให้ลดแอมพลิจูดหรือเพิ่มจำนวนช่วงเฟรม', check: c => drones(c.project).length === 8 && drones(c.project).every(o => o.keys.position.some(k => k.frame === 1) && o.keys.position.some(k => k.frame === 31) && o.keys.position.length > 2) },
      { title: 'ดูผลแล้วตรวจทั้งโชว์', target: 'showPlayback', instructions: ['กดดูโชว์เหนือฉากเพื่อดูสีและการเคลื่อนไหว แล้วกดกลับไปแก้ฉาก', 'เปิดตรวจแบบ กดตรวจทั้งช่วงเฟรม ถ้ามีคำเตือน ให้กดที่รายการเพื่อกลับไปแก้'], success: 'เล่นตัวอย่างแล้วและผลตรวจฉากล่าสุดไม่มีคำเตือน', hint: 'ลองใช้ค่าเกณฑ์ฝึก 1.8 เมตรและ 2 เมตรต่อวินาที ผลนี้ใช้ตรวจแบบในโปรแกรม', check: c => action('play')(c) && c.checked },
      { title: 'เก็บไฟล์ที่แก้ต่อบนเว็บได้', target: 'save', instructions: ['กดบันทึก JSON ในแถบด้านบน', 'เก็บไฟล์ไว้ใช้กับเปิดไฟล์เมื่อกลับมาแก้บนเว็บหรือส่งให้เพื่อน'], success: 'ดาวน์โหลดไฟล์ JSON แล้ว', hint: 'การบันทึกอัตโนมัติจำงานในเบราว์เซอร์เครื่องนี้ ส่วน JSON ย้ายเครื่องได้', check: action('save') },
      { title: 'ส่งฉากไปเปิดต่อใน Blender', target: 'export', instructions: ['กดส่งไป Blender แล้วดาวน์โหลดสคริปต์', 'เปิดสคริปต์จาก Text Editor ใน Blender กด Run Script แล้ว Save As เป็น .blend'], success: 'ดาวน์โหลดสคริปต์ Blender แล้ว', hint: 'ก่อนใช้กับงานบินจริง ให้ผู้รับผิดชอบตรวจฉากและยืนยันรูปแบบส่งงานกับผู้จัด', check: action('export') },
    ] satisfies LessonStep[],
  },
} satisfies Record<string, { title: string; summary: string; steps: LessonStep[] }>;

export type LessonId = keyof typeof lessons;
export const lessonOrder = Object.keys(lessons) as LessonId[];

export function isLesson(value: unknown): value is LessonId {
  return typeof value === 'string' && Object.hasOwn(lessons, value);
}

export function trainingProject(lesson: LessonId): ShowProject {
  const initial = lesson === 'wings' ? wings : lesson === 'effects' ? heart : [];
  return { ...blankProject, title: lessons[lesson].title, objects: initial.map((point, i) => newObject('drone', 'Drone_' + String(i + 1).padStart(2, '0'), point)) };
}

export function demoProject(): ShowProject {
  const objects = heart.map(([x, , z], i) => ({
    ...newObject('drone', 'Drone_' + String(i + 1).padStart(2, '0'), [x, z - 6, workPlaneHeight(blankProject)]),
    color: '#ff3e94',
  }));
  objects[0].keys.color = setKey(setKey([], 1, '#ff3e94', 'ease'), 21, '#3ccaff', 'linear');
  return { ...blankProject, title: 'หัวใจ 10 จุด · ตัวอย่าง', objects };
}

export function updateLegacyDemo(project: ShowProject): ShowProject {
  if (project.title !== 'หัวใจ 10 จุด · ตัวอย่าง' || project.objects.length !== heart.length) return project;

  const demo = demoProject();
  const legacy = validateProject({
    ...demo,
    objects: demo.objects.map((object, index) => ({
      ...object, id: project.objects[index].id,
      transform: { ...object.transform, position: heart[index] },
    })),
  });
  if (JSON.stringify(project) !== JSON.stringify(legacy)) return project;

  return {
    ...project,
    objects: project.objects.map((object, index) => ({
      ...object, transform: { ...object.transform, position: demo.objects[index].transform.position },
    })),
  };
}
