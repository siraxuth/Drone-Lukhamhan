/// <reference lib="webworker" />
import { runPhysical, createPhysicalSession } from './physical-engine';
let live: Awaited<ReturnType<typeof createPhysicalSession>> | undefined;
let sent = 0;
let chain = Promise.resolve();
self.onmessage = (event) => {
  chain = chain.then(async () => {
    const { id, blueprint, result, config, kind, until } = event.data;
    try {
      if (kind === 'start') {
        live?.dispose();
        live = await createPhysicalSession(blueprint, result, config);
        sent = 0;
        self.postMessage({ id, result: null });
        return;
      }
      if (kind === 'close') {
        live?.dispose();
        live = undefined;
        return;
      }
      if (kind === 'step') {
        if (!live) throw new Error('ฟิสิกส์ยังไม่เริ่ม');
        const output = live.advance(result, until);
        const delta = {
          ...output,
          frames: output.frames.slice(sent),
          mechanisms: output.mechanisms.slice(sent),
        };
        sent = output.frames.length;
        self.postMessage({ id, result: delta });
        return;
      }
      self.postMessage({
        id,
        result: await runPhysical(blueprint, result, config),
      });
    } catch (error) {
      self.postMessage({ id, error: String(error) });
    }
  });
};
