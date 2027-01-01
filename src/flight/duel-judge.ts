import { deliveryCount, laneCount } from '../field/duel';
import type { FlightConfig, Frame, FreeHoop, Result, SimEvent } from './engine';

// Allow hover drift up to 10 cm/s but exclude a fly-through or an ongoing climb.
export function hovering(a: Frame | undefined, b: Pick<Frame, 'x' | 'y' | 'z' | 't'>) {
  return a && Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) <= 0.01 * (b.t - a.t) + 1e-6;
}

// Signed clearance in the plane of the gate, in cm. The arch is a half ellipse.
export function opening(h: FreeHoop, lateral: number, z: number) {
  const half = h.size / 2;
  if (h.shape === 'arch') return (1 - Math.hypot(lateral / half, z / h.zMax)) * Math.min(half, h.zMax);
  return half - Math.hypot(lateral, z - (h.zMin + h.zMax) / 2);
}

export function judgeDuel(cfg: FlightConfig, frames: Frame[], events: SimEvent[]) {
  const { side, stage, radius = 30, holdMs = 1000, ceiling = 200, gatePoints = 5, landingPoints = 10 } = cfg.duel!;
  const visits: Result['visits'] = [];
  const breakdown: Result['breakdown'] = [];
  const gates = cfg.hoops?.filter((h) => h.team === side) ?? [];
  const check = cfg.platforms.find((p) => p.team === side && p.padRole === 'checkpoint');
  const unlocked = new Set<number>();
  const counts = new Map<string, number>();
  let arch = false,
    checked = false,
    since: number | undefined,
    opposite = false,
    high = false;
  const note = (t: number, text: string, points = 0, id?: string) => {
    events.push({ t, kind: points > 0 ? 'info' : 'warn', text, points, id });
    if (points) breakdown.push({ label: text, points });
  };
  const drops = events.filter((e) => e.kind === 'drop').sort((a, b) => a.t - b.t);
  let next = 0,
    balls = 0,
    bonus = 0,
    returned = false;
  function deliver(e: SimEvent) {
    const p = cfg.platforms.find((p) => p.id === e.id);
    e.points = 0;
    if (!p) return;
    const green = p.team === 'green';
    const reason = green
      ? stage < 7
        ? 'ด่านนี้ไม่มีโบนัส'
        : balls < 60
          ? 'ยังส่งบอลไม่ครบ 60 ลูก'
          : !returned
            ? 'ต้องบินกลับผ่านห่วงก่อนรับโบนัส'
            : ''
      : p.team !== side
        ? 'ส่งบอลผิดสี'
        : !checked
          ? 'ยังไม่ผ่าน Check Point'
          : !unlocked.has(p.lane!)
            ? 'ยังไม่ลอดห่วงหมายเลขนี้'
            : '';
    const before = counts.get(p.id) ?? 0;
    const n = Math.min(e.n ?? 0, 20 - before, green ? 20 - bonus : deliveryCount[stage - 1] * 20 - balls);
    if (reason || n <= 0) {
      e.ok = false;
      e.text = reason || 'ครบจำนวนแล้ว ไม่คิดคะแนนเพิ่ม';
      return;
    }
    counts.set(p.id, before + n);
    if (green) bonus += n;
    else balls += n;
    e.points = n * (green ? 1 : 0.75);
    e.text = p.id + ' · ' + (before + n) + '/20 ลูก';
    if (before + n === 20) visits.push({ id: p.id, t: e.t, kind: 'waypoint', points: 0 });
  }
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1],
      b = frames[i];
    while (next < drops.length && drops[next].t < b.t) deliver(drops[next++]);
    const enemy = (b.x - 500) * (side === 'red' ? 1 : -1) > 55;
    if (enemy && !opposite) note(b.t, 'ข้ามไปฝั่งตรงข้าม', -5);
    if (b.z > ceiling && !high) note(b.t, 'บินสูงเกิน ' + ceiling + ' ซม.', -5);
    opposite = enemy;
    high = b.z > ceiling;
    for (const h of gates) {
      const theta = (h.yaw * Math.PI) / 180;
      const along = (f: Frame) => (f.y - h.y) * Math.cos(theta) - (f.x - h.x) * Math.sin(theta);
      const start = along(a),
        end = along(b);
      if (start < 0 === end < 0) continue;
      const u = start / (start - end);
      const lat = (a.x + (b.x - a.x) * u - h.x) * Math.cos(theta) + (a.y + (b.y - a.y) * u - h.y) * Math.sin(theta);
      if (opening(h, lat, a.z + (b.z - a.z) * u) < 14) continue;
      const t = a.t + (b.t - a.t) * u;
      if (start >= 0) {
        if (h.shape === 'circle' && balls >= 60) returned = true;
        else if (h.shape === 'circle' && !unlocked.has(h.lane!)) note(t, 'ย้อนทาง · ลอดไปทาง Reload เพื่อเปิดเป้า');
        continue;
      }
      if (h.shape === 'arch') {
        if (arch) continue;
        arch = true;
      } else {
        if (!checked) {
          note(t, 'ต้องผ่านซุ้มและ Check Point ก่อน');
          continue;
        }
        if (!h.lane || unlocked.has(h.lane)) continue;
        unlocked.add(h.lane);
        if (unlocked.size > laneCount[stage - 1]) continue;
      }
      visits.push({ id: h.id, t, kind: 'hoop', points: gatePoints });
      note(t, h.id, gatePoints, h.id);
    }
    if (arch && !checked && check) {
      const dz = b.z - (check.height ?? 15);
      if (hovering(a, b) && Math.hypot(b.x - check.x, b.y - check.y) <= radius && dz >= 20 && dz <= 60) {
        since ??= b.t;
        if (b.t - since >= holdMs) {
          checked = true;
          visits.push({ id: check.id, t: b.t, kind: 'waypoint', points: 5 });
          note(b.t, check.id, 5, check.id);
        }
      } else since = undefined;
    }
  }
  while (next < drops.length) deliver(drops[next++]);
  if (balls) breakdown.push({ label: 'ส่งบอลประจำทีม ' + balls + ' ลูก', points: balls * 0.75 });
  if (bonus) breakdown.push({ label: 'โบนัสเขียว ' + bonus + ' ลูก', points: bonus });
  for (const e of events) {
    if (e.kind === 'land' && e.id === 'pad') {
      e.points = stage === 8 ? landingPoints : 0;
      e.text = 'ลงจอดบน RCSA สำเร็จ';
      if (e.points) breakdown.push({ label: e.text, points: e.points });
    }
    if (e.kind === 'error' && e.id?.startsWith('โครงห่วง')) {
      e.points = -3;
      breakdown.push({ label: 'ชนโครงห่วง', points: -3 });
    }
  }
  return { visits, breakdown };
}
