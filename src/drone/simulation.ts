import type { DroneBlueprint } from './blueprint';
import type { FlightConfig, Frame, Result } from '@/flight/engine';
export type SimulationCommand =
  | { type: 'servo'; ports: Array<{ port: number; pulse: number }> }
  | { type: 'led'; port: number; rgb: [number, number, number] }
  | { type: 'mechanism'; kind: 'cargo' | 'shooter'; ids: string[] };
export type MechanismFrame = {
  t: number;
  modules: Record<
    string,
    { pulse: number; loaded: number; rgb?: [number, number, number] }
  >;
  particles: Array<{
    id: string;
    kind: 'ball' | 'dart';
    radius: number;
    position: [number, number, number];
  }>;
};
export type PhysicalRun = {
  frames: Frame[];
  mechanisms: MechanismFrame[];
  massStartKg: number;
  massEndKg: number;
};
let worker: Worker | undefined;
let nextId = 0;
const waiting = new Map<
  number,
  {
    resolve: (value: PhysicalRun) => void;
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }
>();
export function simulatePhysical(
  blueprint: DroneBlueprint,
  result: Result,
  config: FlightConfig,
): Promise<PhysicalRun> {
  if (!worker) {
    worker = new Worker(new URL('./simulation.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (e) => {
      const job = waiting.get(e.data.id);
      if (!job) return;
      clearTimeout(job.timer);
      waiting.delete(e.data.id);
      e.data.error
        ? job.reject(new Error(e.data.error))
        : job.resolve(e.data.result);
    };
    worker.onerror = () => {
      for (const job of waiting.values()) {
        clearTimeout(job.timer);
        job.reject(new Error('เอนจินฟิสิกส์หยุดทำงาน'));
      }
      waiting.clear();
      worker?.terminate();
      worker = undefined;
    };
  }
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      waiting.delete(id);
      reject(new Error('คำนวณฟิสิกส์เกินเวลาที่กำหนด'));
    }, 30000);
    waiting.set(id, { resolve, reject, timer });
    worker!.postMessage({ id, blueprint, result, config });
  });
}

/** A live flight keeps the same rigid bodies and motor integrators between stick updates. */
export async function createLivePhysical(
  blueprint: DroneBlueprint,
  reference: Result,
  config: FlightConfig,
) {
  const worker = new Worker(
    new URL('./simulation.worker.ts', import.meta.url),
    { type: 'module' },
  );
  let id = 0;
  let closed = false;
  const requests = new Map<
    number,
    {
      resolve: (value: PhysicalRun) => void;
      reject: (error: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  const call = (kind: string, result?: Result, until?: number) =>
    new Promise<PhysicalRun>((resolve, reject) => {
      if (closed) {
        reject(new Error('เที่ยวบินปิดแล้ว'));
        return;
      }
      const key = ++id;
      const timer = setTimeout(() => {
        requests.delete(key);
        reject(new Error('ฟิสิกส์ตอบกลับช้าเกินกำหนด'));
      }, 15000);
      requests.set(key, { resolve, reject, timer });
      worker.postMessage({
        id: key,
        kind,
        blueprint: kind === 'start' ? blueprint : undefined,
        config: kind === 'start' ? config : undefined,
        result,
        until,
      });
    });
  const dispose = () => {
    closed = true;
    worker.terminate();
    for (const p of requests.values()) {
      clearTimeout(p.timer);
      p.reject(new Error('เที่ยวบินปิดแล้ว'));
    }
    requests.clear();
  };
  worker.onmessage = (e) => {
    const p = requests.get(e.data.id);
    if (!p) return;
    clearTimeout(p.timer);
    requests.delete(e.data.id);
    e.data.error ? p.reject(new Error(e.data.error)) : p.resolve(e.data.result);
  };
  worker.onerror = dispose;
  try {
    await call('start', reference);
  } catch (error) {
    dispose();
    throw error;
  }
  const accumulated: PhysicalRun = {
    frames: [],
    mechanisms: [],
    massStartKg: 0,
    massEndKg: 0,
  };
  return {
    dispose,
    async advance(result: Result, until: number) {
      const next = await call('step', result, until);
      accumulated.frames.push(...next.frames);
      accumulated.mechanisms.push(...next.mechanisms);
      accumulated.massStartKg = next.massStartKg;
      accumulated.massEndKg = next.massEndKg;
      return accumulated;
    },
  };
}
export type LivePhysical = Awaited<ReturnType<typeof createLivePhysical>>;
