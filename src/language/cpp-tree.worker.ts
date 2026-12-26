/// <reference lib="webworker" />
import { Parser, Language, Edit, type Tree } from 'web-tree-sitter';
import { blockState, templateState, type Template } from './cpp-blocks';
import { sourceTree } from './source-tree';
let parser: Promise<Parser> | undefined;
let previous: Tree | null = null;
let text = '';
function point(source: string, index: number) {
  const prefix = source.slice(0, index);
  return {
    row: prefix.split('\n').length - 1,
    column: index - prefix.lastIndexOf('\n') - 1,
  };
}
// Serialize messages: the grammar only loads once and edits always apply to the last parsed revision.
let chain = Promise.resolve();
self.onmessage = (
  event: MessageEvent<{
    source: string;
    revision: number;
    visual?: boolean;
    validate?: boolean;
    templates?: Template[];
  }>,
) => {
  chain = chain.then(async () => {
    try {
      parser ??= (async () => {
        await Parser.init({
          locateFile: () => new URL('/language/web-tree-sitter.wasm', self.location.origin).href,
        });
        const p = new Parser();
        p.setLanguage(
          await Language.load(new URL('/language/tree-sitter-cpp.wasm', self.location.origin).href),
        );
        return p;
      })();
      const p = await parser;
      if (event.data.templates) {
        self.postMessage({
          revision: event.data.revision,
          templates: event.data.templates.map((item) => templateState(p, item)),
        });
        return;
      }
      const source = event.data.source;
      if (previous) {
        let start = 0;
        while (start < text.length && start < source.length && text[start] === source[start]) start++;
        let oldEnd = text.length,
          newEnd = source.length;
        while (oldEnd > start && newEnd > start && text[oldEnd - 1] === source[newEnd - 1]) {
          oldEnd--;
          newEnd--;
        }
        previous.edit(
          new Edit({
            startIndex: start,
            oldEndIndex: oldEnd,
            newEndIndex: newEnd,
            startPosition: point(text, start),
            oldEndPosition: point(text, oldEnd),
            newEndPosition: point(source, newEnd),
          }),
        );
      }
      const tree = p.parse(source, previous);
      if (!tree) throw new Error('C++ parser ไม่คืนโครงสร้าง');
      previous?.delete();
      previous = tree;
      text = source;
      const mapped = sourceTree(tree.rootNode, source, event.data.revision);
      if (event.data.visual || event.data.validate) {
        self.postMessage({
          revision: mapped.revision,
          error: mapped.error,
          state: !mapped.error && event.data.visual ? blockState(tree.rootNode, source) : undefined,
        });
      } else self.postMessage(mapped);
    } catch (error) {
      previous?.delete();
      previous = null;
      text = '';
      self.postMessage({ revision: event.data.revision, error: String(error) });
    }
  });
};
