'use client';

import { StudioSelect, StudioOption } from '@/studio/StudioSelect';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { blockGestures, createTheme } from './block-theme';
import type * as B from 'blockly';
import { Button } from '@/components/ui/button';
import { maxSourceLength } from '@/studio/program';
import { timedExample } from '@/studio/timed-example';
import { categories } from './cpp-toolbox';
import { generate, variableState, type State, type Template } from './cpp-blocks';
import { BlockChoiceMenu } from './BlockChoiceMenu';
import { registerBlocks, setBlockLanguage, symbol, type VisualBlock } from './cpp-block-ui';

export type BlockDraft = { source: string; workspace: Record<string, unknown> };
type Reply = { revision: number; state?: State; templates?: State[]; error?: string };
type Actions = {
  reset: (example: boolean) => void;
  insert: (code: string) => void;
  load: (code: string) => void;
};
const item = (state: State) => ({ kind: 'block', ...state });

export function CppBlockWorkspace({
  source,
  onChange,
  onError,
  insertRef,
  draft,
  onPending,
  language = 'th',
  onLanguageChange,
}: {
  source: string;
  draft?: { current: BlockDraft | null };
  onPending?: (pending: boolean) => void;
  onChange: (value: string) => void;
  onError: (message: string) => void;
  insertRef?: Ref<(statement: string) => void>;
  language?: 'th' | 'en';
  onLanguageChange?: (language: 'th' | 'en') => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const workspace = useRef<B.WorkspaceSvg | null>(null);
  const callbacks = useRef({ onChange, onError });
  callbacks.current = { onChange, onError };
  const actions = useRef<Actions | null>(null);
  const latest = useRef(source);
  latest.current = source;
  const committed = useRef(source);
  const [functions, setFunctions] = useState<{ name: string; id: string }[]>([]);
  const [problem, setProblem] = useState('');
  const [count, setCount] = useState(0);
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    onPending?.(checking || !!problem);
  }, [checking, problem, onPending]);
  const en = language === 'en';
  useImperativeHandle(insertRef, () => (code: string) => actions.current?.insert(code));

  useEffect(() => {
    let active = true;
    let observer: ResizeObserver | undefined;
    let releaseGestures: (()=>void) | undefined;
    let themeObserver: MutationObserver | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let worker: Worker | undefined;
    let remember: (() => void) | undefined;
    setChecking(true);
    void import('blockly')
      .then((api) => {
        if (!active || !host.current) return;
        registerBlocks(api);
        const groups = categories(en);
        const parser = (worker = new Worker(new URL('./cpp-tree.worker.ts', import.meta.url), {
          type: 'module',
        }));
        let revision = 0;
        let root: B.Block | undefined;
        let selected = '';
        let initializing = false;
        let candidate = latest.current;
        let library: State[] = [];
        let pendingInsert: { target: string; revision: number } | undefined;
        const render = (code: string) => {
          clearTimeout(timer);
          candidate = code;
          setChecking(true);
          parser.postMessage({ source: code, revision: ++revision, visual: true });
        };
        const w = (workspace.current = api.inject(host.current, {
          horizontalLayout: host.current.clientWidth < 600,
          media: '/blockly/',
          renderer: 'zelos',
          theme: createTheme(api, host.current),
          sounds: false,
          toolbox: {
            kind: 'categoryToolbox',
            contents: [
              {
                kind: 'category',
                name: en ? 'My variables' : 'ตัวแปรของฉัน',
                colour: '32',
                custom: 'SYMBOLS',
              },
              ...groups.map((group, index) => ({
                kind: 'category',
                name: group.name,
                colour: group.colour,
                custom: 'GROUP' + index,
              })),
            ],
          },
          zoom: {
            controls: true,
            pinch: true,
            wheel: true,
            startScale: host.current.clientWidth < 600 ? 0.55 : 0.76,
            minScale: 0.2,
            maxScale: 1.6,
          },
          move: { scrollbars: true, drag: true, wheel: true },
          trashcan: true,
          grid: { spacing: 24, length: 2, colour: '#94a3b8', snap: true },
        }));
        releaseGestures = blockGestures(host.current, w);
        themeObserver = new MutationObserver(() => {
          if (host.current) w.setTheme(createTheme(api, host.current));
        });
        themeObserver.observe(document.documentElement, {attributes:true,attributeFilter:['class','style','data-desktop-theme']});
        setBlockLanguage(w, en);
        remember = () => {
          if (draft && root)
            draft.current = { source: committed.current, workspace: api.serialization.workspaces.save(w) };
        };
        const connected = () => root?.getDescendants(false) ?? [];
        w.registerToolboxCategoryCallback('SYMBOLS', () => {
          const names = new Set(
            connected()
              .flatMap((b) => [symbol(b, 'define'), symbol(b, 'function')])
              .filter(Boolean),
          );
          return [...names, 'PORT1', 'PORT2', 'PORT3', 'PORT4', 'PORT5', 'PORT6'].map((name) =>
            item(variableState(name)),
          );
        });
        let offset = 0;
        groups.forEach((group, index) => {
          const start = offset;
          offset += group.items.length;
          w.registerToolboxCategoryCallback('GROUP' + index, () =>
            library.slice(start, start + group.items.length).map(item),
          );
        });
        const refresh = () => {
          const blocks = connected();
          setCount(Math.max(0, blocks.length - 1));
          setFunctions(
            blocks
              .filter((b: VisualBlock) => b.shape?.kind === 'function_definition')
              .map((b) => ({ name: symbol(b, 'function'), id: b.id })),
          );
        };
        const check = () => {
          if (!root || initializing || !active) return;
          if (w.isDragging()) {
            timer = setTimeout(check, 100);
            return;
          }
          refresh();
          try {
            const state = api.serialization.blocks.save(root, { saveIds: false });
            if (!state) return;
            candidate = generate(state);
            if (candidate.length > maxSourceLength) throw new Error('โค้ดยาวเกินกำหนด');
            if (candidate === committed.current) {
              setChecking(false);
              setProblem('');
              return;
            }
            parser.postMessage({ source: candidate, revision: ++revision, validate: true });
          } catch (error) {
            setChecking(false);
            setProblem((error as Error).message);
          }
        };
        const insert = (code: string) => {
          const target = w.getBlockById(selected);
          if (!target || !root || target === root || !connected().includes(target)) {
            setProblem(en ? 'Select a function or statement first.' : 'เลือกฟังก์ชันหรือคำสั่งที่จะแทรกก่อน');
            return;
          }
          pendingInsert = { target: target.id, revision: --insertId };
          parser.postMessage({ templates: [{ code }], revision: insertId });
        };
        let insertId = -1;
        const reset = (example: boolean) => {
          if (!root) return;
          const connection = root.getInput('S0')!.connection!;
          api.Events.setGroup(true);
          try {
            connection.targetBlock()?.dispose(false);
            if (example) {
              const first = api.serialization.blocks.append(library[library.length - 1], w, {
                recordUndo: true,
              });
              connection.connect(first.previousConnection!);
            }
            w.scroll(0, 0);
          } finally {
            api.Events.setGroup(false);
          }
        };
        actions.current = { insert, load: render, reset };
        parser.onerror = () => callbacks.current.onError('เปิดตัวอ่าน C++ ไม่สำเร็จ');
        parser.onmessage = ({ data }: MessageEvent<Reply>) => {
          if (!active) return;
          if (data.revision === -1) {
            if (!data.templates) return callbacks.current.onError(data.error ?? 'โหลดคลังบล็อกไม่ได้');
            library = data.templates;
            if (draft?.current && draft.current.source === latest.current) {
              api.serialization.workspaces.load(draft.current.workspace, w);
              root = w.getBlocksByType('cpp_program', false)[0];
              if (root) {
                check();
                return;
              }
            }
            render(latest.current);
            return;
          }
          if (data.revision < -1) {
            if (pendingInsert?.revision !== data.revision) return;
            let target = w.getBlockById(pendingInsert.target);
            while (target?.outputConnection) target = target.getParent();
            const input = target?.inputList.find(
              (i) => i.connection?.type === api.ConnectionType.NEXT_STATEMENT,
            );
            const connection = input?.connection ?? target?.previousConnection?.targetConnection;
            if (!connection || !data.templates) return setProblem(data.error ?? 'เลือกบล็อกคำสั่งก่อนแทรก');
            api.Events.setGroup(true);
            try {
              const block = api.serialization.blocks.append(data.templates[0], w, { recordUndo: true });
              connection.connect(block.previousConnection!);
            } finally {
              api.Events.setGroup(false);
            }
            return;
          }
          if (data.revision !== revision) return;
          setChecking(false);
          if (data.error) {
            if (!root) callbacks.current.onError(data.error);
            else setProblem(data.error);
            return;
          }
          if (data.state) {
            initializing = true;
            api.Events.disable();
            try {
              if (generate(data.state) !== candidate) throw new Error('แปลงบล็อกกลับเป็นโค้ดได้ไม่ครบ');
              w.clear();
              root = api.serialization.blocks.append({ ...data.state, x: 24, y: 24 }, w);
              if (generate(api.serialization.blocks.save(root)!) !== candidate)
                throw new Error('ค่าในบล็อกไม่ตรงกับต้นฉบับ');
              w.clearUndo();
              w.scrollCenter();
              w.scroll(0, 0);
              refresh();
            } catch (error) {
              callbacks.current.onError((error as Error).message);
              return;
            } finally {
              api.Events.enable();
              initializing = false;
            }
          }
          setProblem('');
          committed.current = candidate;
          if (latest.current !== candidate) callbacks.current.onChange(candidate);
        };
        w.addChangeListener((event) => {
          if (event.type === api.Events.SELECTED) {
            const id = (event as B.Events.Selected).newElementId;
            if (id) selected = id;
            return;
          }
          if (!root || initializing || event.isUiEvent || event.type === api.Events.FINISHED_LOADING) return;
          ++revision;
          setChecking(true);
          clearTimeout(timer);
          timer = setTimeout(check, 80);
        });
        observer = new ResizeObserver(() => api.svgResize(w));
        observer.observe(host.current);
        parser.postMessage({
          revision: -1,
          templates: [...groups.flatMap((group) => group.items), { code: timedExample }] satisfies Template[],
        });
      })
      .catch((error) => {
        if (active) callbacks.current.onError(String(error));
      });
    return () => {
      active = false;
      clearTimeout(timer);
      actions.current = null;
      observer?.disconnect();
      themeObserver?.disconnect();
      releaseGestures?.();
      remember?.();
      worker?.terminate();
      workspace.current?.dispose();
      workspace.current = null;
    };
  }, [en]);

  useEffect(() => {
    if (source !== committed.current) actions.current?.load(source);
  }, [source]);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-line bg-surface-2 px-2 py-1.5">
        <StudioSelect
          aria-label={en ? 'Go to function' : 'ไปที่ฟังก์ชัน'}
          value=""
          className="min-h-8 max-w-40 squircle-xl border border-line bg-canvas px-2 text-xs"
          onChange={(event) => {
            const id = event.target.value;
            if (id) {
              workspace.current?.centerOnBlock(id);
              workspace.current?.getBlockById(id)?.select();
            }
          }}
        >
          <StudioOption value="">{en ? 'Functions' : 'ไปที่ฟังก์ชัน'}</StudioOption>
          {functions.map((fn) => (
            <StudioOption key={fn.id} value={fn.id}>
              {fn.name}()
            </StudioOption>
          ))}
        </StudioSelect>
        <Button size="sm" variant="outline" onClick={() => workspace.current?.undo(false)}>
          {en ? 'Undo' : 'ย้อนกลับ'}
        </Button>
        <Button size="sm" variant="outline" onClick={() => workspace.current?.undo(true)}>
          {en ? 'Redo' : 'ทำซ้ำ'}
        </Button>
        <Button size="sm" variant="outline" onClick={() => workspace.current?.zoomToFit()}>
          {en ? 'Fit' : 'ดูทั้งหมด'}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            if (
              !count ||
              window.confirm(
                en
                  ? 'Replace the connected program with the example? You can undo this.'
                  : 'แทนที่บล็อกที่ต่ออยู่ด้วยตัวอย่าง LED และเซอร์โวไหม? กดย้อนกลับเพื่อคืนค่าได้',
              )
            )
              actions.current?.reset(true);
          }}
        >
          {en ? 'LED + servo' : 'ตัวอย่าง LED + เซอร์โว'}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!count}
          onClick={() => {
            if (
              window.confirm(
                en
                  ? 'Clear the connected program? You can undo this.'
                  : 'ล้างบล็อกที่ต่ออยู่เพื่อเริ่มใหม่ไหม? กดย้อนกลับเพื่อคืนค่าได้',
              )
            )
              actions.current?.reset(false);
          }}
        >
          {en ? 'Clear' : 'เริ่มใหม่'}
        </Button>
        <span role="status" className="mr-auto text-xs text-muted-foreground">
          {checking ? (en ? 'Checking…' : 'กำลังตรวจ…') : count + (en ? ' blocks' : ' บล็อก')}
        </span>
        {onLanguageChange && (
          <StudioSelect
            aria-label="Language"
            className="min-h-8 squircle-xl border border-line bg-canvas px-2 text-xs"
            value={language}
            onChange={(e) => onLanguageChange(e.target.value as 'th' | 'en')}
          >
            <StudioOption value="th">ไทย</StudioOption>
            <StudioOption value="en">English</StudioOption>
          </StudioSelect>
        )}
      </div>
      <div ref={host} className="flight-blockly studio-blockly relative min-h-0 flex-1 overflow-hidden" />
      <BlockChoiceMenu host={host} workspace={workspace} />
      {problem ? (
        <p role="alert" className="shrink-0 px-3 py-1 text-sm text-destructive">
          {problem} · {en ? 'Code keeps the last valid version.' : 'โค้ดยังเป็นเวอร์ชันล่าสุดที่ผ่านการตรวจ'}
        </p>
      ) : (
        <p className="shrink-0 border-t border-line px-3 py-1 text-xs text-muted-foreground">
          {en
            ? 'Connect statements under Main.ino. Drag values into sockets. Detached blocks stay off the program.'
            : 'ต่อคำสั่งใต้ Main.ino แล้วลากค่ามาใส่ช่อง บล็อกที่วางแยกไว้จะไม่รวมในโค้ด'}
        </p>
      )}
    </div>
  );
}
