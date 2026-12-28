'use client';

import { headerSuggestions } from './code-files';
import { useEffect, useRef, useState } from 'react';
import Editor, { loader, type OnMount } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import { conf, language } from 'monaco-editor/languages/definitions/cpp/cpp.js';
import type { Cmd } from '@/flight/commands';
import type { DesktopSettings } from './desktop-settings';
import { activeEditorTheme, monacoEditorTheme } from './editor-themes';
import type { SymbolIndex } from './symbols';
import { studioCompletionChoices, studioCompletionContext } from './completion';
import { WorkspaceLanguage, type WorkspaceLanguageProps } from '@/language/WorkspaceLanguage';
import type { HoverInfo } from '@/components/CodeEditor';

loader.config({ monaco });

// Use one tokenizer for sketches and headers, including the .ino extension.
const cppLanguage = 'drone-cpp';
monaco.languages.register({ id: cppLanguage });
monaco.languages.setLanguageConfiguration(cppLanguage, conf);
const [rawStrings, ...cppRoot] = language.tokenizer.root;
monaco.languages.setMonarchTokensProvider(cppLanguage, {
  ...language,
  tokenizer: { ...language.tokenizer, root: [
    rawStrings,
    [/^(\s*#\s*(?:define|ifn?def|elif|if)\b)([ \t]+)([A-Za-z_]\w*)/, ['keyword.directive', '', 'constant.macro']],
    [/\b(?:const|constexpr|unsigned|signed|void|bool|char|short|int|long|float|double|auto|byte|size_t|u?int(?:8|16|32|64)_t)\b/, 'type'],
    [/\b(?:drone|pArduino|Serial|Wire)\b(?=[ \t]*(?:\.|->))/, 'identifier.api'],
    [/[A-Za-z_]\w*(?=[ \t]*\()/, { cases: { '@keywords': 'keyword.$0', '@default': 'function' } }],
    ...cppRoot,
  ] },
});

type MonacoWorkerEnvironment = typeof globalThis & { MonacoEnvironment?: { getWorker(moduleId: string, label: string): Worker } };
(globalThis as MonacoWorkerEnvironment).MonacoEnvironment = {
  getWorker: (_moduleId, label) => new Worker(
    new URL('../../node_modules/monaco-editor/esm/vs/editor/editor.worker.js', import.meta.url),
    { type: 'module', name: `drone-studio-${label}` },
  ),
};

export type EditorHandle = {
  value(): string;
  caret(): number;
  selection(): { start: number; end: number };
  focus(): void;
  selectAll(): void;
  undo(): void;
  redo(): void;
  find(): void;
};

declare global {
  interface Window { __droneStudioMonaco?: EditorHandle }
}

export type WorkspaceCodeEditorProps = {
  desktop?: boolean;
  workspace?: WorkspaceLanguageProps;
  value: string;
  onChange(value: string): void;
  commands: Cmd[];
  settings: DesktopSettings;
  reveal?: { start: number; end: number; nonce: number; focus: boolean } | null;
  marks?: { start: number; end: number }[];
  describe?(offset: number): HoverInfo | null;
  projectSymbols?: SymbolIndex;
};

const functions = [
  ['delay', 'delay([[3000]]);', 'หน่วงเวลาเป็นมิลลิวินาที'],
  ['millis', 'millis()', 'เวลาเป็นมิลลิวินาทีตั้งแต่เริ่มโปรแกรม'],
  ['micros', 'micros()', 'เวลาเป็นไมโครวินาทีตั้งแต่เริ่มโปรแกรม'],
  ['digitalWrite', 'digitalWrite([[13]], HIGH);', 'ส่งค่า HIGH หรือ LOW ไปยังขา'],
  ['digitalRead', 'digitalRead([[13]])', 'อ่านสัญญาณดิจิทัลจากขา'],
  ['analogRead', 'analogRead([[A0]])', 'อ่านค่าจากขาแอนะล็อก'],
  ['pinMode', 'pinMode([[13]], OUTPUT);', 'กำหนดโหมดขา Arduino'],
  ['constrain', 'constrain([[value]], 0, 255)', 'จำกัดค่าให้อยู่ในช่วงที่กำหนด'],
  ['setup', 'void setup() {\n  \n}', 'ฟังก์ชันตั้งค่า ทำงานครั้งเดียวตอนเริ่มบอร์ด'],
  ['loop', 'void loop() {\n  \n}', 'ฟังก์ชันหลักที่ทำงานวนซ้ำ'],
  ['if', 'if ([[condition]]) {\n  \n} else {\n  \n}', 'ทำงานตามเงื่อนไข true หรือ false'],
  ['for', 'for (int i = 0; i < [[count]]; ++i) {\n  \n}', 'วนซ้ำตามจำนวนรอบ'],
  ['while', 'while ([[condition]]) {\n  \n}', 'วนซ้ำตราบใดที่เงื่อนไขเป็นจริง'],
  ['return', 'return;', 'ออกจากฟังก์ชันปัจจุบัน'],
  ['sin', 'sin([[angle]])', 'ไซน์ของมุมเป็นเรเดียน'],
  ['cos', 'cos([[angle]])', 'โคไซน์ของมุมเป็นเรเดียน'],
  ['sqrt', 'sqrt([[value]])', 'รากที่สอง'],
  ['abs', 'abs([[value]])', 'ค่าสัมบูรณ์'],
] as const;
const arduinoSuggestions: Cmd[] = functions.map(([name, insert, desc]) => ({
  name, insert, sig: name, desc, group: 'ภารกิจ',
}));

function snippet(source: string) {
  let index = 1;
  return source.replace(/\[\[([\s\S]*?)\]\]/g, (_match, value: string) => `\${${index++}:${value}}`);
}

function keybinding(value: string) {
  const parts = value.split('+').map(part => part.trim());
  let result = 0;
  for (const part of parts.slice(0, -1)) {
    if (part === 'Ctrl' || part === 'Cmd') result |= monaco.KeyMod.CtrlCmd;
    else if (part === 'Shift') result |= monaco.KeyMod.Shift;
    else if (part === 'Alt' || part === 'Option') result |= monaco.KeyMod.Alt;
  }
  const key = parts.at(-1) ?? '';
  const normalized = key.replaceAll('↑', 'Up').replaceAll('↓', 'Down');
  const lookup = normalized === 'Space' ? monaco.KeyCode.Space
    : normalized === '/' ? monaco.KeyCode.Slash
      : normalized === ',' ? monaco.KeyCode.Comma
      : normalized.length === 1 && /[a-z]/i.test(normalized) ? monaco.KeyCode[`Key${normalized.toUpperCase()}` as keyof typeof monaco.KeyCode]
        : normalized.length === 1 && /\d/.test(normalized) ? monaco.KeyCode[`Digit${normalized}` as keyof typeof monaco.KeyCode]
          : normalized === 'Up' ? monaco.KeyCode.UpArrow : normalized === 'Down' ? monaco.KeyCode.DownArrow
            : normalized === 'Enter' ? monaco.KeyCode.Enter : normalized === 'Escape' ? monaco.KeyCode.Escape : undefined;
  return lookup ? result | lookup : undefined;
}

function matchesBrowserShortcut(event: KeyboardEvent, shortcut: string) {
  const parts = shortcut.split('+').map(part => part.trim());
  const key = parts.at(-1)?.replace('↑', 'ArrowUp').replace('↓', 'ArrowDown').toLowerCase();
  const wantsCtrl = parts.slice(0, -1).some(part => part === 'Ctrl' || part === 'Cmd');
  const wantsShift = parts.includes('Shift');
  const wantsAlt = parts.some(part => part === 'Alt' || part === 'Option');
  if ((event.ctrlKey || event.metaKey) !== wantsCtrl || event.shiftKey !== wantsShift || event.altKey !== wantsAlt) return false;
  return key === event.key.toLowerCase() || (key === 'space' && event.code === 'Space') || (key === '/' && event.code === 'Slash') || (key === ',' && event.code === 'Comma');
}

export function DesktopCodeEditor({ value, onChange, commands, settings, reveal, marks = [], describe, workspace, projectSymbols, desktop = false }: WorkspaceCodeEditorProps) {
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const decorationIds = useRef<string[]>([]);
  const semanticReady=useRef(false);
  const [mounted, setMounted] = useState(false);
  const [touchEditor, setTouchEditor] = useState(false);
  /** Texts sent to the parent that have not come back as `value` yet. */
  const pendingEchoes = useRef<string[]>([]);
  const applyingValue = useRef(false);
  const registrations = useRef<monaco.IDisposable[]>([]);
  const handleRef = useRef<EditorHandle | null>(null);
  const commandsRef = useRef(commands);
  const describeRef = useRef(describe);
  const projectRef = useRef({ symbols: projectSymbols, filename: workspace?.filename, files: workspace?.files });
  projectRef.current = { symbols: projectSymbols, filename: workspace?.filename, files: workspace?.files };
  commandsRef.current = commands;
  describeRef.current = describe;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const onMount: OnMount = editor => {
    editorRef.current = editor;
    const setCppLanguage = () => {
      const model = editor.getModel();
      if (model && model.getLanguageId() !== cppLanguage) monaco.editor.setModelLanguage(model, cppLanguage);
    };
    setCppLanguage();
    registrations.current.push(editor.onDidChangeModel(setCppLanguage));
    const handle: EditorHandle = {
      value: () => editor.getValue(),
      caret: () => editor.getModel()?.getOffsetAt(editor.getPosition() ?? new monaco.Position(1, 1)) ?? 0,
      selection: () => {
        const selection = editor.getSelection();
        const model = editor.getModel();
        if (!selection || !model) return { start: 0, end: 0 };
        return { start: model.getOffsetAt(selection.getStartPosition()), end: model.getOffsetAt(selection.getEndPosition()) };
      },
      focus: () => editor.focus(),
      selectAll: () => {
        const model = editor.getModel();
        if (!model) return;
        editor.setSelection(model.getFullModelRange());
        editor.focus();
      },
      undo: () => { void editor.getAction('undo')?.run(); },
      redo: () => { void editor.getAction('redo')?.run(); },
      find: () => { editor.focus(); void editor.getAction('actions.find')?.run(); },
    };
    handleRef.current = handle;
    window.__droneStudioMonaco = handle;
    setMounted(true);
    const touchQuery = window.matchMedia('(max-width: 767px), (pointer: coarse)');
    const updateTouch = () => setTouchEditor(touchQuery.matches);
    updateTouch();
    touchQuery.addEventListener('change', updateTouch);

    const stockShortcuts: Record<string, string> = {
      selectNext: 'Ctrl+D', selectAllMatches: 'Ctrl+Shift+L',
      copyLineDown: 'Alt+Shift+↓', copyLineUp: 'Alt+Shift+↑',
    };
    registrations.current.push(editor.onKeyDown(event => {
      const keyboard = event.browserEvent;
      if ((keyboard.ctrlKey || keyboard.metaKey) && keyboard.code === 'KeyA') {
        const model = editor.getModel();
        if (model) {
          event.preventDefault();
          event.stopPropagation();
          editor.setSelection(model.getFullModelRange());
        }
        return;
      }
      for (const [name, stock] of Object.entries(stockShortcuts)) {
        if (settingsRef.current.shortcuts[name] !== stock && matchesBrowserShortcut(keyboard, stock)) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
      }
    }));
    let completionCache: { version: number; candidates: Array<{ name: string; insert: string; detail: string; documentation: string }> } | null = null;
    registrations.current.push(monaco.languages.registerCompletionItemProvider(cppLanguage, {
      triggerCharacters: ['.', '>', ':', '_', '"', '<', '/'],
      provideCompletionItems(model, position) {
        if (model !== editor.getModel()) return { suggestions: [] };
        const { symbols, filename, files } = projectRef.current;
        if (files && filename) {
          const line = model.getLineContent(position.lineNumber);
          const caret = position.column - 1;
          const headers = headerSuggestions(line.slice(0, caret), line.slice(caret), Object.keys(files), filename);
          if (headers) {
            const range = new monaco.Range(position.lineNumber, position.column - headers.prefix.length,
              position.lineNumber, position.column + headers.tail.length);
            return { suggestions: headers.names.map(name => ({
              label: name, kind: monaco.languages.CompletionItemKind.File,
              insertText: name + headers.closing, range, detail: '#include',
            })) };
          }
        }
        if (filename) {
          const offset = model.getOffsetAt(position);
          const source = model.getValue();
          const context = studioCompletionContext(source.slice(0, offset), source.slice(offset));
          if (!context) return { suggestions: [] };
          const range = new monaco.Range(
            position.lineNumber, position.column - (offset - context.start),
            position.lineNumber, position.column + (context.end - offset),
          );
          return { suggestions: studioCompletionChoices(context, commandsRef.current, arduinoSuggestions, symbols, filename).map(item => ({
            label: item.name,
            kind: monaco.languages.CompletionItemKind.Function,
            insertText: snippet(item.insert),
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            range,
            detail: item.sig,
            documentation: item.desc,
          })) };
        }
        const line = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
        if (/\/\/|\/\*/.test(line)) return { suggestions: [] };
        const before = line.match(/(?:\bdrone\.|\bpArduino->)([\w]*)$/);
        const namespace = before?.[0].startsWith('drone.') ? 'drone' : before ? 'pArduino' : '';
        const typed = before?.[1] ?? line.match(/[A-Za-z_]\w*$/)?.[0] ?? '';
        const startColumn = position.column - typed.length;
        const candidates: Array<{ name: string; insert: string; detail: string; documentation: string; owner?: string; project?: boolean }> = [];
        if (namespace) {
          for (const item of commandsRef.current) {
            if ((namespace === 'drone' && item.owner === 'drone') || (namespace === 'pArduino' && item.owner === 'pArduino')) {
              const prefix = namespace === 'drone' ? 'drone.' : 'pArduino->';
              const expression = item.insert.startsWith(prefix) ? item.insert.slice(prefix.length) : `${item.name}();`;
              candidates.push({ name: item.name, insert: expression, detail: item.sig, documentation: item.desc, owner: namespace });
            }
          }
        } else {
          for (const item of commandsRef.current) {
            if (!item.owner || item.owner === 'bare' || item.owner === 'any') {
              candidates.push({ name: item.name, insert: item.insert, detail: item.sig, documentation: item.desc, owner: item.owner });
            }
          }
          candidates.push(...functions.map(([name, insert, documentation]) => ({ name, insert, detail: name, documentation })));
          if (commandsRef.current.some(item => item.owner === 'drone') && 'drone'.startsWith(typed.toLowerCase())) candidates.push({ name: 'drone', insert: 'drone.', detail: 'Drone Studio API', documentation: 'เรียกคำสั่งผ่านออบเจ็กต์ drone' });
          if (commandsRef.current.some(item => item.owner === 'pArduino') && 'parduino'.startsWith(typed.toLowerCase())) candidates.push({ name: 'pArduino', insert: 'pArduino->', detail: 'Drone Studio C++ API', documentation: 'เรียกเมธอด C++ ผ่าน pArduino' });
          const followedByCall = /^\s*\(/.test(model.getLineContent(position.lineNumber).slice(position.column - 1));
          if (symbols) for (const [name, declarations] of symbols) {
            if (name === 'setup' || name === 'loop' || !name.toLowerCase().startsWith(typed.toLowerCase())) continue;
            const functions = declarations.filter(item => item.kind === 'function' && !item.owner && !item.from &&
              (item.file === filename || !item.internal));
            const declaration = functions.find(item => item.file === filename && item.doc)
              ?? functions.find(item => item.doc) ?? functions[0];
            if (!declaration) continue;
            const hasParams = !!declaration.params && declaration.params !== 'void';
            const insert = followedByCall ? name : hasParams ? `${name}([[arguments]])` : `${name}()`;
            candidates.push({ name, insert, detail: `${declaration.decl} · ${declaration.file}`, documentation: declaration.doc, project: true });
          }
          if (completionCache?.version !== model.getVersionId()) {
            const symbols: NonNullable<typeof completionCache>['candidates'] = [];
            const declarationText = model.getValue().replace(/\/\*[\s\S]*?\*\//g, match => match.replace(/[^\n]/g, ' ')).replace(/\/\/[^\n]*/g, match => ' '.repeat(match.length));
            const declarations = [...declarationText.matchAll(/\b(?:void|bool|char|short|int|long|float|double|auto|class|struct|enum)\s+([A-Za-z_]\w*)\s*(?=[({;])/g)];
            symbols.push(...declarations.map(([, name]) => ({ name, insert: name, detail: 'ประกาศในไฟล์นี้', documentation: 'สัญลักษณ์ที่ประกาศในโปรเจกต์ปัจจุบัน' })));
            const variablePattern = /(?:^|[;{}()\n])\s*(?:(?:const|volatile|static|constexpr|unsigned|signed|long|short)\s+)*(?:[A-Za-z_]\w*(?:::\w+)*(?:\s*<[^;={}()]*>)?)\s*[*&]?\s*([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\s*(?==|;|,|\[)/gm;
            for (const [, name] of declarationText.matchAll(variablePattern)) {
              symbols.push({ name, insert: name, detail: 'ตัวแปรในโปรเจกต์นี้', documentation: `ตัวแปร ${name} ที่ประกาศในโค้ดปัจจุบัน` });
            }
            const parameterLists = [...declarationText.matchAll(/\b[A-Za-z_]\w*(?:\s*::\s*\w+)*\s*\([^()]*\)\s*\{/g)];
            for (const match of parameterLists) {
              const params = /\(([^()]*)\)/.exec(match[0])?.[1] ?? '';
              for (const parameter of params.split(',')) {
                const name = /(?:^|\s|[*&])([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\s*$/.exec(parameter.trim())?.[1];
                if (name && !['void', 'const', 'volatile'].includes(name)) symbols.push({ name, insert: name, detail: 'พารามิเตอร์ของฟังก์ชัน', documentation: `พารามิเตอร์ ${name} ที่ใช้ในฟังก์ชันนี้` });
              }
            }
            completionCache = { version: model.getVersionId(), candidates: symbols };
          }
          candidates.push(...(completionCache?.candidates ?? []));
        }
        const unique = new Map<string, typeof candidates[number]>();
        for (const item of candidates) {
          const key = `${item.owner === 'bare' || !item.owner ? 'global' : item.owner}:${item.name}`;
          if (item.name.toLowerCase().startsWith(typed.toLowerCase()) && (!unique.has(key) || item.project)) unique.set(key, item);
        }
        return {
          suggestions: [...unique.values()].map((item, index) => ({
            label: item.name,
            kind: monaco.languages.CompletionItemKind.Function,
            insertText: snippet(item.insert),
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            range: new monaco.Range(position.lineNumber, startColumn, position.lineNumber, position.column),
            detail: item.detail,
            documentation: item.documentation,
            sortText: `${namespace ? '0' : '1'}${String(index).padStart(4, '0')}`,
            filterText: item.name,
          })),
        };
      },
    }));
    registrations.current.push({ dispose: () => touchQuery.removeEventListener('change', updateTouch) });

    registrations.current.push(monaco.languages.registerHoverProvider(cppLanguage, {
      provideHover(model, position) {
        if (model !== editor.getModel()) return null;
        const offset = model.getOffsetAt(position);
        const info = describeRef.current?.(offset);
        if (!info) return null;
        if (semanticReady.current && !info.doc) return null;
        return { range: new monaco.Range(position.lineNumber, position.column, position.lineNumber, position.column), contents: [
          { value: `**${info.kind}** · \`${info.type}\` · ${info.name}` },
          { value: `\`${info.decl}\`` },
          ...(info.doc ? [{ value: info.doc }] : []),
        ] };
      },
    }));
  };

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const keyActions: Record<string, { id: string; run(): void }> = {
      selectNext: { id: 'drone.selectNext', run: () => editor.getAction('editor.action.addSelectionToNextFindMatch')?.run() },
      selectAllMatches: { id: 'drone.selectAllMatches', run: () => editor.getAction('editor.action.selectAllMatches')?.run() },
      copyLineDown: { id: 'drone.copyLineDown', run: () => editor.getAction('editor.action.copyLinesDownAction')?.run() },
      copyLineUp: { id: 'drone.copyLineUp', run: () => editor.getAction('editor.action.copyLinesUpAction')?.run() },
      deleteLine: { id: 'drone.deleteLine', run: () => editor.getAction('editor.action.deleteLines')?.run() },
      toggleComment: { id: 'drone.toggleComment', run: () => editor.getAction('editor.action.commentLine')?.run() },
      suggestions: { id: 'drone.suggestions', run: () => editor.getAction('editor.action.triggerSuggest')?.run() },
    };
    const registrations = Object.entries(keyActions).flatMap(([name, action]) => {
      const binding = keybinding(settings.shortcuts[name] ?? '');
      if (binding === undefined) return [];
      return [editor.addAction({ id: action.id, label: action.id, keybindings: [binding], run: action.run })];
    });
    return () => registrations.forEach(registration => registration.dispose());
  }, [mounted, JSON.stringify(settings.shortcuts)]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !mounted) return;
    const fontSize = touchEditor ? Math.max(settings.fontSize, 16) : settings.fontSize;
    editor.updateOptions({ fontSize, lineHeight: Math.round(fontSize * 1.65) });
  }, [mounted, settings.fontSize, touchEditor]);

  useEffect(() => {
    const editor = editorRef.current;
    const model = editor?.getModel();
    if (!editor || !model) return;
    decorationIds.current = editor.deltaDecorations(decorationIds.current, marks.map(mark => ({
      range: new monaco.Range(
        model.getPositionAt(mark.start).lineNumber,
        model.getPositionAt(mark.start).column,
        model.getPositionAt(mark.end).lineNumber,
        model.getPositionAt(mark.end).column,
      ),
      options: { className: 'drone-search-match' },
    })));
  }, [mounted, marks]);

  useEffect(() => {
    const editor = editorRef.current;
    const model = editor?.getModel();
    if (!editor || !model || !reveal) return;
    const start = model.getPositionAt(reveal.start);
    const end = model.getPositionAt(reveal.end);
    editor.setSelection(new monaco.Selection(start.lineNumber, start.column, end.lineNumber, end.column));
    editor.revealPositionInCenter(start);
    if (reveal.focus) editor.focus();
  }, [mounted, reveal?.nonce, reveal?.focus]);

  // The editor owns its text while the user types. Studio renders slowly enough that `value`
  // can be several keystrokes old; writing that back dropped text and moved the caret to the end.
  const path = workspace ? `file:///workspace/${workspace.filename}` : undefined;
  const shownPath = useRef(path);
  useEffect(() => {
    const editor = editorRef.current;
    const model = editor?.getModel();
    if (!editor || !model) return;
    if (shownPath.current !== path) {
      shownPath.current = path;
      pendingEchoes.current = [];
    }
    const current = model.getValue();
    if (value === current) { pendingEchoes.current = []; return; }
    const echo = pendingEchoes.current.indexOf(value);
    if (echo >= 0) { pendingEchoes.current.splice(0, echo + 1); return; }
    // A change from outside (blocks, project load): replace only the part that differs.
    let start = 0;
    while (start < current.length && start < value.length && current[start] === value[start]) start++;
    let end = 0;
    while (end < current.length - start && end < value.length - start && current[current.length - 1 - end] === value[value.length - 1 - end]) end++;
    applyingValue.current = true;
    editor.pushUndoStop();
    editor.executeEdits('studio-value', [{
      range: monaco.Range.fromPositions(model.getPositionAt(start), model.getPositionAt(current.length - end)),
      text: value.slice(start, value.length - end),
      forceMoveMarkers: true,
    }]);
    editor.pushUndoStop();
    applyingValue.current = false;
    pendingEchoes.current = [];
  }, [mounted, value, path]);

  useEffect(() => () => {
    registrations.current.forEach(registration => registration.dispose());
    if (window.__droneStudioMonaco === handleRef.current) delete window.__droneStudioMonaco;
    // Monaco keeps tab models for undo; release this workspace when its editor closes.
    if (workspace) for (const model of monaco.editor.getModels()) {
      if (model.uri.toString().startsWith('file:///workspace/')) model.dispose();
    }
  }, []);

  const workspaceFiles = workspace?.files;
  useEffect(() => {
    if (!workspaceFiles) return;
    for (const model of monaco.editor.getModels()) {
      const path = model.uri.path;
      if (path.startsWith('/workspace/') && !(path.slice('/workspace/'.length) in workspaceFiles)) {
        model.dispose();
      }
    }
  }, [workspaceFiles]);

  const theme = 'drone-editor';
  useEffect(() => {
    monaco.editor.defineTheme(theme, monacoEditorTheme(activeEditorTheme(settings)));
    monaco.editor.setTheme(theme);
  }, [theme, settings, mounted]);

  return <div className="flex h-full min-h-0 w-full flex-col overflow-hidden" aria-label="ตัวแก้ไข C++ Drone Studio">
    <div className="min-h-0 flex-1"><Editor
      path={path}
      height="100%"
      language={cppLanguage}
      theme={theme}
      defaultValue={value}
      onChange={next => {
        if (applyingValue.current) return;
        pendingEchoes.current.push(next ?? '');
        onChange(next ?? '');
      }}
      onMount={onMount}
      loading={<div className="grid h-full place-items-center font-mono text-xs text-muted-foreground">กำลังเปิดตัวแก้ไข C++…</div>}
      options={{
        automaticLayout: true,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: settings.fontSize,
        lineHeight: Math.round(settings.fontSize * 1.65),
        tabSize: settings.tabSize,
        insertSpaces: true,
        autoIndent: settings.autoIndent ? 'advanced' : 'none',
        wordWrap: settings.wordWrap ? 'on' : 'off',
        minimap: { enabled: settings.minimap, scale: 1 },
        scrollBeyondLastLine: false,
        smoothScrolling: true,
        cursorSmoothCaretAnimation: 'on',
        multiCursorModifier: 'alt',
        suggestOnTriggerCharacters: true,
        quickSuggestions: { other: true, comments: false, strings: false },
        snippetSuggestions: 'top',
        tabCompletion: 'on',
        suggest: { preview: true, showWords: false },
        inlineSuggest: { enabled: true },
        wordBasedSuggestions: 'off',
        accessibilitySupport: 'on',
        ariaLabel: 'C++ editor · Drone Studio',
        selectOnLineNumbers: true,
        mouseWheelZoom: true,
        padding: { top: 12, bottom: 14 },
        renderLineHighlight: 'gutter',
        bracketPairColorization: { enabled: true },
        guides: { bracketPairs: true, indentation: true },
      }}
    /></div>
    {workspace && mounted && <WorkspaceLanguage desktop={desktop} onReady={ready=>{semanticReady.current=ready;}} monaco={monaco} editor={editorRef.current} {...workspace} />}
  </div>;
}
