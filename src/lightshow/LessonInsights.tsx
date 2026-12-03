'use client';

import { useRef, useState, type ChangeEvent } from 'react';
import { download } from './files';
import { combineInsightReports, insightRows, readInsightReport, skipReasonLabels, skipReasons, type LessonInsights as Insights } from './lesson-insights';
import { control, field } from './Timeline';

export function LessonInsights({ data, onChange }: { data: Insights; onChange: (enabled: boolean) => void }) {
  const [imported, setImported] = useState<{ data: Insights; count: number } | null>(null);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [order, setOrder] = useState<'skip' | 'skipRate' | 'hint' | 'time'>('skip');
  const [reason, setReason] = useState<'' | typeof skipReasons[number]>('');
  const input = useRef<HTMLInputElement>(null);
  const rows = insightRows(imported?.data ?? data);
  const average = (row: typeof rows[number]) => row.time ? row.time.seconds / row.time.samples : -1;
  const skipRate = (row: typeof rows[number]) => row.skip / Math.max(1, row.skip + row.pass);
  const metric = (row: typeof rows[number]) => order === 'time' ? average(row) : order === 'skipRate' ? skipRate(row) : row[order];
  rows.sort((a, b) => metric(b) - metric(a) || b.skip - a.skip || b.hint - a.hint);
  const visibleRows = reason ? rows.filter(row => (row.skipReasons?.[reason] ?? 0) > 0) : rows;

  async function importReports(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.currentTarget.files ?? [])];
    event.currentTarget.value = '';
    if (!files.length) return;
    setLoading(true);
    try {
      const results = await Promise.allSettled(files.map(async file => readInsightReport(await file.text())));
      const reports = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
      if (reports.length) {
        setImported({ data: combineInsightReports(reports), count: reports.length });
        const rejected = files.length - reports.length;
        setNotice(rejected ? 'รวมได้ ' + reports.length + ' ไฟล์ · อ่านไม่ได้หรือขั้นไม่ตรง ' + rejected + ' ไฟล์' : '');
      } else setNotice('เปิดรายงานไม่ได้ ลองใช้ไฟล์สรุปที่ดาวน์โหลดจากบทฝึก');
    } catch {
      setNotice('รวมรายงานไม่ได้ เพราะจำนวนครั้งรวมสูงเกินไป');
    } finally {
      setLoading(false);
    }
  }

  return <details className="border-t border-line pt-2">
    <summary className="cursor-pointer text-xs font-semibold">ดูว่าผู้เรียนติดขั้นไหน</summary>
    <div className="mt-2 grid gap-2 text-xs leading-5">
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1 accent-brand-blue" checked={data.enabled} onChange={event => onChange(event.target.checked)} />
        นับการเปิดขั้น เปิดคำใบ้ ชี้เครื่องมือ ข้าม ผ่าน และเวลาที่ใช้ในเบราว์เซอร์นี้
      </label>
      <p className="text-muted-foreground">ตอนข้ามขั้น เลือกบอกเหตุผลได้ ข้อมูลเก็บในเครื่องเป็นจำนวนครั้ง ค่าอาจรวมการทำซ้ำ</p>
      <input ref={input} type="file" aria-label="ไฟล์สรุปบทฝึก" accept=".json,application/json" multiple hidden onChange={event => void importReports(event)} />
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={control} disabled={loading} onClick={() => input.current?.click()}>{loading ? 'กำลังอ่านไฟล์' : 'รวมไฟล์สรุป'}</button>
        {imported && <button type="button" className={control} disabled={loading} onClick={() => { setImported(null); setNotice(''); }}>กลับมาดูข้อมูลในเครื่อง</button>}
      </div>
      <p className="text-muted-foreground" role="status">
        {notice || (imported ? 'กำลังดูผลรวมจาก ' + imported.count + ' ไฟล์' : 'เลือกไฟล์สรุปจากผู้เรียนหลายเครื่องพร้อมกันได้')}
      </p>
      {rows.length ? <>
        <label className="grid gap-1 font-medium">เรียงผลบทฝึก
          <select className={field} value={order} onChange={event => setOrder(event.target.value as typeof order)}>
            <option value="skip">ข้ามมากสุด</option>
            <option value="skipRate">สัดส่วนการข้ามสูงสุด</option>
            <option value="hint">เปิดคำใบ้มากสุด</option>
            <option value="time">เวลาเฉลี่ยนานสุด</option>
          </select>
        </label>
        <label className="grid gap-1 font-medium">กรองตามเหตุผลที่ข้าม
          <select className={field} value={reason} onChange={event => setReason(event.target.value as typeof reason)}>
            <option value="">ทุกขั้น</option>
            {skipReasons.map(value => <option key={value} value={value}>{skipReasonLabels[value]}</option>)}
          </select>
        </label>
        <p className="text-muted-foreground">{order === 'skipRate'
          ? 'ดูจำนวนครั้งประกอบเปอร์เซ็นต์ ขั้นที่มีคนลองน้อยอาจมีสัดส่วนสูงได้'
          : 'เวลานับช่วงที่เปิดขั้นบนแท็บที่กำลังดู จนกดไปต่อหรือข้าม'}</p>
        {visibleRows.length === 0 && <p role="status">ยังไม่มีขั้นที่บันทึกเหตุผลนี้</p>}
        <ol className="grid max-h-64 gap-2 overflow-auto overscroll-contain" aria-label="สรุปตามขั้น">
          {visibleRows.map(row => {
            const concluded = row.skip + row.pass;
            return <li key={row.lesson + ':' + row.number} className="squircle-xl bg-surface-2 px-2 py-1.5">
              <p className="font-semibold">ขั้น {row.number} · {row.title}</p>
              <p className="text-muted-foreground">{row.lesson}</p>
              <p className="tabular-nums">เปิด {row.open} · คำใบ้ {row.hint} · ชี้เครื่องมือ {row.locate} · ข้าม {row.skip} · ผ่าน {row.pass}</p>
              {concluded > 0 && <p className="tabular-nums">ข้าม {row.skip} จาก {concluded} ครั้ง ({Math.round(row.skip / concluded * 100)}%)</p>}
              {row.recovered && <p className="tabular-nums">กลับมาทำขั้นนี้จนผ่าน {row.recovered} ครั้ง</p>}
              {row.time && <p className="tabular-nums">เวลาเฉลี่ย {Math.round(average(row))} วิ · จาก {row.time.samples} ครั้ง</p>}
              {row.skipReasons && <ul className="mt-1 grid gap-0.5 tabular-nums" aria-label="เหตุผลที่ข้าม">
                {skipReasons.map(reason => {
                  const count = row.skipReasons?.[reason];
                  return count ? <li key={reason}>{skipReasonLabels[reason]} · {count}</li> : null;
                })}
              </ul>}
            </li>;
          })}
        </ol>
        <button type="button" className={control + ' justify-self-start'} onClick={() =>
          download('lightshow-lesson-insights.json', JSON.stringify({ version: 1, steps: rows }, null, 2), 'application/json')
        }>ดาวน์โหลดสรุปบทฝึก</button>
      </> : <p className="text-muted-foreground">ยังไม่มีผลทดลอง เปิดตัวนับแล้วลองทำบทฝึก</p>}
    </div>
  </details>;
}
