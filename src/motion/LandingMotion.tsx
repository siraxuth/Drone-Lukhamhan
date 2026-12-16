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
        .to('[data-parallax="field"]', { yPercent: 24 }, 0)
        .to('[data-parallax="clouds"]', { y: () => innerHeight * 0.33, xPercent: -4, opacity: 0.16 }, 0)
        .to('[data-parallax="signals"]', { yPercent: 38, opacity: 0 }, 0)
        .to('[data-parallax="route"]', { yPercent: 57, opacity: 0 }, 0)
        .to(heroCopy, { y: -28, opacity: 0, duration: 0.62 }, 0.22);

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
        items.forEach((item) => {
          delete item.dataset.landingReveal;
          item.style.removeProperty('--landing-reveal-delay');
        });
        gsap.ticker.remove(tick);
        lenis.destroy();
        sceneState.velocity = 0;
      };
    }, backdrop);

    return () => motion.revert();
  }, []);

  return null;
}
