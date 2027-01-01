import type { PracticeKit } from '@/flight/practice-kit';
import { startOf, type ScenarioConfig, type SceneObject } from '@/lib/scenarios';

export const items = [
  ['platform', 'ฐานรับบอล'],
  ['target', 'เป้ายิง'],
  ['hoop', 'ห่วงลอด'],
  ['balloon', 'ลูกโป่ง'],
  ['waypoint', 'จุดเช็กพอยต์'],
  ['pad', 'ฐานสี่เหลี่ยม'],
] as const;
export type Kind = SceneObject['type'];
export type Point = { x: number; y: number };
export function place(p: Point) {
  const axis = (v: number) => Math.round(Math.max(-4.8, Math.min(4.8, v)) * 100) / 100;
  return { x: axis(p.x), y: axis(p.y) };
}
export function moveObject(cfg: ScenarioConfig, id: string, p: Point): ScenarioConfig {
  const coords = place(p);
  if (id === '__start') return { ...cfg, start: { ...startOf(cfg), ...coords } };
  if (id === '__base') return { ...cfg, base: { mode: 'custom', ...coords } };
  const movingHome=cfg.duel && cfg.objects.some(o=>o.id===id && o.team===cfg.duel?.side && o.type==='pad' && o.role==='takeoff');
  return { ...cfg, ...(movingHome?{start:{...startOf(cfg),...coords}}:{}), objects: cfg.objects.map((o) => (o.id === id ? { ...o, ...coords } : o)) };
}
export function newItem(cfg: ScenarioConfig, type: Kind, point?: Point, copy?: SceneObject): SceneObject {
  const label = items.find(([key]) => key === type)![1];
  let n = 1;
  while (cfg.objects.some((o) => o.id === label + ' ' + n)) n++;
  const id = label + ' ' + n;
  const next = Math.min(
    99,
    1 + Math.max(0, ...cfg.objects.map((o) => (o.type === 'waypoint' ? (o.order ?? 0) : 0))),
  );
  const slots = Array.from({ length: 81 }, (_, i) => ({ x: (i % 9) - 4, y: Math.floor(i / 9) - 4 })).sort(
    (a, b) => Math.hypot(a.x, a.y - 2) - Math.hypot(b.x, b.y - 2),
  );
  const free = slots.find((p) =>
    [...cfg.objects, startOf(cfg)].every((o) => type === 'pad' ? Math.max(Math.abs(o.x - p.x), Math.abs(o.y - p.y)) >= 1.5 : Math.hypot(o.x - p.x, o.y - p.y) >= 1),
  );
  const base = { id, ...place(point ?? free ?? slots[0]) };
  if (copy) return { ...copy, ...base, ...(copy.type === 'waypoint' ? { order: next } : {}) };
  switch (type) {
    case 'pad':
      return { ...base, type, role: 'takeoff', height: 20 };
    case 'waypoint':
      return { ...base, type, order: next, points: 10 };
    case 'hoop':
      return { ...base, type, size: 1.2, points: 15 };
    case 'balloon':
      return { ...base, type, z: 145 };
    case 'platform':
      return { ...base, type, r: 0.5, requiredBalls: 20 };
    case 'target':
      return { ...base, type, cz: 140, r: 50 };
  }
}

export function missingEquipment(cfg: ScenarioConfig, kit: PracticeKit) {
  const fixed = cfg.pattern === 'standard';
  const refill = !fixed && cfg.objects.some(o => o.type === 'pad' ? o.role === 'reload' : o.type === 'platform' && o.reload);
  const balls = fixed
    ? cfg.event === 'innovation'
      ? 0
      : 80
    : cfg.objects.reduce((n, o) => n + (o.type === 'platform' && !o.reload ? (o.requiredBalls ?? 20) : 0), 0);
  const targets = fixed
    ? cfg.event === 'innovation'
      ? 8
      : 0
    : cfg.objects.filter((o) => o.type === 'target').length;
  const needle = fixed ? cfg.event === 'aviation' : cfg.objects.some((o) => o.type === 'balloon');
  const total = kit.loads.slice(0, kit.bays).reduce((a, b) => a + b, 0);
  const loads: PracticeKit['loads'] = [...kit.loads];
  let bays = kit.bays;
  const needed = refill ? Math.min(20, balls) : balls;
  let left = Math.min(80, needed) - total;
  for (let i = 0; left > 0 && i < 4; i++) {
    const used = i < kit.bays ? loads[i] : 0;
    const add = Math.min(20 - used, left);
    loads[i] = used + add;
    left -= add;
    bays = Math.max(bays, i + 1);
  }
  const darts = Math.max(kit.darts, Math.min(targets, 8));
  const names = [
    needed > total && total < 80 && 'บอล',
    darts > kit.darts && 'ลูกดอก',
    needle && !kit.needle && 'เข็มเจาะลูกโป่ง',
  ].filter(Boolean);
  const next: PracticeKit = {
    ...kit,
    frame: kit.frame === 'none' ? 'C' : kit.frame,
    loads,
    bays,
    darts,
    servos: darts > 4 ? 2 : kit.servos,
    needle: needle || kit.needle,
  };
  return { names, next, limit: needed > 80 || targets > 8 };
}
