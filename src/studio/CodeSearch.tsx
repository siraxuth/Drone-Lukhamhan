'use client';

import { useStudioLocale } from './studio-locale';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { MATCH_LIMIT, buildPattern, findMatches, replaceMatches, type Match, type SearchOptions } from './code-search';

export type SearchRequest = { scope: 'file' | 'project'; replace: boolean; seed: string; nonce: number };
export type SearchFile = { name: string; text: string };

const noOptions: SearchOptions = { caseSensitive: false, wholeWord: false, regex: false };
const button = 'min-h-8 min-w-8 squircle-lg border border-line px-2 text-xs font-semibold hover:bg-surface-2 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-brand-blue';
const field = 'min-h-8 min-w-0 flex-1 squircle-lg border border-line bg-canvas px-2 font-mono text-sm outline-none focus:border-brand-blue';

export function CodeSearch({ request, files, activeFile, caret, onScope, onReveal, onReplace, onMarks, onClose }: {
  request: SearchRequest;
  files: SearchFile[];
  activeFile: string;
  /** Where the editor cursor is, so searching starts from there and not from the top. */
  caret: () => number;
  onScope: (scope: SearchRequest['scope']) => void;
  onReveal: (file: string, start: number, end: number, focus: boolean) => void;
  onReplace: (changes: Record<string, string>) => void;
  onMarks: (marks: { start: number; end: number }[]) => void;
  onClose: () => void;
}) {
  const t = useStudioLocale();
  const [query, setQuery] = useState(request.seed);
  const [replacement, setReplacement] = useState('');
  const [showReplace, setShowReplace] = useState(request.replace);
  const [options, setOptions] = useState(noOptions);
  const [index, setIndex] = useState(0);
  const [confirmAll, setConfirmAll] = useState(false);
  // Replacing bypasses the browser's undo, so keep what the files held before the last one.
  const [undo, setUndo] = useState<Record<string, string> | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const project = request.scope === 'project';

  // Pressing the shortcut again refocuses the box, taking the new selection if there is one.
  useEffect(() => {
    if (request.seed) setQuery(request.seed);
    if (request.replace) setShowReplace(true);
    requestAnimationFrame(() => { input.current?.focus(); input.current?.select(); });
  }, [request.nonce, request.seed, request.replace]);

  const { pattern, error } = useMemo(() => buildPattern(query, options), [query, options]);
  const results = useMemo(() => {
    if (!pattern) return [] as (Match & { file: string })[];
    const scope = project ? files : files.filter(file => file.name === activeFile);
    return scope.flatMap(file => findMatches(file.text, pattern).map(match => ({ ...match, file: file.name }))).slice(0, MATCH_LIMIT);
  }, [pattern, files, activeFile, project]);
  const current = results.length ? Math.min(index, results.length - 1) : 0;

  const marks = useMemo(() => results.filter(match => match.file === activeFile).map(({ start, end }) => ({ start, end })), [results, activeFile]);
  useEffect(() => { onMarks(marks); }, [marks, onMarks]);

  const go = (next: number, focus = false) => {
    if (!results.length) return;
    const at = (next + results.length) % results.length;
    setIndex(at);
    const match = results[at];
    onReveal(match.file, match.start, match.end, focus);
    requestAnimationFrame(() => list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }));
  };

  // Typing jumps to the first match from the cursor, without stealing focus from the search box.
  useEffect(() => {
    setConfirmAll(false);
    if (!pattern || !results.length) { setIndex(0); return; }
    const from = caret();
    const near = project ? 0 : Math.max(0, results.findIndex(match => match.start >= from));
    setIndex(near);
    if (!project) onReveal(results[near].file, results[near].start, results[near].end, false);
    // Only a new question moves the view; editing the code must not drag it around.
  }, [query, options, project]);

  const apply = (changes: Record<string, string>) => {
    setUndo(Object.fromEntries(files.filter(file => file.name in changes).map(file => [file.name, file.text])));
    onReplace(changes);
  };

  const replaceOne = () => {
    const match = results[current];
    const file = files.find(item => item.name === match?.file);
    if (!match || !file || !pattern) return;
    apply({ [file.name]: replaceMatches(file.text, pattern, replacement, options, match.start) });
  };
  const replaceAll = () => {
    if (!pattern) return;
    const names = new Set(results.map(match => match.file));
    if (names.size > 1 && !confirmAll) { setConfirmAll(true); return; }
    apply(Object.fromEntries(files.filter(file => names.has(file.name)).map(file => [file.name, replaceMatches(file.text, pattern, replacement, options)])));
    setConfirmAll(false);
  };

  const toggle = (key: keyof SearchOptions, text: string, title: string) => <button type="button" title={title} aria-label={title} aria-pressed={options[key]}
    onClick={() => setOptions(value => ({ ...value, [key]: !value[key] }))} className={`${button} font-mono ${options[key] ? 'bg-emphasis text-emphasis-foreground hover:bg-emphasis' : ''}`}>{text}</button>;

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') { event.preventDefault(); onClose(); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); go(current + 1); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); go(current - 1); }
    else if (event.key === 'F3') { event.preventDefault(); go(current + (event.shiftKey ? -1 : 1)); }
    else if (event.key === 'Enter') {
      event.preventDefault();
      // Across files Enter opens the highlighted result; in one file it walks the matches.
      if (project) go(current, true);
      else go(current + (event.shiftKey ? -1 : 1));
    }
  };

  const count = error ? t("รูปแบบผิด", "Invalid pattern") : !query ? '' : !results.length ? t("ไม่พบ", "No results")
    : project ? `${results.length}${results.length >= MATCH_LIMIT ? '+' : ''} จุด · ${new Set(results.map(match => match.file)).size} ไฟล์`
      : `${current + 1}/${results.length}`;

  return <div role="search" aria-label={t("ค้นหาโค้ด", "Find in code")} className={`flex shrink-0 flex-col border-b border-line bg-surface ${project ? 'max-h-[55%] min-h-0' : ''}`}>
    <div className="flex flex-wrap items-center gap-1 px-2 py-1.5">
      <button type="button" className={button} aria-pressed={showReplace} title={t("แทนที่ (Ctrl+H)", "Replace (Ctrl+H)")} aria-label={t("แสดงช่องแทนที่", "Show replacement")} onClick={() => setShowReplace(value => !value)}>{showReplace ? '▾' : '▸'}</button>
      <input ref={input} className={`${field} basis-40`} value={query} spellCheck={false} aria-label={t("คำค้น", "Search")} aria-invalid={!!error}
        placeholder={project ? t("ค้นหาทุกไฟล์", "Search all files") : `ค้นหาใน ${activeFile}`} onChange={event => setQuery(event.target.value)} onKeyDown={onKeyDown} />
      {toggle('caseSensitive', 'Aa', t("ตรงตัวพิมพ์ใหญ่เล็ก", "Match case"))}
      {toggle('wholeWord', '“ab”', t("ทั้งคำ", "Match whole word"))}
      {toggle('regex', '.*', 'Regular expression')}
      <span role="status" className={`min-w-14 text-center text-xs ${error || (query && !results.length) ? 'text-destructive' : 'text-muted-foreground'}`} title={error}>{count}</span>
      <button type="button" className={button} aria-label={t("ก่อนหน้า (Shift+Enter)", "Previous (Shift+Enter)")} title={t("ก่อนหน้า", "Previous (Shift+Enter)")} disabled={!results.length} onClick={() => go(current - 1)}><ChevronUp aria-hidden className="size-4" /></button>
      <button type="button" className={button} aria-label={t("ถัดไป (Enter)", "Next (Enter)")} title={t("ถัดไป", "Next (Enter)")} disabled={!results.length} onClick={() => go(current + 1)}><ChevronDown aria-hidden className="size-4" /></button>
      <button type="button" className={button} onClick={() => onScope(project ? 'file' : 'project')} title={t("สลับขอบเขต", "Switch search scope")}>{project ? t("ทุกไฟล์", "All files") : t("ไฟล์นี้", "This file")}</button>
      <button type="button" className={button} aria-label={t("ปิดการค้นหา (Esc)", "Close search (Esc)")} title={t("ปิด (Esc)", "Close (Esc)")} onClick={onClose}><X aria-hidden className="size-4" /></button>
    </div>
    {showReplace && <div className="flex flex-wrap items-center gap-1 px-2 pb-1.5 pl-11">
      <input className={`${field} basis-40`} value={replacement} spellCheck={false} aria-label={t("แทนด้วย", "Replace with")} placeholder={options.regex ? t("แทนด้วย ($1 ใช้ได้)", "Replace with ($1 supported)") : t("แทนด้วย", "Replace with")}
        onChange={event => setReplacement(event.target.value)}
        onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } else if (event.key === 'Enter') { event.preventDefault(); replaceOne(); } }} />
      <button type="button" className={button} disabled={!results.length} onClick={replaceOne}>{t("แทนจุดนี้", "Replace this match")}</button>
      <button type="button" className={`${button} ${confirmAll ? 'border-destructive text-destructive' : ''}`} disabled={!results.length} onClick={replaceAll}>
        {confirmAll ? t(`ยืนยันแทน ${results.length} จุดหลายไฟล์`, `Confirm replacing ${results.length} matches across files`) : t("แทนทั้งหมด", "Replace all")}</button>
      {undo && <button type="button" className={button} onClick={() => { onReplace(undo); setUndo(null); }}>{t("ย้อนการแทนล่าสุด", "Undo replace")}</button>}
    </div>}
    {project && results.length > 0 && <div ref={list} role="listbox" aria-label={t("ผลการค้นหา", "Search results")} className="min-h-0 flex-1 overflow-y-auto border-t border-line font-mono text-xs">
      {results.slice(0, 500).map((match, at) => <div key={`${match.file}:${match.start}`}>
        {match.file !== results[at - 1]?.file && <p className="sticky top-0 bg-surface-2 px-3 py-1 font-sans font-bold">{match.file} <span className="font-normal text-muted-foreground">· {results.filter(item => item.file === match.file).length}</span></p>}
        <button type="button" role="option" aria-selected={at === current} onClick={() => go(at)} onDoubleClick={() => go(at, true)}
          className={`flex w-full gap-3 px-3 py-0.5 text-left ${at === current ? 'bg-brand-blue/15' : 'hover:bg-surface-2'}`}>
          <span className="w-10 shrink-0 text-right text-muted-foreground">{match.line + 1}</span>
          <span className="truncate whitespace-pre">{match.before}<mark className="rounded-sm bg-amber-400/40 text-foreground">{match.text}</mark>{showReplace && replacement && !options.regex && <ins className="ml-1 bg-emerald-500/30 no-underline">{replacement}</ins>}{match.after}</span>
        </button>
      </div>)}
      {results.length > 500 && <p className="px-3 py-1 font-sans text-muted-foreground">{t("แสดง 500 จุดแรก · พิมพ์ให้เจาะจงขึ้น", "Showing the first 500 matches. Narrow the search to see more.")}</p>}
    </div>}
  </div>;
}
