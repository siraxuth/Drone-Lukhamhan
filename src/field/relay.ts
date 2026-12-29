import type { ScenarioConfig, SceneObject } from '@/lib/scenarios';

export const relayMat = { url: '/field/relay.png', width: 10, length: 10, inset: 0 };
export const relayTag = 'สนามผลัดส่งบอล';
export const relayLoad = { L: 10, R: 10 };

// Each lane has a refill station halfway between the two gates.
// Alternate direction at the end of each lane so the route finishes near home.
const layouts: [string, number[]][] = [
  ['ปีกคู่', [-2, 2]],
  ['วิ่งเลียบขอบ', [4, -4]],
  ['สลับฝั่ง', [-4, 2]],
  ['โค้งกลับ', [2, 4]],
  ['คลื่นสี่สาย', [-4, -2, 2, 4]],
  ['ไขว้กลางสนาม', [2, -2, 4, -4]],
  ['พายุย้อนศร', [4, 2, -2, -4]],
  ['วงจรสายฟ้า', [-2, -4, 4, 2]],
];

export const relayCourses = layouts.map(([name, lanes], index) => {
  const objects: SceneObject[] = [];
  const route: { x: number; y: number; drop: boolean }[] = [];
  const pad = (x: number, y: number, reload: boolean) => {
    const n = route.length;
    const height = [20, 35, 50, 15][(n + index) % 4];
    objects.push(reload ? { type: 'pad', role: 'reload', id: 'เติม ' + (n + 1), x, y, height } : {
      type: 'platform', id: 'ส่ง ' + (n + 1), x, y, r: 0.75, height,
      skin: (['orbit', 'pulse', 'sector'] as const)[(index + n) % 3],
      requiredBalls: 20,
    });
    route.push({ x, y, drop: !reload });
  };
  pad(lanes[0], -3, false);
  lanes.forEach((x, i) => {
    const end = i % 2 ? -3 : 3;
    pad(x, 0, true);
    pad(x, end, false);
    for (const y of [-1.5, 1.5]) {
      const low = y < 0 || index < 2;
      objects.push({ type: 'hoop', id: 'ห่วง ' + (objects.length + 1), x, y, size: 1.4,
        zMin: low ? 12 : 55, zMax: low ? 100 : 135, points: 15 });
    }
    if (i + 1 < lanes.length) {
      objects.push(i === 0 && lanes.length === 2 && x * lanes[i + 1] < 0
        ? { type: 'pad', role: 'checkpoint', id: 'จุดตรวจ 1', x: 0, y: end, height: 20, points: 10 }
        : { type: 'waypoint', id: 'จุด ' + (i + 1), order: i + 1,
        x: x + Math.sign(lanes[i + 1] - x), y: end, r: 24, zMin: 60, zMax: 100, points: 10 });
    }
  });
  if (index === 0 || index === 4) {
    objects.push({ type: 'pad', role: 'takeoff', id: 'ฐานกลางสนาม', x: 0, y: 0, height: 20 });
  }
  const config: ScenarioConfig = { event: 'mission', pattern: 'blank', start: { x: 0, y: -3, yaw: 0 },
    objects, requiresPayload: true, tags: [relayTag, 'cargo', 'hoop', 'checkpoint'] };
  return { slug: 'relay-' + (index + 1), title: 'ส่งบอล · ' + name, config, route };
});
