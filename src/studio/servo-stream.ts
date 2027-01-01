import type { ServoTuningSession } from './serial';
import type { ServoPortNumber } from './servo-ports';

type Position = { port: ServoPortNumber; pulse: number };

/** Throttle live targets without starving a continuous drag or queuing stale positions. */
export function streamServoPositions(
  session: ServoTuningSession,
  onAccepted: (position: Position) => void,
  onError: (error: Error) => void,
  interval = 100,
) {
  let target: Position | undefined;
  let accepted = '';
  let busy = false;
  let stopped = false;
  let nextSendAt = 0;

  const send = async () => {
    if (stopped || busy || !target || performance.now() < nextSendAt) return;
    const position = target;
    const key = `${position.port}:${position.pulse}`;
    if (key === accepted) return;
    busy = true;
    nextSendAt = performance.now() + interval;
    try {
      await session.sendPosition(position.port, position.pulse);
      if (!stopped) { accepted = key; onAccepted(position); }
    } catch (error) {
      if (!stopped) {
        stopped = true;
        clearInterval(timer);
        onError(error instanceof Error ? error : new Error(String(error)));
      }
    } finally { busy = false; }
  };
  const timer = setInterval(() => { void send(); }, interval);
  return {
    setTarget(port: ServoPortNumber, pulse: number, repeat = false) {
      if (stopped) return;
      if (repeat) accepted = '';
      target = { port, pulse: Math.round(pulse) };
      void send();
    },
    stop() { stopped = true; clearInterval(timer); },
  };
}
