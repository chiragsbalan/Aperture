/**
 * @fileoverview Client helpers for private catalog tracking and Upcoming.
 */

import { creditPhraseForProfession } from '@/lib/person-filmography-heading';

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
  via_person_name?: string | null;
  via_person_job?: string | null;
  via_person_department?: string | null;
  via_person_credit_kind?: string | null;
}

export interface UpcomingPerson {
  id: string;
  name: string;
  profile_url: string | null;
  items: UpcomingItem[];
}

const UPCOMING_PHRASE_BY_JOB: Record<string, string> = {
  Director: 'directed by',
  'Co-Director': 'directed by',
  Creator: 'created by',
  'Series Creator': 'created by',
  Writer: 'written by',
  Screenplay: 'written by',
  Teleplay: 'written by',
  Story: 'written by',
  Producer: 'produced by',
  'Executive Producer': 'produced by',
  'Co-Producer': 'produced by',
  'Co-Executive Producer': 'produced by',
  Editor: 'edited by',
  'Director of Photography': 'shot by',
  Cinematographer: 'shot by',
  'Production Designer': 'designed by',
  Gaffer: 'lit by',
  'Original Music Composer': 'with sound by',
  'Costume Designer': 'with costumes and makeup by',
  'Visual Effects Supervisor': 'with visual effects by',
};

const UPCOMING_PHRASE_BY_DEPARTMENT: Record<string, string> = {
  Directing: 'directed by',
  Creator: 'created by',
  Acting: 'starring',
  Writing: 'written by',
  Production: 'produced by',
  Editing: 'edited by',
  Camera: 'shot by',
  Lighting: 'lit by',
  Sound: 'with sound by',
  Art: 'designed by',
  'Costume & Make-Up': 'with costumes and makeup by',
  'Visual Effects': 'with visual effects by',
};

/** Phrase for the Upcoming day-sheet credit line. */
export function upcomingCreditPhrase(item: UpcomingItem): string {
  if (
    item.via_person_credit_kind === 'cast' ||
    item.via_person_department === 'Acting'
  ) {
    return 'starring';
  }
  const job = item.via_person_job?.trim() ?? '';
  if (job !== '' && UPCOMING_PHRASE_BY_JOB[job] != null) {
    return UPCOMING_PHRASE_BY_JOB[job];
  }
  const department = item.via_person_department?.trim() ?? '';
  if (department !== '' && UPCOMING_PHRASE_BY_DEPARTMENT[department] != null) {
    return UPCOMING_PHRASE_BY_DEPARTMENT[department];
  }
  const phrase = creditPhraseForProfession(
    item.via_person_job,
    item.via_person_department,
    item.via_person_credit_kind,
  );
  return phrase === 'crew' ? 'with' : phrase;
}

/** Credit line for a title that landed on Upcoming through a followed person. */
export function upcomingPersonCreditLine(item: UpcomingItem): string | null {
  const name = item.via_person_name?.trim() ?? '';
  if (name === '') {
    return null;
  }
  const phrase = upcomingCreditPhrase(item);
  const label = `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)}`;
  return `${label} ${name}`;
}

export function upcomingTbaMovies(items: UpcomingItem[]): UpcomingItem[] {
  return items.filter((item) => item.type === 'movie');
}

export function upcomingTbaShows(items: UpcomingItem[]): UpcomingItem[] {
  return items.filter((item) => item.type === 'tv');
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
  people: UpcomingPerson[];
  nearest_dated_year: number | null;
  nearest_dated_month: number | null;
  dated_year_min: number | null;
  dated_year_max: number | null;
  dated_months: UpcomingDatedMonth[];
  joined_year: number;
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

/** UTC today as `YYYY-MM-DD`, matching Upcoming assembly. */
export function utcTodayIsoDate(): string {
  const today = utcTodayParts();
  const month = String(today.month).padStart(2, '0');
  const day = String(today.day).padStart(2, '0');
  return `${today.year}-${month}-${day}`;
}

const ENDED_TV_STATUSES = new Set(['ended', 'canceled', 'cancelled']);

/**
 * Title-page Track release is only useful while a date can still land.
 * Movies hide after release day. TV hides when the series is finished.
 */
export function titleReleaseTrackable({
  kind,
  releaseDate,
  status,
  today = utcTodayIsoDate(),
}: {
  kind: 'movie' | 'tv';
  releaseDate?: string | null;
  status?: string | null;
  today?: string;
}): boolean {
  if (kind === 'tv') {
    const normalized = status?.trim().toLowerCase() ?? '';
    return !ENDED_TV_STATUSES.has(normalized);
  }
  if (releaseDate == null || releaseDate === '') {
    return true;
  }
  return releaseDate >= today;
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
 * Years offered by the Upcoming dial, oldest first.
 * The span runs from the join year through the latest dated tracked year.
 * The viewed year stays in the list when the calendar is outside that span.
 */
export function upcomingDialYears(
  joinYear: number,
  datedYearMax: number | null,
  viewYear: number,
  todayYear: number,
): number[] {
  const earliest = Math.min(joinYear, viewYear);
  const latest = Math.max(datedYearMax ?? todayYear, viewYear, joinYear);
  const years: number[] = [];
  for (let year = earliest; year <= latest; year += 1) {
    years.push(year);
  }
  return years;
}

/** True when the year-month is before the current UTC month. */
export function upcomingMonthIsPast(
  year: number,
  month: number,
  todayYear: number,
  todayMonth: number,
): boolean {
  return year < todayYear || (year === todayYear && month < todayMonth);
}

/** True when any dated tracked title falls in the year. */
export function upcomingYearHasItems(
  datedMonths: UpcomingDatedMonth[],
  year: number,
): boolean {
  return datedMonths.some((row) => row.year === year);
}

/**
 * Status copy for an empty Upcoming dial selection.
 * Past months stay silent. Empty years and months get a short line.
 */
export function upcomingDialStatus(
  year: number,
  month: number,
  datedMonths: UpcomingDatedMonth[],
  todayYear: number,
  todayMonth: number,
): string | null {
  if (upcomingMonthIsPast(year, month, todayYear, todayMonth)) {
    return null;
  }
  if (!upcomingYearHasItems(datedMonths, year)) {
    return `No upcoming releases in ${year}`;
  }
  if (!upcomingMonthHasItems(datedMonths, year, month)) {
    const monthLabel = new Date(Date.UTC(year, month - 1, 1)).toLocaleString(
      'en-US',
      { month: 'long', timeZone: 'UTC' },
    );
    return `No upcoming releases in ${monthLabel} ${year}`;
  }
  return null;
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
