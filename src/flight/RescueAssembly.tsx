'use client';
import { useMemo, useRef, useState, type PointerEvent } from 'react';
import { Info, Wrench } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { fittedModules } from '@/rescue/airframe';
import {
  benchParts,
  equipment,
  handed,
  matchesSocket,
  partFamily,
  partName,
  requiredPart,
  rotationMark,
  screwPoints,
  station,
} from '@/rescue/bench';
import { benchViewportClass, RescueBenchLayout } from './RescueBenchLayout';
import { RescueBenchView, type BenchPointer, type Joint } from './RescueBenchView';

function ScrewDriver({ turn, onTurn }: { turn: number; onTurn: (v: number) => void }) {
  const last = useRef<number | null>(null);
  const value = useRef(turn);
  value.current = turn;
  function angle(e: PointerEvent<HTMLButtonElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left - r.width / 2,
      y = e.clientY - r.top - r.height / 2;
    return Math.hypot(x, y) > 10 ? Math.atan2(y, x) : null;
  }
  function rotate(delta: number) {
    const next = value.current + delta;
    const updated = next >= 1 - 1e-8 ? 1 : Math.max(0, next);
    value.current = updated;
    onTurn(updated);
  }
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        aria-label="หมุนไขควงตามเข็ม"
        className="relative grid size-20 shrink-0 touch-none select-none place-items-center rounded-full border-2 border-line bg-surface-2 text-brand-blue"
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          last.current = angle(e);
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const a = angle(e);
          if (a === null) return;
          if (last.current !== null) {
            const d = a - last.current;
            rotate(Math.atan2(Math.sin(d), Math.cos(d)) / (2 * Math.PI));
          }
          last.current = a;
        }}
        onPointerUp={() => {
          last.current = null;
        }}
        onPointerCancel={() => {
          last.current = null;
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault();
            rotate(e.key === 'ArrowRight' ? 1 / 12 : -1 / 12);
          }
        }}
      >
        <span aria-hidden className="absolute inset-1" style={{ transform: `rotate(${turn * 360}deg)` }}>
          <span className="mx-auto block h-4 w-2 squircle-xl bg-brand-blue" />
        </span>
        <Wrench size={20} />
      </button>
      <div>
        <p className="font-semibold">ขันสกรู · {Math.round(turn * 100)}%</p>
        <p className="text-sm text-muted-foreground">
          ลากขอบด้ามเป็นวงตามเข็ม จับใหม่ได้จนหัวสกรูแนบฐาน หรือใช้ปุ่มลูกศรซ้ายและขวา
        </p>
      </div>
    </div>
  );
}
const screwInfo = {
  name: 'สกรูยึด',
  purpose: 'ยึดชิ้นส่วนไว้กับฐาน',
  operation: 'วางสกรูในรูแล้วหมุนด้ามตามเข็ม หรือวางรูอื่นให้ครบก่อนกลับมาขัน',
};
function itemName(id: string) {
  return id === 'SCREW' ? screwInfo.name : partName(id);
}

export function Assembly({ mounted, onFit }: { mounted: string[]; onFit: (id: string) => boolean }) {
  const fitted = useMemo(() => {
    const ids = fittedModules(mounted).map((p) => p.id);
    return mounted.length ? ['FRAME', ...ids] : ids;
  }, [mounted]);
  const [piece, setPiece] = useState<string>();
  const [detail, setDetail] = useState<string>();
  const [overview, setOverview] = useState(false);
  const [joint, setJoint] = useState<Joint>();
  const [lock, setLock] = useState(0);
  const [hint, setHint] = useState(
    'เลือกโครงลำกลางแล้วแตะ + บนแท่น หรือลากไปวาง กด ⓘ เพื่อดูหน้าที่ของชิ้นส่วน',
  );
  const [dragging, setDragging] = useState(false);
  const [tool, setTool] = useState<string>();
  const pointer = useRef<BenchPointer | null>(null);
  const press = useRef<{ id: string; x: number; y: number } | null>(null);
  const badge = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const holes = joint ? screwPoints(joint.id) : [];
  function inspect(id: string) {
    setDetail(id);
    setOverview(false);
    setPiece(undefined);
    setTool(undefined);
  }
  function finish(id: string) {
    if (!onFit(id)) {
      setHint('บันทึกชิ้นส่วนไม่ได้ ลองตรวจจุดยึดแล้ววางใหม่');
      setJoint(undefined);
      return;
    }
    setJoint(undefined);
    setPiece(undefined);
    setTool(undefined);
    setLock(0);
    setHint('ยึด' + partName(id) + 'แล้ว เลือกชิ้นต่อไปบนโต๊ะ');
  }
  function drop(id: string, target: string | null) {
    if (!target) {
      setHint('ปล่อยชิ้นส่วนบนเครื่องหมายจุดติดตั้งในภาพ');
      return;
    }
    if (id === 'SCREW') {
      if (!joint || !/^hole-\d+$/.test(target)) return;
      const index = Number(target.slice(5));
      if (index >= holes.length || joint.turns[index] !== undefined) return;
      setJoint({ ...joint, screw: index, turns: { ...joint.turns, [index]: 0 } });
      setTool(undefined);
      setHint('วางสกรูแล้ว หมุนด้ามตามเข็ม หรือเลือกสกรูไปวางรูอื่นต่อ');
      return;
    }
    if (joint || fitted.includes(target)) return;
    if (!matchesSocket(id, target)) {
      setHint(
        handed(id)
          ? `M${station(target) + 1} ใช้ ${rotationMark(target)} แต่ชิ้นที่ถือเป็น ${rotationMark(id)}`
          : 'ชิ้นนี้อยู่คนละด้านกับฐานที่เลือก ลองดูรูปทรงและตำแหน่งอีกครั้ง',
      );
      return;
    }
    const required = requiredPart(target);
    if (required && !fitted.includes(required)) {
      setHint('ต้องติดตั้ง' + partName(required) + 'ก่อน');
      return;
    }
    setPiece(undefined);
    setDetail(undefined);
    if (target === 'FRAME') {
      finish(target);
      return;
    }
    setJoint({ id: target, screw: null, turns: {} });
    setLock(0);
    setHint(
      screwPoints(target).length
        ? 'วางเข้าฐานแล้ว ลากสกรูบนโต๊ะไปวางที่รูยึดทีละตัว'
        : 'วางเข้ารางแล้ว เลื่อนสลักจนสุดเพื่อยึดชิ้นส่วน',
    );
  }
  function select(id: string) {
    setDetail(undefined);
    setOverview(false);
    setPiece(undefined);
    setTool(undefined);
    if (id === 'SCREW') {
      if (!joint || holes.every((_, i) => joint.turns[i] !== undefined)) {
        setHint(
          joint && holes.length ? 'วางสกรูครบแล้ว ขันหัวสกรูที่เหลือ' : 'วางชิ้นส่วนบนฐานก่อนหยิบสกรู',
        );
        return false;
      }
      setTool(id);
      setHint('แตะหมายเลขรูยึด หรือลากสกรูไปที่รู');
    } else {
      setPiece(id);
      if (fitted.includes(id)) {
        setHint('เลือก' + partName(id) + ' · ติดตั้งแล้ว');
        return false;
      }
      if (joint) {
        setHint('ยึด' + partName(joint.id) + 'ให้เสร็จก่อนหยิบชิ้นต่อไป');
        return false;
      }
      const prerequisite = requiredPart(id);
      if (!handed(id) && prerequisite && !fitted.includes(prerequisite)) {
        setHint('เลือก' + partName(id) + ' · ต้องติดตั้ง' + partName(prerequisite) + 'ก่อน');
        return false;
      }

      setHint(
        handed(id)
          ? `เลือก${partName(id)} ${rotationMark(id)} · วางที่จุดสีฟ้าที่มีทิศหมุนตรงกัน จุดสีเทากดดูเหตุผลได้`
          : 'เลือก' + partName(id) + 'แล้ว แตะ + ที่ฐาน หรือลากชิ้นส่วนไปวาง',
      );
    }
    return true;
  }
  function handleDown(e: PointerEvent<HTMLButtonElement>, id: string) {
    if (!e.isPrimary || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    press.current = { id, x: e.clientX, y: e.clientY };
  }
  function handleMove(e: PointerEvent<HTMLButtonElement>) {
    const start = press.current;
    if (!start || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    if (!pointer.current) {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5) return;
      if (!select(start.id)) {
        press.current = null;
        return;
      }
      setDragging(true);
    }
    pointer.current = { x: e.clientX, y: e.clientY, piece: start.id };
    if (badge.current) {
      const rect = view.current?.getBoundingClientRect();
      const inScene =
        rect &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom &&
        e.clientX >= rect.left &&
        e.clientX <= rect.right;
      badge.current.style.visibility = inScene && start.id !== 'SCREW' ? 'hidden' : 'visible';
      badge.current.style.transform = `translate(${e.clientX + 10}px,${e.clientY + 8}px)`;
    }
  }
  function cancel() {
    press.current = null;
    pointer.current = null;
    setDragging(false);
    if (badge.current) badge.current.style.visibility = 'hidden';
  }
  function handleUp(e: PointerEvent<HTMLButtonElement>) {
    const start = press.current;
    if (!start) return;
    if (pointer.current) {
      // Limit hits to this bench. Pointer capture keeps the source receiving touch events.
      const hit = document
        .elementsFromPoint(e.clientX, e.clientY)
        .map((el) => el.closest<HTMLElement>('[data-socket],[data-physical-socket]'))
        .find((el) => el && view.current?.contains(el));
      drop(start.id, hit?.dataset.socket ?? hit?.dataset.physicalSocket ?? null);
    } else select(start.id);
    cancel();
  }
  function dragProps(id: string) {
    return {
      onPointerDown: (e: PointerEvent<HTMLButtonElement>) => handleDown(e, id),
      onPointerMove: handleMove,
      onPointerUp: handleUp,
      onPointerCancel: cancel,
      onLostPointerCapture: cancel,
      onClick: (e: React.MouseEvent) => {
        if (e.detail === 0) select(id);
      },
    };
  }
  function turnScrew(turn: number) {
    if (!joint || joint.screw === null) return;
    const turns = { ...joint.turns, [joint.screw]: turn };
    if (holes.every((_, i) => turns[i] === 1)) {
      finish(joint.id);
      return;
    }
    const next = Object.keys(turns)
      .map(Number)
      .find((i) => turns[i] < 1);
    setJoint({ ...joint, turns, screw: turn === 1 ? (next ?? null) : joint.screw });
    if (turn === 1)
      setHint(
        next === undefined ? 'ขันแนบฐานแล้ว วางสกรูตัวถัดไป' : 'ขันแนบฐานแล้ว ขันหัวสกรูที่เลือกต่อ',
      );
  }
  const shown = detail === 'SCREW' ? screwInfo : detail ? equipment[partFamily(detail)] : undefined;
  const screwCount =
    benchParts.reduce((n, p) => n + (fitted.includes(p.id) ? 0 : screwPoints(p.id).length), 0) -
    Object.keys(joint?.turns ?? {}).length;

  function looseItem(id: string) {
    const label = itemName(id),
      installed = fitted.includes(id);
    return (
      <div key={id} className="relative min-w-0">
        <button
          aria-label={
            installed ? 'เลือก' + label : id === 'SCREW' ? 'ลากสกรูไปที่รูยึด' : 'หยิบ' + label
          }
          aria-pressed={piece === id || tool === id}
          className={
            'group grid w-full touch-none select-none justify-items-center gap-0.5 squircle-xl p-1 text-center text-xs hover:bg-surface/70 aria-pressed:bg-surface aria-pressed:ring-2 aria-pressed:ring-brand-blue focus-visible:outline-brand-blue ' +
            (installed ? 'opacity-45' : '')
          }
          {...(installed ? { onClick: () => select(id) } : dragProps(id))}
        >
          <img
            alt=""
            draggable={false}
            src={'/rescue/parts/' + id + '.webp'}
            className="pointer-events-none h-11 w-full object-contain sm:h-14"
          />
          <span>
            {label} {installed ? '✓' : ''}
          </span>
          {handed(id) && (
            <small className="font-mono">
              M{station(id) + 1} · {rotationMark(id)}
            </small>
          )}
          {id === 'SCREW' && <small className="tabular-nums">{screwCount} ตัว</small>}
        </button>
        <button
          aria-label={'รายละเอียด' + label}
          onClick={() => inspect(id)}
          className="absolute right-0 top-0 grid size-6 place-items-center text-muted-foreground"
        >
          <Info size={13} />
        </button>
      </div>
    );
  }
  return (
    <>
      <RescueBenchLayout
        item={looseItem}
        header={
          <>
            <strong>โต๊ะประกอบ SAR 15</strong>
            <span className="text-sm tabular-nums">
              {fitted.length} / {benchParts.length} ชุด
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={dragging}
              onClick={() => {
                setDetail(undefined);
                setOverview(!overview);
                setPiece(undefined);
                setTool(undefined);
              }}
            >
              {overview ? 'กลับโต๊ะประกอบ' : 'ดูโดรนทั้งลำ'}
            </Button>
          </>
        }
        viewport={
          <div ref={view} className={benchViewportClass}>
            <RescueBenchView
              fitted={fitted}
              piece={overview || detail ? undefined : piece}
              tool={tool}
              joint={overview || detail ? undefined : joint}
              pointer={pointer}
              dragging={dragging}
              detail={detail}
              overview={overview}
              onSelect={select}
              onTarget={(target) => {
                if (joint && target.startsWith('tighten-')) {
                  setJoint({ ...joint, screw: Number(target.slice(8)) });
                  setTool(undefined);
                } else if (piece || tool) drop(tool ?? piece!, target);
              }}
            />
          </div>
        }
        instructions={
          <>
            {detail && shown ? (
              <aside className="grid gap-1">
                <h3 className="font-bold">
                  {itemName(detail)} {handed(detail) && rotationMark(detail)}
                </h3>
                <p className="text-sm">
                  {shown.purpose} {shown.operation}
                </p>
                <Button
                  className="w-fit"
                  variant="outline"
                  size="sm"
                  onClick={() => setDetail(undefined)}
                >
                  กลับโต๊ะประกอบ
                </Button>
              </aside>
            ) : (
              !overview && (
                <>
                  <p role="status" className="text-sm">
                    {hint}
                  </p>
                  {joint && (
                    <div className="grid gap-2">
                      <h3 className="font-semibold">
                        {partName(joint.id)} ·{' '}
                        {holes.length
                          ? `สกรูที่ยึดแล้ว ${Object.values(joint.turns).filter((turn) => turn === 1).length}/${holes.length}`
                          : 'สลักล็อก'}
                      </h3>
                      {holes.length ? (
                        joint.screw !== null && (
                          <ScrewDriver
                            key={joint.screw}
                            turn={joint.turns[joint.screw]}
                            onTurn={turnScrew}
                          />
                        )
                      ) : (
                        <label className="grid gap-1 text-sm">
                          เลื่อนสลักจากเปิดไปล็อก
                          <input
                            type="range"
                            aria-label="สลักล็อก"
                            min={0}
                            max={100}
                            value={lock}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              setLock(v);
                              if (v === 100) finish(joint.id);
                            }}
                          />
                        </label>
                      )}
                      {joint.screw === null && !Object.keys(joint.turns).length && (
                        <button
                          className="w-fit text-xs text-muted-foreground underline"
                          onClick={() => {
                            setJoint(undefined);
                            setLock(0);
                            setTool(undefined);
                            setHint('วางชิ้นส่วนกลับบนโต๊ะแล้ว');
                          }}
                        >
                          ยกชิ้นส่วนกลับโต๊ะ
                        </button>
                      )}
                    </div>
                  )}
                </>
              )
            )}
          </>
        }
      />
      <div
        aria-hidden
        ref={badge}
        className="pointer-events-none invisible fixed left-0 top-0 z-50 squircle-xl border border-line bg-surface px-3 py-2 text-xs"
      >
        {itemName(tool ?? piece ?? '')}
      </div>
    </>
  );
}
