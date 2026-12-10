'use client';
import { useEffect, useRef, useState } from 'react';
import type * as Monaco from 'monaco-editor';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import {
  LanguageClient,
  registerLanguageFeatures,
  type LanguageProblem,
  type ProjectFiles,
} from './client';
export type WorkspaceLanguageProps = {
  config?: Record<string, number>;
  files: ProjectFiles;
  filename: string;
  onFilesChange: (files: ProjectFiles) => void;
  onOpenFile: (name: string) => void;
};
export function WorkspaceLanguage({
  monaco,
  editor,
  files,
  filename,
  config,
  onFilesChange,
  onOpenFile,
  onReady,
}: {
  onReady?: (ready: boolean) => void;
  monaco: typeof Monaco;
  editor: Monaco.editor.IStandaloneCodeEditor | null;
} & WorkspaceLanguageProps) {
  const [status, setStatus] = useState('');
  const [problems, setProblems] = useState<LanguageProblem[]>([]);
  const [restart, setRestart] = useState(0);
  const [preview, setPreview] = useState<Array<{
    uri: string;
    range: Monaco.IRange;
    text: string;
  }> | null>(null);
  const [header, setHeader] = useState<{
    uri: string;
    text: string;
    line: number;
  } | null>(null);
  const attempts = useRef(0);
  const renameSnapshot = useRef('');
  const configKey = JSON.stringify(config ?? {});
  const current = useRef({ files, onFilesChange, onOpenFile });
  current.current = { files, onFilesChange, onOpenFile };
  const client = useRef<LanguageClient | null>(null);
  const pendingRename = useRef<((accept: boolean) => void) | null>(null);
  useEffect(() => {
    if (!editor) return;
    let disposed = false;
    const service = new LanguageClient();
    client.current = service;
    let disposeFeatures: (() => void) | undefined;
    let change: Monaco.IDisposable | undefined;
    let debounce: ReturnType<typeof setTimeout> | undefined;
    let reconnect: ReturnType<typeof setTimeout> | undefined;
    service.onDisconnect = () => {
      if (disposed || attempts.current >= 3) return;
      reconnect = setTimeout(
        () => {
          if (!disposed) setRestart((n) => n + 1);
        },
        1000 * 2 ** attempts.current++,
      );
    };
    service.onStatus = (value) => {
      if (!disposed) {
        setStatus(value);
        onReady?.(value.startsWith('clangd พร้อม'));
      }
    };
    service.onProblems = (items) => {
      if (disposed) return;
      setProblems(items);
      for (const model of monaco.editor.getModels()) {
        monaco.editor.setModelMarkers(
          model,
          'clangd',
          items
            .filter((d) => d.uri === model.uri.toString())
            .map((d) => ({
              startLineNumber: d.range.start.line + 1,
              startColumn: d.range.start.character + 1,
              endLineNumber: d.range.end.line + 1,
              endColumn: d.range.end.character + 1,
              message: d.message,
              source: 'clangd',
              severity:
                d.severity === 1
                  ? monaco.MarkerSeverity.Error
                  : d.severity === 2
                    ? monaco.MarkerSeverity.Warning
                    : monaco.MarkerSeverity.Info,
            })),
        );
      }
    };
    void service
      .connect(current.current.files, config)
      .then(() => {
        if (disposed) {
          service.close();
          return;
        }
        service.updateFiles(current.current.files);
        for (const model of monaco.editor.getModels()) {
          const name = decodeURIComponent(
            model.uri.toString().replace('file:///workspace/', ''),
          );
          if (!(name in current.current.files)) continue;
          if (
            model !== editor.getModel() &&
            model.getValue() !== current.current.files[name]
          )
            model.setValue(current.current.files[name]);
          service.sync(model);
        }
        change = editor.onDidChangeModelContent(() => {
          clearTimeout(debounce);
          debounce = setTimeout(() => {
            const model = editor.getModel();
            if (model) service.sync(model);
          }, 180);
        });
        disposeFeatures = registerLanguageFeatures(monaco, service, {
          revision: () => JSON.stringify(current.current.files),
          open: async (uri, range) => {
            if (
              !uri.startsWith('file:///workspace/') ||
              !(
                decodeURIComponent(uri.slice('file:///workspace/'.length)) in
                current.current.files
              )
            ) {
              const result = await service.request('studio/readFile', { uri });
              setHeader({
                uri,
                text: result.text,
                line: range?.startLineNumber ?? 1,
              });
              return;
            }
            const name = decodeURIComponent(
              uri.slice('file:///workspace/'.length),
            );
            current.current.onOpenFile(name);
            setTimeout(() => {
              if (range) {
                editor.setSelection(range);
                editor.revealRangeInCenter(range);
              }
              editor.focus();
            }, 60);
          },
          rename: async (edits, revision) => {
            if (
              revision !== undefined &&
              revision !== JSON.stringify(current.current.files)
            ) {
              setStatus('โค้ดเปลี่ยนระหว่างวิเคราะห์ · ลอง Rename / Quick Fix ใหม่');
              return false;
            }
            renameSnapshot.current = JSON.stringify(current.current.files);
            setPreview(edits);
            return new Promise((resolve) => {
              pendingRename.current = resolve;
            });
          },
        });
      })
      .catch((error) => {
        onReady?.(false);
        service.close();
        if (!disposed) setStatus(String(error.message));
      });
    return () => {
      disposed = true;
      onReady?.(false);
      clearTimeout(debounce);
      clearTimeout(reconnect);
      change?.dispose();
      disposeFeatures?.();
      service.close();
      pendingRename.current?.(false);
      for (const model of monaco.editor.getModels())
        monaco.editor.setModelMarkers(model, 'clangd', []);
    };
  }, [editor, monaco, restart, configKey]);
  useEffect(() => {
    const model = editor?.getModel();
    if (model) {
      editor?.updateOptions({ readOnly: false });
      client.current?.sync(model);
    }
  }, [filename, editor]);
  useEffect(() => {
    const timer = setTimeout(() => {
      client.current?.updateFiles(files);
      for (const model of monaco.editor.getModels()) {
        const name = decodeURIComponent(
          model.uri.toString().replace('file:///workspace/', ''),
        );
        if (!(name in files)) continue;
        if (model !== editor?.getModel() && model.getValue() !== files[name])
          model.setValue(files[name]);
        client.current?.sync(model);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [files, editor, monaco]);
  const applyRename = () => {
    if (!preview) return;
    if (renameSnapshot.current !== JSON.stringify(files)) {
      setStatus('โค้ดเปลี่ยนหลังเปิดตัวอย่าง · ขอ Rename ใหม่เพื่อใช้ตำแหน่งล่าสุด');
      pendingRename.current?.(false);
      setPreview(null);
      return;
    }
    const next = { ...files };
    const groups = new Map<string, typeof preview>();
    for (const edit of preview) {
      const name = decodeURIComponent(
        edit.uri.replace('file:///workspace/', ''),
      );
      if (!(name in next)) {
        setStatus('Rename มีการแก้ไฟล์ภายนอกโปรเจกต์ · ยกเลิก');
        pendingRename.current?.(false);
        setPreview(null);
        return;
      }
      groups.set(name, [...(groups.get(name) ?? []), edit]);
    }
    for (const [name, edits] of groups) {
      const model =
        monaco.editor.getModel(monaco.Uri.parse(`file:///workspace/${name}`)) ??
        monaco.editor.createModel(
          next[name],
          'cpp',
          monaco.Uri.parse(`file:///workspace/${name}`),
        );
      model.pushEditOperations(
        [],
        edits.map((e) => ({ range: e.range, text: e.text })),
        () => null,
      );
      next[name] = model.getValue();
    }
    onFilesChange(next);
    pendingRename.current?.(true);
    pendingRename.current = null;
    setPreview(null);
  };
  return (
    <>
      <div className="flex shrink-0 items-center gap-2 border-t border-line px-3 py-1 text-xs">
        <span className="min-w-0 flex-1 truncate" role="status">
          {status || 'กำลังเตรียม clangd'}
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            attempts.current = 0;
            setRestart((n) => n + 1);
          }}
        >
          เชื่อมใหม่
        </Button>
        <details className="relative">
          <summary className="cursor-pointer">
            Problems ({problems.length})
          </summary>
          <div className="absolute bottom-7 right-0 z-30 max-h-64 w-[min(35rem,85vw)] overflow-auto squircle-xl border border-line bg-surface p-2 shadow-xl">
            {problems.length
              ? problems.map((p, i) => (
                  <button
                    key={i}
                    className="block w-full border-b border-line p-2 text-left text-xs hover:bg-surface-2"
                    onClick={() => {
                      const name = decodeURIComponent(
                        p.uri.replace('file:///workspace/', ''),
                      );
                      onOpenFile(name);
                      setTimeout(() => {
                        editor?.revealLineInCenter(p.range.start.line + 1);
                        editor?.setPosition({
                          lineNumber: p.range.start.line + 1,
                          column: p.range.start.character + 1,
                        });
                      }, 60);
                    }}
                  >
                    {p.uri.split('/').at(-1)}:{p.range.start.line + 1} ·{' '}
                    {p.message}
                  </button>
                ))
              : 'ไม่มีข้อผิดพลาดจาก clangd'}
          </div>
        </details>
      </div>
      <Dialog
        open={!!header}
        onOpenChange={(open) => {
          if (!open) setHeader(null);
        }}
      >
        <DialogContent className="flex h-[80dvh] flex-col sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>{header?.uri.split('/').at(-1)}</DialogTitle>
            <DialogDescription>
              Header จาก toolchain · อ่านอย่างเดียว · บรรทัด {header?.line}
            </DialogDescription>
          </DialogHeader>
          <textarea
            aria-label="Header แบบอ่านอย่างเดียว"
            readOnly
            className="min-h-0 flex-1 resize-none border border-line bg-canvas p-3 font-mono text-xs"
            value={header?.text ?? ''}
            ref={(element) => {
              if (!element || !header) return;
              const index = header.text
                .split('\n')
                .slice(0, header.line - 1)
                .reduce((n, line) => n + line.length + 1, 0);
              element.setSelectionRange(index, index);
              element.scrollTop = Math.max(0, header.line - 4) * 18;
            }}
          />
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!preview}
        onOpenChange={(open) => {
          if (!open) {
            pendingRename.current?.(false);
            pendingRename.current = null;
            setPreview(null);
          }
        }}
      >
        <DialogContent className="max-h-[80dvh] overflow-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>ตรวจการแก้ไขทั้งโปรเจกต์</DialogTitle>
            <DialogDescription>
              แก้ {preview?.length ?? 0} ตำแหน่ง · ใช้การอ้างอิงสัญลักษณ์จาก clangd
            </DialogDescription>
          </DialogHeader>
          {preview?.map((edit, i) => (
            <div
              key={i}
              className="squircle-xl border border-line p-2 font-mono text-xs"
            >
              {edit.uri.split('/').at(-1)}:{edit.range.startLineNumber} →{' '}
              {edit.text}
            </div>
          ))}
          <Button onClick={applyRename}>ใช้การแก้ไขทุกตำแหน่ง</Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
