'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { activeEditorTheme } from './editor-themes';
import { CodeEditor } from '@/components/CodeEditor';
import { useTouchControls } from '@/hooks/use-touch-controls';
import { CodeSearch, type SearchRequest } from './CodeSearch';
import type { EditorHandle, WorkspaceCodeEditorProps } from './DesktopCodeEditor';
import { useStudioLocale } from './studio-locale';

function EditorLoading() {
  const t = useStudioLocale();
  return <div className="grid h-full place-items-center text-sm text-muted-foreground">{t('กำลังเปิดตัวแก้โค้ด…', 'Loading code editor…')}</div>;
}

const DesktopCodeEditor = dynamic(() => import('./DesktopCodeEditor').then(module => module.DesktopCodeEditor), {
  ssr: false,
  loading: EditorLoading,
});

export function WorkspaceCodeEditor(props: WorkspaceCodeEditorProps) {
  const touch = useTouchControls();
  if (touch === null) return <EditorLoading />;
  if (touch) {
    return <TouchCodeEditor key={props.workspace?.filename} {...props} />;
  }
  return <DesktopCodeEditor {...props} />;
}

function TouchCodeEditor({ value, onChange, commands, settings, workspace, projectSymbols, describe, marks, reveal }: WorkspaceCodeEditorProps) {
  const t = useStudioLocale();
  const input = useRef<HTMLTextAreaElement>(null);
  const [search, setSearch] = useState<SearchRequest | null>(null);
  const [searchMarks, setSearchMarks] = useState<NonNullable<WorkspaceCodeEditorProps['marks']>>([]);
  const [searchReveal, setSearchReveal] = useState<WorkspaceCodeEditorProps['reveal']>(null);
  const filename = workspace?.filename ?? 'Main.ino';
  const searchFiles = useMemo(() => [{ name: filename, text: value }], [filename, value]);

  useEffect(() => {
    const field = input.current;
    if (!field) return;
    const focus = () => field.focus({ preventScroll: true });
    const handle: EditorHandle = {
      value: () => field.value,
      caret: () => field.selectionDirection === 'backward' ? field.selectionStart : field.selectionEnd,
      selection: () => ({ start: field.selectionStart, end: field.selectionEnd }),
      focus,
      selectAll: () => { focus(); field.select(); },
      undo: () => { focus(); document.execCommand('undo'); },
      redo: () => { focus(); document.execCommand('redo'); },
      find: () => {
        const selected = field.value.slice(field.selectionStart, field.selectionEnd);
        setSearch(previous => ({ scope: 'file', replace: false, seed: selected.includes('\n') ? '' : selected, nonce: (previous?.nonce ?? 0) + 1 }));
      },
    };
    window.__droneStudioMonaco = handle;
    return () => {
      if (window.__droneStudioMonaco === handle) delete window.__droneStudioMonaco;
    };
  }, []);

  const { colors } = activeEditorTheme(settings);
  const palette = Object.fromEntries(Object.entries(colors).map(([name, color]) => ['--code-' + name, color]));
  return <div data-code-colors="" style={{...palette, '--code-bg':colors.background, '--code-fg':colors.foreground} as React.CSSProperties} className="flex h-full min-h-0 min-w-0 flex-col">
    {search && <CodeSearch request={search} files={searchFiles} activeFile={filename}
      caret={() => input.current?.selectionEnd ?? 0}
      onScope={scope => setSearch({ ...search, scope, nonce: search.nonce + 1 })}
      onReveal={(_file, start, end, focus) => setSearchReveal(previous => ({ start, end, focus, nonce: (previous?.nonce ?? 0) + 1 }))}
      onReplace={changes => { if (filename in changes) onChange(changes[filename]); }} onMarks={setSearchMarks}
      onClose={() => { setSearch(null); setSearchReveal(null); input.current?.focus({ preventScroll: true }); }} />}
    <div className="min-h-0 flex-1">
      <CodeEditor inputRef={input} label={t('ตัวแก้โค้ด C++', 'C++ editor')} value={value} onChange={onChange}
        commands={commands} language="cpp" fill large showQuick={false} fontSize={Math.max(16, settings.fontSize)}
        studioCompletion={workspace ? { symbols: projectSymbols, filename } : undefined}
        tabSize={settings.tabSize} autoIndent={settings.autoIndent} describe={describe}
        marks={search ? searchMarks : marks} reveal={search ? searchReveal : reveal} />
    </div>
  </div>;
}
