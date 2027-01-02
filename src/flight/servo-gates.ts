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

// Plan view in mm. Model the bottom ball's projection against the rotating plate.
export function chuteClear(x: number, angle: number) {
  const a = ((angle - 90) * Math.PI) / 180;
  const u = x * Math.cos(a) - 32 * Math.sin(a),
    v = x * Math.sin(a) + 32 * Math.cos(a);
  return Math.hypot(Math.max(0, Math.abs(u) - 18), Math.max(0, -v, v - 49)) >= 10;
}
