import type { Node } from 'web-tree-sitter';
export type SourceBlock = {
  id: string;
  kind: string;
  label: string;
  start: number;
  codeStart: number;
  end: number;
  pieces: string[];
  slots: SourceBlock[][];
  text: string;
};
export type SourceTree = {
  revision: number;
  blocks: SourceBlock[];
  tail: string;
  error?: string;
};
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++)
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
export function sourceTree(
  root: Node,
  source: string,
  revision: number,
): SourceTree {
  const occurrence = new Map<string, number>();
  const convert = (node: Node, start: number): SourceBlock => {
    const bodies: Node[] = [];
    if (
      [
        'function_definition',
        'for_statement',
        'for_range_loop',
        'while_statement',
        'do_statement',
        'switch_statement',
        'namespace_definition',
        'class_specifier',
        'struct_specifier',
      ].includes(node.type)
    ) {
      const body = node.childForFieldName('body');
      if (
        body?.type === 'compound_statement' ||
        body?.type === 'declaration_list' ||
        body?.type === 'field_declaration_list'
      )
        bodies.push(body);
    }
    if (node.type === 'if_statement')
      for (const field of ['consequence', 'alternative']) {
        let body = node.childForFieldName(field);
        if (body?.type === 'else_clause')
          body =
            body.namedChildren.find((n) => n.type === 'compound_statement') ??
            null;
        if (body?.type === 'compound_statement') bodies.push(body);
      }
    const pieces: string[] = [];
    const slots: SourceBlock[][] = [];
    let from = start;
    for (const body of bodies) {
      pieces.push(source.slice(from, body.startIndex + 1));
      let cursor = body.startIndex + 1;
      const children = body.namedChildren.map((child) => {
        const result = convert(child, cursor);
        cursor = child.endIndex;
        return result;
      });
      // Keep trailing comments/whitespace with a raw leaf so moving other blocks cannot erase it.
      if (cursor < body.endIndex - 1)
        children.push(
          raw(
            source.slice(cursor, body.endIndex - 1),
            cursor,
            body.endIndex - 1,
          ),
        );
      slots.push(children);
      from = body.endIndex - 1;
    }
    pieces.push(source.slice(from, node.endIndex));
    const label =
      source
        .slice(node.startIndex, bodies[0]?.startIndex ?? node.endIndex)
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 100) || node.type;
    const key = hash(node.type + label);
    const ordinal = occurrence.get(key) ?? 0;
    occurrence.set(key, ordinal + 1);
    return {
      id: `cpp-${key}-${ordinal}`,
      kind: node.type,
      label,
      start,
      codeStart: node.startIndex,
      end: node.endIndex,
      pieces,
      slots,
      text: source.slice(start, node.endIndex),
    };
  };
  const raw = (text: string, start: number, end: number): SourceBlock => ({
    id: `trivia-${start}`,
    kind: 'trivia',
    label: text.trim() || '↵',
    start,
    codeStart: start,
    end,
    pieces: [text],
    slots: [],
    text,
  });
  let from = 0;
  const blocks = root.namedChildren.map((node) => {
    const block = convert(node, from);
    from = node.endIndex;
    return block;
  });
  return {
    revision,
    blocks,
    tail: source.slice(from),
    ...(root.hasError
      ? { error: 'โค้ดยังไม่สมบูรณ์ · คงบล็อกรุ่นก่อนหน้าไว้จนกว่าจะแปลงได้' }
      : {}),
  };
}
export function flattenBlocks(blocks: SourceBlock[]): SourceBlock[] {
  return blocks.flatMap((b) => [b, ...b.slots.flatMap(flattenBlocks)]);
}
export function printSourceBlock(block: SourceBlock): string {
  return block.pieces.reduce(
    (text, piece, index) =>
      text + piece + (block.slots[index]?.map(printSourceBlock).join('') ?? ''),
    '',
  );
}
