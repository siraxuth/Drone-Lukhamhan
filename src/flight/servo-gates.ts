export type GatePort = 1 | 2 | 3 | 4 | 5 | 6;
export type Gate = { port: GatePort; open: number; closed: number };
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
        g.closed !== g.open,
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

// Five Ø20 mm balls in each tube. Adjacent centres are 26 mm apart.
export type FanTune = {
  capacity: 10 | 20 | 30;
  left: number;
  right: number;
  closed: number;
  open: number;
  linked: boolean;
};
export const defaultFan: FanTune = { capacity: 20, left: 128, right: 52, closed: 90, open: 0, linked: true };
export function validFan(f: FanTune) {
  return (
    !!f &&
    [10, 20, 30].includes(f.capacity) &&
    typeof f.linked === 'boolean' &&
    [f.open, f.left, f.right, f.closed].every((a) => Number.isInteger(a) && a >= 0 && a <= 180) &&
    f.open < f.right &&
    f.right < f.closed &&
    f.closed < f.left &&
    (!f.linked || f.left - f.closed === f.closed - f.right)
  );
}
export function fanLayout(angle: number, f = defaultFan) {
  const n = f.capacity / 5,
    pitch = 76 / n,
    rad = Math.PI / 180;
  const radius = 13 / Math.sin((pitch * rad) / 2);
  // Calibrate each half independently, preserving intermediate angles for metering.
  const sweep =
    angle <= f.open
      ? -90
      : angle < f.right
        ? -90 + (52 * (angle - f.open)) / (f.right - f.open)
        : angle <= f.closed
          ? (38 * (angle - f.closed)) / (f.closed - f.right)
          : angle <= f.left
            ? (38 * (angle - f.closed)) / (f.left - f.closed)
            : 38 + (52 * (angle - f.left)) / (180 - f.left);
  const tubes = Array.from({ length: n }, (_, i) => {
    const a = (i - (n - 1) / 2) * pitch;
    return {
      x: radius * Math.sin(a * rad),
      z: radius * Math.cos(a * rad),
      clear: Math.abs(a - sweep) >= 38 + Math.asin(10 / radius) / rad,
    };
  });
  return { radius, tubes, sweep, pitch };
}
