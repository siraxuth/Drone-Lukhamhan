'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Link2, Search, X } from 'lucide-react';
import { StarField } from '@/sections/StarField';
import type { Release } from '@/lib/changelog';

const milestones: Record<string, string> = {
  '0.1.0': 'เริ่มต้นโปรเจกต์',
  '1.0.0': 'เปิดเว็บครั้งแรก',
  '1.2.0': 'โดรนแปรอักษร',
  '1.5.0': 'โต๊ะช่าง 3 มิติ',
  '1.8.0': 'เปิดห้องแข่ง',
  '1.11.0': 'Studio บนเดสก์ท็อป',
  '1.20.0': 'หน้าแรกโฉมใหม่',
};

const dateFormat = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const date = (r: Release) => r.date ? dateFormat.format(new Date(r.date)) : '';
const plain = (s: string) => s.replaceAll('`', '');
const teaser = (r: Release) => milestones[r.version] ?? plain(r.intro || r.groups[0]?.items[0] || '').replace(/^- /, '');
const inline = (s: string) => s.split(/(`[^`]+`)/g).map((part, i) =>
  part.startsWith('`') ? <code key={i}>{part.slice(1, -1)}</code> : part);

function Notes({ release, term = '' }: { release: Release; term?: string }) {
  const { intro, groups } = release;
  const compact = groups.reduce((sum, g) => sum + g.items.length, 0) > 8;
  return (
    <>
      {intro.startsWith('- ') ? (
        <ul>{intro.slice(2).split(' - ').map((item, i) => <li key={i}>{inline(item)}</li>)}</ul>
      ) : intro && <p className="mt-4">{inline(intro)}</p>}
      {groups.map((group, i) => {
        const items = <ul>{group.items.map((item, j) => <li key={j}>{inline(item)}</li>)}</ul>;
        if (!compact) return <section key={i}><h3>{group.title}</h3>{items}</section>;
        const hit = !!term && group.items.some(item => item.toLowerCase().includes(term));
        return (
          <details key={i} open={hit} className="log-group">
            <summary>
              <strong>{group.title} · {group.items.length} รายการ</strong>
              <span>{plain(group.items[0] ?? '')}</span>
            </summary>
            {items}
          </details>
        );
      })}
    </>
  );
}

export function ReleaseTimeline({ releases }: { releases: Release[] }) {
  const [version, setVersion] = useState(releases[0].version);
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const layout = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const term = query.trim().toLowerCase();
  const matches = term ? releases.filter(r =>
    [`v${r.version}`, date(r), teaser(r), r.intro, ...r.groups.flatMap(g => [g.title, ...g.items])]
      .some(text => text.toLowerCase().includes(term))) : releases;
  const current = matches.find(r => r.version === version) ?? matches[0];
  const index = matches.indexOf(current);
  const stops = releases.filter((r, i) => i === 0 || milestones[r.version]).reverse();

  useEffect(() => {
    const readHash = () => {
      const id = location.hash.slice(2);
      setVersion(releases.find(r => r.version === id)?.version ?? releases[0].version);
      setQuery('');
    };
    readHash();
    window.addEventListener('hashchange', readHash);
    return () => window.removeEventListener('hashchange', readHash);
  }, [releases]);

  useEffect(() => {
    for (const box of [list.current, track.current]) {
      const active = box?.querySelector<HTMLElement>('[aria-current="true"]');
      if (!box || !active) continue;
      const bounds = box.getBoundingClientRect();
      const item = active.getBoundingClientRect();
      if (item.top < bounds.top || item.bottom > bounds.bottom) box.scrollTop += item.top - bounds.top - 12;
      if (item.left < bounds.left || item.right > bounds.right) box.scrollLeft += item.left - bounds.left - 12;
    }
    setCopied(false);
  }, [current]);

  function select(r: Release, clear = false) {
    if (clear) setQuery('');
    setVersion(r.version);
    const panel = layout.current;
    if (panel && panel.getBoundingClientRect().top < 0) {
      panel.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
    if (location.hash !== '#v' + r.version) history.pushState(history.state, '', '#v' + r.version);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(location.origin + location.pathname + '#v' + current.version);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      select(current);
      window.prompt('คัดลอกลิงก์เวอร์ชันนี้', location.href);
    }
  }

  return (
    <>
      <header className="log-sky squircle-panel">
        <StarField />
        <h1 className="font-display font-extrabold">เส้นทาง<span>การพัฒนา</span></h1>
        <p>จากต้นแบบวันแรกถึงวันนี้ · {releases.length} เวอร์ชัน</p>
        <div className="log-track" ref={track} role="group" aria-label="จุดเปลี่ยนสำคัญ">
          {stops.map(r => (
            <button key={r.version} onClick={() => select(r, true)} aria-current={r === current}>
              <span>v{r.version}</span>
              <i aria-hidden="true" />
              {milestones[r.version] ?? 'เวอร์ชันล่าสุด'}
            </button>
          ))}
        </div>
      </header>

      <div className="log-layout" ref={layout}>
        <aside aria-label="เลือกเวอร์ชัน">
          <label className="log-search squircle-2xl">
            <Search size={18} aria-hidden />
            <input type="search" value={query} onChange={e => setQuery(e.target.value)}
              placeholder="ค้นหาเวอร์ชันหรือเรื่องที่สนใจ" aria-label="ค้นหาเวอร์ชันหรือเรื่องที่สนใจ" />
            {query && <button onClick={() => setQuery('')} aria-label="ล้างการค้นหา"><X size={18}/></button>}
          </label>
          <div className="log-list" ref={list}>
            {matches.map(r => (
              <button key={r.version} onClick={() => select(r)} aria-current={r === current} className="squircle-xl">
                <strong>v{r.version}</strong>
                <time dateTime={r.date}>{date(r)}</time>
                <span>{teaser(r)}</span>
              </button>
            ))}
          </div>
        </aside>

        {current ? (
          <article className="log-notes">
            <div className="log-controls">
              <button disabled={index <= 0} onClick={() => select(matches[index - 1])}><ArrowLeft size={17}/> ใหม่กว่า</button>
              <span aria-live="polite">{index + 1} / {matches.length}</span>
              <button disabled={index >= matches.length - 1} onClick={() => select(matches[index + 1])}>เก่ากว่า <ArrowRight size={17}/></button>
            </div>
            <div className="log-title" aria-live="polite">
              <h2 className="font-display font-extrabold">v{current.version}</h2>
              {current === releases[0] && <b className="squircle-xl">ล่าสุด</b>}
              <button onClick={copyLink} aria-label="คัดลอกลิงก์เวอร์ชันนี้" title="คัดลอกลิงก์">
                {copied ? <Check size={20}/> : <Link2 size={20}/>}
              </button>
            </div>
            <time dateTime={current.date}>{date(current)}{current.version.startsWith('0.') && ' · บันทึกย้อนหลังช่วงต้นแบบ'}</time>
            <Notes key={current.version} release={current} term={term} />
          </article>
        ) : (
          <p role="status" className="py-8">ไม่พบเวอร์ชันที่ตรงกับคำค้น <button className="underline" onClick={() => setQuery('')}>ดูทั้งหมด</button></p>
        )}
      </div>
      <noscript>{releases.slice(1).map(r => <details key={r.version} className="log-notes"><summary>v{r.version} · {date(r)}</summary><Notes release={r} /></details>)}</noscript>
    </>
  );
}
