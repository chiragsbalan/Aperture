'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';

const MIN_FIT = 0.42;
const FIT_STEPS = 14;
const FIT_EPSILON_PX = 0.5;

function posterFrame(copy: HTMLElement): HTMLElement | null {
  const link = copy.closest('.home-featured-link');
  if (link == null) {
    return null;
  }
  const art = link.querySelector('.home-featured-art');
  const host =
    art instanceof HTMLElement
      ? art
      : link.querySelector('[data-title-poster]');
  if (!(host instanceof HTMLElement)) {
    return null;
  }
  const frame = host.querySelector(':scope > div');
  return frame instanceof HTMLElement ? frame : host;
}

function fitsPoster(copy: HTMLElement, poster: HTMLElement): boolean {
  const posterBottom = poster.getBoundingClientRect().bottom;
  const last = copy.lastElementChild;
  const copyBottom =
    last != null
      ? last.getBoundingClientRect().bottom
      : copy.getBoundingClientRect().bottom;
  return copyBottom <= posterBottom + FIT_EPSILON_PX;
}

function searchFit(
  copy: HTMLElement,
  poster: HTMLElement,
  property: '--home-featured-title-fit' | '--home-featured-meta-fit',
): void {
  copy.style.setProperty(property, '1');
  if (fitsPoster(copy, poster)) {
    return;
  }

  let low = MIN_FIT;
  let high = 1;
  let best = MIN_FIT;
  for (let step = 0; step < FIT_STEPS; step += 1) {
    const mid = (low + high) / 2;
    copy.style.setProperty(property, mid.toFixed(3));
    if (fitsPoster(copy, poster)) {
      best = mid;
      low = mid;
    } else {
      high = mid;
    }
  }
  copy.style.setProperty(property, best.toFixed(3));
}

function applyFit(copy: HTMLElement, poster: HTMLElement): void {
  copy.style.setProperty('--home-featured-title-fit', '1');
  copy.style.setProperty('--home-featured-meta-fit', '1');
  if (fitsPoster(copy, poster)) {
    return;
  }
  searchFit(copy, poster, '--home-featured-title-fit');
  if (!fitsPoster(copy, poster)) {
    searchFit(copy, poster, '--home-featured-meta-fit');
  }
}

/**
 * Scales featured title, year, and tagline so the tagline stays inside
 * the poster height.
 */
export function HomeFeaturedCopy({ children }: { children: ReactNode }) {
  const copyRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const copy = copyRef.current;
    if (copy == null) {
      return;
    }
    const poster = posterFrame(copy);
    if (poster == null) {
      return;
    }

    let frame = 0;
    const schedule = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        applyFit(copy, poster);
      });
    };

    schedule();
    const observer = new ResizeObserver(schedule);
    observer.observe(poster);
    const link = copy.closest('.home-featured-link');
    if (link != null) {
      observer.observe(link);
    }
    window.addEventListener('resize', schedule);
    void document.fonts.ready.then(schedule);

    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', schedule);
    };
  }, []);

  return (
    <div ref={copyRef} className="home-featured-copy">
      {children}
    </div>
  );
}
