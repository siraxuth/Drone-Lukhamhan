'use client';

import { useEffect } from 'react';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { sceneState } from '@/scene/store';

gsap.registerPlugin(ScrollTrigger);

export function LandingMotion() {
  useEffect(() => {
    const backdrop = document.querySelector<HTMLElement>('[data-hero-backdrop]');
    const heroCopy = document.querySelector<HTMLElement>('.landing-hero-copy');
    const landing = document.querySelector<HTMLElement>('.landing-home');
    if (!backdrop || !heroCopy || !landing) return;

    const motion = gsap.matchMedia();
    motion.add('(prefers-reduced-motion: no-preference)', () => {
      const lenis = new Lenis({ anchors: true, lerp: 0.1 });
      const returnLink = landing.querySelector<HTMLAnchorElement>('.footer-up');
      const returnToHero = (event: MouseEvent) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        event.stopPropagation();
        history.replaceState(history.state, '', location.pathname + location.search);
        lenis.scrollTo(0, {
          duration: 1.05,
          easing: (t) => 1 - (1 - t) ** 3,
          onComplete: () => heroCopy.querySelector('a')?.focus({ preventScroll: true }),
        });
      };
      returnLink?.addEventListener('click', returnToHero);
      const sync = () => {
        sceneState.velocity = lenis.velocity * 60;
        ScrollTrigger.update();
      };
      const tick = (time: number) => {
        lenis.raf(time * 1000);
        sceneState.velocity *= 0.9;
      };
      lenis.on('scroll', sync);
      gsap.ticker.add(tick);

      const flight = gsap.timeline({
        defaults: { ease: 'none', duration: 1 },
        scrollTrigger: { trigger: backdrop, start: 'top top', end: 'bottom top', scrub: true, invalidateOnRefresh: true },
      });
      // Keep the masked sky, clouds and hills on one plane on touch screens.
      // Only the foreground needs to move independently for parallax.
      const touch = matchMedia('(pointer: coarse)').matches;
      const layers = touch ? '.grass-plate' : '[data-depth]';
      const planes = [...backdrop.querySelectorAll<HTMLElement | SVGElement>(layers)].map((el) => {
        const depth = Number(el.dataset.depth);
        flight.to(el, { yPercent: touch ? -12 : (1 - depth) * 32 + 3 }, 0);
        return {
          depth,
          x: gsap.quickTo(el, 'x', { duration: .8, ease: 'power3.out' }),
          y: gsap.quickTo(el, 'y', { duration: .8, ease: 'power3.out' }),
        };
      });
      const pan = (event?: PointerEvent) => {
        if (event && (event.pointerType !== 'mouse' || scrollY > innerHeight)) return;
        const dx = event ? event.clientX - innerWidth / 2 : 0;
        const dy = event ? event.clientY - innerHeight / 2 : 0;
        for (const plane of planes) {
          plane.x(-dx * .064 * plane.depth);
          plane.y(-dy * .045 * plane.depth);
        }
      };
      const center = () => pan();
      if (!touch) {
        window.addEventListener('pointermove', pan);
        document.documentElement.addEventListener('pointerleave', center);
      }
      flight.to(backdrop, { yPercent: 46 }, 0)
        .to(backdrop, { opacity: 0, duration: 0.48 }, 0.38)
        .to(heroCopy, { y: -55, opacity: 0, duration: 0.5 }, 0.18)
        .to(landing.querySelector('.hero-scroll'), { opacity: 0, y: 16, duration: 0.18 }, 0);

      landing.querySelectorAll<SVGPathElement>('[data-draw]').forEach((stroke) => {
        const trigger = stroke.closest('.flight-night, .weather-break, .flight-sketch, .field-circuit, .footer-horizon, h2');
        gsap.fromTo(stroke, { strokeDasharray: 1, strokeDashoffset: 1 }, {
          strokeDashoffset: 0, ease: 'none',
          scrollTrigger: { trigger, start: 'top 92%', end: trigger?.matches('.flight-night') ? 'bottom 50%' : 'top 52%', scrub: true },
        });
      });
      landing.querySelectorAll('.weather-break .cloud-plate, .sketch-drone').forEach((el, index) => {
        gsap.fromTo(el, { xPercent: index === 1 ? 6 : -6, yPercent: 6 }, {
          xPercent: 0, yPercent: -3, ease: 'none',
          scrollTrigger: { trigger: el.parentElement, start: 'top bottom', end: 'bottom top', scrub: true },
        });
      });

      landing.querySelectorAll<SVGPathElement>('.paper-shadow').forEach((edge) => {
        gsap.fromTo(edge, { xPercent: -4, yPercent: -10 }, {
          xPercent: 4, yPercent: -22, ease: 'none',
          scrollTrigger: { trigger: edge.closest('.paper-edge'), start: 'top bottom', end: 'bottom top', scrub: true },
        });
      });

      // Only move media inside cropped frames, keeping reading and click targets stable.
      landing.querySelectorAll<HTMLElement>('.journal-history img, .maker-photo img, .landing-closing .grounds, .footer-paint').forEach((image) => {
        gsap.fromTo(image, { yPercent: -4, scale: 1.1 }, {
          yPercent: 4, scale: 1.1, ease: 'none',
          scrollTrigger: {
            trigger: image.parentElement, start: 'top bottom', end: 'bottom top', scrub: true,
          },
        });
      });

      // Stage switches from a static fallback to a multi-screen story on hydration.
      const layout = new ResizeObserver(() => ScrollTrigger.refresh());
      layout.observe(landing);

      const items = [...landing.querySelectorAll<HTMLElement>('[data-reveal-item]')];
      const observer = new IntersectionObserver((entries) => {
        entries.filter((entry) => entry.isIntersecting).forEach(({ target }, index) => {
          const item = target as HTMLElement;
          item.style.setProperty('--landing-reveal-delay', `${Math.min(index, 3) * 80}ms`);
          item.dataset.landingReveal = 'visible';
          observer.unobserve(item);
        });
      }, { rootMargin: '0px 0px -16px' });
      const frame = requestAnimationFrame(() => {
        items.forEach((item) => {
          if (item.getBoundingClientRect().top < innerHeight) return;
          item.dataset.landingReveal = 'pending';
          observer.observe(item);
        });
      });

      return () => {
        window.removeEventListener('pointermove', pan);
        document.documentElement.removeEventListener('pointerleave', center);
        cancelAnimationFrame(frame);
        observer.disconnect();
        layout.disconnect();
        items.forEach((item) => {
          delete item.dataset.landingReveal;
          item.style.removeProperty('--landing-reveal-delay');
        });
        gsap.ticker.remove(tick);
        returnLink?.removeEventListener('click', returnToHero);
        lenis.destroy();
        sceneState.velocity = 0;
      };
    }, backdrop);

    return () => { motion.revert(); };
  }, []);

  return null;
}
