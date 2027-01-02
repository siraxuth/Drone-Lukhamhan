export type GatePort = 1 | 2 | 3 | 4 | 5 | 6;
export type Gate = {
  port: GatePort;
  open: number;
  closed: number;
  drops?: Record<number, number>;
};
export type GatePair = { left: Gate; right: Gate };
export const defaultGates: GatePair = {
  left: { port: 1, closed: 0, open: 110 },
  right: { port: 4, closed: 0, open: 110 },
};

export function validGates(pair: GatePair) {
  return (
    [pair?.left, pair?.right].every(
      (g) =>
        g &&
        Number.isInteger(g.port) &&
        g.port >= 1 &&
        g.port <= 6 &&
        [g.open, g.closed].every((n) => Number.isInteger(n) && n >= 0 && n <= 180) &&
        g.closed !== g.open &&
        (g.drops === undefined || (
          g.drops !== null && typeof g.drops === 'object' && !Array.isArray(g.drops) &&
          Object.entries(g.drops).every(([key, count]) => {
            const angle = Number(key);
            return Number.isInteger(angle) && String(angle) === key && angle >= 0 && angle <= 180 &&
              angle !== g.closed && Number.isInteger(count) && count >= 1 && count <= 20;
          })
        )),
    ) && pair.left.port !== pair.right.port
  );
}

export function dualCommand({ left, right }: GatePair, state: 'closed' | 'open') {
  return `drone.servoAngleDual(PORT${left.port}, ${left[state]}, PORT${right.port}, ${right[state]});`;
}

// Arduino map() truncates the division before adding the output offset, including on reversed horns.
export type ServoCurve = { min: number; max: number; center?: number; low?: number; mid?: number; high?: number };
export function pulseAt(angle: number, curve: ServoCurve) {
  const { min, max, center, low = 0, mid = 90, high = 180 } = curve;
  const a = Math.max(low, Math.min(high, angle));
  if (center === undefined) return min + Math.trunc(((a - low) * (max - min)) / (high - low));
  return a <= mid
    ? min + Math.trunc(((a - low) * (center - min)) / (mid - low))
    : center + Math.trunc(((a - mid) * (max - center)) / (high - mid));
}

// Find the commanded degree on the same calibrated curve used to send PWM.
export function angleForPulse(pulse: number, curve: ServoCurve) {
  const low = curve.low ?? 0;
  const high = curve.high ?? 180;
  let closest = low;
  let error = Infinity;
  for (let degree = low; degree <= high; degree++) {
    const difference = Math.abs(pulseAt(degree, curve) - pulse);
    if (difference < error) {
      closest = degree;
      error = difference;
    }
  }
  return closest;
}

// Five Ø20 mm balls in each tube. Adjacent centres are 24 mm apart.
export type FanTune = {
  capacity: 10 | 20;
  left: number;
  right: number;
  closed: number;
  open: number;
  linked: boolean;
};
export const defaultFan: FanTune = { capacity: 20, left: 131, right: 49, closed: 90, open: 0, linked: true };
export function validFan(f: FanTune) {
  return (
    !!f &&
    [10, 20].includes(f.capacity) &&
    typeof f.linked === 'boolean' &&
    [f.open, f.left, f.right, f.closed].every((a) => Number.isInteger(a) && a >= 0 && a <= 180) &&
    f.open < f.right &&
    f.right < f.closed &&
    f.closed < f.left && f.left < 180 &&
    (!f.linked || f.left - f.closed === f.closed - f.right)
  );
}
export function fanLayout(angle: number, f = defaultFan) {
  // Measured at 1° steps from the I2 mid-plane, Ø20 mm ball projection.
  // Shaft (0, -38.5), slot end at pivot, cam pre-rotated -9.92°.
  const sweep = angle <= f.open ? -90
    : angle < f.right ? -90 + 49 * (angle - f.open) / (f.right - f.open)
    : angle <= f.closed ? 41 * (angle - f.closed) / (f.closed - f.right)
    : angle <= f.left ? 41 * (angle - f.closed) / (f.left - f.closed)
    : 41 + 49 * (angle - f.left) / (180 - f.left);
  const a = Math.round(sweep);
  const tubes = [
    { x: -12, z: 12, clear: a < -82 || a >= 40 },
    { x: -12, z: -12, clear: a < -47 || a >= 16 },
    { x: 12, z: 12, clear: a < -33 || a >= 88 },
    { x: 12, z: -12, clear: a < -20 || a >= 43 },
  ];
  return { tubes, sweep };
}
