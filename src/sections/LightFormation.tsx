'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { Sparkles, Heart, Orbit, MonitorPlay } from 'lucide-react';
import { LIGHTSHOW_LION_IMAGE } from '@/lib/dronelightshow-media';

const patterns = [
  ['ผีเสื้อ', Sparkles], ['หัวใจ', Heart], ['ดาวเสาร์', Orbit], ['งานใน Blender', MonitorPlay],
] as const;

type Dot = { x: number; y: number; color: string; opacity?: number; orbit?: { radius: number; phase: number } };
const gold = '#ffcf75', ice = '#99eeff', lilac = '#c3a4ff', pink = '#ff91bf';

// Sample the curves at equal distances, like lights along a flight formation.
function formations() {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const butterfly: Dot[] = [], heart: Dot[] = [], saturn: Dot[] = [];
  const trace = (dots: Dot[], color: string, d: string, gap = 10, mirror = false) => {
    path.setAttribute('d', d);
    const length = path.getTotalLength();
    const count = Math.ceil(length / gap);
    for (let i = 0; i < count; i++) {
      const { x, y } = path.getPointAtLength(i * length / count);
      dots.push({ x, y, color });
      if (mirror) dots.push({ x: 720 - x, y, color });
    }
  };
  trace(butterfly, ice, 'M368 218C417 119 560 43 665 37C655 114 619 220 534 242Q434 254 368 225', 9, true);
  trace(butterfly, lilac, 'M371 232C441 254 536 222 570 273C594 319 527 340 498 395C428 392 378 326 371 232', 9, true);
  trace(butterfly, ice, 'M385 212Q459 110 620 63Q562 160 385 212M415 218Q545 174 612 118Q561 225 415 218', 11, true);
  trace(butterfly, lilac, 'M390 251Q469 258 529 284Q467 298 390 251M404 272Q475 299 492 363Q424 343 404 272', 10, true);
  trace(butterfly, gold, 'M363 191Q378 126 419 115M363 200Q375 253 361 312M463 172Q506 134 550 115M451 325L472 344', 8, true);
  trace(butterfly, gold, 'M640 76Q594 232 512 227M544 300Q506 333 502 360', 16, true);
  trace(butterfly, pink, 'M414 116a6 6 0 1 1 12 0a6 6 0 1 1 -12 0M530 308a12 12 0 1 0 -24 0a12 12 0 1 0 24 0', 8, true);
  trace(butterfly, gold, 'M360 184V310', 8);
  for (const [i, color] of [pink, gold, lilac, pink].entries()) {
    const scale = 1 - i * .21;
    const ring: Dot[] = [];
    trace(ring, color, 'M360 115C264 -38 62 113 203 255L360 397L517 255C658 113 456 -38 360 115Z', 8 / scale);
    heart.push(...ring.map(p => ({ ...p, x:360+(p.x-360)*scale, y:215+(p.y-215)*scale })));
  }
  trace(saturn, ice, 'M521 215a161 161 0 1 1 -322 0a161 161 0 1 1 322 0', 8);
  trace(saturn, lilac, 'M234 117Q303 163 425 69M212 159Q340 187 463 92M203 196Q343 244 496 134M254 335Q378 347 512 256M304 364Q393 366 472 330', 10);
  for (const radius of [290, 256]) {
    for (let i = 0; i < 98; i++) {
      const phase = i * Math.PI * 2 / 98;
      const u = radius * Math.cos(phase), v = radius * .17 * Math.sin(phase);
      saturn.push({ x: 360 + .966 * u + .259 * v, y: 215 - .259 * u + .966 * v,
        color: gold, orbit: { phase, radius } });
    }
  }
  trace(saturn, pink, 'M573 65a22 22 0 1 1 -44 0a22 22 0 1 1 44 0', 8);
  return [butterfly, heart, saturn];
}

// Keep the original coordinates immutable so reversals and repeated animation
// cycles cannot accumulate drift. Reuse each frame's buffers for the scroll blend.
function animateFormation(shape: Dot[], output: Dot[], index: number, time: number) {
  const flap = time * 2.65 + .22 * Math.sin(time * 1.3);
  const beat = (time % 1.42) - .36;
  const pulse = .052 * Math.exp(-((beat / .105) ** 2)) + .027 * Math.exp(-(((beat - .26) / .13) ** 2));
  for (let i = 0; i < shape.length; i++) {
    const base = shape[i], dot = output[i];
    const dx = base.x - 360;
    if (index === 0) {
      // Fold around the thorax. Wing tips lead the lower lobes slightly.
      const angle = .32 + .25 * Math.sin(flap + Math.abs(dx) * .0018 - (base.y - 220) * .002);
      const span = Math.max(0, Math.abs(dx) - 10);
      dot.x = base.x + Math.sign(dx) * span * (Math.cos(angle) - .95);
      dot.y = base.y - span * .14 * (Math.sin(angle) - .3) + 3 * Math.sin(flap - .6);
    } else if (index === 1) {
      dot.x = base.x + dx * pulse;
      dot.y = base.y + (base.y - 215) * pulse;
    } else if (base.orbit) {
      const { radius, phase } = base.orbit;
      const angle = phase + time * (radius === 290 ? .32 : .38);
      const u = radius * Math.cos(angle), v = radius * .17 * Math.sin(angle);
      dot.x = 360 + .966 * u + .259 * v;
      dot.y = 215 - .259 * u + .966 * v;
      // Fade the rear half as it passes behind the planet.
      dot.opacity = v >= 0 ? 1 : Math.min(1, Math.max(0, (Math.hypot(u, v) - 155) / 12));
    }
  }
}

export function LightFormation() {
  const [active, setActive] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const change = useRef<(index: number) => void>(() => {});
  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    const shapes = formations();
    // Cache the halos so a frame only needs one drawImage per light.
    const lights = new Map([gold, ice, lilac, pink].map(color => {
      const lamp = document.createElement('canvas');
      lamp.width = lamp.height = 48;
      const brush = lamp.getContext('2d')!;
      const halo = brush.createRadialGradient(24, 24, 0, 24, 24, 24);
      halo.addColorStop(0, '#ffffff');
      halo.addColorStop(.16, color);
      halo.addColorStop(.21, color + '88');
      halo.addColorStop(.45, color + '32');
      halo.addColorStop(1, color + '00');
      brush.fillStyle = halo;
      brush.fillRect(0, 0, 48, 48);
      return [color, lamp] as const;
    }));
    // Match dots around the centre, keeping neighbouring lights together in flight.
    for (const shape of shapes) {
      shape.sort((a, b) => Math.atan2(a.y - 220, a.x - 360) - Math.atan2(b.y - 220, b.x - 360));
    }
    const moving = shapes.map(shape => shape.map(dot => ({ ...dot })));
    let inView = false, elapsed = 0;
    const stage = el.closest<HTMLElement>('.show-stage')!;
    const runway = stage.parentElement!;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0, start = 0, distance = 1, selected = 0;
    let manualAt: number | null = null;
    let position = 0, goal = 0, previousTime = 0;

    const select = (index: number) => {
      if (selected === index) return;
      selected = index;
      setActive(index);
    };
    const paint = () => {
      const segment = position >= 1 ? 1 : 0;
      const from = moving[segment], to = moving[segment + 1];
      const time = reduce.matches ? 0 : elapsed;
      if (position < segment + 1) animateFormation(shapes[segment], from, segment, time);
      if (position > segment) animateFormation(shapes[segment + 1], to, segment + 1, time);
      const count = Math.max(from.length, to.length);
      const progress = position - segment;
      ctx.clearRect(0, 0, 720, 440);
      for (let i = 0; i < count; i++) {
        const a = Math.floor(i * from.length / count);
        const b = Math.floor(i * to.length / count);
        const src = from[a], dest = to[b];
        const f = Math.max(0, Math.min(1, progress * 1.16 - (i % 17) * .01));
        const u = f * f * (3 - 2 * f);
        const x = src.x + (dest.x - src.x) * u;
        const y = src.y + (dest.y - src.y) * u - 4 * u * (1 - u) * (i * 13 % 47);
        const size = 23 + 9 * ((a % 13 === 0 ? 1 - u : 0) + (b % 13 === 0 ? u : 0));
        // Fade duplicate samples when the formations have different numbers of lights.
        if (a !== Math.floor((i - 1) * from.length / count) && u < 1) {
          ctx.globalAlpha = (1 - u) * (src.opacity ?? 1);
          ctx.drawImage(lights.get(src.color)!, x - size / 2, y - size / 2, size, size);
        }
        if (b !== Math.floor((i - 1) * to.length / count) && u > 0) {
          ctx.globalAlpha = u * (dest.opacity ?? 1);
          ctx.drawImage(lights.get(dest.color)!, x - size / 2, y - size / 2, size, size);
        }
      }
    };

    const tick = (time: number) => {
      frame = 0;
      // A scroll callback can run after the timestamp of this same frame.
      const dt = Math.max(0, Math.min(64, time - previousTime));
      previousTime = time;
      elapsed += dt / 1000;
      position += (goal - position) * (1 - Math.exp(-dt / (manualAt === null ? 90 : 195)));
      if (Math.abs(goal - position) < .001) position = goal;
      if (manualAt === null) select(Math.round(position));
      paint();
      if (inView && !document.hidden && !reduce.matches && selected !== 3) frame = requestAnimationFrame(tick);
    };
    const syncLoop = () => {
      if (!inView || document.hidden || reduce.matches || selected === 3) {
        cancelAnimationFrame(frame);
        frame = 0;
      } else if (!frame) {
        previousTime = performance.now();
        frame = requestAnimationFrame(tick);
      }
    };
    const moveTo = (value: number, instant = false) => {
      goal = value;
      if (instant) {
        position = value;
        select(Math.round(value));
        paint();
      }
      syncLoop();
    };
    const follow = (instant: boolean) => {
      if (reduce.matches) return;
      if (manualAt !== null && Math.abs(scrollY - manualAt) < 48) return;
      manualAt = null;
      const p = (scrollY - start) / distance;
      // Short holds at both ends and a longer pause on the heart.
      const phase = Math.max(0, Math.min(1, (p - .08) / .34))
        + Math.max(0, Math.min(1, (p - .58) / .34));
      if (selected === 3) select(Math.round(position));
      moveTo(phase, instant);
    };
    change.current = (index) => {
      manualAt = scrollY;
      select(index);
      if (index < shapes.length) moveTo(index, reduce.matches);
      else syncLoop();
    };

    const measure = () => {
      const height = stage.offsetHeight;
      distance = Math.max(1, runway.offsetHeight - height);
      // The spacer is exactly one small viewport high. On short phones the
      // heading can scroll away, leaving the lights and controls in view.
      const top = Math.min((distance - height + 64) / 2, distance - height - 60);
      stage.style.setProperty('--show-top', top + 'px');
      start = runway.getBoundingClientRect().top + scrollY - top;
      if (manualAt === null) follow(true);
    };
    const scroll = () => follow(false);
    const syncMotion = () => {
      manualAt = null;
      if (reduce.matches && selected !== 3) moveTo(selected, true);
      measure();
      syncLoop();
    };
    const visibility = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      syncLoop();
    });
    visibility.observe(el);
    document.addEventListener('visibilitychange', syncLoop);
    const layout = new ResizeObserver(measure);
    layout.observe(stage);
    layout.observe(runway);
    layout.observe(runway.closest('main')!);
    paint();
    measure();
    window.addEventListener('scroll', scroll, { passive: true });
    reduce.addEventListener('change', syncMotion);
    return () => {
      cancelAnimationFrame(frame);
      visibility.disconnect();
      document.removeEventListener('visibilitychange', syncLoop);
      layout.disconnect();
      window.removeEventListener('scroll', scroll);
      reduce.removeEventListener('change', syncMotion);
    };
  }, []);

  return (
    <figure className="formation">
      <div className="formation-sky">
        <canvas ref={canvas} width={1440} height={880} role="img" aria-label={`ตัวอย่างโดรนแปรอักษรรูป${patterns[active][0]}`} aria-hidden={active === 3} />
        {active === 3 && <Image src={LIGHTSHOW_LION_IMAGE} alt="งานชมรมใน Blender รูปสิงโตและตัวเลข 2569" width={743} height={528} unoptimized />}
      </div>
      <figcaption role="group" aria-label="เลือกตัวอย่างโดรนแปรอักษร">
        {patterns.map(([name, Icon], index) => (
          <button key={name} type="button" aria-pressed={index === active} onClick={() => change.current(index)}>
            <Icon size={17} aria-hidden />{name}
          </button>
        ))}
      </figcaption>
    </figure>
  );
}
