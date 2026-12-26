'use client';

import { useEffect } from 'react';

import {
  consumeTitlePosterHistoryDirection,
  installTitlePosterHistoryTracker,
  isTitleDetailPath,
} from '@/lib/title-poster-history';
import {
  TITLE_POSTER_DATA_ATTR,
  TITLE_POSTER_MORPH_MS,
  findTitlePosterElement,
  peekLastTitlePosterMorph,
  peekTitlePosterHeroSnapshot,
  peekTitlePosterSourceRect,
  type TitlePosterHeroSnapshot,
} from '@/lib/title-poster-morph';

const MORPH_FIND_MAX_FRAMES = 16;

/**
 * Browser Back/Forward skip React View Transitions (sync history restore).
 * Back FLIPs the detail hero onto the list poster. Forward replays the
 * list→hero flight from the remembered source rect.
 */
export function TitlePosterBackMorph() {
  useEffect(() => {
    installTitlePosterHistoryTracker();

    function prefersReducedMotion(): boolean {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    function runFlip(
      snapshot: TitlePosterHeroSnapshot,
      target: HTMLElement,
    ): void {
      const to = target.getBoundingClientRect();
      if (to.width < 1 || to.height < 1) {
        return;
      }

      const from = snapshot.rect;
      const clone = document.createElement('div');
      clone.setAttribute('aria-hidden', 'true');
      clone.style.cssText = [
        'position:fixed',
        `top:${from.top}px`,
        `left:${from.left}px`,
        `width:${from.width}px`,
        `height:${from.height}px`,
        'margin:0',
        'padding:0',
        'border-radius:var(--radius-sm)',
        'overflow:hidden',
        'z-index:9999',
        'pointer-events:none',
        'box-shadow:var(--elev-poster)',
        'transform-origin:top left',
        'will-change:transform',
      ].join(';');

      if (snapshot.posterUrl) {
        const img = document.createElement('img');
        img.src = snapshot.posterUrl;
        img.alt = '';
        img.draggable = false;
        img.style.cssText =
          'width:100%;height:100%;object-fit:cover;object-position:top;display:block';
        clone.appendChild(img);
      } else {
        clone.style.background = 'var(--color-bg-elevated)';
      }

      const previousOpacity = target.style.opacity;
      target.style.opacity = '0';
      document.body.appendChild(clone);

      const deltaX = to.left - from.left;
      const deltaY = to.top - from.top;
      const scaleX = to.width / from.width;
      const scaleY = to.height / from.height;

      const animation = clone.animate(
        [
          { transform: 'translate(0px, 0px) scale(1, 1)' },
          {
            transform: `translate(${deltaX}px, ${deltaY}px) scale(${scaleX}, ${scaleY})`,
          },
        ],
        {
          duration: TITLE_POSTER_MORPH_MS,
          easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
          fill: 'forwards',
        },
      );

      const finish = () => {
        clone.remove();
        target.style.opacity = previousOpacity;
      };

      animation.finished.then(finish).catch(finish);
    }

    function findHeroPoster(): HTMLElement | null {
      return document.querySelector<HTMLElement>(
        `.catalog-detail-hero [${TITLE_POSTER_DATA_ATTR}]`,
      );
    }

    function runBackMorph(): void {
      if (prefersReducedMotion()) {
        return;
      }

      const snapshot = peekTitlePosterHeroSnapshot();
      if (
        snapshot == null ||
        snapshot.rect.width < 1 ||
        snapshot.rect.height < 1
      ) {
        return;
      }

      let attempts = 0;
      const tryFind = (): void => {
        const onTitle = isTitleDetailPath(window.location.pathname);
        const target = onTitle
          ? findHeroPoster()
          : findTitlePosterElement(snapshot.contentId);
        if (target != null) {
          const to = target.getBoundingClientRect();
          if (to.width >= 1 && to.height >= 1) {
            runFlip(snapshot, target);
            return;
          }
        }
        attempts += 1;
        if (attempts >= MORPH_FIND_MAX_FRAMES) {
          return;
        }
        window.requestAnimationFrame(tryFind);
      };
      tryFind();
    }

    function runForwardMorph(): void {
      if (prefersReducedMotion()) {
        return;
      }

      const source = peekTitlePosterSourceRect();
      const arm = peekLastTitlePosterMorph();
      const snapshot = peekTitlePosterHeroSnapshot();
      const posterUrl = arm?.posterUrl ?? snapshot?.posterUrl ?? null;
      const from = source?.rect ?? null;
      if (from == null || from.width < 1 || from.height < 1) {
        return;
      }

      let attempts = 0;
      const tryLand = (): void => {
        const hero = findHeroPoster();
        if (hero != null) {
          const to = hero.getBoundingClientRect();
          if (to.width >= 1 && to.height >= 1) {
            runFlip(
              {
                contentId: arm?.contentId ?? source?.contentId ?? '',
                posterUrl,
                alt: arm?.alt ?? snapshot?.alt ?? '',
                rect: from,
              },
              hero,
            );
            return;
          }
        }
        attempts += 1;
        if (attempts < MORPH_FIND_MAX_FRAMES) {
          window.requestAnimationFrame(tryLand);
        }
      };
      tryLand();
    }

    function onPopState(): void {
      const direction = consumeTitlePosterHistoryDirection();
      // Next restores the route inside this same popstate turn.
      window.setTimeout(() => {
        const onTitle = isTitleDetailPath(window.location.pathname);
        if (direction === 'forward' && onTitle) {
          runForwardMorph();
          return;
        }
        if (direction === 'forward' && !onTitle) {
          runBackMorph();
          return;
        }
        if (onTitle) {
          const snapshot = peekTitlePosterHeroSnapshot();
          const hero = findHeroPoster();
          const heroId = hero?.getAttribute(TITLE_POSTER_DATA_ATTR);
          if (
            snapshot != null &&
            heroId != null &&
            heroId !== snapshot.contentId
          ) {
            runBackMorph();
            return;
          }
          runForwardMorph();
          return;
        }
        runBackMorph();
      }, 40);
    }

    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  return null;
}
