import { describe, expect, it } from 'vitest';

import {
  buildUpcomingMonthCells,
  formatUpcomingDayLabel,
  upcomingDialStatus,
  upcomingDialYears,
  upcomingMonthHasItems,
  upcomingMonthIsPast,
  titleReleaseTrackable,
  upcomingCreditPhrase,
  upcomingPersonCreditLine,
  upcomingTbaMovies,
  upcomingTbaShows,
  upcomingYearHasItems,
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

describe('upcomingDialYears', () => {
  it('lists years from the join year through the latest dated year', () => {
    expect(upcomingDialYears(2026, 2028, 2027, 2026)).toEqual([
      2026, 2027, 2028,
    ]);
  });

  it('falls back to the join year and today when nothing dated is tracked', () => {
    expect(upcomingDialYears(2026, null, 2026, 2026)).toEqual([2026]);
  });

  it('keeps a viewed year that sits outside the tracked span', () => {
    expect(upcomingDialYears(2026, 2028, 2025, 2026)).toEqual([
      2025, 2026, 2027, 2028,
    ]);
    expect(upcomingDialYears(2026, 2028, 2031, 2026).at(-1)).toBe(2031);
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

describe('upcomingYearHasItems', () => {
  it('is true only when the year has at least one dated month', () => {
    const datedMonths = [{ year: 2027, month: 1 }];
    expect(upcomingYearHasItems(datedMonths, 2027)).toBe(true);
    expect(upcomingYearHasItems(datedMonths, 2026)).toBe(false);
  });
});

describe('upcomingMonthIsPast', () => {
  it('treats months before the current UTC month as past', () => {
    expect(upcomingMonthIsPast(2026, 11, 2026, 12)).toBe(true);
    expect(upcomingMonthIsPast(2026, 12, 2026, 12)).toBe(false);
    expect(upcomingMonthIsPast(2027, 1, 2026, 12)).toBe(false);
  });
});

describe('upcomingDialStatus', () => {
  const datedMonths = [
    { year: 2027, month: 1 },
    { year: 2027, month: 6 },
  ];

  it('names an empty future month', () => {
    expect(upcomingDialStatus(2027, 5, datedMonths, 2026, 12)).toBe(
      'No upcoming releases in May 2027',
    );
  });

  it('names an empty future year', () => {
    expect(upcomingDialStatus(2026, 12, datedMonths, 2026, 12)).toBe(
      'No upcoming releases in 2026',
    );
  });

  it('stays silent for a past month', () => {
    expect(upcomingDialStatus(2026, 11, datedMonths, 2026, 12)).toBeNull();
  });
});

describe('upcomingPersonCreditLine', () => {
  it('names the followed person and their credit', () => {
    expect(
      upcomingPersonCreditLine({
        type: 'movie',
        id: 'title-1',
        tmdb_id: null,
        title: 'Dune',
        poster_url: null,
        date: '2026-12-31',
        episode: null,
        via_person_id: 'person-1',
        via_person_name: 'Denis Villeneuve',
        via_person_job: 'Director',
        via_person_department: 'Directing',
        via_person_credit_kind: 'crew',
      }),
    ).toBe('Directed by Denis Villeneuve');
  });

  it('uses starring for a cast credit even when a crew job is present', () => {
    expect(
      upcomingPersonCreditLine({
        type: 'movie',
        id: 'title-1',
        tmdb_id: null,
        title: 'The Beekeeper 2',
        poster_url: null,
        date: '2027-01-13',
        episode: null,
        via_person_id: 'person-1',
        via_person_name: 'Jason Statham',
        via_person_job: 'Producer',
        via_person_department: 'Acting',
        via_person_credit_kind: 'cast',
      }),
    ).toBe('Starring Jason Statham');
  });

  it('uses the approved day-sheet phrases for each credit rank', () => {
    const base = {
      type: 'movie' as const,
      id: 'title-1',
      tmdb_id: null,
      title: 'Example',
      poster_url: null,
      date: '2027-01-13',
      episode: null,
      via_person_id: 'person-1',
      via_person_name: 'Alex',
    };
    expect(
      upcomingPersonCreditLine({
        ...base,
        via_person_job: 'Director',
        via_person_department: 'Directing',
        via_person_credit_kind: 'crew',
      }),
    ).toBe('Directed by Alex');
    expect(
      upcomingPersonCreditLine({
        ...base,
        via_person_job: 'Creator',
        via_person_department: 'Creator',
        via_person_credit_kind: 'crew',
      }),
    ).toBe('Created by Alex');
    expect(
      upcomingPersonCreditLine({
        ...base,
        via_person_job: null,
        via_person_department: 'Acting',
        via_person_credit_kind: 'cast',
      }),
    ).toBe('Starring Alex');
    expect(
      upcomingPersonCreditLine({
        ...base,
        via_person_job: 'Writer',
        via_person_department: 'Writing',
        via_person_credit_kind: 'crew',
      }),
    ).toBe('Written by Alex');
    expect(
      upcomingPersonCreditLine({
        ...base,
        via_person_job: 'Producer',
        via_person_department: 'Production',
        via_person_credit_kind: 'crew',
      }),
    ).toBe('Produced by Alex');
    expect(
      upcomingPersonCreditLine({
        ...base,
        via_person_job: 'Editor',
        via_person_department: 'Editing',
        via_person_credit_kind: 'crew',
      }),
    ).toBe('Edited by Alex');
    expect(
      upcomingPersonCreditLine({
        ...base,
        via_person_job: 'Director of Photography',
        via_person_department: 'Camera',
        via_person_credit_kind: 'crew',
      }),
    ).toBe('Shot by Alex');
    expect(
      upcomingPersonCreditLine({
        ...base,
        via_person_job: 'Gaffer',
        via_person_department: 'Lighting',
        via_person_credit_kind: 'crew',
      }),
    ).toBe('Lit by Alex');
    expect(
      upcomingPersonCreditLine({
        ...base,
        via_person_job: 'Original Music Composer',
        via_person_department: 'Sound',
        via_person_credit_kind: 'crew',
      }),
    ).toBe('With sound by Alex');
    expect(
      upcomingPersonCreditLine({
        ...base,
        via_person_job: 'Production Designer',
        via_person_department: 'Art',
        via_person_credit_kind: 'crew',
      }),
    ).toBe('Designed by Alex');
    expect(
      upcomingPersonCreditLine({
        ...base,
        via_person_job: 'Costume Designer',
        via_person_department: 'Costume & Make-Up',
        via_person_credit_kind: 'crew',
      }),
    ).toBe('With costumes and makeup by Alex');
    expect(
      upcomingPersonCreditLine({
        ...base,
        via_person_job: 'Visual Effects Supervisor',
        via_person_department: 'Visual Effects',
        via_person_credit_kind: 'crew',
      }),
    ).toBe('With visual effects by Alex');
    expect(
      upcomingPersonCreditLine({
        ...base,
        via_person_job: 'Assistant Director',
        via_person_department: 'Directing',
        via_person_credit_kind: 'crew',
      }),
    ).toBe('Directed by Alex');
    expect(
      upcomingCreditPhrase({
        ...base,
        via_person_job: null,
        via_person_department: 'Crew',
        via_person_credit_kind: 'crew',
      }),
    ).toBe('with');
  });

  it('returns null for a direct title track', () => {
    expect(
      upcomingPersonCreditLine({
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

describe('upcoming TBA groups', () => {
  const movie = {
    type: 'movie' as const,
    id: 'm1',
    tmdb_id: null,
    title: 'Movie',
    poster_url: null,
    date: null,
    episode: null,
  };
  const show = {
    type: 'tv' as const,
    id: 't1',
    tmdb_id: null,
    title: 'Show',
    poster_url: null,
    date: null,
    episode: null,
  };

  it('splits undated titles into movies and shows', () => {
    expect(upcomingTbaMovies([movie, show])).toEqual([movie]);
    expect(upcomingTbaShows([movie, show])).toEqual([show]);
  });
});

describe('titleReleaseTrackable', () => {
  it('hides movies after release day and keeps undated movies', () => {
    expect(
      titleReleaseTrackable({
        kind: 'movie',
        releaseDate: '2026-12-25',
        today: '2026-12-26',
      }),
    ).toBe(false);
    expect(
      titleReleaseTrackable({
        kind: 'movie',
        releaseDate: '2026-12-26',
        today: '2026-12-26',
      }),
    ).toBe(true);
    expect(
      titleReleaseTrackable({
        kind: 'movie',
        releaseDate: null,
        today: '2026-12-26',
      }),
    ).toBe(true);
  });

  it('hides finished or canceled shows and keeps returning series', () => {
    expect(titleReleaseTrackable({ kind: 'tv', status: 'Ended' })).toBe(false);
    expect(titleReleaseTrackable({ kind: 'tv', status: 'Canceled' })).toBe(
      false,
    );
    expect(
      titleReleaseTrackable({ kind: 'tv', status: 'Returning Series' }),
    ).toBe(true);
  });
});
