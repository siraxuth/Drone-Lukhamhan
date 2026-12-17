/**
 * A small symbol index for the board's C++ files, used by the editor's hover card.
 * It reads declarations only: values shown are what can be worked out from the source, never run-time values.
 */
export type SymbolKind = 'constant' | 'macro' | 'variable' | 'parameter' | 'function' | 'enumerator' | 'type';
type MemberAccess = 'public' | 'protected' | 'private';
export type CodeSymbol = {
  name: string; kind: SymbolKind; type: string; init?: string; params?: string; owner?: string;
  internal?: boolean; access?: MemberAccess;
  file: string; line: number; at: number; from: number; to: number; decl: string; doc: string;
};
export type SymbolInfo = {
  name: string; kind: string; type: string; typeNote?: string; value?: string; note?: string;
  decl: string; doc?: string; where: string;
};

const TYPE_NOTES: Record<string, string> = {
  bool: '1 ไบต์ · true / false', char: '1 ไบต์ · -128 ถึง 127', int8_t: '1 ไบต์ · -128 ถึง 127',
  uint8_t: '1 ไบต์ · 0 ถึง 255', byte: '1 ไบต์ · 0 ถึง 255', int: '2 ไบต์ · -32768 ถึง 32767', int16_t: '2 ไบต์ · -32768 ถึง 32767',
  uint16_t: '2 ไบต์ · 0 ถึง 65535', 'unsigned int': '2 ไบต์ · 0 ถึง 65535', long: '4 ไบต์ · ราว ±2.1 พันล้าน', int32_t: '4 ไบต์ · ราว ±2.1 พันล้าน',
  uint32_t: '4 ไบต์ · 0 ถึง 4,294,967,295', 'unsigned long': '4 ไบต์ · 0 ถึง 4,294,967,295', float: '4 ไบต์ · ทศนิยมราว 6–7 หลัก',
  double: '4 ไบต์บน Nano (เท่ากับ float)', size_t: '2 ไบต์ · 0 ถึง 65535', void: 'ไม่คืนค่า',
};
// Names the Arduino Nano core defines, so that constants built from them still resolve.
const BUILTINS: Record<string, number> = {
  HIGH: 1, LOW: 0, INPUT: 0, OUTPUT: 1, INPUT_PULLUP: 2, true: 1, false: 0, UINT8_MAX: 255, UINT16_MAX: 65535,
  A0: 14, A1: 15, A2: 16, A3: 17, A4: 18, A5: 19, A6: 20, A7: 21,
};
const NOT_TYPES = new Set(['return', 'else', 'delete', 'new', 'case', 'goto', 'throw', 'if', 'while', 'for', 'switch', 'sizeof', 'do', 'public', 'private', 'protected', 'extern']);

/** Blank out comments and string contents while keeping every offset and line break. */
function strip(text: string) {
  return text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g,
    part => part[0] === '"' || part[0] === "'" ? part[0] + ' '.repeat(Math.max(0, part.length - 2)) + part[0] : part.replace(/[^\n]/g, ' '));
}

/** The comment block directly above a declaration, or the one after it on the same line. */
function docFor(lines: string[], line: number) {
  const trailing = /\/\/\s*(.*)$/.exec(lines[line] ?? '')?.[1];
  const above: string[] = [];
  for (let i = line - 1; i >= 0 && /^\s*\/\//.test(lines[i]); i--) {
    const text = lines[i].replace(/^\s*\/\/+\s?/, '').trim();
    if (text && !/^[=\-]{4,}$/.test(text)) above.unshift(text);
  }
  return [...above, ...(trailing ? [trailing.trim()] : [])].join('\n');
}

const cleanType = (type: string) => type.replace(/\b(?:static|inline|virtual|extern|explicit|friend)\b/g, '').replace(/\s+/g, ' ').trim();

export function indexFile(file: string, text: string): CodeSymbol[] {
  const code = strip(text.replace(/\r/g, ''));
  const lines = text.replace(/\r/g, '').split('\n');
  const starts = [0];
  for (let i = 0; i < code.length; i++) if (code[i] === '\n') starts.push(i + 1);
  const lineOf = (at: number) => { let a = 0, b = starts.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (starts[m] <= at) a = m; else b = m - 1; } return a; };

  // Brace blocks, with the class or enum that opens each one.
  type Block = { from: number; to: number; owner?: string; kind: 'class' | 'enum' | 'code'; internal?: boolean; access?: { at: number; value: MemberAccess }[] };
  const blocks: Block[] = [];
  const open: Block[] = [];
  for (let i = 0; i < code.length; i++) {
    if (code[i] === '{') {
      const head = code.slice(Math.max(0, i - 160), i);
      const cls = /\b(class|struct|namespace)\s+([A-Za-z_]\w*)?[^;{}()=]*$/.exec(head);
      const en = /\benum(?:\s+class)?\s*([A-Za-z_]\w*)?[^;{}()=]*$/.exec(head);
      const block: Block = { from: i, to: code.length, kind: en ? 'enum' : cls ? 'class' : 'code', owner: en?.[1] ?? cls?.[2] };
      if (open.at(-1)?.internal || (cls?.[1] === 'namespace' && !cls[2])) block.internal = true;
      if (!en && cls && cls[1] !== 'namespace') block.access = [{ at: i, value: cls[1] === 'struct' ? 'public' : 'private' }];
      blocks.push(block); open.push(block);
    } else if (code[i] === '}') { const block = open.pop(); if (block) block.to = i; }
  }
  const inside = (at: number) => { let found: Block | undefined; for (const b of blocks) if (b.from < at && at <= b.to && (!found || b.from > found.from)) found = b; return found; };
  for (const label of code.matchAll(/\b(public|private|protected)[ \t]*:(?!:)/g)) {
    inside(label.index)?.access?.push({ at: label.index, value: label[1] as MemberAccess });
  }
  const out: CodeSymbol[] = [];
  const push = (symbol: Omit<CodeSymbol, 'file' | 'line' | 'from' | 'to' | 'doc' | 'decl'> & { scope?: Block; decl?: string }) => {
    const line = lineOf(symbol.at);
    const { scope, decl, ...rest } = symbol;
    const local = scope && scope.kind === 'code';
    out.push({ ...rest, file, line: line + 1, from: local ? scope.from : 0, to: local ? scope.to : code.length,
      owner: rest.owner ?? (scope?.kind === 'class' ? scope.owner : undefined),
      access: scope?.access?.findLast(entry => entry.at < rest.at)?.value,
      internal: rest.internal || scope?.internal,
      decl: decl ?? lines[line].replace(/\/\/.*$/, '').trim(), doc: docFor(lines, line) });
  };

  for (const m of code.matchAll(/^[ \t]*#[ \t]*define[ \t]+([A-Za-z_]\w*)(?![\w(])[ \t]*([^\n]*)/gm)) {
    push({ name: m[1], kind: 'macro', type: 'macro', init: m[2].trim() || undefined, at: m.index + m[0].indexOf(m[1]) });
  }
  for (const m of code.matchAll(/\b(class|struct|enum(?:\s+class)?)\s+([A-Za-z_]\w*)[^;{()]*\{/g)) {
    const at = m.index + m[0].indexOf(m[2], m[1].length);
    push({ name: m[2], kind: 'type', type: m[1], at, scope: inside(at) });
  }
  for (const block of blocks.filter(b => b.kind === 'enum')) {
    const scope = inside(block.from);
    let next = 0, known = true, offset = block.from + 1;
    for (const part of code.slice(block.from + 1, block.to).split(',')) {
      const m = /^\s*([A-Za-z_]\w*)\s*(?:=\s*([^]*?))?\s*$/.exec(part);
      if (m) {
        if (m[2] !== undefined) { const v = Number(m[2]); known = Number.isFinite(v); next = v; }
        push({ name: m[1], kind: 'enumerator', type: `enum${block.owner ? ` ${block.owner}` : ''}`, init: known ? String(next) : m[2], owner: block.owner, at: offset + part.indexOf(m[1]), scope });
        next++;
      }
      offset += part.length + 1;
    }
  }

  // Functions: "type name(params)" followed by a body, a semicolon or const.
  const functions = /(^|[;{}\n]|\b(?:public|private|protected)[ \t]*:)([ \t]*(?:(?:static|inline|virtual|constexpr|extern|unsigned|signed|volatile|const)\s+)*[A-Za-z_][\w:]*(?:<[^<>]*>)?(?:[ \t]*[*&]+)?)[ \t\n]+[*&]*((?:[A-Za-z_]\w*::)?[A-Za-z_]\w*)[ \t]*\(([^(){};]*(?:\([^()]*\)[^(){};]*)*)\)[ \t\n]*(?:const[ \t\n]*)?(?=[{;])/g;
  for (const m of code.matchAll(functions)) {
    const type = cleanType(m[2]);
    const first = type.split(/\s+/)[0];
    if (NOT_TYPES.has(first) && first !== 'extern') continue;
    const at = m.index + m[0].indexOf(m[3], m[1].length + m[2].length);
    const scope = inside(at);
    if (scope?.kind === 'code') continue;  // "Type object(args);" inside a body is not a function
    const [owner, name] = m[3].includes('::') ? m[3].split('::') : [undefined, m[3]];
    const params = m[4].replace(/\s+/g, ' ').trim();
    // An argument list of literals is an object being constructed, e.g. Adafruit_NeoPixel strip(20, A1);
    if (/^(?:\d|"|')/.test(params)) continue;
    if (code[m.index + m[0].length] === ';' && params && params.split(',').some(p => /^\s*[A-Za-z_]\w*\s*$/.test(p) && !(p.trim() in TYPE_NOTES))) continue;
    push({ name, owner, kind: 'function', type, params, at, scope, internal: /\bstatic\b/.test(m[2]), decl: `${type} ${m[3]}(${params})` });
    const body = blocks.find(b => b.from >= m.index + m[0].length - 1 && code.slice(m.index + m[0].length, b.from).trim() === '');
    if (!body || !params) continue;
    let offset = at + name.length;
    for (const part of params.split(',')) {
      const p = /^\s*(.+?[\s*&])\s*([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\s*(?:=\s*(.+?))?\s*$/.exec(part);
      if (p) {
        const where = code.indexOf(p[2], offset);
        push({ name: p[2], kind: 'parameter', type: p[1].trim(), init: p[3], at: where < 0 ? at : where, scope: body, decl: part.trim() });
        if (where >= 0) offset = where + p[2].length;
      }
    }
  }

  // Variables and constants: "type name [= init];", also "for (type name = init;".
  const variables = /(^|[;{}(]|\n|:[ \t]*\n)([ \t]*(?:(?:static|constexpr|const|volatile|extern|unsigned|signed|inline)\s+)*[A-Za-z_][\w:]*(?:<[^<>]*>)?(?:[ \t]*[*&]+[ \t]*|[ \t]+)(?:const[ \t]+)?)([A-Za-z_]\w*)[ \t]*(\[[^\]\n]*\])?[ \t]*(?:=[ \t\n]*([^;]+?)|\{([^{};]*)\}|\(([^(){};]*)\))?[ \t]*;/g;
  for (let m = variables.exec(code); m; m = variables.exec(code)) {
    variables.lastIndex = m.index + m[0].length - 1;  // the closing ";" also starts the next declaration
    const type = cleanType(m[2]);
    if (type.split(/\s+/).some(word => NOT_TYPES.has(word) && word !== 'extern') || !type) continue;
    const at = m.index + m[1].length + m[2].length + m[0].slice(m[1].length + m[2].length).indexOf(m[3]);
    const scope = inside(at);
    // "name(args)" is only an object when it sits outside every class and the args are values.
    if (m[7] !== undefined && (scope?.kind === 'class' || /^\s*$|\b(?:u?int\d*_t|int|char|bool|float)\b/.test(m[7]))) continue;
    if (out.some(s => s.at === at)) continue;
    const constant = /\b(?:constexpr|const)\b/.test(type) && !/\*/.test(type);
    push({ name: m[3], kind: constant ? 'constant' : 'variable', type: type + (m[4] ?? ''), init: (m[5] ?? m[6] ?? m[7])?.replace(/\s+/g, ' ').trim(), at, scope });
  }
  return out;
}

export type SymbolIndex = Map<string, CodeSymbol[]>;
export function indexFiles(files: Record<string, string>): SymbolIndex {
  const index: SymbolIndex = new Map();
  for (const [file, text] of Object.entries(files)) {
    for (const symbol of indexFile(file, text)) {
      const list = index.get(symbol.name);
      if (list) list.push(symbol); else index.set(symbol.name, [symbol]);
    }
  }
  return index;
}

/** Evaluate a constant expression: numbers, other constants, casts and the usual operators. Never runs code. */
export function evaluate(expression: string, lookup: (name: string) => { value: number; float: boolean } | null): { value: number; float: boolean } | null {
  const source = expression.replace(/\b(?:static_cast|reinterpret_cast)\s*<[^<>]*>/g, '')
    .replace(/\(\s*(?:unsigned\s+)?(?:u?int\d*_t|int|long|byte|char|float|double)\s*\)/g, '');
  const tokens = source.match(/0[xX][\da-fA-F]+[uUlL]*|0[bB][01]+|\d*\.?\d+(?:[eE][+-]?\d+)?[fFuUlL]*|[A-Za-z_][\w:]*|<<|>>|[-+*/%()|&^~]|\S/g);
  if (!tokens?.length) return null;
  let at = 0;
  type V = { value: number; float: boolean } | null;
  const levels = [['|'], ['^'], ['&'], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
  const unary = (): V => {
    const token = tokens[at++];
    if (token === undefined) return null;
    if (token === '(') { const v = binary(0); return tokens[at++] === ')' ? v : null; }
    if (token === '-' || token === '+' || token === '~') { const v = unary(); return v && { value: token === '-' ? -v.value : token === '~' ? ~v.value : v.value, float: v.float }; }
    if (/^(?:\d|\.\d)/.test(token)) {
      const float = !/^0[xXbB]/.test(token) && /[.eEfF]/.test(token);
      const value = Number(token.replace(/[uUlL]+$/, '').replace(/^(?!0[xX])(.*?)[fF]$/, '$1'));
      return Number.isFinite(value) ? { value, float } : null;
    }
    if (/^[A-Za-z_]/.test(token) && tokens[at] !== '(') return lookup(token.split('::').pop()!);
    return null;
  };
  const binary = (level: number): V => {
    if (level === levels.length) return unary();
    let left = binary(level + 1);
    while (left && levels[level].includes(tokens[at])) {
      const op = tokens[at++];
      const right = binary(level + 1);
      if (!right) return null;
      const a: number = left.value, b: number = right.value, float: boolean = left.float || right.float;
      if ((op === '/' || op === '%') && b === 0) return null;
      const value: number = op === '|' ? a | b : op === '^' ? a ^ b : op === '&' ? a & b : op === '<<' ? a << b : op === '>>' ? a >> b
        : op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : op === '%' ? a % b : float ? a / b : Math.trunc(a / b);
      left = { value, float };
    }
    return left;
  };
  const result = binary(0);
  return at === tokens.length ? result : null;
}

/** The identifier that covers `offset`, and the object it is a member of (drone. / pArduino->). */
export function wordAt(text: string, offset: number) {
  if (!/\w/.test(text[offset] ?? '')) return null;
  let start = offset, end = offset;
  while (start > 0 && /\w/.test(text[start - 1])) start--;
  while (end < text.length && /\w/.test(text[end])) end++;
  const name = text.slice(start, end);
  if (/^\d/.test(name) || strip(text).slice(start, end) !== name) return null;  // numbers, comments, strings
  const owner = /([A-Za-z_]\w*)\s*(?:\.|->|::)\s*$/.exec(text.slice(Math.max(0, start - 60), start))?.[1];
  return { name, owner, start, end };
}

const OWNERS: Record<string, string> = { drone: 'DroneEasy', pArduino: 'Arduino' };
const KIND_LABEL: Record<SymbolKind, string> = { constant: 'ค่าคงที่', macro: 'มาโคร (#define)', variable: 'ตัวแปร', parameter: 'พารามิเตอร์', function: 'ฟังก์ชัน', enumerator: 'ค่าใน enum', type: 'ชนิดข้อมูล' };

export function describeSymbol(index: SymbolIndex, file: string, text: string, offset: number, overrides: Record<string, number> = {}): SymbolInfo | null {
  const word = wordAt(text, offset);
  if (!word) return null;
  const owner = word.owner ? OWNERS[word.owner] ?? word.owner : undefined;
  let found = (index.get(word.name) ?? []).filter(s => (!s.internal || s.file === file) && (s.from === 0 || (s.file === file && offset >= s.from - 400 && offset <= s.to && (s.kind === 'parameter' ? offset >= s.at : offset >= s.from))));
  if (owner) { const members = found.filter(s => s.owner === owner); if (members.length) found = members; else if (OWNERS[word.owner!]) return null; }
  // Closest scope first, then this file, then headers (they carry the declaration and its comment).
  const rank = (s: CodeSymbol) => (s.from > 0 ? 1e9 + s.from : 0) + (s.file === file ? 4 : 0) + (s.file.endsWith('.hpp') ? 2 : 0) + (s.doc ? 1 : 0);
  const symbol = found.sort((a, b) => rank(b) - rank(a))[0];
  if (!symbol) {
    const value = BUILTINS[word.name];
    return value === undefined || word.name === 'true' || word.name === 'false' ? null
      : { name: word.name, kind: 'ค่าของ Arduino Nano', type: 'int', value: String(value), decl: word.name, where: 'Arduino core' };
  }

  const seen = new Set<string>();
  const lookup = (name: string): { value: number; float: boolean } | null => {
    if (name in overrides) return { value: overrides[name], float: !Number.isInteger(overrides[name]) };
    const target = (index.get(name) ?? []).find(s => (s.kind === 'constant' || s.kind === 'macro' || s.kind === 'enumerator') && s.init !== undefined);
    if (!target) return name in BUILTINS ? { value: BUILTINS[name], float: false } : null;
    if (seen.has(name)) return null;
    seen.add(name);
    const result = evaluate(target.init!, lookup);
    seen.delete(name);
    return result && { value: result.value, float: result.float || /\b(?:float|double)\b/.test(target.type) };
  };
  const shown = (value: number) => Number.isInteger(value) ? String(value) : String(Math.round(value * 10000) / 10000);

  const base = symbol.type.replace(/\b(?:const|constexpr|static|volatile|inline|extern)\b/g, '').replace(/\[[^\]]*\]|[*&]/g, '').replace(/\s+/g, ' ').trim();
  const declarationDoc = symbol.kind === 'function' && !symbol.doc
    ? found.find(item => item.kind === 'function' && item.owner === symbol.owner && item.params === symbol.params && item.doc)?.doc
    : undefined;
  const info: SymbolInfo = {
    name: symbol.owner ? `${symbol.owner}::${symbol.name}` : symbol.name,
    kind: KIND_LABEL[symbol.kind] + (symbol.from > 0 && symbol.kind === 'variable' ? ' (ในบล็อกนี้)' : ''),
    type: symbol.kind === 'function' ? `${symbol.type} (${symbol.params ?? ''})` : symbol.type,
    typeNote: /[*[]/.test(symbol.type) ? undefined : TYPE_NOTES[base],
    decl: symbol.decl, doc: symbol.doc || declarationDoc, where: `${symbol.file}:${symbol.line}`,
  };
  const isConstant = symbol.kind === 'constant' || symbol.kind === 'macro' || symbol.kind === 'enumerator';
  if (isConstant && symbol.name in overrides) {
    info.value = shown(overrides[symbol.name]);
    const written = symbol.init === undefined ? null : evaluate(symbol.init, name => BUILTINS[name] === undefined ? null : { value: BUILTINS[name], float: false });
    if (written && written.value !== overrides[symbol.name]) info.note = `หน้า Config ตั้งเป็น ${info.value} และจะใช้ค่านี้ตอนคอมไพล์ (ในไฟล์เขียน ${symbol.init})`;
  } else if (symbol.init !== undefined) {
    const result = /^(?:true|false|nullptr)$/.test(symbol.init) ? null : evaluate(symbol.init, lookup);
    const text_ = result ? shown(result.value) : symbol.init;
    const value = result && text_ !== symbol.init ? `${text_}  (= ${symbol.init})` : text_;
    if (isConstant) info.value = value;
    else {
      info.value = value;
      info.note = symbol.kind === 'parameter' ? 'ค่าเริ่มต้นเมื่อไม่ได้ส่งมา' : 'ค่าตั้งต้นจากโค้ด · ค่าระหว่างรันบนบอร์ดดูจากตรงนี้ไม่ได้';
    }
  } else if (symbol.kind === 'variable' || symbol.kind === 'parameter') {
    info.note = symbol.kind === 'parameter' ? 'รับค่าจากคนเรียก' : 'ไม่ได้กำหนดค่าตั้งต้นในบรรทัดประกาศ · ค่าระหว่างรันบนบอร์ดดูจากตรงนี้ไม่ได้';
  }
  return info;
}
