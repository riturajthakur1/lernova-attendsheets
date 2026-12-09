'use client';

import { useEffect, useRef, type ReactNode } from 'react';

function hasScrollableAncestor(target: EventTarget | null, stopAt: HTMLElement): boolean {
  let node = target instanceof HTMLElement ? target : null;
  while (node && node !== stopAt) {
    const style = getComputedStyle(node);
    const overflowY = style.overflowY;
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      node.scrollHeight > node.clientHeight + 2
    ) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

export function SmoothScroll({ children }: { children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const revealTargets = Array.from(
      root.querySelectorAll<HTMLElement>('[data-scroll-reveal]')
    );

    if (reducedMotion) {
      for (const el of revealTargets) {
        el.dataset.revealed = 'true';
      }
      return;
    }

    root.classList.add('nt-motion-ready');

    const vh = window.innerHeight;
    for (const el of revealTargets) {
      const rect = el.getBoundingClientRect();
      if (rect.top < vh * 0.94 && rect.bottom > 0) {
        el.dataset.revealed = 'true';
      }
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const el = entry.target as HTMLElement;
            el.dataset.revealed = 'true';
            observer.unobserve(el);
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );

    for (const el of revealTargets) {
      if (el.dataset.revealed !== 'true') {
        observer.observe(el);
      }
    }

    const finePointer = window.matchMedia('(pointer: fine)').matches;
    if (!finePointer) {
      return () => {
        observer.disconnect();
        root.classList.remove('nt-motion-ready');
      };
    }

    let currentY = window.scrollY;
    let targetY = window.scrollY;
    let rafId = 0;
    let lastNow = 0;
    let writingScroll = false;

    const step = (now: number) => {
      rafId = 0;
      const dt = lastNow ? Math.min((now - lastNow) / 1000, 0.05) : 0.016;
      lastNow = now;

      const maxScroll = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      );
      targetY = Math.max(0, Math.min(maxScroll, targetY));

      const factor = 1 - Math.exp(-dt * 7.5);
      currentY += (targetY - currentY) * factor;

      if (Math.abs(targetY - currentY) < 0.15) {
        currentY = targetY;
      }

      writingScroll = true;
      window.scrollTo({ top: currentY, behavior: 'instant' as ScrollBehavior });
      writingScroll = false;

      if (Math.abs(targetY - currentY) >= 0.15) {
        rafId = window.requestAnimationFrame(step);
      } else {
        lastNow = 0;
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return;
      if (Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
      if (hasScrollableAncestor(e.target, root)) return;

      e.preventDefault();

      let delta = e.deltaY;
      if (e.deltaMode === 1) delta *= 16;
      else if (e.deltaMode === 2) delta *= window.innerHeight;
      delta = Math.max(-220, Math.min(220, delta));

      const maxScroll = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      );
      targetY = Math.max(0, Math.min(maxScroll, targetY + delta));

      if (!rafId) {
        currentY = window.scrollY;
        lastNow = performance.now();
        rafId = window.requestAnimationFrame(step);
      }
    };

    const onNativeScroll = () => {
      if (writingScroll) return;
      if (!rafId) {
        currentY = window.scrollY;
        targetY = window.scrollY;
      } else if (Math.abs(window.scrollY - currentY) > 6) {
        currentY = window.scrollY;
        targetY = window.scrollY;
      }
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('scroll', onNativeScroll, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('scroll', onNativeScroll);
      observer.disconnect();
      root.classList.remove('nt-motion-ready');
    };
  }, []);

  return <div ref={rootRef}>{children}</div>;
}
