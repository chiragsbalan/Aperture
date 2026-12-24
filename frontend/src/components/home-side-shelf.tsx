'use client';

import Link from 'next/link';
import { useLayoutEffect, useRef, useState } from 'react';

import { StarRating } from '@/components/star-rating';
import { TitleNavPoster } from '@/components/title-nav-poster';
import { formatDiaryDayLabel } from '@/lib/diary';
import type { LibraryContentSummary, WatchEntry } from '@/lib/library';

interface HomeSideShelfProps {
  label: string;
  href: string;
  items: LibraryContentSummary[];
  emptyMessage: string;
}

/** Old fade began at 86% of the half-screen shelf height. */
const FADE_START_RATIO = 0.86;

function halfScreenBudget(shelf: HTMLElement): number {
  const shelfDocTop = shelf.getBoundingClientRect().top + window.scrollY;
  return Math.max(0, window.innerHeight / 2 - shelfDocTop);
}

function measureRows(
  shelf: HTMLElement,
  itemSelector: string,
): { top: number; bottom: number; endIndex: number }[] {
  const items = [...shelf.querySelectorAll<HTMLElement>(itemSelector)];
  const rows: { top: number; bottom: number; endIndex: number }[] = [];
  items.forEach((item, index) => {
    const box = item.getBoundingClientRect();
    const top = Math.round(box.top);
    const last = rows[rows.length - 1];
    if (last != null && last.top === top) {
      last.bottom = Math.max(last.bottom, box.bottom);
      last.endIndex = index;
      return;
    }
    rows.push({ top, bottom: box.bottom, endIndex: index });
  });
  return rows;
}

function visibleCountThroughFadeRow(
  shelf: HTMLElement,
  itemSelector: string,
): number {
  const rows = measureRows(shelf, itemSelector);
  if (rows.length === 0) {
    return 0;
  }
  const shelfTop = shelf.getBoundingClientRect().top;
  const fadeStart = shelfTop + halfScreenBudget(shelf) * FADE_START_RATIO;
  let cutoff = rows[0];
  for (const row of rows) {
    cutoff = row;
    if (row.bottom > fadeStart || row.top >= fadeStart) {
      break;
    }
  }
  return cutoff.endIndex + 1;
}

function useShelfVisibleCount(itemSelector: string, itemCount: number) {
  const shelfRef = useRef<HTMLElement | null>(null);
  const [visibleCount, setVisibleCount] = useState<number | null>(null);

  useLayoutEffect(() => {
    const shelf = shelfRef.current;
    if (shelf == null) {
      return;
    }

    function measure() {
      const node = shelfRef.current;
      if (node == null) {
        return;
      }
      node.classList.add('is-measuring');
      const nextCount = visibleCountThroughFadeRow(node, itemSelector);
      node.classList.remove('is-measuring');
      setVisibleCount(nextCount);
    }

    const wide = window.matchMedia('(min-width: 100rem)');
    measure();
    const frame = window.requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    wide.addEventListener('change', measure);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
      wide.removeEventListener('change', measure);
    };
  }, [itemSelector, itemCount]);

  return { shelfRef, visibleCount };
}

function ShelfSeeMore({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      aria-label={`See more ${label}`}
      className="home-side-shelf-more"
    >
      See more
    </Link>
  );
}

/**
 * Quiet two-across poster shelf for signed-in home. Hidden until the
 * viewport is at least 100rem. Shows complete rows through the poster
 * where the old half-screen fade began, then a See more link.
 */
export function HomeSideShelf({
  label,
  href,
  items,
  emptyMessage,
}: HomeSideShelfProps) {
  const { shelfRef, visibleCount } = useShelfVisibleCount(
    '.home-side-shelf-pair > li',
    items.length,
  );
  const measuring = visibleCount == null;
  return (
    <aside
      ref={shelfRef}
      className="home-side-shelf"
      aria-label={label}
      data-ready={measuring ? undefined : 'true'}
    >
      <Link href={href} className="home-side-shelf-label">
        {label}
      </Link>
      {items.length > 0 ? (
        <>
          <ul className="home-side-shelf-pair" inert={measuring}>
            {items.map((item, index) => {
              const ariaLabel =
                item.year != null
                  ? `${item.title} (${item.year})`
                  : item.title;
              const overflow =
                visibleCount != null && index >= visibleCount;
              return (
                <li
                  key={`${item.type}:${item.id}`}
                  className={
                    overflow ? 'min-w-0 is-shelf-overflow' : 'min-w-0'
                  }
                  inert={overflow}
                >
                  <TitleNavPoster
                    contentId={item.id}
                    kind={item.type}
                    posterUrl={item.poster_url}
                    posterAlt=""
                    ariaLabel={ariaLabel}
                    sizes="72px"
                    className="block min-w-0 overflow-hidden transition hover:opacity-90"
                  />
                </li>
              );
            })}
          </ul>
          <ShelfSeeMore href={href} label={label} />
        </>
      ) : (
        <p className="home-side-shelf-empty">{emptyMessage}</p>
      )}
    </aside>
  );
}

/**
 * Signed-in home diary gutter: compact poster, title, day, and stars.
 * Review text stays on the diary page. Hidden with the other side shelf
 * until the viewport is at least 100rem. Shows complete rows through the
 * entry where the old half-screen fade began, then a See more link.
 */
export function HomeDiaryShelf({
  entries,
  failed = false,
}: {
  entries: WatchEntry[];
  failed?: boolean;
}) {
  const { shelfRef, visibleCount } = useShelfVisibleCount(
    '.home-side-diary-row',
    entries.length,
  );
  const measuring = visibleCount == null;
  return (
    <aside
      ref={shelfRef}
      className="home-side-shelf home-side-shelf-diary"
      aria-label="Diary"
      data-ready={measuring ? undefined : 'true'}
    >
      <Link href="/library/diary" className="home-side-shelf-label">
        Diary
      </Link>
      {failed ? (
        <p className="home-side-shelf-empty">
          Diary is unavailable right now.
        </p>
      ) : entries.length > 0 ? (
        <>
          <ul className="home-side-diary-list" inert={measuring}>
            {entries.map((entry, index) => {
              const dayLabel = formatDiaryDayLabel(entry.watched_at);
              const titleLabel =
                entry.content.year != null
                  ? `${entry.content.title} (${entry.content.year})`
                  : entry.content.title;
              const overflow =
                visibleCount != null && index >= visibleCount;
              return (
                <li
                  key={entry.id}
                  className={
                    overflow
                      ? 'home-side-diary-row is-shelf-overflow'
                      : 'home-side-diary-row'
                  }
                  inert={overflow}
                >
                  <TitleNavPoster
                    contentId={entry.content.id}
                    kind={entry.content.type}
                    posterUrl={entry.content.poster_url}
                    posterAlt=""
                    ariaLabel={titleLabel}
                    sizes="72px"
                    className="home-side-diary-art transition hover:opacity-90"
                  />
                  <div className="home-side-diary-meta">
                    <div className="home-side-diary-line">
                      <p className="home-side-diary-copy text-muted">
                        {entry.content.title}
                      </p>
                      <time
                        dateTime={entry.watched_at}
                        className="home-side-diary-day"
                      >
                        {dayLabel}
                      </time>
                    </div>
                    <div className="home-side-diary-stars">
                      <StarRating rating={entry.rating} />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <ShelfSeeMore href="/library/diary" label="Diary" />
        </>
      ) : (
        <p className="home-side-shelf-empty">Nothing logged yet.</p>
      )}
    </aside>
  );
}

/**
 * Bottom home gutter reserved for a feature that has not shipped.
 * Hidden with the other side shelves until the viewport is at least 100rem.
 */
export function HomeComingSoonShelf({ label }: { label: string }) {
  return (
    <aside className="home-side-shelf" aria-label={label}>
      <p className="home-side-shelf-label">{label}</p>
      <p className="home-side-shelf-empty">Coming soon.</p>
    </aside>
  );
}
