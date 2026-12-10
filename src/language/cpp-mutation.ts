import { flattenBlocks, type SourceTree } from './source-tree';

/** Insert into an existing routine without regenerating any of the user's C++. */
export function appendCppStatement(
  source: string,
  tree: SourceTree,
  routine: string,
  statement: string,
) {
  if (tree.error) throw new Error('โค้ดยังไม่สมบูรณ์ · แก้ syntax ก่อนใส่ค่าจูน');
  const functions = flattenBlocks(tree.blocks).filter(
    (node) => node.kind === 'function_definition' && node.slots.length > 0,
  );
  const target =
    functions.find((node) =>
      new RegExp(`\\b${routine}\\s*\\(`).test(node.label),
    ) ?? functions.find((node) => /\bsetup\s*\(/.test(node.label));
  if (!target)
    return {
      source:
        source +
        '\nvoid setup() {\n  drone.beginDefault();\n  ' +
        statement +
        '\n}\n',
      routine: 'setup',
    };
  const body = target.slots[0].filter((node) => node.kind !== 'trivia');
  const last = body.at(-1);
  const at =
    last?.kind === 'return_statement'
      ? last.codeStart
      : source.lastIndexOf('}', target.end - 1);
  if (at < target.codeStart) throw new Error('ไม่พบจุดแทรกคำสั่ง');
  return {
    source: source.slice(0, at) + '\n  ' + statement + '\n' + source.slice(at),
    routine: target.label,
  };
}
export function insertCppStatement(
  source: string,
  routine: string,
  statement: string,
): Promise<{ source: string; routine: string }> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL('./cpp-tree.worker.ts', import.meta.url),
      { type: 'module' },
    );
    const timer = setTimeout(() => {
      worker.terminate();
      reject(new Error('อ่านโครงสร้าง C++ เกินเวลา'));
    }, 15000);
    const close = () => {
      clearTimeout(timer);
      worker.terminate();
    };
    worker.onerror = () => {
      close();
      reject(new Error('อ่านโครงสร้าง C++ ไม่สำเร็จ'));
    };
    worker.onmessage = (event: MessageEvent<SourceTree>) => {
      close();
      try {
        resolve(appendCppStatement(source, event.data, routine, statement));
      } catch (error) {
        reject(error);
      }
    };
    worker.postMessage({ source, revision: 1 });
  });
}
