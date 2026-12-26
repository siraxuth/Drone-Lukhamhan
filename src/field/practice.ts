import type { ScenarioConfig, SceneObject } from '@/lib/scenarios';

export const amberGrid = '/field/amber-grid.png';
export type MatSpec = { url: string; width: number; length: number; inset: number };
export const amberMat: MatSpec = { url: amberGrid, width: 10, length: 10, inset: 0 };

// Image coordinates of the grid, excluding the decorative frame.
export function matRect(mat: MatSpec) {
  const margin = mat.inset / 100;
  const [left, top, right, bottom] =
    mat.url === amberGrid
      ? [143 / 1254, 130 / 1254, 1111 / 1254, 1082 / 1254]
      : [margin, margin, 1 - margin, 1 - margin];
  const width = mat.width / (right - left),
    length = mat.length / (bottom - top);
  return { width, length, x: -mat.width / 2 - left * width, y: -mat.length / 2 - top * length };
}

type Point = [number, number];
const routes: [string, Point[]][] = [
  [
    'เลี้ยวเข้ามุม',
    [
      [0, 2],
      [2, 2],
      [2, 0],
    ],
  ],
  [
    'ตรวจแนวข้างสนาม',
    [
      [-2, 0],
      [-2, 3],
      [0, 3],
      [2, 3],
      [2, 0],
    ],
  ],
  [
    'กวาดพื้นที่รูปตัวยู',
    [
      [0, 3],
      [3, 3],
      [3, -2],
      [0, -2],
    ],
  ],
  [
    'สำรวจสี่มุม',
    [
      [-3, 0],
      [-3, 3],
      [3, 3],
      [3, -3],
      [-3, -3],
    ],
  ],
  [
    'ซิกแซ็กผ่านกลางสนาม',
    [
      [-3, 0],
      [-3, 2],
      [1, 2],
      [1, -1],
      [3, -1],
      [3, 0],
    ],
  ],
  [
    'เลาะแนวรั้ว',
    [
      [0, 4],
      [4, 4],
      [4, -3],
      [-2, -3],
      [-2, 0],
    ],
  ],
  [
    'บันไดสามขั้น',
    [
      [-3, 0],
      [-3, 1],
      [-1, 1],
      [-1, 2],
      [1, 2],
      [1, 3],
      [3, 3],
    ],
  ],
  [
    'เลขแปดสองฝั่ง',
    [
      [0, 3],
      [3, 3],
      [3, 0],
      [0, 0],
      [-3, 0],
      [-3, -3],
      [0, -3],
    ],
  ],
];
const modes = ['ตรวจจุด', 'ไต่ระดับ', 'ลอดประตู', 'บินผสม'];
export const practiceCourses = modes.flatMap((mode, tier) =>
  routes.map(([name, points], index) => {
    const objects: SceneObject[] = [];
    const heights = points.map((_, i) => (tier % 2 ? [100, 140, 110, 160][i % 4] : 100));
    const route = points.map(([x, y], i) => {
      const [px, py] = points[i - 1] ?? [0, 0];
      const z = heights[i];
      if (tier >= 2 && Math.hypot(x - px, y - py) >= 2 && (tier === 2 || i % 2 === 0)) {
        objects.push({
          type: 'hoop',
          id: 'ประตู ' + (i + 1),
          x: (px + x) / 2,
          y: (py + y) / 2,
          yaw: x === px ? 0 : 90,
          size: 1.35,
          zMin: z - 24,
          zMax: z + 24,
          points: 15,
        });
      }
      objects.push({
        type: 'waypoint',
        id: 'จุด ' + (i + 1),
        x,
        y,
        order: i + 1,
        r: 55,
        zMin: z - 17,
        zMax: z + 17,
        points: 10,
      });
      return { x, y };
    });
    const config: ScenarioConfig = {
      event: 'mission',
      pattern: 'blank',
      objects,
      requiresPayload: false,
      tags: ['สนามสีส้ม', mode, 'checkpoint'],
    };
    return { slug: 'amber-' + tier + '-' + index, title: mode + ' · ' + name, config, route, heights, tier };
  }),
);
