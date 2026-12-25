'use client';

import Link from 'next/link';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { CatalogPoster } from '@/components/catalog-poster';
import { CollectionSheet } from '@/components/collection-sheet';
import { LoadingEllipsis } from '@/components/skeleton';
import { UpcomingItemLink } from '@/components/upcoming-item-link';
import { MOTION_DURATION_MED_MS } from '@/lib/motion';
import {
  buildUpcomingMonthCells,
  fetchUpcomingCalendar,
  formatUpcomingDayLabel,
  formatUpcomingMonthLabel,
  upcomingMonthHasItems,
  upcomingPickerYears,
  utcTodayParts,
  UPCOMING_TRACKS_CHANGED_EVENT,
  type UpcomingCalendar,
  type UpcomingItem,
} from '@/lib/upcoming';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function itemKey(item: UpcomingItem): string {
  if (item.id != null) {
    return `${item.type}:${item.id}`;
  }
  return `${item.type}:tmdb:${item.tmdb_id ?? item.title}`;
}

function UpcomingPoster({ item }: { item: UpcomingItem }) {
  return (
    <div className="upcoming-poster-item">
      <CatalogPoster
        url={item.poster_url}
        alt=""
        sizes="40px"
        emptyLabel="TBA"
        className="upcoming-poster-art"
      />
    </div>
  );
}

function UpcomingYearGrid({
  years,
  selectedYear,
  onPick,
}: {
  years: number[];
  selectedYear: number;
  onPick: (year: number) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [fadeEnd, setFadeEnd] = useState(true);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (scroller == null) {
      return;
    }
    function syncFade() {
      const node = scrollerRef.current;
      if (node == null) {
        return;
      }
      const remaining = node.scrollHeight - node.clientHeight - node.scrollTop;
      setFadeEnd(remaining > 1);
    }
    syncFade();
    scroller.addEventListener('scroll', syncFade, { passive: true });
    const observer = new ResizeObserver(syncFade);
    observer.observe(scroller);
    return () => {
      scroller.removeEventListener('scroll', syncFade);
      observer.disconnect();
    };
  }, [years]);

  return (
    <div
      ref={scrollerRef}
      className={`upcoming-year-scroll${fadeEnd ? ' is-fade-end' : ''}`}
    >
      <div className="upcoming-month-grid">
        {years.map((choice) => {
          const selected = choice === selectedYear;
          return (
            <button
              key={choice}
              type="button"
              className={`btn upcoming-month-choice${selected ? ' is-selected' : ''}`}
              aria-pressed={selected}
              onClick={() => {
                onPick(choice);
              }}
            >
              {choice}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function UpcomingDayRow({ item }: { item: UpcomingItem }) {
  const label = item.episode ? `${item.title} ${item.episode}` : item.title;
  return (
    <li>
      <UpcomingItemLink
        item={item}
        ariaLabel={label}
        sizes="40px"
        className="upcoming-tba-row transition hover:opacity-90"
        posterFrameClassName="upcoming-tba-art"
      >
        <div className="min-w-0">
          <p className="text-sm text-foreground">{item.title}</p>
          {item.episode ? (
            <p className="text-xs text-muted">{item.episode}</p>
          ) : null}
        </div>
      </UpcomingItemLink>
    </li>
  );
}

/**
 * Signed-in Upcoming month grid, Date TBA list, and month/year picker.
 */
export function UpcomingCalendarPage() {
  const today = utcTodayParts();
  const [year, setYear] = useState(today.year);
  const [month, setMonth] = useState(today.month);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(today.year);
  const [pickerStep, setPickerStep] = useState<'year' | 'month'>('year');
  const [pickerSliding, setPickerSliding] = useState(false);
  const pickerSlideTimerRef = useRef<number | null>(null);
  const [status, setStatus] = useState<
    'loading' | 'ready' | 'signed_out' | 'error'
  >('loading');
  const [error, setError] = useState<string | null>(null);
  const [calendar, setCalendar] = useState<UpcomingCalendar | null>(null);
  const [daySheet, setDaySheet] = useState<{
    iso: string;
    items: UpcomingItem[];
  } | null>(null);
  const didAutoJump = useRef(false);

  useEffect(() => {
    return () => {
      if (pickerSlideTimerRef.current != null) {
        window.clearTimeout(pickerSlideTimerRef.current);
      }
    };
  }, []);

  function clearPickerSlide() {
    if (pickerSlideTimerRef.current != null) {
      window.clearTimeout(pickerSlideTimerRef.current);
      pickerSlideTimerRef.current = null;
    }
    setPickerSliding(false);
  }

  function startMonthSlide() {
    clearPickerSlide();
    const reduceMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    if (reduceMotion) {
      return;
    }
    setPickerSliding(true);
    pickerSlideTimerRef.current = window.setTimeout(() => {
      pickerSlideTimerRef.current = null;
      setPickerSliding(false);
    }, MOTION_DURATION_MED_MS);
  }

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setStatus('loading');
      setError(null);
      const result = await fetchUpcomingCalendar(year, month);
      if (cancelled) {
        return;
      }
      if (!result.ok) {
        if (result.status === 401) {
          setStatus('signed_out');
          return;
        }
        setStatus('error');
        setError(result.error);
        return;
      }
      const viewingTodayMonth = year === today.year && month === today.month;
      const nearestYear = result.data.nearest_dated_year;
      const nearestMonth = result.data.nearest_dated_month;
      if (
        !didAutoJump.current &&
        viewingTodayMonth &&
        result.data.days.length === 0 &&
        nearestYear != null &&
        nearestMonth != null &&
        (nearestYear !== year || nearestMonth !== month)
      ) {
        didAutoJump.current = true;
        setYear(nearestYear);
        setMonth(nearestMonth);
        return;
      }
      didAutoJump.current = true;
      setCalendar(result.data);
      setStatus('ready');
    }
    void load();
    function onTracksChanged() {
      void load();
    }
    window.addEventListener(UPCOMING_TRACKS_CHANGED_EVENT, onTracksChanged);
    return () => {
      cancelled = true;
      window.removeEventListener(
        UPCOMING_TRACKS_CHANGED_EVENT,
        onTracksChanged,
      );
    };
  }, [month, today.month, today.year, year]);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, UpcomingItem[]>();
    for (const day of calendar?.days ?? []) {
      map.set(day.date, day.items);
    }
    return map;
  }, [calendar]);

  const monthCells = useMemo(
    () => buildUpcomingMonthCells(year, month),
    [month, year],
  );

  function shiftMonth(delta: number) {
    const next = month + delta;
    if (next < 1) {
      setMonth(12);
      setYear((current) => current - 1);
      return;
    }
    if (next > 12) {
      setMonth(1);
      setYear((current) => current + 1);
      return;
    }
    setMonth(next);
  }

  const monthLabel = formatUpcomingMonthLabel(year, month);
  const todayIso = `${today.year}-${String(today.month).padStart(2, '0')}-${String(today.day).padStart(2, '0')}`;

  if (status === 'signed_out') {
    return (
      <div className="layout-content layout-shell-pad-top pb-16 text-left sm:pb-24">
        <h1 className="type-page-lg text-foreground">Upcoming</h1>
        <p className="mt-6 text-muted">
          Sign in to see tracked releases.{' '}
          <Link href="/login" className="text-foreground underline">
            Log in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="layout-content layout-shell-pad-top pb-16 text-left sm:pb-24">
      <h1 className="type-page-lg text-foreground">Upcoming</h1>
      <div className="upcoming-monthbar">
        <button
          type="button"
          className="upcoming-month-nav"
          onClick={() => {
            shiftMonth(-1);
          }}
        >
          Previous
        </button>
        <button
          type="button"
          className="upcoming-month-pick"
          aria-haspopup="dialog"
          aria-expanded={pickerOpen}
          onClick={() => {
            clearPickerSlide();
            setPickerYear(year);
            setPickerStep('year');
            setPickerOpen(true);
          }}
        >
          {monthLabel}
        </button>
        <button
          type="button"
          className="upcoming-month-nav"
          onClick={() => {
            shiftMonth(1);
          }}
        >
          Next
        </button>
      </div>

      {status === 'loading' ? (
        <div aria-busy="true" className="mt-4">
          <LoadingEllipsis />
        </div>
      ) : null}

      {status === 'error' ? (
        <p className="mt-6 text-[var(--color-danger)]" role="alert">
          {error}
        </p>
      ) : null}

      {status === 'ready' ? (
        <>
          {calendar?.degraded ? (
            <p className="mt-4 text-sm text-muted">
              Some release dates may be incomplete.
            </p>
          ) : null}
          <div className="upcoming-weekdays" aria-hidden>
            {WEEKDAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div
            className="upcoming-grid"
            aria-label={
              (calendar?.days.length ?? 0) === 0
                ? `${monthLabel}, no dated releases`
                : `${monthLabel} tracked releases`
            }
          >
            {monthCells.map((cell) => {
              const items = cell.outside
                ? []
                : (itemsByDate.get(cell.iso) ?? []);
              const isToday = !cell.outside && cell.iso === todayIso;
              const isPast = !cell.outside && cell.iso < todayIso;
              const hasItems = items.length > 0;
              const dayLabel = formatUpcomingDayLabel(cell.iso);
              const cellClass = `upcoming-cell${cell.outside ? ' is-outside' : ''}${isPast ? ' is-past' : ''}${isToday ? ' is-today' : ''}${hasItems ? ' has-items' : ''}`;
              if (cell.outside) {
                return (
                  <div key={cell.iso} className={cellClass} aria-hidden="true">
                    <span className="upcoming-day">{cell.day}</span>
                  </div>
                );
              }
              if (hasItems) {
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    className={cellClass}
                    aria-label={`${dayLabel}: ${items
                      .map((item) =>
                        item.episode
                          ? `${item.title} ${item.episode}`
                          : item.title,
                      )
                      .join(', ')}`}
                    onClick={() => {
                      setDaySheet({ iso: cell.iso, items });
                    }}
                  >
                    <span className="upcoming-day">{cell.day}</span>
                    <div className="upcoming-posters">
                      {items.map((item) => (
                        <UpcomingPoster key={itemKey(item)} item={item} />
                      ))}
                    </div>
                  </button>
                );
              }
              return (
                <div key={cell.iso} className={cellClass} aria-label={dayLabel}>
                  <span className="upcoming-day">{cell.day}</span>
                </div>
              );
            })}
          </div>
          {(calendar?.days.length ?? 0) === 0 ? (
            <p className="mt-4 text-sm text-muted">
              No dated releases this month. Track a movie, show, or person to
              fill the calendar.
            </p>
          ) : null}

          <section
            className="upcoming-tba"
            aria-labelledby="upcoming-tba-heading"
          >
            <div className="flex items-baseline justify-between gap-3 border-b border-[var(--color-border)] pb-2">
              <h2
                id="upcoming-tba-heading"
                className="type-section text-foreground"
              >
                Date TBA
              </h2>
            </div>
            {(calendar?.tba.length ?? 0) === 0 ? (
              <p className="mt-4 text-sm text-muted">
                No tracked titles are waiting on a date.
              </p>
            ) : (
              <ul className="upcoming-tba-list upcoming-tba-columns">
                {calendar?.tba.map((item) => (
                  <UpcomingDayRow key={itemKey(item)} item={item} />
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}

      <CollectionSheet
        open={pickerOpen}
        title={pickerStep === 'year' ? 'Choose year' : 'Choose month'}
        onClose={() => {
          clearPickerSlide();
          setPickerOpen(false);
        }}
      >
        <div
          className={`upcoming-picker-stage${pickerSliding ? ' is-sliding' : ''}`}
        >
          {pickerStep === 'year' || pickerSliding ? (
            <div
              className={`upcoming-picker-pane${
                pickerSliding ? ' is-leaving-left' : ''
              }`}
            >
              <UpcomingYearGrid
                years={upcomingPickerYears(
                  year,
                  calendar?.dated_year_min ?? null,
                  calendar?.dated_year_max ?? null,
                )}
                selectedYear={year}
                onPick={(choice) => {
                  setPickerYear(choice);
                  setPickerStep('month');
                  startMonthSlide();
                }}
              />
            </div>
          ) : null}
          {pickerStep === 'month' ? (
            <div
              className={`upcoming-picker-pane${
                pickerSliding ? ' is-entering-right' : ''
              }`}
            >
              <p className="upcoming-picker-year">{pickerYear}</p>
              <div className="upcoming-month-grid">
                {MONTHS.map((name, index) => {
                  const choice = index + 1;
                  const selected = pickerYear === year && choice === month;
                  const hasItems = upcomingMonthHasItems(
                    calendar?.dated_months ?? [],
                    pickerYear,
                    choice,
                  );
                  return (
                    <button
                      key={name}
                      type="button"
                      className={`btn upcoming-month-choice${
                        selected ? ' is-selected' : ''
                      }${!hasItems && !selected ? ' is-empty' : ''}`}
                      aria-pressed={selected}
                      aria-label={
                        hasItems ? undefined : `${name}, no dated releases`
                      }
                      onClick={() => {
                        setYear(pickerYear);
                        setMonth(choice);
                        clearPickerSlide();
                        setPickerOpen(false);
                      }}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </CollectionSheet>

      <CollectionSheet
        open={daySheet != null}
        title={
          daySheet != null ? formatUpcomingDayLabel(daySheet.iso) : 'Upcoming'
        }
        onClose={() => {
          setDaySheet(null);
        }}
      >
        {daySheet != null ? (
          <ul className="upcoming-tba-list">
            {daySheet.items.map((item) => (
              <UpcomingDayRow key={itemKey(item)} item={item} />
            ))}
          </ul>
        ) : null}
      </CollectionSheet>
    </div>
  );
}
