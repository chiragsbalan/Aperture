import { describe, expect, it } from 'vitest';

import {
  buildUpcomingMonthCells,
  formatUpcomingDayLabel,
  upcomingMonthHasItems,
  upcomingPickerYears,
  upcomingViaPersonId,
} from './upcoming';

describe('formatUpcomingDayLabel', () => {
  it('formats an ISO day as day month year', () => {
    expect(formatUpcomingDayLabel('2027-01-22')).toBe('22 January 2027');
  });

  it('returns the original string when the date is not ISO', () => {
    expect(formatUpcomingDayLabel('soon')).toBe('soon');
  });
});

describe('buildUpcomingMonthCells', () => {
  it('fills January 2027 with December and February days', () => {
    const cells = buildUpcomingMonthCells(2027, 1);
    expect(cells).toHaveLength(42);
    expect(cells[0]).toMatchObject({
      iso: '2026-12-27',
      day: 27,
      outside: true,
    });
    expect(cells[5]).toMatchObject({
      iso: '2027-01-01',
      day: 1,
      outside: false,
    });
    expect(cells[35]).toMatchObject({
      iso: '2027-01-31',
      day: 31,
      outside: false,
    });
    expect(cells[41]).toMatchObject({
      iso: '2027-02-06',
      day: 6,
      outside: true,
    });
  });
});

describe('upcomingPickerYears', () => {
  it('lists newest years first from the latest tracked year to the oldest', () => {
    expect(upcomingPickerYears(2027, 2027, 2029)).toEqual([2029, 2028, 2027]);
  });

  it('falls back to the viewed year when nothing dated is tracked', () => {
    expect(upcomingPickerYears(2026, null, null)).toEqual([2026]);
  });

  it('keeps a viewed year that sits outside the tracked span', () => {
    expect(upcomingPickerYears(2026, 2027, 2029)).toEqual([
      2029, 2028, 2027, 2026,
    ]);
    expect(upcomingPickerYears(2031, 2027, 2029)[0]).toBe(2031);
  });
});

describe('upcomingMonthHasItems', () => {
  it('is true only for a year-month that has a dated title', () => {
    const datedMonths = [
      { year: 2027, month: 1 },
      { year: 2027, month: 6 },
    ];
    expect(upcomingMonthHasItems(datedMonths, 2027, 1)).toBe(true);
    expect(upcomingMonthHasItems(datedMonths, 2027, 2)).toBe(false);
    expect(upcomingMonthHasItems(datedMonths, 2026, 1)).toBe(false);
  });
});

describe('upcomingViaPersonId', () => {
  it('returns the person id when the title is person-sourced', () => {
    expect(
      upcomingViaPersonId({
        type: 'movie',
        id: 'title-1',
        tmdb_id: null,
        title: 'Dune',
        poster_url: null,
        date: '2026-12-31',
        episode: null,
        via_person_id: 'person-1',
      }),
    ).toBe('person-1');
  });

  it('returns null for a direct title track', () => {
    expect(
      upcomingViaPersonId({
        type: 'movie',
        id: 'title-1',
        tmdb_id: null,
        title: 'Dune',
        poster_url: null,
        date: '2026-12-31',
        episode: null,
      }),
    ).toBeNull();
  });
});
