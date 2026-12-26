'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { CatalogPoster } from '@/components/catalog-poster';
import { CollectionSheet } from '@/components/collection-sheet';
import { LoadingEllipsis } from '@/components/skeleton';
import { UpcomingItemLink } from '@/components/upcoming-item-link';
import { UpcomingMonthDial } from '@/components/upcoming-month-dial';
import {
  buildUpcomingMonthCells,
  fetchUpcomingCalendar,
  formatUpcomingDayLabel,
  formatUpcomingMonthLabel,
  upcomingDialYears,
  upcomingPersonCreditLine,
  upcomingTbaMovies,
  upcomingTbaShows,
  utcTodayParts,
  UPCOMING_TRACKS_CHANGED_EVENT,
  type UpcomingCalendar,
  type UpcomingItem,
  type UpcomingPerson,
} from '@/lib/upcoming';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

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

function UpcomingDayRow({
  item,
  showDate = false,
  showCredit = true,
}: {
  item: UpcomingItem;
  showDate?: boolean;
  showCredit?: boolean;
}) {
  const credit = showCredit ? upcomingPersonCreditLine(item) : null;
  const dateLabel =
    showDate && item.date != null && item.date !== ''
      ? formatUpcomingDayLabel(item.date)
      : showDate
        ? 'Date TBA'
        : null;
  const label = [item.title, credit, item.episode, dateLabel]
    .filter((part) => part != null && part !== '')
    .join(', ');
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
          {credit ? <p className="text-xs text-muted">{credit}</p> : null}
          {item.episode ? (
            <p className="text-xs text-muted">{item.episode}</p>
          ) : null}
          {dateLabel ? <p className="text-xs text-muted">{dateLabel}</p> : null}
        </div>
      </UpcomingItemLink>
    </li>
  );
}

function UpcomingTbaChevron({ collapsed }: { collapsed: boolean }) {
  return (
    <svg
      className={`upcoming-tba-chevron${collapsed ? ' is-collapsed' : ''}`}
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

function UpcomingTbaGroup({
  heading,
  headingId,
  headingLevel = 'h3',
  className,
  defaultOpen = false,
  empty = false,
  children,
}: {
  heading: string;
  headingId: string;
  headingLevel?: 'h2' | 'h3';
  className?: string;
  defaultOpen?: boolean;
  empty?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = `${headingId}-panel`;
  const HeadingTag = headingLevel;
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  return (
    <div
      className={`${className ?? 'upcoming-tba-group'}${empty ? ' is-empty' : ''}`}
    >
      <div className="flex items-baseline justify-between gap-3 border-b border-[var(--color-border)] pb-2">
        <HeadingTag
          id={headingId}
          className={`type-section min-w-0 flex-1 ${empty ? 'text-muted' : 'text-foreground'}`}
        >
          <button
            ref={toggleRef}
            type="button"
            className="upcoming-tba-toggle"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => {
              const panel = panelRef.current;
              const active = document.activeElement;
              if (
                open &&
                panel != null &&
                active instanceof Node &&
                panel.contains(active)
              ) {
                toggleRef.current?.focus();
              }
              setOpen((value) => !value);
            }}
          >
            <UpcomingTbaChevron collapsed={!open} />
            <span>{heading}</span>
          </button>
        </HeadingTag>
      </div>
      <div
        ref={panelRef}
        id={panelId}
        className={`upcoming-tba-panel${open ? '' : ' is-collapsed'}`}
        inert={!open}
      >
        <div className="upcoming-tba-panel-inner">{children}</div>
      </div>
    </div>
  );
}

function UpcomingTbaEmpty() {
  return <p className="mt-3 text-sm text-muted">Nothing to see here.</p>;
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
  const [pickerMonth, setPickerMonth] = useState(today.month);
  const [status, setStatus] = useState<
    'loading' | 'ready' | 'signed_out' | 'error'
  >('loading');
  const [error, setError] = useState<string | null>(null);
  const [calendar, setCalendar] = useState<UpcomingCalendar | null>(null);
  const [daySheet, setDaySheet] = useState<{
    iso: string;
    items: UpcomingItem[];
  } | null>(null);
  const [personSheet, setPersonSheet] = useState<UpcomingPerson | null>(null);
  const didAutoJump = useRef(false);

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
  const tbaMovies = upcomingTbaMovies(calendar?.tba ?? []);
  const tbaShows = upcomingTbaShows(calendar?.tba ?? []);
  const tbaPeople = calendar?.people ?? [];
  const hasMovies = tbaMovies.length > 0;
  const hasShows = tbaShows.length > 0;
  const hasPeople = tbaPeople.length > 0;

  if (status === 'signed_out') {
    return (
      <div className="layout-content pb-16 text-left sm:pb-24">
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
    <div className="layout-content pb-16 text-left sm:pb-24">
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
            setPickerYear(year);
            setPickerMonth(month);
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
            <UpcomingTbaGroup
              heading="Movies"
              headingId="upcoming-tba-movies"
              empty={!hasMovies}
            >
              {hasMovies ? (
                <ul
                  className="upcoming-tba-list upcoming-tba-columns"
                  aria-labelledby="upcoming-tba-movies"
                >
                  {tbaMovies.map((item) => (
                    <UpcomingDayRow key={itemKey(item)} item={item} />
                  ))}
                </ul>
              ) : (
                <UpcomingTbaEmpty />
              )}
            </UpcomingTbaGroup>
            <UpcomingTbaGroup
              heading="Shows"
              headingId="upcoming-tba-shows"
              empty={!hasShows}
            >
              {hasShows ? (
                <ul
                  className="upcoming-tba-list upcoming-tba-columns"
                  aria-labelledby="upcoming-tba-shows"
                >
                  {tbaShows.map((item) => (
                    <UpcomingDayRow key={itemKey(item)} item={item} />
                  ))}
                </ul>
              ) : (
                <UpcomingTbaEmpty />
              )}
            </UpcomingTbaGroup>
            <UpcomingTbaGroup
              heading="People"
              headingId="upcoming-people-heading"
              empty={!hasPeople}
            >
              {hasPeople ? (
                <ul
                  className="upcoming-tba-list upcoming-tba-columns"
                  aria-labelledby="upcoming-people-heading"
                >
                  {tbaPeople.map((person) => (
                    <li key={person.id}>
                      <button
                        type="button"
                        className="upcoming-tba-row transition hover:opacity-90"
                        onClick={() => {
                          setPersonSheet(person);
                        }}
                      >
                        <div className="upcoming-tba-art">
                          <CatalogPoster
                            url={person.profile_url}
                            alt=""
                            sizes="40px"
                            emptyLabel="TBA"
                          />
                        </div>
                        <p className="min-w-0 text-sm text-foreground">
                          {person.name}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <UpcomingTbaEmpty />
              )}
            </UpcomingTbaGroup>
          </section>
        </>
      ) : null}

      <CollectionSheet
        open={pickerOpen}
        title="Upcoming month"
        hideHeader
        onClose={() => {
          setPickerOpen(false);
        }}
        footer={
          <button
            type="button"
            className="btn btn-block"
            onClick={() => {
              setYear(pickerYear);
              setMonth(pickerMonth);
              setPickerOpen(false);
            }}
          >
            Search
          </button>
        }
      >
        <UpcomingMonthDial
          years={upcomingDialYears(
            calendar?.joined_year ?? today.year,
            calendar?.dated_year_max ?? null,
            year,
            today.year,
          )}
          year={pickerYear}
          month={pickerMonth}
          datedMonths={calendar?.dated_months ?? []}
          todayYear={today.year}
          todayMonth={today.month}
          onYearChange={setPickerYear}
          onMonthChange={setPickerMonth}
        />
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

      <CollectionSheet
        open={personSheet != null}
        title={personSheet != null ? personSheet.name : 'Upcoming'}
        onClose={() => {
          setPersonSheet(null);
        }}
      >
        {personSheet != null ? (
          personSheet.items.length > 0 ? (
            <ul className="upcoming-tba-list">
              {personSheet.items.map((item) => (
                <UpcomingDayRow
                  key={itemKey(item)}
                  item={item}
                  showDate
                  showCredit={false}
                />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">No upcoming titles yet.</p>
          )
        ) : null}
      </CollectionSheet>
    </div>
  );
}
