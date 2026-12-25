/**
 * @fileoverview Client helpers for private catalog tracking and Upcoming.
 */

export type UpcomingTrackType = 'movie' | 'tv' | 'person';

export interface UpcomingItem {
  type: 'movie' | 'tv';
  id: string | null;
  tmdb_id: number | null;
  title: string;
  poster_url: string | null;
  date: string | null;
  episode: string | null;
  /** Set when this title appears because a person is tracked, not the title. */
  via_person_id?: string | null;
}

/** Person page for a title that is on Upcoming only through a person track. */
export function upcomingViaPersonId(item: UpcomingItem): string | null {
  if (item.via_person_id == null || item.via_person_id === '') {
    return null;
  }
  return item.via_person_id;
}

export interface UpcomingDay {
  date: string;
  items: UpcomingItem[];
}

export interface UpcomingDatedMonth {
  year: number;
  month: number;
}

export interface UpcomingCalendar {
  year: number;
  month: number;
  today: string;
  days: UpcomingDay[];
  tba: UpcomingItem[];
  nearest_dated_year: number | null;
  nearest_dated_month: number | null;
  dated_year_min: number | null;
  dated_year_max: number | null;
  dated_months: UpcomingDatedMonth[];
  degraded: boolean;
}

export interface UpcomingRail {
  items: UpcomingItem[];
  degraded: boolean;
}

type ApiError = { ok: false; status: number; error: string };

function errorForStatus(status: number, fallback: string): string {
  if (status === 401) {
    return 'Sign in to track releases.';
  }
  if (status === 422) {
    return 'Track limit reached.';
  }
  return fallback;
}

/** Fired when a track toggle may change Upcoming calendar or rail. */
export const UPCOMING_TRACKS_CHANGED_EVENT = 'aperture:upcoming-tracks-changed';

export function notifyUpcomingTracksChanged(): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.dispatchEvent(new Event(UPCOMING_TRACKS_CHANGED_EVENT));
}

export async function fetchTrackContains(
  type: UpcomingTrackType,
  id: string,
): Promise<{ ok: true; tracked: boolean } | ApiError> {
  const params = new URLSearchParams({ type, id });
  const res = await fetch(
    `/api/proxy/api/v1/me/upcoming/tracks/contains?${params}`,
    { cache: 'no-store' },
  );
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: errorForStatus(res.status, 'Could not load tracking status.'),
    };
  }
  const body = (await res.json()) as { tracked?: boolean };
  return { ok: true, tracked: Boolean(body.tracked) };
}

export async function trackCatalogTarget(
  type: UpcomingTrackType,
  id: string,
): Promise<{ ok: true } | ApiError> {
  const res = await fetch('/api/proxy/api/v1/me/upcoming/tracks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, id }),
  });
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: errorForStatus(res.status, 'Could not track this release.'),
    };
  }
  notifyUpcomingTracksChanged();
  return { ok: true };
}

export async function untrackCatalogTarget(
  type: UpcomingTrackType,
  id: string,
): Promise<{ ok: true } | ApiError> {
  const params = new URLSearchParams({ type, id });
  const res = await fetch(`/api/proxy/api/v1/me/upcoming/tracks?${params}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: errorForStatus(res.status, 'Could not stop tracking.'),
    };
  }
  notifyUpcomingTracksChanged();
  return { ok: true };
}

export async function fetchUpcomingCalendar(
  year: number,
  month: number,
): Promise<{ ok: true; data: UpcomingCalendar } | ApiError> {
  const params = new URLSearchParams({
    year: String(year),
    month: String(month),
  });
  const res = await fetch(`/api/proxy/api/v1/me/upcoming/calendar?${params}`, {
    cache: 'no-store',
  });
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: errorForStatus(res.status, 'Could not load Upcoming.'),
    };
  }
  return { ok: true, data: (await res.json()) as UpcomingCalendar };
}

export async function fetchUpcomingRail(
  limit = 12,
): Promise<{ ok: true; data: UpcomingRail } | ApiError> {
  const res = await fetch(`/api/proxy/api/v1/me/upcoming/rail?limit=${limit}`, {
    cache: 'no-store',
  });
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: errorForStatus(res.status, 'Could not load Upcoming.'),
    };
  }
  return { ok: true, data: (await res.json()) as UpcomingRail };
}

/** UTC calendar parts for the Upcoming month grid. */
export function utcTodayParts(): { year: number; month: number; day: number } {
  const now = new Date();
  return {
    year: now.getUTCFullYear(),
    month: now.getUTCMonth() + 1,
    day: now.getUTCDate(),
  };
}

export interface UpcomingMonthCell {
  iso: string;
  day: number;
  year: number;
  month: number;
  outside: boolean;
}

function daysInUtcMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function shiftUtcMonth(
  year: number,
  month: number,
  delta: number,
): { year: number; month: number } {
  const next = month + delta;
  if (next < 1) {
    return { year: year - 1, month: 12 };
  }
  if (next > 12) {
    return { year: year + 1, month: 1 };
  }
  return { year, month: next };
}

function isoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Years offered by the Upcoming picker, newest first.
 * The span is the oldest and latest dated tracked titles. The viewed year
 * stays in the list when the calendar is outside that span.
 */
export function upcomingPickerYears(
  viewYear: number,
  datedYearMin: number | null,
  datedYearMax: number | null,
): number[] {
  const latest = Math.max(datedYearMax ?? viewYear, viewYear);
  const earliest = Math.min(datedYearMin ?? viewYear, viewYear);
  const years: number[] = [];
  for (let year = latest; year >= earliest; year -= 1) {
    years.push(year);
  }
  return years;
}

/** True when the picker year-month has at least one dated tracked title. */
export function upcomingMonthHasItems(
  datedMonths: UpcomingDatedMonth[],
  year: number,
  month: number,
): boolean {
  return datedMonths.some((row) => row.year === year && row.month === month);
}

/** Sunday-start month grid, including greyed days from the adjacent months. */
export function buildUpcomingMonthCells(
  year: number,
  month: number,
): UpcomingMonthCell[] {
  const leading = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const count = daysInUtcMonth(year, month);
  const cells: UpcomingMonthCell[] = [];

  if (leading > 0) {
    const prev = shiftUtcMonth(year, month, -1);
    const prevCount = daysInUtcMonth(prev.year, prev.month);
    for (let i = leading - 1; i >= 0; i -= 1) {
      const day = prevCount - i;
      cells.push({
        iso: isoDate(prev.year, prev.month, day),
        day,
        year: prev.year,
        month: prev.month,
        outside: true,
      });
    }
  }

  for (let day = 1; day <= count; day += 1) {
    cells.push({
      iso: isoDate(year, month, day),
      day,
      year,
      month,
      outside: false,
    });
  }

  let nextDay = 1;
  const next = shiftUtcMonth(year, month, 1);
  while (cells.length % 7 !== 0) {
    cells.push({
      iso: isoDate(next.year, next.month, nextDay),
      day: nextDay,
      year: next.year,
      month: next.month,
      outside: true,
    });
    nextDay += 1;
  }

  return cells;
}

export function formatUpcomingMonthLabel(year: number, month: number): string {
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** Day label for a calendar sheet title (`22 January 2027`). */
export function formatUpcomingDayLabel(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (match == null) {
    return iso;
  }
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatUpcomingShortDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (match == null) {
    return iso;
  }
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  return date.toLocaleString('en-US', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}
