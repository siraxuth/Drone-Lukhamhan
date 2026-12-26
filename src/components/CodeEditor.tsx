'use client';

import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { COMMANDS, KNOWN, canon, type Cmd } from '@/flight/commands';
import { studioCompletionChoices, studioCompletionContext } from '@/studio/completion';
import type { SymbolIndex } from '@/studio/symbols';

const LINE = 24; // px ต่อบรรทัด (leading-6)
const CPP_SUGGESTIONS: Cmd[] = [
  { name: 'if', insert: 'if (drone.heightCm() > [[120]]) {\n  \n} else {\n  \n}', sig: 'if (drone.heightCm() > 120) { … } else { … }', desc: 'เลือกคำสั่งตามความสูงที่โดรนอ่านได้', group: 'ภารกิจ' },
  { name: 'else', insert: 'else {\n  \n}', sig: 'else { … }', desc: 'กำหนดคำสั่งกรณีเงื่อนไข if ไม่ผ่าน', group: 'ภารกิจ' },
  { name: 'void', insert: 'void [[key1]]() {\n  \n}', sig: 'void key1() { … }', desc: 'สร้างฟังก์ชันภารกิจที่ผูกกับปุ่มรีโมท', group: 'ภารกิจ' },
  ...[
    ['setup', 'void setup() {\n  \n}', 'ฟังก์ชันเริ่มต้น Arduino'], ['loop', 'void loop() {\n  \n}', 'ฟังก์ชันที่ Arduino เรียกวนซ้ำ'],
    ['return', 'return;', 'ออกจากฟังก์ชัน'], ['const', 'const ', 'ประกาศค่าคงที่'], ['int', 'int [[value]]', 'จำนวนเต็ม'], ['long', 'long [[value]]', 'จำนวนเต็มขนาดใหญ่'],
    ['float', 'float [[value]]', 'เลขทศนิยม'], ['bool', 'bool [[value]]', 'ค่าจริง/เท็จ'], ['true', 'true', 'ค่าจริง'], ['false', 'false', 'ค่าเท็จ'], ['nullptr', 'nullptr', 'ตัวชี้ว่าง'],
    ['for', 'for (int i = 0; i < [[count]]; i++) {\n  \n}', 'วนซ้ำตามจำนวนครั้ง'], ['while', 'while ([[condition]]) {\n  \n}', 'วนซ้ำเมื่อเงื่อนไขเป็นจริง'],
    ['pinMode', 'pinMode([[13]], OUTPUT);', 'กำหนดโหมดขา Arduino'], ['digitalWrite', 'digitalWrite([[13]], HIGH);', 'เขียนค่า HIGH/LOW ที่ขา'],
    ['digitalRead', 'digitalRead([[13]])', 'อ่านค่า digital จากขา'], ['analogRead', 'analogRead([[A0]])', 'อ่านค่า analog จากขา'], ['millis', 'millis()', 'เวลาเป็นมิลลิวินาทีตั้งแต่เริ่ม'],
    ['micros', 'micros()', 'เวลาเป็นไมโครวินาทีตั้งแต่เริ่ม'], ['delayMicroseconds', 'delayMicroseconds([[1000]]);', 'หน่วงเวลาเป็นไมโครวินาที'],
    ['constrain', 'constrain([[value]], 0, 255)', 'จำกัดค่าตัวเลขให้อยู่ในช่วง'],
  ].map(([name, insert, desc]) => ({ name, insert, sig: name, desc, group: 'ภารกิจ' as const, owner: 'any' })),
];
const STUDIO_CPP_SUGGESTIONS: Cmd[] = [
  ...CPP_SUGGESTIONS,
  { name: 'delay', insert: 'delay([[1000]]);', sig: 'delay(ms)', desc: 'หน่วงเวลาเป็นมิลลิวินาที', group: 'ภารกิจ' },
];

/** ไฮไลต์: คอมเมนต์ · ชื่อคำสั่งที่รู้จัก (น้ำเงิน) · ชื่อที่ไม่รู้จัก (ขีดเส้นแดง) · ตัวเลข · เครื่องหมาย */
function continueBlockComment(line: string, active: boolean) {
  let quote = '';
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quote) {
      if (char === '\\') i++;
      else if (char === quote) quote = '';
      continue;
    }
    if (!active && (char === '"' || char === "'")) { quote = char; continue; }
    if (!active && char === '/' && line[i + 1] === '/') break;
    if (!active && char === '/' && line[i + 1] === '*') { active = true; i++; }
    else if (active && char === '*' && line[i + 1] === '/') { active = false; i++; }
  }
  return active;
}

export function highlightCode(code: string, extraCommands: readonly Cmd[] = [], language: 'mission' | 'cpp' = 'mission', firstLine = 0, afterLine = Number.MAX_SAFE_INTEGER) {
  // ชื่อฟังก์ชันที่ผู้ใช้เขียนเอง (void ชื่อ()) ไม่ต้องขีดเส้นแดง
  const extraNames = new Set(extraCommands.map(command => canon(command.name)));
  const defined = new Set([...code.matchAll(/\bvoid\s+(\w+)/g)].map((m) => m[1]));
  let blockComment = false;
  const sourceLines = code.split('\n');
  const lastLine = Math.min(sourceLines.length, afterLine);
  const visible: React.ReactNode[] = [];
  for (let i = 0; i < lastLine; i++) {
    const line = sourceLines[i];
    if (i < firstLine) {
      blockComment = continueBlockComment(line, blockComment);
      continue;
    }
    const out: React.ReactNode[] = [];
    const re = /\/\*|\*\/|\/\/.*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|^\s*#\s*[A-Za-z_]\w*.*|\b\d+(?:\.\d+)?\b|[A-Za-z_]\w*|[^\s]|\s+/g;
    let m: RegExpExecArray | null, k = 0;
    while ((m = re.exec(line))) {
      const token = m[0];
      if (blockComment) {
        const end = token.indexOf('*/');
        if (end >= 0) { out.push(<span key={k++} className="italic text-emerald-700 dark:text-emerald-400/80">{token.slice(0, end + 2)}</span>); blockComment = false; if (end + 2 < token.length) out.push(<span key={k++}>{token.slice(end + 2)}</span>); }
        else out.push(<span key={k++} className="italic text-emerald-700 dark:text-emerald-400/80">{token}</span>);
      } else if (token === '/*') { blockComment = true; out.push(<span key={k++} className="italic text-emerald-700 dark:text-emerald-400/80">{token}</span>); }
      else if (token.startsWith('//')) out.push(<span key={k++} className="italic text-emerald-700 dark:text-emerald-400/80">{token}</span>);
      else if (token.startsWith('"') || token.startsWith("'") ) out.push(<span key={k++} className="text-amber-700 dark:text-amber-300">{token}</span>);
      else if (token.trimStart().startsWith('#')) out.push(<span key={k++} className="font-semibold text-violet-700 dark:text-violet-300">{token}</span>);
      else if (/^\d/.test(token)) out.push(<span key={k++} className="font-semibold text-orange-600 dark:text-amber-300">{token}</span>);
      else if (/^[A-Za-z_]/.test(token)) {
        const keywords = /^(?:if|else|for|while|switch|case|break|continue|return|void|const|constexpr|static|volatile|unsigned|signed|char|short|int|long|float|double|bool|true|false|nullptr|class|struct|enum|public|private|protected|template|typename|auto|using|namespace|include|define)$/;
        const known = keywords.test(token) || KNOWN.has(canon(token)) || extraNames.has(canon(token)) || defined.has(token) || token === 'drone' || token === 'pArduino';
        const functionName = /^\s*\(/.test(line.slice(re.lastIndex));
        const cls = keywords.test(token) ? 'font-semibold text-violet-700 dark:text-violet-300' : functionName ? 'font-semibold text-blue-700 dark:text-sky-300' : language === 'cpp' ? 'text-foreground' : known ? 'font-semibold text-blue-700 dark:text-sky-300' : 'underline decoration-red-500 decoration-wavy decoration-1 underline-offset-4 text-red-600 dark:text-red-300';
        out.push(<span key={k++} className={cls}>{token}</span>);
      } else if (/^[(){}\[\].,;:+*/%<>=!&|?-]+$/.test(token)) out.push(<span key={k++} className="text-zinc-500 dark:text-zinc-400">{token}</span>);
      else out.push(<span key={k++}>{token}</span>);
    }
    visible.push(<div key={i} className="h-6">{out.length ? out : '​'}</div>);
  }
  return [
    <div key="top-spacer" aria-hidden style={{ height: firstLine * LINE }} />,
    ...visible,
    <div key="bottom-spacer" aria-hidden style={{ height: Math.max(0, sourceLines.length - lastLine) * LINE }} />,
  ];
}

export type HoverInfo = { name: string; kind: string; type: string; typeNote?: string; value?: string; note?: string; decl: string; doc?: string; where: string };

type Sugg = { cmd: Cmd; word: string; start: number; end: number };
type StudioCompletion = { symbols?: SymbolIndex; filename: string };

/**
 * ตัวแก้โค้ดของตัวจำลอง: ไฮไลต์สีตามชนิด · ชื่อคำสั่งผิดขีดเส้นแดง · พิมพ์แล้วมี suggestion (↑↓ เลือก, Tab/Enter ใส่, Esc ปิด)
 * ใต้ช่องมีปุ่มแทรกคำสั่งที่ใช้บ่อย ไม่ต้องพิมพ์เอง
 */
export function CodeEditor({ inputRef, value, onChange, rows = 14, name, id, autoFocus, label = 'โค้ด', fill = false, large = false, commands = COMMANDS, quickLayout = 'row', showQuick = true, member, maxLength, language = 'mission', marks, reveal, describe, fontSize, tabSize = 2, autoIndent = true, studioCompletion }: { inputRef?: RefObject<HTMLTextAreaElement | null>; /** ข้อมูลของคำที่เมาส์ชี้ (ชนิด ค่า ที่ประกาศ) */ describe?: (offset: number) => HoverInfo | null; /** ช่วงที่ค้นเจอ ให้ระบายสีพื้น */ marks?: { start: number; end: number }[]; /** เลื่อนไปและเลือกช่วงนี้ (เปลี่ยน nonce ทุกครั้ง) */ reveal?: { start: number; end: number; nonce: number; focus: boolean } | null; value: string; onChange: (v: string) => void; rows?: number; name?: string; id?: string; autoFocus?: boolean; label?: string; fill?: boolean; large?: boolean; /** รายการคำสั่งตามโหมดการเขียน (ดู commandsFor) */ commands?: Cmd[]; quickLayout?: 'row' | 'grid'; showQuick?: boolean; member?: string; maxLength?: number; language?: 'mission' | 'cpp'; fontSize?: number; tabSize?: number; autoIndent?: boolean; studioCompletion?: StudioCompletion }) {
  const localInput = useRef<HTMLTextAreaElement>(null);
  const ta = inputRef ?? localInput;
  const pre = useRef<HTMLDivElement>(null);
  const suggestions = useRef<HTMLUListElement>(null);
  const [viewport, setViewport] = useState({ height: 0, start: 0, end: 0 });
  useEffect(() => {
    const input = ta.current;
    if (!input) return;
    const visual = window.visualViewport;
    const measure = () => {
      const rect = input.getBoundingClientRect();
      const height = input.clientHeight;
      const windowTop = visual?.offsetTop ?? 0;
      const windowHeight = visual?.height ?? window.innerHeight;
      const start = Math.max(0, windowTop - rect.top);
      const end = Math.min(height, windowTop + windowHeight - rect.top);
      setViewport(previous => previous.height === height && previous.start === start && previous.end === end
        ? previous : { height, start, end });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(input);
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    visual?.addEventListener('resize', measure);
    visual?.addEventListener('scroll', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
      visual?.removeEventListener('resize', measure);
      visual?.removeEventListener('scroll', measure);
    };
  }, []);
  const [scroll, setScroll] = useState({ top: 0, left: 0 });
  const lineCount = value.split('\n').length;
  const [sugg, setSugg] = useState<Sugg[]>([]);
  const [hoverTip, setHoverTip] = useState<{ cmd: Cmd; x: number; y: number } | null>(null);
  const [sel, setSel] = useState(0);
  const [info, setInfo] = useState<{ data: HoverInfo; offset: number; x: number; y: number; above: boolean } | null>(null);
  const measurer = useRef<CanvasRenderingContext2D | null>(null);
  useEffect(() => setInfo(null), [value]);
  const [caret, setCaret] = useState({ line: 0, col: 0 });
  useEffect(() => {
    const list = suggestions.current;
    const item = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !item) return;
    const top = item.offsetTop, bottom = top + item.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }, [sel, sugg]);
  const copiedLine = useRef<string | null>(null);

  const lines = lineCount;
  const markLayer = useRef<HTMLDivElement>(null);
  const markNodes = useMemo(() => {
    if (!marks?.length) return null;
    const nodes: React.ReactNode[] = [];
    let at = 0;
    for (const { start, end } of marks) {
      if (start < at || end > value.length) continue;
      const active = reveal?.start === start && reveal.end === end;
      nodes.push(value.slice(at, start), <mark key={start} data-active={active || undefined} className={`rounded-sm text-transparent ${active ? 'bg-orange-500/55 outline outline-1 outline-orange-500' : 'bg-amber-400/35'}`}>{value.slice(start, end)}</mark>);
      at = end;
    }
    nodes.push(value.slice(at));
    return nodes;
  }, [marks, value, reveal]);
  // ขีดบอกตำแหน่งที่เจอทั้งไฟล์ ข้างแถบเลื่อน
  const ruler = useMemo(() => {
    if (!marks?.length) return [];
    const rows = new Set<number>();
    let line = 0, at = 0;
    for (const { start } of marks) {
      for (; at < start && at < value.length; at++) if (value[at] === '\n') line++;
      rows.add(line);
    }
    return [...rows].slice(0, 400).map(row => row / Math.max(1, lines - 1));
  }, [marks, value, lines]);
  useEffect(() => {
    const input = ta.current;
    if (!input || !reveal || reveal.end > input.value.length) return;
    if (reveal.focus) input.focus({ preventScroll: true });
    input.setSelectionRange(reveal.start, reveal.end);
    const top = (input.value.slice(0, reveal.start).split('\n').length - 1) * LINE;
    if (top < input.scrollTop || top > input.scrollTop + input.clientHeight - LINE * 3) input.scrollTop = Math.max(0, top - input.clientHeight / 2);
    const frame = requestAnimationFrame(() => {
      const mark = markLayer.current?.querySelector<HTMLElement>('[data-active]');
      if (!mark) return;
      if (mark.offsetLeft < input.scrollLeft + 20 || mark.offsetLeft + mark.offsetWidth > input.scrollLeft + input.clientWidth - 20) input.scrollLeft = Math.max(0, mark.offsetLeft - input.clientWidth / 3);
    });
    return () => cancelAnimationFrame(frame);
  }, [reveal?.nonce]);
  const virtualStart = Math.max(0, Math.floor(scroll.top / LINE) - 24);
  const virtualEnd = Math.min(lines, Math.ceil((scroll.top + (ta.current?.clientHeight ?? rows * LINE)) / LINE) + 24);
  const html = useMemo(() => highlightCode(value, commands, language, virtualStart, virtualEnd), [value, commands, language, virtualStart, virtualEnd]);

  const place = (raw: string, from: number, to: number) => {
    const text = raw;
    const m = /\[\[(.*?)\]\]/.exec(text);
    const plain = text.replace(/\[\[(.*?)\]\]/g, '$1');
    const next = value.slice(0, from) + plain + value.slice(to);
    onChange(next);
    const selStart = m ? from + (m.index ?? 0) : from + plain.length;
    const selEnd = m ? selStart + m[1].length : selStart;
    requestAnimationFrame(() => { ta.current?.focus(); ta.current?.setSelectionRange(selStart, selEnd); });
    setSugg([]);
  };

  const update = (v: string, pos: number) => {
    const before = v.slice(0, pos);
    const lineIdx = before.split('\n').length - 1;
    setCaret({ line: lineIdx, col: before.length - before.lastIndexOf('\n') - 1 });
    if (studioCompletion) {
      const context = studioCompletionContext(before, v.slice(pos));
      const matches = context
        ? studioCompletionChoices(context, commands, STUDIO_CPP_SUGGESTIONS, studioCompletion.symbols, studioCompletion.filename)
          .filter(command => command.insert !== v.slice(context.start, context.end))
          .slice(0, 7)
          .map(cmd => ({ cmd, word: context.word, start: context.start, end: context.end }))
        : [];
      setSugg(matches);
      setSel(0);
      return;
    }
    const memberWord = /\b([A-Za-z_]\w*)\s*(\.|->)\s*([A-Za-z_]\w*)?$/.exec(before);
    const atMember = memberWord ? { owner: memberWord[1], word: memberWord[3] ?? '' } : null;
    const mm = /(?:^|[^\w.>])([A-Za-z_]\w*)$/.exec(before);
    const inComment = before.slice(before.lastIndexOf('\n') + 1).includes('//');
    if ((!mm && !atMember) || inComment) { setSugg([]); return; }
    const w = atMember ? atMember.word : mm![1], cw = canon(w);
    const source = atMember
      ? commands.filter(command => command.owner === atMember.owner || (command.owner === 'any' && !['drone', 'pArduino'].includes(atMember.owner)) || (!command.owner && atMember.owner === 'drone'))
      : language === 'cpp' ? [...CPP_SUGGESTIONS, ...commands.filter(command => !command.owner || command.owner === 'bare' || command.owner === 'any')]
        : member === 'drone' ? [...CPP_SUGGESTIONS, ...commands.filter(command => command.owner === 'bare')] : commands;
    const list = source.filter((c) => canon(c.name).startsWith(cw) && canon(c.name) !== cw)
      .concat(source.filter((c) => !canon(c.name).startsWith(cw) && canon(c.name).includes(cw) && cw.length >= 2))
      .slice(0, 7);
    setSugg(list.map((cmd) => ({
      cmd: atMember ? { ...cmd, insert: cmd.insert.replace(/^(?:drone\.|pArduino\s*->)/, '') } : cmd,
      word: w, start: pos - w.length, end: pos,
    })));
    setSel(0);
  };

  const ghost = (() => {
    const selected = sugg[sel];
    if (!selected) return '';
    const insertion = selected.cmd.insert.replace(/\[\[(.*?)\]\]/g, '$1');
    const index = insertion.toLowerCase().indexOf(selected.word.toLowerCase());
    if (index < 0 || insertion.includes('\n')) return '';
    const matched = insertion.slice(index, index + selected.word.length);
    if (matched.toLowerCase() !== selected.word.toLowerCase()) return '';
    return insertion.slice(index + selected.word.length);
  })();

  /** Esc ครั้งเดียวปล่อยกับดัก Tab: กด Tab ต่อไปจะย้ายโฟกัสออกจากช่องโค้ด (เพื่อผู้ใช้คีย์บอร์ด) */
  const escaped = useRef(false);
  const indentSize = Math.max(1, Math.min(8, Math.floor(tabSize)));
  const IND = ' '.repeat(indentSize);
  const editorFontSize = fontSize ?? (large ? 16 : 14);
  const characterWidth = editorFontSize * 0.525;

  /**
   * แก้ข้อความด้วย execCommand เพื่อให้ Ctrl+Z / Ctrl+Y ย้อนทำของเบราว์เซอร์ใช้ได้เหมือนพิมพ์เอง
   * (ถ้าเบราว์เซอร์ไม่รองรับ ตกไปใช้ onChange ปกติ) แล้ววางเคอร์เซอร์/ช่วงที่เลือกตามที่ระบุ
   */
  const edit = (el: HTMLTextAreaElement, from: number, to: number, text: string, selFrom: number, selTo = selFrom) => {
    el.focus();
    el.setSelectionRange(from, to);
    let ok = false;
    try { ok = text === '' ? (to > from ? document.execCommand('delete') : true) : document.execCommand('insertText', false, text); } catch { ok = false; }
    if (!ok) { onChange(el.value.slice(0, from) + text + el.value.slice(to)); }
    const set = () => { el.setSelectionRange(selFrom, selTo); update(el.value, selTo); };
    set();
    requestAnimationFrame(set);
  };

  /** ช่วงบรรทัดที่เลือก (ไม่นับบรรทัดสุดท้ายถ้าการเลือกจบที่ต้นบรรทัด เหมือน VS Code) */
  const lineRange = (v: string, ss: number, se: number) => {
    const ls = v.lastIndexOf('\n', ss - 1) + 1;
    const end = se > ss && v[se - 1] === '\n' ? se - 1 : se;
    const nl = v.indexOf('\n', end);
    return { ls, le: nl < 0 ? v.length : nl };
  };

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return; // กำลังพิมพ์ไทย/IME
    if (sugg.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!e.altKey && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          setSel((current) => (current + (e.key === 'ArrowDown' ? 1 : -1) + sugg.length) % sugg.length);
          return;
        }
        setSugg([]); // Alt+ลูกศรยังย้ายบรรทัดได้
      }
      if (e.key === 'Tab' || e.key === 'Enter') { e.preventDefault(); const s = sugg[sel]; place(s.cmd.insert, s.start, s.end); return; }
      if (e.key === 'Escape') { e.preventDefault(); setSugg([]); return; }
    }
    const el = e.currentTarget;
    const v = el.value, ss = el.selectionStart, se = el.selectionEnd;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key;

    if (key === 'Escape') { escaped.current = true; return; }
    if (key === 'Tab' && escaped.current && !e.shiftKey) { escaped.current = false; return; }
    escaped.current = false;

    // ---- เยื้อง: Tab / Shift+Tab / Ctrl+] / Ctrl+[ ----
    const wantIndent = (key === 'Tab' && !e.shiftKey && !mod) || (mod && key === ']');
    const wantOutdent = (key === 'Tab' && e.shiftKey) || (mod && key === '[');
    if (wantIndent || wantOutdent) {
      e.preventDefault();
      const multi = v.slice(ss, se).includes('\n');
      if (wantIndent && !multi && !(mod && key === ']')) { edit(el, ss, se, IND, ss + IND.length); return; }
      const { ls, le } = lineRange(v, ss, se);
      const lines = v.slice(ls, le).split('\n');
      if (wantIndent) {
        edit(el, ls, le, lines.map((l) => IND + l).join('\n'), ss + IND.length, se + IND.length * lines.length);
      } else {
        let first = 0, total = 0;
        const out = lines.map((l, i) => {
          const m = new RegExp(`^( {1,${indentSize}}|\\t)`).exec(l); const n = m ? m[0].length : 0;
          if (i === 0) first = n; total += n; return l.slice(n);
        });
        edit(el, ls, le, out.join('\n'), Math.max(ls, ss - first), Math.max(ls, se - total));
      }
      return;
    }

    // ---- Enter: คงการเยื้อง · เปิดปีกกาแล้วเยื้องเพิ่ม · Ctrl+Enter เพิ่มบรรทัดล่าง · Ctrl+Shift+Enter เพิ่มบรรทัดบน ----
    if (key === 'Enter' && !e.altKey) {
      e.preventDefault();
      const { ls, le } = lineRange(v, ss, ss);
      const indent = autoIndent ? /^[ \t]*/.exec(v.slice(ls, le))![0] : '';
      if (mod) {
        if (e.shiftKey) edit(el, ls, ls, indent + '\n', ls + indent.length);
        else edit(el, le, le, '\n' + indent, le + 1 + indent.length);
        return;
      }
      const prev = v[ss - 1], next = v[se];
      if (prev === '{' && next === '}') edit(el, ss, se, `\n${indent}${IND}\n${indent}`, ss + 1 + indent.length + IND.length);
      else if (prev === '{') edit(el, ss, se, `\n${indent}${IND}`, ss + 1 + indent.length + IND.length);
      else edit(el, ss, se, '\n' + indent, ss + 1 + indent.length);
      return;
    }

    // ---- คอมเมนต์บรรทัด: Ctrl+/ ----
    if (mod && (key === '/' || key === '?')) {
      e.preventDefault();
      const { ls, le } = lineRange(v, ss, se);
      const lines = v.slice(ls, le).split('\n');
      const all = lines.every((l) => l.trim() === '' || /^\s*\/\//.test(l));
      const col = Math.min(...lines.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)![0].length), 1e9);
      let d0 = 0, dAll = 0;
      const out = lines.map((l, i) => {
        if (l.trim() === '') return l;
        let nl: string;
        if (all) nl = l.replace(/^(\s*)\/\/ ?/, '$1'); else nl = l.slice(0, col) + '// ' + l.slice(col);
        const d = nl.length - l.length; if (i === 0) d0 = d; dAll += d; return nl;
      });
      edit(el, ls, le, out.join('\n'), Math.max(ls, ss + d0), ss === se ? Math.max(ls, ss + d0) : se + dAll);
      return;
    }

    // ---- ย้าย/คัดลอกบรรทัด: Alt+↑↓ · Shift+Alt+↑↓ ----
    if (e.altKey && !mod && (key === 'ArrowUp' || key === 'ArrowDown')) {
      e.preventDefault();
      const { ls, le } = lineRange(v, ss, se);
      const block = v.slice(ls, le);
      if (e.shiftKey) {
        if (key === 'ArrowDown') edit(el, le, le, '\n' + block, ss + block.length + 1, se + block.length + 1);
        else edit(el, ls, ls, block + '\n', ss, se);
        return;
      }
      if (key === 'ArrowUp') {
        if (ls === 0) return;
        const pls = v.lastIndexOf('\n', ls - 2) + 1, prev = v.slice(pls, ls - 1);
        edit(el, pls, le, block + '\n' + prev, ss - prev.length - 1, se - prev.length - 1);
      } else {
        if (le >= v.length) return;
        const nle = (() => { const i = v.indexOf('\n', le + 1); return i < 0 ? v.length : i; })();
        const nxt = v.slice(le + 1, nle);
        edit(el, ls, nle, nxt + '\n' + block, ss + nxt.length + 1, se + nxt.length + 1);
      }
      return;
    }

    // ---- ลบบรรทัด: Ctrl+Shift+K · เลือกบรรทัด: Ctrl+L ----
    if (mod && e.shiftKey && (key === 'K' || key === 'k')) {
      e.preventDefault();
      const { ls, le } = lineRange(v, ss, se);
      if (le < v.length) edit(el, ls, le + 1, '', ls);
      else if (ls > 0) edit(el, ls - 1, le, '', ls - 1);
      else edit(el, ls, le, '', 0);
      return;
    }
    if (mod && !e.shiftKey && (key === 'l' || key === 'L')) {
      e.preventDefault();
      const { ls, le } = lineRange(v, ss, se);
      el.setSelectionRange(ls, Math.min(v.length, le + 1));
      return;
    }

    // ---- Ctrl+D: เลือกคำ แล้วกดซ้ำเพื่อไปที่คำเดียวกันถัดไป · Ctrl+S กันเบราว์เซอร์เปิดหน้าบันทึก ----
    if (mod && !e.shiftKey && (key === 'd' || key === 'D')) {
      e.preventDefault();
      if (ss === se) {
        let a = ss, b = ss;
        while (a > 0 && /\w/.test(v[a - 1])) a--;
        while (b < v.length && /\w/.test(v[b])) b++;
        el.setSelectionRange(a, b);
      } else {
        const word = v.slice(ss, se);
        let i = v.indexOf(word, se); if (i < 0) i = v.indexOf(word);
        if (i >= 0) { el.setSelectionRange(i, i + word.length); const line = v.slice(0, i).split('\n').length - 1; const top = line * LINE; if (top < el.scrollTop || top > el.scrollTop + el.clientHeight - LINE * 2) el.scrollTop = Math.max(0, top - el.clientHeight / 2); }
      }
      return;
    }
    if (mod && (key === 's' || key === 'S')) { e.preventDefault(); return; }

    if (mod || e.altKey) return;

    // ---- วงเล็บ/เครื่องหมายคำพูดคู่: พิมพ์เปิดแล้วปิดให้ · พิมพ์ปิดซ้ำข้ามไป · ลบเปิดแล้วลบปิดให้ ----
    const PAIRS: Record<string, string> = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'" };
    if (key === 'Backspace' && ss === se && ss > 0 && PAIRS[v[ss - 1]] === v[ss]) {
      e.preventDefault(); edit(el, ss - 1, ss + 1, '', ss - 1); return;
    }
    if (key in PAIRS) {
      const close = PAIRS[key];
      if (ss !== se) { e.preventDefault(); edit(el, ss, se, key + v.slice(ss, se) + close, ss + 1, se + 1); return; }
      const next = v[ss] ?? '', prev = v[ss - 1] ?? '';
      if ((key === '"' || key === "'") && next === key) { e.preventDefault(); el.setSelectionRange(ss + 1, ss + 1); return; }
      const quoteInWord = (key === '"' || key === "'") && /[\w]/.test(prev);
      if (!quoteInWord && (next === '' || /[\s)\]};,]/.test(next))) { e.preventDefault(); edit(el, ss, ss, key + close, ss + 1); return; }
      return;
    }
    if ((key === ')' || key === ']' || key === '}') && ss === se && v[ss] === key) { e.preventDefault(); el.setSelectionRange(ss + 1, ss + 1); return; }
  };

  /** ตำแหน่งตัวอักษรใต้เมาส์ วัดความกว้างจริงของฟอนต์ (ภาษาไทยในบรรทัดก็ยังตรง) */
  const offsetAt = (el: HTMLTextAreaElement, clientX: number, lineIndex: number) => {
    const all = value.split('\n');
    const line = all[lineIndex];
    if (line === undefined) return -1;
    const style = getComputedStyle(el);
    const context = measurer.current ??= document.createElement('canvas').getContext('2d');
    if (!context) return -1;
    context.font = `${style.fontSize} ${style.fontFamily}`;
    const x = clientX - el.getBoundingClientRect().left - parseFloat(style.paddingLeft) + el.scrollLeft;
    let column = 0;
    while (column < line.length && context.measureText(line.slice(0, column + 1)).width <= x) column++;
    if (x < 0 || column >= line.length) return -1;
    return all.slice(0, lineIndex).reduce((sum, item) => sum + item.length + 1, 0) + column;
  };

  const onCodeHover = (event: React.MouseEvent<HTMLTextAreaElement>) => {
    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    if (describe) {
      const offset = offsetAt(el, event.clientX, Math.floor((event.clientY - rect.top - 12 + el.scrollTop) / LINE));
      const data = offset < 0 ? null : describe(offset);
      const box = el.parentElement?.getBoundingClientRect() ?? rect;
      if (data) {
        const above = event.clientY - box.top > box.height / 2;
        setHoverTip(null);
        setInfo(previous => previous?.data.where === data.where && previous.data.name === data.name && Math.abs(previous.offset - offset) < 40 ? previous : {
          data, offset, above, x: Math.max(8, Math.min(event.clientX - box.left, box.width - 440)),
          y: above ? box.bottom - event.clientY + 14 : event.clientY - box.top + 16,
        });
        return;
      }
      setInfo(null);
    }
    const lineIndex = Math.floor((event.clientY - rect.top - 12 + el.scrollTop) / LINE);
    const line = value.split('\n')[lineIndex] ?? '';
    const column = Math.floor((event.clientX - rect.left - 12 + el.scrollLeft) / characterWidth);
    const member = /\bdrone\.([A-Za-z_]\w*)\s*\(/g;
    let name = '';
    for (const match of line.matchAll(member)) {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      if (column >= start && column <= end) { name = match[1]; break; }
    }
    if (!name) {
      const calls = /\b([A-Za-z_]\w*)\s*\(/g;
      for (const match of line.matchAll(calls)) {
        const start = match.index ?? 0;
        if (column >= start && column <= start + match[1].length) { name = match[1]; break; }
      }
    }
    const command = commands.find(item => canon(item.name) === canon(name));
    if (!command) { setHoverTip(null); return; }
    const box = el.parentElement?.getBoundingClientRect() ?? rect;
    const x = Math.max(8, Math.min(event.clientX - box.left + 14, box.width - 360));
    const y = Math.max(8, Math.min(event.clientY - box.top + 14, box.height - 210));
    setHoverTip(previous => previous?.cmd.name === command.name && Math.abs(previous.x - x) < 8 && Math.abs(previous.y - y) < 8
      ? previous : { cmd: command, x, y });
  };

  const onCopy = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    if (el.selectionStart !== el.selectionEnd) { copiedLine.current = null; return; }
    const { ls, le } = lineRange(el.value, el.selectionStart, el.selectionStart);
    const text = el.value.slice(ls, le) + '\n';
    e.clipboardData.setData('text/plain', text);
    e.preventDefault();
    copiedLine.current = text;
  };

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    const text = e.clipboardData.getData('text/plain');
    if (!copiedLine.current || text !== copiedLine.current || el.selectionStart !== el.selectionEnd) return;
    e.preventDefault();
    const { le } = lineRange(el.value, el.selectionStart, el.selectionStart);
    const insert = le < el.value.length ? text : '\n' + text.slice(0, -1);
    const at = le < el.value.length ? le + 1 : le;
    edit(el, at, at, insert, at + insert.length);
    setSugg([]);
  };

  const insertQuick = (c: Cmd) => {
    const el = ta.current;
    const pos = el?.selectionStart ?? value.length;
    const lineStart = value.lastIndexOf('\n', pos - 1) + 1;
    const onBlank = value.slice(lineStart, pos).trim() === '';
    // แทรกเป็นบรรทัดใหม่เสมอ: ถ้าบรรทัดนี้ว่างใช้ที่เดิม ไม่ว่างขึ้นบรรทัดใหม่
    const prefix = onBlank ? '' : '\n';
    const indent = '';
    const text = prefix + indent + c.insert;
    place(text, pos, el?.selectionEnd ?? pos);
  };

  const editorHeight = viewport.height || rows * LINE + 24;
  const visibleEnd = viewport.height ? viewport.end : editorHeight;
  const cursorTop = caret.line * LINE + 12 - scroll.top;
  const above = Math.max(0, Math.min(visibleEnd, cursorTop) - viewport.start - 6);
  const below = Math.max(0, visibleEnd - Math.max(viewport.start, cursorTop + LINE) - 6);
  const showAbove = below < Math.min(260, sugg.length * 54 + 28) && above > below;
  const suggestionHeight = Math.min(320, showAbove ? above : below);
  const cursorVisible = cursorTop < visibleEnd && cursorTop + LINE > viewport.start;

  return (
    <div className={fill ? 'flex h-full min-h-0 flex-col' : 'grid gap-2'}>
      {showQuick && <div className={`${quickLayout === 'grid' ? 'grid grid-cols-2 gap-2 border-b border-line bg-surface-2/40 p-3 sm:grid-cols-3' : `flex gap-1.5 ${fill ? 'flex-nowrap overflow-x-auto overscroll-x-contain border-b border-line bg-surface-2/40 px-3 py-2' : 'flex-wrap'}`}`} role="group" aria-label="ปุ่มเพิ่มคำสั่งบิน">
        {quickLayout !== 'grid' && <span className="mr-1 shrink-0 self-center text-sm text-muted-foreground">แทรกเร็ว:</span>}
        {commands.filter((c) => c.quick).map((c) => (
          <button key={c.name} type="button" onClick={() => insertQuick(c)} title={c.desc} className={`min-h-10 squircle-xl border border-line bg-surface px-2.5 text-left transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue ${quickLayout === 'grid' ? 'grid content-center gap-0.5' : 'shrink-0'}`}>
            <span className="font-mono text-sm font-semibold text-brand-blue">{c.insert.replace(/\[\[|\]\]/g, '').replace(/\(.*\);$/, '()')}</span>
            {quickLayout === 'grid' && <span className="text-xs font-normal text-muted-foreground">{c.desc.split(' (')[0].split(' · ')[0]}</span>}
          </button>
        ))}
      </div>}

      <div className={`relative grid grid-cols-[auto_minmax(0,1fr)] overflow-hidden bg-[var(--code-bg,var(--canvas))] font-mono ${large ? 'text-base' : 'text-sm'} leading-6 ${fill ? 'min-h-0 flex-1' : 'squircle-2xl border border-line focus-within:border-brand-blue'}`}>
        <div aria-hidden className="select-none overflow-hidden border-r border-line bg-surface-2/60 px-2 py-3 text-right text-zinc-400" style={fill ? undefined : { height: rows * LINE + 24 }}>
          <div style={{ transform: `translateY(${-scroll.top}px)` }}>
            <div aria-hidden style={{ height: virtualStart * LINE }} />
            {Array.from({ length: Math.max(0, virtualEnd - virtualStart) }, (_, offset) => <div key={virtualStart + offset} className="h-6">{virtualStart + offset + 1}</div>)}
            <div aria-hidden style={{ height: Math.max(0, lines - virtualEnd) * LINE }} />
          </div>
        </div>
        <div className="relative min-w-0 overflow-hidden" style={fill ? undefined : { height: rows * LINE + 24 }}>
          {markNodes && <div ref={markLayer} aria-hidden className="pointer-events-none absolute left-0 top-0 whitespace-pre p-3 text-transparent" style={{ fontSize: editorFontSize, transform: `translate(${-scroll.left}px, ${-scroll.top}px)` }}>{markNodes}</div>}
          <div ref={pre} aria-hidden className="code-syntax pointer-events-none absolute left-0 top-0 whitespace-pre p-3" style={{ fontSize: editorFontSize, transform: `translate(${-scroll.left}px, ${-scroll.top}px)` }}>{html}</div>
          <textarea
            ref={ta}
            id={id}
            autoFocus={autoFocus}
            name={name}
            aria-label={label}
            value={value}
            maxLength={maxLength}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            wrap="off"
            onChange={(e) => { onChange(e.target.value); update(e.target.value, e.target.selectionStart); }}
            onKeyDown={onKey}
            onClick={() => setSugg([])}
            onSelect={event => { if (event.currentTarget.selectionStart !== event.currentTarget.selectionEnd) setSugg(current => current.length ? [] : current); }}
            onPointerMove={event => { if (event.pointerType === 'mouse') onCodeHover(event); }}
            onMouseLeave={() => { setHoverTip(null); setInfo(null); }}
            onCopy={onCopy}
            onPaste={onPaste}
            onBlur={() => setTimeout(() => setSugg([]), 120)}
            onScroll={(e) => setScroll({ top: e.currentTarget.scrollTop, left: e.currentTarget.scrollLeft })}
            className={`absolute inset-0 size-full resize-none select-text touch-auto overflow-auto whitespace-pre bg-transparent p-3 font-mono ${large ? 'text-base' : 'text-sm'} leading-6 text-transparent caret-foreground outline-none selection:bg-brand-blue/25`}
            style={{ fontSize: editorFontSize }}
          />
          {ghost && sugg.length > 0 && cursorVisible && <span aria-hidden data-ghost-suggestion className={`pointer-events-none absolute z-10 whitespace-pre font-mono ${large ? 'text-base' : 'text-sm'} leading-6 text-muted-foreground/55`} style={{ fontSize: editorFontSize, left: 12 + caret.col * characterWidth - scroll.left, top: 12 + caret.line * LINE - scroll.top }}>{ghost}</span>}
          {ruler.map(position => <span key={position} aria-hidden className="pointer-events-none absolute right-0 z-10 h-0.5 w-2 bg-orange-500" style={{ top: `calc(${position * 100}% - ${position * 2}px)` }} />)}
          {info && !sugg.length && <div role="tooltip" data-symbol-card className="pointer-events-none absolute z-30 w-[min(27rem,92%)] rounded-xl border border-line bg-popover p-3 text-left text-popover-foreground shadow-xl" style={{ left: info.x, ...(info.above ? { bottom: info.y } : { top: info.y }) }}>
            <div className="flex items-baseline justify-between gap-3"><b className="break-all font-mono text-sm">{info.data.name}</b><span className="shrink-0 text-xs text-muted-foreground">{info.data.kind}</span></div>
            <dl className="mt-2 grid grid-cols-[3rem_1fr] gap-x-2 gap-y-1 text-xs">
              <dt className="text-muted-foreground">ชนิด</dt><dd className="break-all font-mono">{info.data.type}{info.data.typeNote && <span className="ml-2 font-sans text-muted-foreground">{info.data.typeNote}</span>}</dd>
              {info.data.value !== undefined && <><dt className="text-muted-foreground">ค่า</dt><dd className="break-all font-mono font-bold">{info.data.value}</dd></>}
            </dl>
            <pre className="mt-2 overflow-hidden whitespace-pre-wrap break-all rounded-md bg-muted px-2 py-1 font-mono text-xs">{info.data.decl}</pre>
            {info.data.doc && <p className="mt-2 line-clamp-5 whitespace-pre-line text-xs">{info.data.doc}</p>}
            {info.data.note && <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">{info.data.note}</p>}
            <p className="mt-1.5 text-[0.7rem] text-muted-foreground">{info.data.where}</p>
          </div>}
          {hoverTip && <div role="tooltip" className="pointer-events-none absolute z-30 max-h-[min(16rem,65%)] w-[min(23rem,calc(100%-1rem))] overflow-auto squircle-xl border border-line bg-popover p-3 font-sans text-popover-foreground shadow-xl" style={{ left: hoverTip.x, top: hoverTip.y }}>
            <p className="text-sm font-semibold">{hoverTip.cmd.name} · {hoverTip.cmd.sig}</p>
            <p className="mt-1 text-xs text-muted-foreground">{hoverTip.cmd.desc}</p>
            {hoverTip.cmd.implementation && <><p className="mt-2 text-[11px] font-semibold text-muted-foreground">Arduino mapping · โค้ดที่แมปไปใช้</p><pre className="mt-1 whitespace-pre-wrap rounded-lg bg-neutral-950 p-2 font-mono text-[11px] leading-4 text-emerald-300">{hoverTip.cmd.implementation}</pre></>}
          </div>}
          {sugg.length > 0 && cursorVisible && suggestionHeight >= 28 && (
            <ul ref={suggestions} role="listbox" aria-label="คำแนะนำคำสั่ง" className="absolute z-20 w-[min(22rem,calc(100%-1rem))] overflow-y-auto overscroll-contain squircle-xl border border-line bg-popover p-1 shadow-xl"
              style={{
                ...(showAbove ? { bottom: editorHeight - cursorTop + 2 } : { top: Math.max(viewport.start, cursorTop + LINE) + 2 }),
                maxHeight: suggestionHeight, left: Math.max(8, Math.min(12 + caret.col * characterWidth - scroll.left, 120)),
              }}>
              {sugg.map((s, i) => (
                <li key={s.cmd.name} role="option" aria-selected={i === sel}
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => place(s.cmd.insert, s.start, s.end)}
                  className={`flex cursor-pointer flex-col px-2.5 py-1.5 ${i === sel ? 'bg-brand-blue/12' : ''}`}>
                  <span className="font-mono text-sm font-semibold text-blue-700 dark:text-sky-300">{s.cmd.sig}</span>
                  <span className="font-sans text-sm text-muted-foreground">{s.cmd.desc}</span>
                  {s.cmd.implementation && <code className="mt-1 whitespace-pre-wrap font-mono text-[11px] leading-4 text-muted-foreground">{s.cmd.implementation}</code>}
                </li>
              ))}
              <li className="px-2.5 pb-1 pt-1 font-sans text-xs text-muted-foreground">↑↓ เลือก · Tab หรือ Enter ใส่ · Esc ปิด</li>
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
