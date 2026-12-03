import { useMemo, useState } from 'react';
import type { LedCue } from './led';
import { ledOff, sampleColor, type ShowProject } from './project';
import { control } from './Timeline';

export function LedPreviewTable({ result, selected, cues, chase, frame, onFrame }: {
  result: ShowProject;
  selected: ReadonlySet<string>;
  cues: LedCue[];
  chase: boolean;
  frame: number;
  onFrame: (frame: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const drones = useMemo(() => new Map(result.objects
    .filter(object => object.kind === 'drone' && selected.has(object.id))
    .map(object => [object.id, object])), [result, selected]);
  const ordered = cues.length > 0;
  const rows = ordered ? cues : [...drones.values()].map(({ id, name }) => ({ id, name, start: undefined, end: undefined }));
  const endLabel = chase ? 'จบช่วง' : 'ได้สีเต็ม';
  const first = cues[0];
  const last = cues.at(-1);

  return <>
    {first && last && !chase && <div className="flex flex-wrap gap-1.5" role="group" aria-label="จังหวะสำคัญของไฟ">
      <button data-coach="ledEarly" type="button" className={control} aria-current={frame === first.end ? 'time' : undefined} onClick={() => onFrame(first.end)}>
        ลำแรกสว่างเต็มที่ · เฟรม {first.end}
      </button>
      {last.end !== first.end && <button data-coach="ledLate" type="button" className={control} aria-current={frame === last.end ? 'time' : undefined} onClick={() => onFrame(last.end)}>
        ลำสุดท้ายสว่างเต็มที่ · เฟรม {last.end}
      </button>}
    </div>}
    <details className="text-xs" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer py-1 font-semibold">{ordered ? 'ดูเฟรมเปิดไฟรายลำ' : 'ดูสีไฟรายลำ'}</summary>
      {open && <>
        <div className="max-h-44 overflow-auto overscroll-contain">
          <table className="w-full text-left tabular-nums">
            <caption className="sr-only">{ordered ? 'จังหวะไฟตามลำดับที่เลือก กดเลขเฟรมเพื่อดูในฉาก' : 'สีไฟของแต่ละลำในเฟรมตัวอย่าง'}</caption>
            <thead className="sticky top-0 bg-surface-2">
              <tr className="text-muted-foreground">
                <th scope="col">โดรน</th>
                <th scope="col">ไฟตอนนี้</th>
                {ordered && <><th scope="col">เริ่ม</th><th scope="col">{endLabel}</th></>}
              </tr>
            </thead>
            <tbody>{rows.map(({ id, name, start, end }) => {
              const drone = drones.get(id);
              if (!drone) return null;
              const color = sampleColor(drone, frame, result.start).toLowerCase();
              const label = color === ledOff ? 'ดับ' : !chase && start !== undefined && end !== undefined && frame >= start && frame < end ? 'กำลังไล่' : 'ติด';
              return <tr key={id} className="border-t border-line">
                <th scope="row" className="py-1 pr-1 text-left font-medium">
                  <span className="block max-w-24 truncate" title={name}>{name}</span>
                </th>
                <td className="py-1 pr-1">
                  <span className="inline-flex items-center gap-1 whitespace-nowrap" title={color === ledOff ? 'ไฟดับ' : color}>
                    <span className="size-2.5 shrink-0 rounded-full border border-line" style={{ backgroundColor: color }} aria-hidden="true" />
                    {label}{color !== ledOff && <span className="sr-only"> สี {color}</span>}
                  </span>
                </td>
                {start !== undefined && end !== undefined && [start, end].map((at, index) => (
                  <td key={index}>
                    <button type="button" className={control + ' my-0.5 min-h-7 px-1.5 aria-[current=time]:border-brand-blue aria-[current=time]:bg-brand-blue/10 aria-[current=time]:text-brand-blue'}
                      aria-label={(index === 0 ? 'เริ่ม' : endLabel) + ' ' + name + ' เฟรม ' + at}
                      aria-current={at === frame ? 'time' : undefined} onClick={() => onFrame(at)}>{at}</button>
                  </td>
                ))}
              </tr>;
            })}</tbody>
          </table>
        </div>
        {ordered && <p className="mt-1 text-muted-foreground">กดเลขเฟรมเพื่อดูสีไฟที่จังหวะนั้น</p>}
      </>}
    </details>
  </>;
}
