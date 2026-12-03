import { useState } from 'react';
import { control, field } from './Timeline';

const sections = [
  {
    id: 'scene', title: 'ฉาก 3 มิติ',
    entries: [
      ['G / R / S', 'ย้าย หมุน หรือปรับขนาดวัตถุ ขยับเมาส์หรือกด X, Y, Z แล้วพิมพ์ค่า กด Enter เพื่อยืนยัน'],
      ['X, Y, Z', 'ล็อกแกนระหว่างย้าย หมุน หรือปรับขนาด กดแกนเดิมซ้ำเพื่อปลดล็อก'],
      ['G แล้วกด Shift ค้าง', 'ขยับวัตถุช้าลงเพื่อวางให้แม่น'],
      ['Shift+A', 'เพิ่ม Sphere บนระนาบกริดที่เลือก'],
      ['Shift+D', 'คัดลอกวัตถุที่เลือกแล้วย้ายทันที กด Esc เพื่อวางสำเนาที่ตำแหน่งเดิม'],
      ['A', 'เลือกวัตถุทั้งหมดในฉาก'],
      ['Esc / Delete', 'กด Esc ออกจากเครื่องมือแล้วลากเลือกวัตถุ กด Delete เพื่อลบวัตถุที่เลือก'],
      ['I', 'ปักคีย์ตำแหน่ง การหมุน และขนาดของวัตถุที่เลือก'],
    ],
  },
  {
    id: 'camera', title: 'กล้อง',
    entries: [
      ['ล้อเมาส์', 'กดล้อค้างแล้วลากเพื่อหมุน กด Shift เพิ่มเพื่อเลื่อนฉาก หมุนล้อเพื่อซูม'],
      ['แทร็กแพด / Alt', 'ปัดสองนิ้วด้านข้างเพื่อหมุน หรือกด Alt (Option บน Mac) แล้วลากด้วยคลิกซ้าย กด Shift เพิ่มเพื่อเลื่อนฉาก'],
      ['จอสัมผัส', 'ลากสองนิ้วพร้อมกันเพื่อหมุน ถ่างหรือหุบนิ้วเพื่อซูม'],
      ['Numpad 1 / 3 / 7', 'มองจากด้านหน้า ขวา หรือบน กด Ctrl หรือ ⌘ เพิ่มเพื่อดูฝั่งตรงข้าม'],
      ['Numpad 5', 'สลับภาพฉาย Perspective และ Orthographic โดยเก็บมุมกล้อง'],
      ['Numpad 2 / 4 / 6 / 8', 'หมุนกล้องทีละ 15 องศา'],
      ['Numpad 0', 'กลับมุมอิสระที่ตั้งไว้'],
      ['Numpad จุด / Home', 'จัดมุมให้เห็นวัตถุที่เลือก หรือจัดให้เห็นทั้งฉาก'],
      ['ตัวชี้แกน', 'ลากรอบปุ่มแกนเพื่อหมุน หรือกด Tab ไปที่ตัวชี้แกนแล้วใช้ลูกศรหมุน Shift พร้อมลูกศรใช้เลื่อนฉาก ส่วน + และ − ใช้ซูม'],
    ],
  },
  {
    id: 'timeline', title: 'ไทม์ไลน์',
    entries: [
      ['A / B', 'เลือกหมุดคีย์ที่เห็นทั้งหมด หรือเปิดลากกรอบเลือกหมุด'],
      ['G', 'ย้ายคีย์ไปหน้า–หลัง พิมพ์จำนวนเฟรมแล้วกด Enter'],
      ['Shift+D', 'คัดลอกคีย์ที่เลือก พิมพ์จำนวนเฟรมที่จะเลื่อนสำเนาแล้วกด Enter'],
      ['S', 'ยืดหรือหดช่วงเวลาของคีย์ที่เลือก โดยยึดเฟรมปัจจุบัน'],
      ['I', 'ปักคีย์เฉพาะแถวที่เลือก เช่น สี LED ที่เฟรมปัจจุบัน'],
      ['Delete / Esc', 'ลบคีย์ที่เลือก หรือยกเลิกคำสั่งที่ยังไม่ได้ยืนยัน'],
    ],
  },
  {
    id: 'general', title: 'ทั่วไป',
    entries: [
      ['Space / ← →', 'เล่นหรือหยุด และเลื่อนทีละเฟรม'],
      ['Ctrl/⌘+Z / Ctrl/⌘+Shift+Z', 'ย้อนกลับหรือทำซ้ำ'],
      ['Ctrl/⌘+S', 'ดาวน์โหลดไฟล์งาน JSON'],
      ['Ctrl/⌘+F2', 'ตั้งชื่อให้โดรนที่เลือกหลายลำ'],
      ['?', 'เปิดคู่มือคีย์ลัด'],
    ],
  },
] as const;

export type ShortcutGroup = typeof sections[number]['id'] | 'all';

export function ShortcutGuide({ initialGroup }: { initialGroup: ShortcutGroup }) {
  const [group, setGroup] = useState(initialGroup);
  const [query, setQuery] = useState('');
  const terms = query.normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean);
  const results = sections.filter(section => group === 'all' || section.id === group).map(section => ({
    ...section,
    entries: section.entries.filter(([key, description]) => {
      const haystack = [key, key.replace(/\s+/g, ''), description, section.title].join(' ').normalize('NFKC').toLowerCase();
      return terms.every(term => haystack.includes(term));
    }),
  })).filter(section => section.entries.length);

  return <div className="grid gap-3">
    <p className="text-xs leading-5 text-muted-foreground">ชี้เมาส์ที่ฉากหรือไทม์ไลน์ก่อนกดคีย์ลัด ถ้าใช้คีย์บอร์ดอย่างเดียว ให้กด Tab ไปยังส่วนที่ต้องการ</p>
    <label className="grid gap-1 text-xs font-semibold">ค้นคีย์ลัดหรือคำสั่ง
      <input type="search" data-shortcut-search placeholder="เช่น Shift+D หรือ หมุน" className={field}
        value={query} onChange={event => setQuery(event.target.value)} />
    </label>
    <div role="group" aria-label="หมวดคีย์ลัด" className="flex flex-wrap gap-1">
      {[{ id: 'all', title: 'ทั้งหมด' } as const, ...sections].map(section => (
        <button type="button" key={section.id} className={control + (group === section.id ? ' border-brand-blue bg-brand-blue/10 text-brand-blue' : '')}
          aria-pressed={group === section.id} onClick={() => setGroup(section.id)}>{section.title}</button>
      ))}
    </div>
    {results.length ? results.map(section => <section key={section.id} className="grid gap-1">
      <h3 className="text-sm font-bold">{section.title}</h3>
      <dl className="grid gap-1">
        {section.entries.map(([key, description]) => <div key={key} className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] items-start gap-2 border-t border-line py-1.5 text-xs leading-5">
          <dt className="break-words"><kbd className="font-mono font-semibold">{key}</kbd></dt>
          <dd className="text-muted-foreground">{description}</dd>
        </div>)}
      </dl>
    </section>) : <p role="status" className="text-sm text-muted-foreground">ไม่พบคำสั่งในหมวดนี้ ลองเลือกทั้งหมดหรือเปลี่ยนคำค้น</p>}
  </div>;
}
