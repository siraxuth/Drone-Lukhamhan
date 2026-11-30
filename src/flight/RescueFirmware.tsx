'use client';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Progress } from '@/components/ui/progress';
import { Terminal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { flashSteps } from '@/rescue/career';
import type { ManualStick } from './environment';
import { NEUTRAL_STICK } from './radio-physics';
import { FirmwareFigure } from './FirmwareFigure';

const guidance = [
  [
    'บอร์ดควบคุมการบินรับคำสั่งจากรีโมตแล้วสั่งมอเตอร์ เราจะลงโปรแกรมให้บอร์ดนี้ก่อน',
    'กด “เสียบสาย USB-C ที่บอร์ดบิน” พอเห็นชื่อ SAR 15 ในกล่องด้านล่าง ให้กด “ไปเลือกไฟล์”',
  ],
  ['SAR 15 ใช้ไฟล์ของรุ่นนี้โดยเฉพาะ', 'กด “เลือกไฟล์ SAR 15” เพื่อใช้ไฟล์นั้นในขั้นถัดไป'],
  [
    'ช่องสีในรูปค่อย ๆ เพิ่มขึ้นตอนซิมคัดลอกโปรแกรมลงบอร์ด',
    'กด “เริ่มลงโปรแกรม” แล้วรอจนขึ้นว่าเขียนครบ จากนั้นกด “ไปเช็กไฟล์”',
  ],
  [
    'ขั้นนี้เช็กว่าไฟล์ที่ลงในบอร์ดตรงกับไฟล์ที่เลือกไว้',
    'กด “เช็กไฟล์ในบอร์ด” ซิมจะเทียบให้เอง ถ้าผ่าน ให้กด “ไปเปิดบอร์ดใหม่”',
  ],
  [
    'เปิดบอร์ดใหม่เพื่อให้เริ่มใช้โปรแกรมที่เพิ่งลง',
    'กด “เปิดบอร์ดใหม่” รอจนขึ้นว่าบอร์ดพร้อม แล้วกด “ไปเช็กรีโมต”',
  ],
  [
    'จุดสีฟ้าในรูปขยับตามก้านรีโมต ใช้ดูว่าบอร์ดรับคำสั่งได้ไหม',
    'เชื่อมรีโมตหรือมือถือด้านล่าง โยกก้านหนึ่งครั้งแล้วปล่อยกลับกลาง พอปุ่มกดได้ ให้กด “ยืนยันว่าก้านตอบสนอง”',
  ],
  [
    'ขั้นนี้ดูทิศจากลูกศรบนภาพในซิม ใบพัดที่ประกอบไว้ยังอยู่ครบ',
    'กด “ดูทิศ M1” แล้วเลือกตามลูกศรในภาพ วนให้ครบทั้งสี่มอเตอร์',
  ],
] as const;
const receipts = [
  'ต่อสายกับบอร์ด SAR 15 แล้ว',
  'เลือกไฟล์ SAR 15 แล้ว',
  'ลงโปรแกรมครบแล้ว',
  'เช็กแล้ว ไฟล์ตรงกัน',
  'บอร์ดเปิดใหม่แล้ว',
  'รีโมตส่งสัญญาณได้',
];
const blockSize = 4096;
const blockCount = 16;
const firmware = Uint8Array.from(
  { length: blockSize * blockCount },
  (_, i) => (i * 31 + (i >>> 8)) & 255,
);
function checksum(bytes: Uint8Array) {
  let value = 2166136261;
  for (const byte of bytes) value = Math.imul(value ^ byte, 16777619);
  return (value >>> 0).toString(16).padStart(8, '0').toUpperCase();
}
const expected = checksum(firmware);

export function RescueFirmware({
  step,
  advance,
  connected,
  axes,
}: {
  step: number;
  advance: () => void;
  connected: boolean;
  axes: RefObject<ManualStick>;
}) {
  const [rewrite, setRewrite] = useState(false);
  const current = rewrite ? 3 : step;
  const [lines, setLines] = useState<string[]>(() => [
    'บันทึกการตั้งค่า SAR 15',
    ...receipts.slice(0, step - 1),
  ]);
  const [blocks, setBlocks] = useState(step >= 4 ? blockCount : 0);
  const [writing, setWriting] = useState(false);
  const [cable, setCable] = useState(step >= 2);
  const [verified, setVerified] = useState(false);
  const [fault, setFault] = useState(false);
  const [boot, setBoot] = useState<'idle' | 'starting' | 'ready'>('idle');
  const [motor, setMotor] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [stick, setStick] = useState<ManualStick>(NEUTRAL_STICK);
  const [radio, setRadio] = useState<'waiting' | 'moved' | 'centered'>('waiting');
  const flash = useRef<Uint8Array | null>(null);
  if (!flash.current) flash.current = step >= 4 ? firmware.slice() : new Uint8Array(firmware.length);
  const output = useRef<HTMLPreElement>(null);
  function log(line: string) {
    setLines((previous) => [...previous.slice(-39), line]);
  }
  useEffect(() => {
    if (output.current) output.current.scrollTop = output.current.scrollHeight;
  }, [lines]);
  useEffect(() => {
    if (!writing) return;
    const timer = window.setTimeout(() => {
      const offset = blocks * blockSize;
      flash.current!.set(firmware.subarray(offset, offset + blockSize), offset);
      const n = blocks + 1;
      setBlocks(n);
      if (n % 4 === 0) log(`เขียนแล้ว ${n} จาก 16 ชุด`);
      if (n === blockCount) {
        setWriting(false);
        log('เขียนครบแล้ว กด “ไปเช็กไฟล์”');
      }
    }, 160);
    return () => window.clearTimeout(timer);
  }, [writing, blocks]);
  useEffect(() => {
    if (boot !== 'starting') return;
    const t = window.setTimeout(() => {
      setBoot('ready');
      log('บอร์ด SAR 15 พร้อมแล้ว กด “ไปเช็กรีโมต”');
    }, 800);
    return () => clearTimeout(t);
  }, [boot]);
  useEffect(() => {
    if (current !== 6 || !connected) {
      setRadio('waiting');
      setStick(NEUTRAL_STICK);
      return;
    }
    let moved = false;
    const timer = window.setInterval(() => {
      const sample = { ...axes.current };
      setStick(sample);
      const centered = Object.values(sample).every((v) => Math.abs(v) < 0.28);
      if (!centered) moved = true;
      setRadio(moved ? (centered ? 'centered' : 'moved') : 'waiting');
    }, 90);
    return () => clearInterval(timer);
  }, [current, connected, axes]);
  useEffect(() => {
    if (current === 6 && radio === 'centered') log('รับสัญญาณได้แล้ว ก้านกลับกลาง กดยืนยันได้เลย');
  }, [current, radio]);
  function startWrite() {
    flash.current!.fill(0);
    setFault(false);
    setVerified(false);
    setBlocks(0);
    setWriting(true);
    log('กำลังลงโปรแกรมในบอร์ด SAR 15');
  }
  function inspect() {
    const actual = checksum(flash.current!);
    log('รหัสไฟล์ที่เลือก ' + expected + ' · รหัสไฟล์ในบอร์ด ' + actual);
    if (actual === expected) {
      setVerified(true);
      log('ผ่าน ไฟล์ตรงกัน กด “ไปเปิดบอร์ดใหม่” ได้เลย');
    } else {
      setFault(true);
      log('ไฟล์ในบอร์ดต่างจากต้นฉบับ กด “ลงโปรแกรมใหม่”');
    }
  }
  const actions = (
    <>
      {current === 1 &&
        (cable ? (
          <Button onClick={advance}>ไปเลือกไฟล์</Button>
        ) : (
          <>
            <Button
              onClick={() => {
                setCable(true);
                log(receipts[0]);
              }}
            >
              เสียบสาย USB-C ที่บอร์ดบิน
            </Button>
            <Button
              variant="outline"
              onClick={() => log('สายอยู่ที่ช่องกล้อง ให้กด “เสียบสาย USB-C ที่บอร์ดบิน”')}
            >
              ลองช่องกล้อง
            </Button>
          </>
        ))}
      {current === 2 && (
        <>
          <Button
            onClick={() => {
              log(receipts[1]);
              advance();
            }}
          >
            เลือกไฟล์ SAR 15
          </Button>
          <Button
            variant="outline"
            onClick={() => log('ไฟล์นี้ใช้กับกล้อง ให้กด “เลือกไฟล์ SAR 15”')}
          >
            ลองไฟล์ของกล้อง
          </Button>
        </>
      )}
      {current === 3 &&
        (!cable ? (
          <Button
            onClick={() => {
              setCable(true);
              log('ต่อสายแล้ว กด “เริ่มลงโปรแกรม” อีกครั้ง');
            }}
          >
            เสียบสายใหม่
          </Button>
        ) : writing ? (
          <Button
            variant="outline"
            onClick={() => {
              setWriting(false);
              setCable(false);
              log('สายหลุด โปรแกรมลงไม่ครบ กด “เสียบสายใหม่”');
            }}
          >
            จำลองถอดสายระหว่างเขียน
          </Button>
        ) : blocks === blockCount ? (
          <Button
            onClick={() => {
              if (rewrite) setRewrite(false);
              else advance();
            }}
          >
            ไปเช็กไฟล์
          </Button>
        ) : (
          <Button onClick={startWrite}>เริ่มลงโปรแกรม</Button>
        ))}
      {current === 4 &&
        (fault ? (
          <Button
            onClick={() => {
              setRewrite(true);
              setBlocks(0);
              setFault(false);
              setVerified(false);
            }}
          >
            ลงโปรแกรมใหม่
          </Button>
        ) : verified ? (
          <Button onClick={advance}>ไปเปิดบอร์ดใหม่</Button>
        ) : (
          <>
            <Button onClick={inspect}>เช็กไฟล์ในบอร์ด</Button>
            <Button
              variant="outline"
              onClick={() => {
                flash.current![firmware.length - 1] = firmware[firmware.length - 1] ^ 1;
                log('ซิมเปลี่ยนข้อมูลในบอร์ดแล้ว กด “เช็กไฟล์ในบอร์ด” เพื่อดูผล');
              }}
            >
              ลองให้ไฟล์เสีย
            </Button>
          </>
        ))}
      {current === 5 &&
        (boot === 'ready' ? (
          <Button onClick={advance}>ไปเช็กรีโมต</Button>
        ) : (
          <Button
            disabled={boot === 'starting'}
            onClick={() => {
              setBoot('starting');
              log('กำลังเปิดบอร์ดใหม่');
            }}
          >
            {boot === 'starting' ? 'กำลังเปิดบอร์ด…' : 'เปิดบอร์ดใหม่'}
          </Button>
        ))}
      {current === 6 && (
        <>
          <Button disabled={!connected || radio !== 'centered'} onClick={advance}>
            ยืนยันว่าก้านตอบสนอง
          </Button>
          <a
            className="self-center text-sm font-semibold text-brand-blue underline"
            href="#rescue-radio"
          >
            ไปเชื่อมรีโมต
          </a>
        </>
      )}
      {current === 7 &&
        (!spinning ? (
          <Button
            onClick={() => {
              setSpinning(true);
              log(`ดูทิศของ M${motor + 1} จากลูกศรในภาพ`);
            }}
          >
            ดูทิศ M{motor + 1}
          </Button>
        ) : (
          ['ตามเข็ม', 'ทวนเข็ม'].map((label, i) => (
            <Button
              key={label}
              variant="outline"
              onClick={() => {
                if (i !== motor % 2) {
                  log('ดูทิศลูกศรบนรูปอีกครั้งแล้วตอบสำหรับ M' + (motor + 1));
                  return;
                }
                log('M' + (motor + 1) + ' ถูกแล้ว');
                setSpinning(false);
                if (motor === 3) advance();
                else setMotor(motor + 1);
              }}
            >
              {label}
            </Button>
          ))
        ))}
    </>
  );
  return (
    <section
      aria-label="โต๊ะฝึกเฟิร์มแวร์"
      className="grid min-w-0 gap-4 squircle-3xl border border-line bg-surface p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">โต๊ะฝึกเฟิร์มแวร์</h2>
        <span className="text-sm text-muted-foreground">
          SAR 15 · ขั้น {current} จาก {flashSteps.length}
        </span>
      </div>
      <Progress
        className="w-full"
        aria-label="ขั้นตอนที่ผ่านแล้ว"
        max={flashSteps.length}
        value={current - 1}
      />
      <div className="grid min-w-0 gap-5 md:grid-cols-2">
        <div className="grid min-w-0 content-start gap-3">
          <h3 className="text-2xl font-bold">{flashSteps[current - 1]}</h3>
          <p className="text-sm leading-relaxed">{guidance[current - 1][0]}</p>
          <figure className="squircle-2xl bg-surface-2 p-2">
            <FirmwareFigure
              step={current}
              cable={cable}
              blocks={blocks}
              motor={motor}
              spinning={spinning}
              stick={stick}
              connected={connected}
            />
          </figure>
        </div>
        <div className="grid min-w-0 content-start gap-3">
          <p className="text-sm leading-relaxed">{guidance[current - 1][1]}</p>
          <div className="flex flex-wrap gap-2">{actions}</div>
          {current === 4 && (verified || fault) && (
            <p role="status" className="text-sm font-semibold">
              {verified
                ? 'ผ่าน ไฟล์ในบอร์ดตรงกับไฟล์ที่เลือก'
                : 'ไฟล์ในบอร์ดต่างจากต้นฉบับ กด “ลงโปรแกรมใหม่” แล้วเช็กอีกครั้ง'}
            </p>
          )}
          {current === 3 && (
            <label className="grid gap-1 text-xs tabular-nums">
              เขียนแล้ว {blocks * 4} / 64 KiB
              <Progress
                aria-label="ข้อมูลที่เขียนแล้ว"
                className="w-full"
                value={blocks}
                max={blockCount}
              />
            </label>
          )}
          <div className="min-w-0 overflow-hidden squircle-xl border border-line bg-canvas">
            <div className="flex items-center gap-2 border-b border-line px-3 py-2 text-xs font-semibold">
              <Terminal aria-hidden className="size-4" /> ผลจากบอร์ดจำลอง
            </div>
            <pre
              ref={output}
              aria-label="บันทึกจากบอร์ด"
              tabIndex={0}
              className="h-40 overflow-auto whitespace-pre-wrap break-words bg-emphasis p-3 text-emphasis-foreground font-mono text-xs leading-relaxed"
            >
              {lines.join('\n')}
            </pre>
          </div>
          <p role="status" className="sr-only">
            {lines.at(-1)}
          </p>
        </div>
      </div>
    </section>
  );
}
