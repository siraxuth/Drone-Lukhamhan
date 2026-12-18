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

      gsap.timeline({
        defaults: { ease: 'none', duration: 1 },
        scrollTrigger: { trigger: backdrop, start: 'top top', end: 'bottom top', scrub: true, invalidateOnRefresh: true },
      })
        .to('[data-parallax="field"]', { yPercent: 18 }, 0)
        .to('[data-parallax="clouds"]', { y: () => innerHeight * 0.33, xPercent: -4, opacity: 0.16 }, 0)
        .to('.star-lights', { yPercent: 22, xPercent: -3 }, 0)
        .to('.star-map', { yPercent: 42, rotation: 8 }, 0)
        .to('[data-parallax="signals"]', { yPercent: 38, opacity: 0 }, 0)
        .to('[data-parallax="route"]', { yPercent: 57, opacity: 0 }, 0)
        .to('[data-parallax="pilots"]', { yPercent: 9 }, 0)
        .to(heroCopy, { y: -28, opacity: 0, duration: 0.62 }, 0.22);

      // Use DOM targets because this matchMedia context is scoped to the hero.
      const travel = (distance: number) => () => distance * Math.min(1, innerWidth / 900);
      const drift = (selector: string, distance: number, angle = 0) => {
        landing.querySelectorAll<HTMLElement>(selector).forEach((layer, index) => {
          const direction = index % 2 ? -1 : 1;
          gsap.fromTo(layer, { y: travel(distance), rotation: angle * direction }, {
            y: travel(-distance), rotation: -angle * direction, ease: 'none',
            scrollTrigger: {
              trigger: layer.closest('section, aside, .footer-horizon') ?? layer.parentElement,
              start: 'top bottom', end: 'bottom top', scrub: true, invalidateOnRefresh: true,
            },
          });
        });
      };
      drift('.journal-sticker', 42, 9);
      drift('.lightshow-preview', 46, 3);
      drift('.album a.landing-panel img', 12);
      drift('.journal-history figure', 54, 4);
      drift('#field figure', 44, -3);
      drift('.journal-route li a > span:first-child', 10, 14);
      drift('.landing-closing-art', 18);
      drift('.landing-closing .star-map', 20, 4);
      drift('#makers .star-lights, .footer-horizon .star-lights', 30);
      drift('#makers a > div:first-child', -30);

      landing.querySelectorAll<HTMLElement>('.landing-trace-section').forEach((chapter) => {
        const seam = chapter.querySelector('.flight-seam');
        const line = chapter.querySelector('[data-flight-line]');
        const albumRoute = chapter.querySelector('[data-album-route]');
        const trace = chapter.querySelector('.landing-trace svg');
        const sequence = gsap.timeline({
          defaults: { ease: 'none' },
          scrollTrigger: { trigger: chapter, start: 'top bottom', end: 'bottom top', scrub: true },
        });
        const lights = chapter.querySelector('.star-lights');
        const stars = chapter.querySelectorAll('.star-map g path');
        if (lights) sequence.fromTo(lights, { yPercent: -3 }, { yPercent: 4, duration: 1 }, 0);
        if (stars.length) sequence.from(stars, {
          opacity: 0, scale: .3, transformOrigin: 'center', stagger: .035, duration: .16,
        }, .04);
        if (albumRoute) sequence.fromTo(albumRoute,
          { strokeDasharray: 1, strokeDashoffset: 1 },
          { strokeDashoffset: 0, duration: .32 }, .06);
        if (trace) sequence.fromTo(trace, { yPercent: 14 }, { yPercent: -12, duration: 1 }, 0);
        if (line) sequence.fromTo(line, { strokeDasharray: 1, strokeDashoffset: 1 },
          { strokeDashoffset: 0, duration: 0.55 }, 0);
        if (seam && !chapter.querySelector('#about')) {
          const clouds = gsap.timeline({
            defaults: { duration: 1, ease: 'none' },
            scrollTrigger: { trigger: seam, start: 'top bottom', end: 'bottom top', scrub: true },
          });
          clouds.fromTo(seam.children[0], { xPercent: -4, yPercent: -10 }, { xPercent: 4, yPercent: 10 }, 0)
            .fromTo(seam.children[1], { xPercent: 6, yPercent: 12 }, { xPercent: -6, yPercent: -12 }, 0);
        }
      });

      const horizon = landing.querySelector('.footer-horizon');
      const route = horizon?.querySelector('[data-footer-route]');
      if (horizon && route) {
        gsap.fromTo(route, { strokeDasharray: 1, strokeDashoffset: 1 }, {
          strokeDashoffset: 0, ease: 'none',
          scrollTrigger: { trigger: horizon, start: 'top 90%', end: 'center 54%', scrub: true },
        });
        drift('.footer-paint', -28);
      }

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

    return () => motion.revert();
  }, []);

  return null;
}
