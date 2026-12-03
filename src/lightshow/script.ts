import { Color } from 'three';
import { droneRadius, firstFrame, frameLimit, newObject, objectLimit, setKey, validateProject, type ShowObject, type ShowProject, type Vec } from './project';

export const heartScript = `import bpy

# สร้าง Empty แบบกล่องให้ครอบรูปหัวใจ
bpy.ops.object.empty_add(type="CUBE", radius=4.6, location=(0, 5, 6))
formation = bpy.context.object

# พิกัด X และ Z ของไฟรอบรูปหัวใจ
points = [(0, 2), (-2, 4), (-4, 6), (-4, 8), (-2, 10), (0, 8), (2, 10), (4, 8), (4, 6), (2, 4)]
for x, z in points:
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.2, location=(x, 0, z - 6))
    drone = bpy.context.object
    drone.parent = formation

# ขยับ Empty ตัวเดียว ฝูงจะลอยขึ้นแล้วลงพร้อมกัน
formation.keyframe_insert(data_path="location", frame=1)
formation.location = (0, 5, 8)
formation.keyframe_insert(data_path="location", frame=31)
formation.location = (0, 5, 6)
formation.keyframe_insert(data_path="location", frame=61)`;

export const scriptExamples = {
  heart: {
    title: 'หัวใจลอยขึ้น–ลง',
    tip: 'ลองเปลี่ยนค่า Z ใน formation.location ของเฟรม 31 เพื่อปรับความสูงของทั้งกลุ่ม',
    source: heartScript,
  },
  spin: {
    title: 'หัวใจลอยและหมุน',
    tip: 'ลองเปลี่ยนเลขตัวท้ายของ rotation_euler ที่เฟรม 61 ค่า 0.35 เรเดียนประมาณ 20 องศา',
    source: `${heartScript}

# หมุนทั้งหัวใจรอบแกน Z ผ่าน Empty ตัวเดิม
formation.rotation_euler = (0, 0, 0)
formation.keyframe_insert(data_path="rotation_euler", frame=1)
formation.rotation_euler = (0, 0, 0.35)
formation.keyframe_insert(data_path="rotation_euler", frame=61)`,
  },
  row: {
    title: 'แถวเลื่อนไปทางขวา',
    tip: 'ลองเปลี่ยนค่า X ใน formation.location ของเฟรม 41 เพื่อปรับระยะเลื่อน',
    source: `import bpy

# Empty เป็นจุดยึดของแถว
bpy.ops.object.empty_add(type="CUBE", radius=4, location=(-3, 5, 4))
formation = bpy.context.object

# วางจุดห่างกัน 2 เมตรในพิกัดของ Empty
points = [(-4, 0), (-2, 0), (0, 0), (2, 0), (4, 0)]
for x, z in points:
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.2, location=(x, 0, z))
    drone = bpy.context.object
    drone.parent = formation

# ขยับเฉพาะ Empty ไปทาง X โดรนจะรักษาระยะในแถว
formation.keyframe_insert(data_path="location", frame=1)
formation.location = (3, 5, 4)
formation.keyframe_insert(data_path="location", frame=41)`,
  },
  lights: {
    title: 'ไฟค่อย ๆ เปิดจากซ้ายไปขวา',
    tip: 'เลขตัวหลังของแต่ละคู่ใน points คือเฟรมที่ลำนั้นเริ่มไล่ไฟ ส่วน start + 10 คือเฟรมที่ได้สีเต็ม',
    source: `import bpy

bpy.ops.object.empty_add(type="CUBE", radius=4, location=(0, 5, 4))
formation = bpy.context.object

# แต่ละคู่เก็บตำแหน่ง X และเฟรมเริ่มไล่ไฟ
points = [(-4, 1), (-2, 6), (0, 11), (2, 16), (4, 21)]
for x, start in points:
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.2, location=(x, 0, 0))
    drone = bpy.context.object
    drone.parent = formation

    # สีดำคือไฟดับ ค่า RGBA อยู่ระหว่าง 0 ถึง 1 และค่า A ใช้ 1
    drone.color = (0, 0, 0, 1)
    drone.keyframe_insert(data_path="color", frame=1)
    drone.keyframe_insert(data_path="color", frame=start)
    drone.color = (1, 0.05, 0.24, 1)
    drone.keyframe_insert(data_path="color", frame=start + 10)`,
  },
} as const;

export class ShowScriptError extends Error {
  constructor(readonly line: number, message: string) {
    super('บรรทัด ' + line + ' · ' + message);
  }
}

// Interpret only the documented scene commands. User code never runs as JavaScript.
export function applyShowScript(project: ShowProject, source: string): ShowProject {
  if (source.length > 32000) throw new Error('สคริปต์ยาวเกิน 32,000 ตัวอักษร');
  const lines = source.split(/\r?\n/).map((raw, i) => {
    const line = raw.replace(/#.*/, '').trimEnd();
    return { text: line.trimStart(), indent: line.length - line.trimStart().length, number: i + 1 };
  }).filter(line => line.text);
  const lists = new Map<string, number[][]>();
  const variables = new Map<string, number>();
  const objects: ShowObject[] = [];
  const kept = project.objects.filter(o => !o.id.startsWith('py-drone-') && !o.id.startsWith('py-empty-'));
  let current: ShowObject | undefined;
  const named = new Map<string, ShowObject>();
  const staged = new Map<ShowObject, { position: Vec; rotation: Vec; color: string }>();
  const transformChannel = (property: string) => property === 'location' ? 'position' : 'rotation';
  let startFrame = project.start;
  let end = project.end;
  let operations = 0;
  let lineNumber = 1;
  const fail = (message: string, line = lineNumber): never => { throw new ShowScriptError(line, message); };
  function number(text: string): number {
    const match = /^([a-zA-Z_]\w*|[+-]?(?:\d+\.?\d*|\.\d+))(?:\s*([+*-])\s*([+-]?(?:\d+\.?\d*|\.\d+)))?$/.exec(text.trim());
    if (!match) return fail('ใช้ตัวเลข ชื่อตัวแปร หรือบวก ลบ คูณด้วยตัวเลข');
    const base = variables.get(match[1]) ?? Number(match[1]);
    const delta = Number(match[3]);
    const result = match[2] === '+' ? base + delta : match[2] === '-' ? base - delta : match[2] === '*' ? base * delta : base;
    return Number.isFinite(result) ? result : fail('ตัวเลขหรือตัวแปรไม่ถูกต้อง');
  }
  function vector(text: string): Vec {
    const values = text.split(',').map(number);
    if (values.length !== 3) return fail('ตำแหน่งต้องมี X, Y, Z');
    return values as Vec;
  }
  function ledColor(text: string) {
    const rgba = text.split(',').map(number);
    if (rgba.length !== 4 || rgba[3] !== 1 || rgba.some(value => value < 0 || value > 1)) {
      return fail('ใส่สี (R, G, B, A) โดย R, G, B อยู่ระหว่าง 0 ถึง 1 และ A เป็น 1');
    }
    return '#' + new Color().setRGB(rgba[0], rgba[1], rgba[2]).getHexString();
  }
  function getObject(name: string) {
    return named.get(name) ?? fail('ยังไม่ได้กำหนดวัตถุ ' + name);
  }
  function create(kind: 'drone' | 'empty', location: Vec) {
    if (objects.length + kept.length >= objectLimit) fail('จำนวนวัตถุเกิน ' + objectLimit);
    const index = objects.filter(object => object.kind === kind).length + 1;
    const object = newObject(kind, (kind === 'empty' ? 'Python Empty ' : 'Python Drone ') + index, location);
    object.id = 'py-' + kind + '-' + index;
    objects.push(object);
    staged.set(object, { position: location, rotation: object.transform.rotation, color: object.color });
    current = object;
    return object;
  }
  function block(start: number, stop: number, indent: number) {
    for (let i = start; i < stop; i++) {
      const line = lines[i];
      lineNumber = line.number;
      if (++operations > 60000) fail('จำนวนคำสั่งมากเกินไป');
      if (line.indent !== indent) fail('ตรวจระยะเยื้องหน้าคำสั่ง');
      const text = line.text;
      let m;
      if (text === 'import bpy') continue;
      if ((m = /^(\w+)\s*=\s*(\[.*\])$/.exec(text))) {
        try {
          const rows: unknown = JSON.parse(m[2].replaceAll('(', '[').replaceAll(')', ']'));
          if (!Array.isArray(rows) || !rows.length || !rows.every(row => Array.isArray(row) && row.every(Number.isFinite))) throw Error();
          lists.set(m[1], rows);
        } catch { fail('ใส่รายการพิกัดตามตัวอย่าง'); }
      } else if ((m = /^for ([\w, ]+) in (\w+):$/.exec(text))) {
        const names = m[1].split(',').map(name => name.trim());
        const rows = lists.get(m[2]) ?? fail('ยังไม่ได้สร้างรายการ ' + m[2]);
        let next = i + 1;
        while (next < stop && lines[next].indent > indent) next++;
        if (next === i + 1) fail('เยื้องคำสั่งใต้ for');
        for (const [index, row] of rows.entries()) {
          if (row.length !== names.length) fail('ข้อมูลแถว ' + (index + 1) + ' ใน ' + m[2] + ' มีจำนวนค่าไม่ตรงกับตัวแปรของ for', line.number);
          names.forEach((name, index) => variables.set(name, row[index]));
          block(i + 1, next, lines[i + 1].indent);
        }
        i = next - 1;
      } else if ((m = /^bpy\.ops\.mesh\.primitive_uv_sphere_add\(\s*(?:radius\s*=\s*([^,()]+)\s*,\s*)?location\s*=\s*\(([^()]*)\)\s*\)$/.exec(text))) {
        const radius = m[1] === undefined ? 1 : number(m[1]);
        if (radius < droneRadius / 100 || radius > droneRadius * 100) fail('รัศมี Sphere ต้องอยู่ระหว่าง 0.0022 ถึง 22 เมตร');
        const scale = Math.max(.01, Math.min(100, radius / droneRadius));
        create('drone', vector(m[2])).transform.scale = [scale, scale, scale];
      } else if ((m = /^bpy\.ops\.object\.empty_add\(\s*type\s*=\s*["']CUBE["']\s*,\s*radius\s*=\s*([\d.]+)\s*,\s*location\s*=\s*\(([^()]*)\)\s*\)$/.exec(text))) {
        const radius = number(m[1]);
        if (radius < .1 || radius > 100) fail('รัศมี Empty ต้องอยู่ระหว่าง 0.1 ถึง 100 เมตร');
        const empty = create('empty', vector(m[2]));
        empty.emptyDisplay = 'cube';
        empty.length = radius;
      } else if ((m = /^(\w+)\s*=\s*bpy\.context\.object$/.exec(text))) {
        named.set(m[1], current ?? fail('สร้างวัตถุก่อน'));
      } else if ((m = /^(\w+)\.parent\s*=\s*(\w+)$/.exec(text))) {
        const drone = getObject(m[1]);
        const parent = getObject(m[2]);
        if (drone.kind !== 'drone' || parent.kind !== 'empty') fail('กำหนด Empty เป็นวัตถุแม่ของ Sphere');
        drone.parent = parent.id;
      } else if ((m = /^(\w+)\.(location|rotation_euler)\s*=\s*\(([^()]*)\)$/.exec(text))) {
        const object = getObject(m[1]);
        const channel = transformChannel(m[2]);
        const value = vector(m[3]);
        staged.get(object)![channel] = value;
        if (!object.keys[channel].length) object.transform[channel] = value;
      } else if ((m = /^(\w+)\.color\s*=\s*\(([^()]*)\)$/.exec(text))) {
        const drone = getObject(m[1]);
        if (drone.kind !== 'drone') fail('ตั้งสี LED ให้ Sphere ที่เป็นโดรน');
        const color = ledColor(m[2]);
        staged.get(drone)!.color = color;
        if (!drone.keys.color.length) drone.color = color;
      } else if ((m = /^(\w+)\.keyframe_insert\(\s*data_path\s*=\s*["'](location|rotation_euler|color)["']\s*,\s*frame\s*=\s*([^()]+)\)\s*$/.exec(text))) {
        const object = getObject(m[1]);
        const frame = number(m[3]);
        if (!Number.isInteger(frame) || frame < firstFrame || frame > frameLimit) fail('เฟรมต้องอยู่ระหว่าง ' + firstFrame + ' ถึง ' + frameLimit);
        if (m[2] === 'color') {
          if (object.kind !== 'drone') fail('ปักคีย์สีให้ Sphere ที่เป็นโดรน');
          object.keys.color = setKey(object.keys.color, frame, staged.get(object)!.color, 'linear');
        } else {
          const channel = transformChannel(m[2]);
          object.keys[channel] = setKey(object.keys[channel], frame, staged.get(object)![channel], 'linear');
        }
        startFrame = Math.min(startFrame, frame);
        end = Math.max(end, frame);
      } else fail('คำสั่งนี้ยังไม่รองรับในสตูดิโอ');
    }
  }
  block(0, lines.length, 0);
  if (!objects.some(object => object.kind === 'drone')) fail('เพิ่ม Sphere อย่างน้อยหนึ่งลำ');
  const remaining = new Set([...kept, ...objects].map(o => o.id));
  return validateProject({ ...project, script: source, start: startFrame, end, objects: [...kept.map(o => o.parent && !remaining.has(o.parent) ? {...o, parent: null} : o), ...objects] });
}
