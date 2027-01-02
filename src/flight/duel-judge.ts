import { deliveryCount, laneCount } from '../field/duel';
import type { FlightEnvironment } from './environment';
import type { FlightConfig, Frame, FreeHoop, Result, SimEvent } from './engine';

// Allow hover drift up to 10 cm/s but exclude a fly-through or an ongoing climb.
export function hovering(a: Frame | undefined, b: Pick<Frame, 'x' | 'y' | 'z' | 't'>) {
  return a && Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) <= 0.01 * (b.t - a.t) + 1e-6;
}

// Signed clearance in the plane of the gate, in cm. The arch is a half ellipse.
export function opening(h: FreeHoop, lateral: number, z: number, measured = false) {
  const half = h.size / 2;
  if (measured) {
    const tube = 1.5;
    const radius = half - 2 * tube;
    if (h.shape === 'arch') return radius - Math.hypot(lateral, Math.max(0, z - (h.zMax - half)));
    return radius - Math.hypot(lateral, z - (h.zMin + h.zMax) / 2);
  }
  if (h.shape === 'arch') return (1 - Math.hypot(lateral / half, z / h.zMax)) * Math.min(half, h.zMax);
  return half - Math.hypot(lateral, z - (h.zMin + h.zMax) / 2);
}

/** Present the reduced-payload practice as a score out of 100. The judge banks raw points between flights. */
export function stage8PracticeScore(raw: number, duel: NonNullable<FlightConfig['duel']>) {
  const rawMaximum = 4 * (duel.gatePoints ?? 5) + 5 + 30 * 0.75 + 10 + (duel.landingPoints ?? 10);
  return Math.round(1000 * Math.max(0, Math.min(1, raw / rawMaximum))) / 10;
}

export function judgeDuel(cfg: FlightConfig, frames: Frame[], events: SimEvent[], completed?: FlightEnvironment['completed']) {
  const prior = cfg.duelK1K4 ? completed : undefined;
  const perTarget = cfg.duelK1K4 ? 10 : 20;
  const { side, stage, radius = 30, holdMs = 1000, ceiling = 200, gatePoints = 5, landingPoints = 10 } = cfg.duel!;
  const visits: Result['visits'] = [];
  const breakdown: Result['breakdown'] = [];
  const gates = cfg.hoops?.filter((h) => h.team === side) ?? [];
  const check = cfg.platforms.find((p) => p.team === side && p.padRole === 'checkpoint');
  const unlocked = new Set(gates.flatMap(gate => gate.lane && prior?.visits.includes(gate.id) ? [gate.lane] : []));
  const counts = new Map(prior?.balls.map(({ id, count }) => [id, count]));
  let arch = gates.some(gate => gate.shape === 'arch' && prior?.visits.includes(gate.id)),
    checked = !!check && !!prior?.visits.includes(check.id),
    since: number | undefined,
    opposite = false,
    high = false;
  const note = (t: number, text: string, points = 0, id?: string) => {
    events.push({ t, kind: points > 0 ? 'info' : 'warn', text, points, id });
    if (points !== 0) breakdown.push({ label: text, points });
  };
  const drops = events.filter((e) => e.kind === 'drop').sort((a, b) => a.t - b.t);
  const teamTargets = cfg.platforms.filter(p => p.team === side && p.lane);
  const priorBalls = teamTargets.reduce((sum, p) => sum + (counts.get(p.id) ?? 0), 0);
  const priorBonus = cfg.platforms.filter(p => p.team === 'green').reduce((sum, p) => sum + (counts.get(p.id) ?? 0), 0);
  const teamQuota = cfg.duelK1K4 ? teamTargets.length * perTarget : 60;
  let next = 0;
  let balls = priorBalls;
  let bonus = priorBonus;
  let returned = prior?.duelReturned ?? false;
  let deliveriesCompleteAt = balls >= teamQuota && bonus >= perTarget ? 0 : Infinity;
  if (prior?.duelScore) breakdown.push({ label: 'คะแนนจากเที่ยวก่อน', points: prior.duelScore });
  function deliver(e: SimEvent) {
    const p = cfg.platforms.find((p) => p.id === e.id);
    e.points = 0;
    if (!p) return;
    const green = p.team === 'green';
    const reason = green
      ? stage < 7
        ? 'ด่านนี้ไม่มีโบนัส'
        : balls < teamQuota
          ? 'ยังส่งบอลไม่ครบ ' + teamQuota + ' ลูก'
          : !cfg.stage8Rig && !returned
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
    const n = Math.min(e.n ?? 0, perTarget - before, green ? perTarget - bonus : deliveryCount[stage - 1] * perTarget - balls);
    if (reason || n <= 0) {
      e.ok = false;
      e.text = reason || 'ครบจำนวนแล้ว ไม่คิดคะแนนเพิ่ม';
      return;
    }
    counts.set(p.id, before + n);
    if (green) bonus += n;
    else balls += n;
    if (balls >= teamQuota && bonus >= perTarget && !Number.isFinite(deliveriesCompleteAt)) {
      deliveriesCompleteAt = e.t;
    }
    e.points = n * (green ? 1 : 0.75);
    if (cfg.duelK1K4) e.creditedBalls = n;
    e.text = p.id + ' · ' + (before + n) + '/' + perTarget + ' ลูก';
    if (before + n === perTarget) visits.push({ id: p.id, t: e.t, kind: 'waypoint', points: 0 });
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
      if (opening(h, lat, a.z + (b.z - a.z) * u, cfg.rcsa2027) < 14) continue;
      const t = a.t + (b.t - a.t) * u;
      if (start >= 0 && h.shape === 'circle' && balls >= teamQuota && !returned) {
        returned = true;
        if (cfg.duelK1K4) events.push({ t, kind: 'info', text: 'ลอดห่วงขากลับ', duelMilestone: 'returned' });
      }
      if (start >= 0 && !(cfg.rcsa2027 && cfg.stage8Rig)) {
        if (h.shape === 'circle' && !returned && !unlocked.has(h.lane!)) note(t, 'ย้อนทาง · ลอดไปทาง Reload เพื่อเปิดเป้า');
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
  if (balls > priorBalls) breakdown.push({ label: 'ส่งบอลประจำทีม ' + (balls - priorBalls) + ' ลูก', points: (balls - priorBalls) * 0.75 });
  if (bonus > priorBonus) breakdown.push({ label: 'โบนัสเขียว ' + (bonus - priorBonus) + ' ลูก', points: bonus - priorBonus });
  let landingCredited = prior?.duelLanded ?? false;
  for (const e of events) {
    if (e.kind === 'land' && e.id === 'pad') {
      const eligible = stage === 8 && !landingCredited && (!cfg.stage8Rig || e.t >= deliveriesCompleteAt);
      e.points = eligible ? landingPoints : 0;
      e.text = cfg.stage8Rig && !eligible && !landingCredited
        ? 'จอดบน RCSA · ส่งบอลให้ครบก่อนลงจบภารกิจ'
        : 'ลงจอดบน RCSA สำเร็จ';
      if (eligible) {
        landingCredited = true;
        e.duelMilestone = 'landed';
      }
      if (e.points) breakdown.push({ label: e.text, points: e.points });
    }
    if (e.kind === 'error' && e.id?.startsWith('โครงห่วง')) {
      e.points = -3;
      breakdown.push({ label: 'ชนโครงห่วง', points: -3 });
    }
  }
  return { visits, breakdown };
}


/** Sum only events that have happened. Keep deductions until the whole mission is scored. */
export function duelRawScore(result: Pick<Result, 'events'> | null, through: number, carried: number) {
  return carried + (result?.events.reduce((sum, event) => sum + (event.t <= through ? event.points ?? 0 : 0), 0) ?? 0);
}

export function bankDuelFlight(prior: NonNullable<FlightEnvironment['completed']>, result: Result, through = Infinity) {
  const balls = new Map(prior.balls.map(({ id, count }) => [id, count]));
  let duelReturned = prior.duelReturned;
  let duelLanded = prior.duelLanded;
  for (const event of result.events) {
    if (event.t > through) continue;
    if (event.kind === 'drop' && event.ok && event.id && event.creditedBalls) {
      balls.set(event.id, (balls.get(event.id) ?? 0) + event.creditedBalls);
    }
    if (event.duelMilestone === 'returned') duelReturned = true;
    if (event.duelMilestone === 'landed') duelLanded = true;
  }
  return {
    ...prior,
    balls: Array.from(balls, ([id, count]) => ({ id, count })),
    visits: [...new Set([...prior.visits, ...result.visits.filter(visit => visit.t <= through).map(({ id }) => id)])],
    duelScore: duelRawScore(result, through, prior.duelScore ?? 0),
    duelReturned,
    duelLanded,
  };
}
