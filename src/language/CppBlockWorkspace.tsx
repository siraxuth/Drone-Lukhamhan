'use client';
import { useEffect, useRef, useState } from 'react';
import type * as B from 'blockly';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ledColorCommand } from './color-command';
import {
  flattenBlocks,
  printSourceBlock,
  type SourceBlock,
  type SourceTree,
} from './source-tree';
const snippets = [
  ['ฟังก์ชัน', 'void myMission() {\n  \n}\n'],
  ['ตัวแปร', 'int value = 0;\n'],
  ['if / else', 'if (value > 0) {\n  \n} else {\n  \n}\n'],
  ['for', 'for (int i = 0; i < 3; ++i) {\n  \n}\n'],
  ['while', 'while (value > 0) {\n  --value;\n}\n'],
  ['ขึ้นบิน', 'drone.takeOff();\n'],
  ['ความสูง', 'drone.setHeight(100);\n'],
  ['รอ', 'drone.wait(1000);\n'],
  ['ลงจอด', 'drone.autoLand();\n'],
  ['เซอร์โว', 'drone.servoRelease(PORT3, 1520);\n'],
  ['LED', 'drone.ledColor(PORT5, 0, 255, 0);\n'],
  ['ผูก KEY', 'drone.onKey1(myMission);\n'],
] as const;
/** Past this many blocks a full redraw stalls the page for seconds, so it waits for a click. */
const LIVE_REDRAW_LIMIT = 600;
/** The browser re-layers every SVG block on each frame, even off screen, which made
 * typing beside a very large workspace lag. Hide the stacks outside the view. */
function hideOffscreenStacks(w: B.WorkspaceSvg, total: number) {
  if (w.isDragging()) return;
  const view = w.getMetricsManager().getViewMetrics(true);
  for (const block of w.getTopBlocks(false)) {
    const box = block.getBoundingRectangle();
    const near =
      total <= LIVE_REDRAW_LIMIT ||
      (box.bottom >= view.top - view.height / 2 &&
        box.top <= view.top + view.height * 1.5);
    block.getSvgRoot().style.display = near ? '' : 'none';
  }
}
export function CppBlockWorkspace({
  source,
  onChange,
  onSelect,
  selectedOffset,
  filename = 'Main.ino',
  language = 'th',
  onLanguageChange,
}: {
  source: string;
  onChange: (value: string) => void;
  onSelect: (start: number, end: number) => void;
  selectedOffset?: number;
  filename?: string;
  language?: 'th' | 'en';
  onLanguageChange?: (language: 'th' | 'en') => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const workspace = useRef<B.WorkspaceSvg | null>(null);
  const api = useRef<typeof B | null>(null);
  const tree = useRef<SourceTree | null>(null);
  const worker = useRef<Worker | null>(null);
  const revision = useRef(0);
  const loading = useRef(false);
  const last = useRef('');
  const sourceRef = useRef(source);
  sourceRef.current = source;
  const callbacks = useRef({ onChange, onSelect });
  callbacks.current = { onChange, onSelect };
  const editingSource = useRef('');
  const renderIds = useRef(new Map<string, string>());
  const blockEdited = useRef(false);
  const redrawRequested = useRef(false);
  const [stale, setStale] = useState(false);
  const [status, setStatus] = useState('กำลังอ่านโครงสร้าง C++…');
  const [editing, setEditing] = useState<SourceBlock | null>(null);
  const [draft, setDraft] = useState('');
  const [colorEdit, setColorEdit] = useState<SourceBlock | null>(null);
  const [color, setColor] = useState('#00ff00');
  useEffect(() => {
    tree.current = null;
    renderIds.current.clear();
    last.current = '';
    blockEdited.current = false;
    setStale(false);
    setEditing(null);
    setColorEdit(null);
    let active = true;
    let observer: ResizeObserver | undefined;
    void import('blockly')
      .then((Blockly) => {
        if (!active || !host.current) return;
        api.current = Blockly;
        if (!Blockly.Blocks['cpp_source'])
          Blockly.Blocks['cpp_source'] = {
            init() {
              this.appendDummyInput().appendField(
                new Blockly.FieldLabelSerializable('C++'),
                'LABEL',
              );
              this.setPreviousStatement(true);
              this.setNextStatement(true);
              this.setColour(215);
              this.setTooltip('คลิกเพื่อดูโค้ด · เมนูคลิกขวาเพื่อแก้ C++');
            },
          };
        for (let i = 0; i < snippets.length; i++) {
          const type = `cpp_new_${language}_${i}`;
          if (!Blockly.Blocks[type])
            Blockly.Blocks[type] = {
              init() {
                this.appendDummyInput().appendField(
                  language === 'en'
                    ? [
                        'Function',
                        'Variable',
                        'if / else',
                        'for',
                        'while',
                        'Take off',
                        'Height',
                        'Wait',
                        'Land',
                        'Servo',
                        'LED',
                        'Bind KEY',
                      ][i]
                    : snippets[i][0],
                );
                this.setPreviousStatement(true);
                this.setNextStatement(true);
                this.setColour(i > 4 ? 215 : 285);
                this.data = snippets[i][1];
              },
            };
        }
        const w = (workspace.current = Blockly.inject(host.current, {
          media: '/blockly/',
          renderer: 'zelos',
          toolbox: {
            kind: 'flyoutToolbox',
            contents: snippets.map((_s, i) => ({
              kind: 'block',
              type: `cpp_new_${language}_${i}`,
            })),
          },
          move: { scrollbars: true, drag: true, wheel: true },
          zoom: { controls: true, wheel: true, startScale: 0.9 },
          trashcan: true,
          sounds: false,
          grid: { spacing: 24, length: 2, colour: '#64748b', snap: true },
        }));
        const parseWorker = (worker.current = new Worker(
          new URL('./cpp-tree.worker.ts', import.meta.url),
          { type: 'module' },
        ));
        parseWorker.onmessage = (event: MessageEvent<SourceTree>) => {
          const next = event.data;
          if (!active || next.revision !== revision.current) return;
          if (workspace.current?.isDragging()) {
            setTimeout(() => parseWorker.postMessage({ source: sourceRef.current, revision: ++revision.current }), 220);
            return;
          }
          if (next.error) {
            setStatus(next.error);
            return;
          }
          if (!next.blocks) return;
          const mappedSource =
            next.blocks.map(printSourceBlock).join('') + next.tail;
          if (mappedSource !== sourceRef.current) return;
          const previousTree = tree.current;
          const openColor = (b: B.BlockSvg) => {
            if (sourceRef.current !== last.current) return;
            const node =
              tree.current &&
              flattenBlocks(tree.current.blocks).find((n) => n.id === b.data);
            if (!node) return;
            const command = ledColorCommand(
              sourceRef.current.slice(node.codeStart, node.end),
            );
            if (!command) return;
            editingSource.current = sourceRef.current;
            setColor(command.hex);
            setColorEdit(node);
          };
          const bind = (b: B.BlockSvg, segment: SourceBlock) => {
            b.data = segment.id;
            renderIds.current.set(segment.id, b.id);
            if (b.getFieldValue('LABEL') !== segment.label)
              b.setFieldValue(segment.label, 'LABEL');
            b.setTooltip(segment.text);
            const command = ledColorCommand(
              sourceRef.current.slice(segment.codeStart, segment.end),
            );
            if (command) {
              const svg =
                'data:image/svg+xml,' +
                encodeURIComponent(
                  `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="28"><rect x="1" y="1" width="30" height="26" rx="5" fill="${command.hex}" stroke="white"/></svg>`,
                );
              const field = b.getField('COLOR') as B.FieldImage | null;
              if (field) field.setValue(svg);
              else
                b.appendDummyInput('COLOR').appendField(
                  new Blockly.FieldImage(
                    svg,
                    32,
                    28,
                    language === 'en' ? 'Choose LED color' : 'เลือกสี LED',
                    () => openColor(b),
                  ),
                  'COLOR',
                );
            } else if (b.getInput('COLOR')) b.removeInput('COLOR');

            b.customContextMenu = (menu) =>
              menu.push({
                text: 'แก้ไข C++ ของบล็อกนี้',
                enabled: true,
                callback: () => {
                  // Offsets belong to the text the blocks were drawn from.
                  if (sourceRef.current !== last.current) {
                    setStatus('โค้ดเปลี่ยนแล้ว · กดอัปเดตบล็อกก่อนแก้');
                    return;
                  }
                  editingSource.current = sourceRef.current;
                  setEditing(segment);
                  setDraft(sourceRef.current.slice(segment.start, segment.end));
                },
              });
          };
          const shape = (blocks: SourceBlock[]): unknown =>
            blocks.map((b) => [
              b.kind,
              b.slots.length ? b.id : '',
              b.slots.map(shape),
            ]);
          if (
            !blockEdited.current &&
            previousTree &&
            JSON.stringify(shape(previousTree.blocks)) ===
              JSON.stringify(shape(next.blocks))
          ) {
            const old = flattenBlocks(previousTree.blocks);
            const nodes = flattenBlocks(next.blocks);
            const objects = old.map((node) =>
              w.getBlockById(renderIds.current.get(node.id) ?? node.id),
            );
            if (objects.every(Boolean)) {
              loading.current = true;
              Blockly.Events.disable();
              try {
                renderIds.current.clear();
                nodes.forEach((node, i) => bind(objects[i]!, node));
                tree.current = next;
                last.current = sourceRef.current;
                setStale(false);
                setStatus(
                  `${nodes.filter((b) => b.kind !== 'trivia').length} บล็อก · ตรงกับ ${filename}`,
                );
              } finally {
                Blockly.Events.enable();
                loading.current = false;
              }
              return;
            }
          }
          if (
            previousTree &&
            !blockEdited.current &&
            !redrawRequested.current &&
            flattenBlocks(next.blocks).length > LIVE_REDRAW_LIMIT
          ) {
            setStale(true);
            setStatus('ไฟล์ใหญ่ · โครงสร้างโค้ดเปลี่ยน กด “อัปเดตบล็อก” เมื่อพิมพ์เสร็จ');
            return;
          }
          redrawRequested.current = false;
          setStale(false);
          blockEdited.current = false;
          tree.current = next;
          setStatus(
            `${flattenBlocks(next.blocks).filter((b) => b.kind !== 'trivia').length} บล็อก · ตรงกับ ${filename}`,
          );
          loading.current = true;
          const positions = new Map(
            w
              .getTopBlocks(false)
              .map((b) => [b.data ?? b.id, b.getRelativeToSurfaceXY()]),
          );
          Blockly.Events.disable();
          try {
            w.clear();
            renderIds.current.clear();
            const make = (segment: SourceBlock): B.BlockSvg => {
              const b = w.newBlock('cpp_source', segment.id);
              b.data = segment.id;
              b.setFieldValue(segment.label, 'LABEL');
              for (let i = 0; i < segment.slots.length; i++)
                b.appendStatementInput(`BODY${i}`).appendField(
                  i === 0 ? '{' : 'else {',
                );
              if (segment.kind === 'function_definition') b.setColour(190);
              else if (
                segment.kind === 'if_statement' ||
                segment.kind.includes('for') ||
                segment.kind === 'while_statement'
              )
                b.setColour(285);
              else if (segment.kind === 'trivia') b.setColour(90);
              bind(b, segment);
              b.initSvg();
              for (let i = 0; i < segment.slots.length; i++) {
                let previous: B.BlockSvg | undefined;
                for (const child of segment.slots[i]) {
                  const block = make(child);
                  if (previous)
                    previous.nextConnection?.connect(block.previousConnection!);
                  else
                    b.getInput(`BODY${i}`)?.connection?.connect(
                      block.previousConnection!,
                    );
                  previous = block;
                }
              }
              b.render();
              return b;
            };
            let y = 24;
            for (const segment of next.blocks) {
              const b = make(segment);
              const old = positions.get(segment.id);
              b.moveBy(old?.x ?? 24, old?.y ?? y);
              y += b.getHeightWidth().height + 24;
            }
          } finally {
            Blockly.Events.enable();
            loading.current = false;
            last.current = sourceRef.current;
          }
          hideOffscreenStacks(w, w.getAllBlocks(false).length);
        };
        parseWorker.postMessage({
          source: sourceRef.current,
          revision: ++revision.current,
        });
        w.addChangeListener((event) => {
          if (event.type === Blockly.Events.VIEWPORT_CHANGE)
            hideOffscreenStacks(w, w.getAllBlocks(false).length);
          if (loading.current || !tree.current) return;
          if (event.type === Blockly.Events.SELECTED) {
            if (sourceRef.current !== last.current) return;
            const id = (event as B.Events.Selected).newElementId;
            const segment = flattenBlocks(tree.current.blocks).find(
              (b) => b.id === (id ? w.getBlockById(id)?.data : undefined),
            );
            if (segment)
              callbacks.current.onSelect(segment.codeStart, segment.end);
            return;
          }
          // A drag first disconnects the block. Rewriting the source then would rebuild
          // the workspace under the pointer, so wait for the event sent after the drop.
          if (w.isDragging()) return;
          if (
            event.isUiEvent ||
            !(
              [
                Blockly.Events.BLOCK_MOVE,
                Blockly.Events.BLOCK_DELETE,
              ] as string[]
            ).includes(event.type)
          )
            return;
          // Reordering within the same mapped revision is an explicit edit; never regenerate stale source.
          if (sourceRef.current !== last.current) return;
          const nodes = new Map(
            flattenBlocks(tree.current.blocks).map((b) => [b.id, b]),
          );
          const visited = new Set<string>();
          const chain = (first: B.Block | null): string => {
            let text = '';
            let current = first;
            while (current) {
              if (visited.has(current.id)) throw new Error('โครงสร้างบล็อกวนซ้ำ');
              visited.add(current.id);
              const node = nodes.get(current.data ?? current.id);
              if (node)
                text += node.pieces.reduce(
                  (s, p, i) =>
                    s +
                    p +
                    (node.slots[i]
                      ? chain(current!.getInputTargetBlock(`BODY${i}`)).replace(
                          /\s*$/,
                          // keep the closing brace where it was after a reorder
                          /\s*$/.exec(node.slots[i].map(printSourceBlock).join(''))![0],
                        )
                      : ''),
                  '',
                );
              else if (current.type.startsWith('cpp_new_'))
                text += current.data ?? '';
              current = current.getNextBlock();
            }
            return text;
          };
          const roots = w.getTopBlocks(true);
          const next = roots.map(chain).join('') + tree.current.tail;
          blockEdited.current = true;
          callbacks.current.onChange(next);
        });
        observer = new ResizeObserver(() => Blockly.svgResize(w));
        observer.observe(host.current);
      })
      .catch((error) => setStatus(String(error)));
    return () => {
      active = false;
      observer?.disconnect();
      worker.current?.terminate();
      workspace.current?.dispose();
      workspace.current = null;
    };
  }, [filename, language]);
  useEffect(() => {
    if (source === last.current) return;
    const large =
      !!tree.current &&
      flattenBlocks(tree.current.blocks).length > LIVE_REDRAW_LIMIT;
    const timer = setTimeout(
      () =>
        worker.current?.postMessage({ source, revision: ++revision.current }),
      large ? 1500 : 220,
    );
    return () => clearTimeout(timer);
  }, [source]);
  useEffect(() => {
    if (selectedOffset === undefined || !tree.current) return;
    const match = flattenBlocks(tree.current.blocks)
      .filter((b) => b.codeStart <= selectedOffset && b.end >= selectedOffset)
      .sort((a, b) => a.end - a.start - (b.end - b.start))[0];
    if (match) {
      workspace.current
        ?.getBlockById(renderIds.current.get(match.id) ?? match.id)
        ?.select();
    }
  }, [selectedOffset]);
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-surface-2 px-3 py-2">
        <span role="status" className="min-w-0 flex-1 text-xs">
          {status}
        </span>
        {onLanguageChange && (
          <select
            aria-label="ภาษาคำสั่งบล็อก"
            className="min-h-8 squircle-xl border border-line bg-canvas px-2 text-xs"
            value={language}
            onChange={(e) => onLanguageChange(e.target.value as 'th' | 'en')}
          >
            <option value="th">ไทย</option>
            <option value="en">English</option>
          </select>
        )}
        {stale && (
          <Button
            size="sm"
            onClick={() => {
              redrawRequested.current = true;
              setStatus('กำลังสร้างบล็อกใหม่…');
              worker.current?.postMessage({ source: sourceRef.current, revision: ++revision.current });
            }}
          >
            อัปเดตบล็อก
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={() => workspace.current?.zoomToFit()}
        >
          ดูทั้งหมด
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            onChange(source + '\nvoid myMission() {\n  drone.wait(1000);\n}\n')
          }
        >
          + ฟังก์ชัน
        </Button>
      </div>
      <div ref={host} className="relative min-h-0 flex-1" />
      <Dialog
        open={!!colorEdit}
        onOpenChange={(open) => {
          if (!open) setColorEdit(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {language === 'en' ? 'LED color' : 'เลือกสี LED'}
            </DialogTitle>
            <DialogDescription>
              เปลี่ยน RGB ในคำสั่งนี้และเก็บ PORT กับโค้ดส่วนอื่นไว้ตามเดิม
            </DialogDescription>
          </DialogHeader>
          <input
            aria-label="สี LED"
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="h-40 w-full cursor-pointer squircle-2xl border border-line bg-canvas p-2"
          />
          <code>{color}</code>
          <Button
            onClick={() => {
              if (!colorEdit) return;
              if (editingSource.current !== sourceRef.current) {
                setStatus('โค้ดเปลี่ยนแล้ว · เลือกบล็อกใหม่ก่อนแก้สี');
                setColorEdit(null);
                return;
              }
              const command = ledColorCommand(
                sourceRef.current.slice(colorEdit.codeStart, colorEdit.end),
              );
              if (command)
                onChange(
                  sourceRef.current.slice(0, colorEdit.codeStart) +
                    command.apply(color) +
                    sourceRef.current.slice(colorEdit.end),
                );
              setColorEdit(null);
            }}
          >
            ใช้สีนี้
          </Button>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!editing}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        <DialogContent className="flex h-[min(80dvh,40rem)] flex-col sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>แก้ C++ ของบล็อก</DialogTitle>
            <DialogDescription>เก็บข้อความส่วนอื่นในไฟล์ไว้เหมือนเดิม</DialogDescription>
          </DialogHeader>
          <textarea
            className="min-h-0 flex-1 resize-none squircle-xl border border-line bg-canvas p-3 font-mono text-sm"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <Button
            onClick={() => {
              if (!editing) return;
              if (sourceRef.current !== editingSource.current) {
                setStatus('โค้ดเปลี่ยนแล้ว · เลือกบล็อกใหม่ก่อนแก้');
                setEditing(null);
                return;
              }
              onChange(
                source.slice(0, editing.start) +
                  draft +
                  source.slice(editing.end),
              );
              setEditing(null);
            }}
          >
            ใช้โค้ดนี้
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
