import type { ScenarioConfig, SceneObject } from '../lib/scenarios';

export type Side = 'red' | 'blue';
export type Duel = {
  side: Side;
  stage: number;
  seconds?: number;
  holdMs?: number;
  radius?: number;
  ceiling?: number;
  gatePoints?: number;
  landingPoints?: number;
};
export const duelTag = 'ศึกส่งบอลสองสี';
export const duelMat = { url: '/field/duel.png', width: 10, length: 10, inset: 0 };
export const teamNames = { red: 'แดง', blue: 'น้ำเงิน' };
export const teamColors = { red: '#ff455f', blue: '#36bdff', green: '#60ff60' };
export const stages = [
  ['เที่ยวบินแรก', 'ลอดซุ้มต่ำแล้วหยุดเหนือ Check Point 1 วินาที'],
  ['ระดับความสูง', 'ผ่านจุดตรวจแล้วลอดห่วงสูง 1 ใบ'],
  ['เลือกช่องบิน', 'ผ่านจุดตรวจแล้วลอดห่วงสูงทั้ง 3 ใบไปทาง Reload'],
  ['ส่งบอลเที่ยวแรก', 'ลอดห่วงสูงแล้วส่งบอล 20 ลูกลงเป้าหมายเลขเดียวกัน'],
  ['เติมสัมภาระ', 'ส่งบอลสองเป้า เป้าละ 20 ลูก แวะเติมที่ Reload ระหว่างเที่ยว'],
  ['พิชิตสามเป้า', 'ผ่านห่วงทั้งสามและส่งบอลให้ครบ 60 ลูก'],
  ['เป้าสีเขียว', 'ส่งครบสามเป้า เติมบอล แล้วกลับมาส่งอีก 20 ลูกที่เป้าเขียว'],
  ['แข่งขันเต็มรูปแบบ', 'ส่งบอล 60 ลูกให้ทีมและ 20 ลูกที่เป้าเขียว กลับลง RCSA ภายใน 180 วินาที'],
] as const;
export const duelMax = [10, 15, 25, 30, 50, 70, 90, 100];
export const laneCount = [0, 1, 3, 1, 2, 3, 3, 3];
export const deliveryCount = [0, 0, 0, 1, 2, 3, 3, 3];
const m = (pixels: number) => Math.round(((pixels * duelMat.width) / 960) * 100) / 100;
const objects: SceneObject[] = [];
for (const team of ['red', 'blue'] as const) {
  const sign = team === 'red' ? -1 : 1;
  const x = sign * m(200);
  const id = teamNames[team];
  for (const [role, y, label] of [
    ['takeoff', 320, 'RCSA'],
    ['checkpoint', 120, 'Check Point'],
    ['reload', -160, 'Reload'],
  ] as const)
    objects.push({ type: 'pad', team, role, id: id + ' ' + label, x, y: m(y), height: 15, size: 0.85 });
  objects.push({ type: 'hoop', team, shape: 'arch', id: id + ' ซุ้ม', x, y: m(220), size: 1, zMin: 0, zMax: 80 });
  [320, 200, 80].forEach((offset, i) => {
    const pos = { team, x: sign * m(offset), lane: i + 1 };
    objects.push(
      { type: 'hoop', ...pos, shape: 'circle', id: id + ' ห่วง ' + (i + 1), y: 0, size: 0.9, zMin: 70, zMax: 160 },
      { type: 'platform', ...pos, id: id + ' เป้า ' + (i + 1), y: m(-320), height: 15, r: 0.425, requiredBalls: 20 },
    );
  });
}
objects.push({
  type: 'platform',
  id: 'โบนัสเขียว',
  team: 'green',
  x: 0,
  y: m(320),
  height: 15,
  r: 0.425,
  requiredBalls: 20,
});
export const duelCourses = stages.flatMap(([name, goal], i) =>
  (['red', 'blue'] as const).map((side) => {
    const stage = i + 1;
    const home = objects.find((o) => o.team === side && o.type === 'pad' && o.role === 'takeoff')!;
    const config: ScenarioConfig = {
      event: 'mission',
      pattern: 'blank',
      objects: structuredClone(objects),
      duel: { side, stage },
      start: { x: home.x, y: home.y, yaw: 180 },
      tags: [duelTag, 'ทีม' + teamNames[side], 'hoop', 'cargo'],
      requiresPayload: i >= 3,
    };
    return {
      slug: 'duel-' + stage + '-' + side,
      title: 'สองสี 0' + stage + ' · ' + teamNames[side] + ' · ' + name,
      config,
      goal,
    };
  }),
);
