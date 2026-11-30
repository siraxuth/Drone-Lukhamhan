'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { authClient } from '@/lib/auth-client';
import { applyCareer, careerEvent, replay, type CareerAction, type CareerEvent } from '@/rescue/career';

const prefix = 'rescue-career-v1:';
type Store = { saved: CareerEvent[]; pending: CareerEvent[] };
function read(key: string): Store {
  const raw = JSON.parse(localStorage.getItem(key) ?? '{}');
  return {
    saved: careerEvent.array().parse(raw.saved ?? []),
    pending: careerEvent.array().parse(raw.pending ?? []),
  };
}
export function useRescueCareer() {
  const session = authClient.useSession();
  const user = session.data?.user.id;
  const key = prefix + (user ?? 'guest');
  const [store, setStore] = useState<Store>({ saved: [], pending: [] });
  const current = useRef(store);
  const [loaded, setLoaded] = useState('');
  const [notice, setNotice] = useState('');
  function write(next: Store) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      setNotice('บันทึกบนเครื่องไม่ได้');
    }
    current.current = next;
    setStore(next);
  }
  useEffect(() => {
    if (session.isPending) return;
    let next: Store;
    try {
      next = read(key);
      if (user) {
        const guest = read(prefix + 'guest');
        const known = new Set([...next.saved, ...next.pending].map((e) => e.id));
        next.pending.push(...guest.pending.filter((e) => !known.has(e.id)));
        localStorage.setItem(key, JSON.stringify(next));
        localStorage.removeItem(prefix + 'guest');
      }
    } catch {
      next = { saved: [], pending: [] };
      setNotice('อ่านข้อมูลบนเครื่องไม่ได้');
    }
    current.current = next;
    setStore(next);
    setLoaded(key);
  }, [key, user, session.isPending]);
  useEffect(() => {
    if (!user || loaded !== key || session.isPending) return;
    let stop = false,
      busy = false;
    async function sync() {
      if (busy || stop) return;
      busy = true;
      try {
        do {
          const batch = current.current.pending.slice(0, 256);
          const response = await fetch('/api/simulator/rescue', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: user, events: batch }),
          });
          if (!response.ok) throw new Error();
          const data = await response.json();
          if (stop) return;
          const sent = new Set(batch.map((e) => e.id));
          write({
            saved: careerEvent.array().parse(data.events),
            pending: current.current.pending.filter((e) => !sent.has(e.id)),
          });
          setNotice(
            data.rejected.length ? 'บางขั้นตอนบันทึกไม่ได้ ลองทำขั้นนั้นอีกครั้ง' : 'ซิงก์กับบัญชีแล้ว'
          );
        } while (current.current.pending.length);
      } catch {
        if (!stop) setNotice('รอซิงก์กับบัญชี');
      } finally {
        busy = false;
      }
    }
    void sync();
    const timer = window.setInterval(sync, 15000);
    window.addEventListener('online', sync);
    window.addEventListener('rescue-career-change', sync);
    return () => {
      stop = true;
      clearInterval(timer);
      window.removeEventListener('online', sync);
      window.removeEventListener('rescue-career-change', sync);
    };
  }, [key, user, loaded, session.isPending]);
  const history = useMemo(() => [...store.saved, ...store.pending], [store]);
  const state = useMemo(() => replay(history), [history]);
  function record(action: CareerAction, id: string = crypto.randomUUID()) {
    const data = current.current;
    if (loaded !== key || session.isPending || [...data.saved, ...data.pending].some((e) => e.id === id))
      return false;
    if (!applyCareer(replay([...data.saved, ...data.pending]), action)) return false;
    write({ ...data, pending: [...data.pending, { id, action }] });
    window.dispatchEvent(new Event('rescue-career-change'));
    return true;
  }
  return { state, record, ready: loaded === key && !session.isPending, notice };
}
