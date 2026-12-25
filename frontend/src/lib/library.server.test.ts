import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cookieGet = vi.fn();
const headerGet = vi.fn();

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: cookieGet,
  }),
  headers: async () => ({
    get: headerGet,
  }),
}));

import {
  HOME_DIARY_LIMIT,
  HOME_FRIENDS_WATCHING_FETCH_LIMIT,
  HOME_FRIENDS_WATCHING_LIMIT,
  HOME_WATCHLIST_LIMIT,
  fetchHomeSideShelves,
} from './library.server';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('fetchHomeSideShelves', () => {
  beforeEach(() => {
    vi.stubEnv('API_URL', 'http://api.test');
    vi.stubEnv('NODE_ENV', 'test');
    cookieGet.mockReset();
    headerGet.mockReset();
    headerGet.mockReturnValue(null);
    cookieGet.mockImplementation((name: string) =>
      name === 'ap_at' ? { value: 'access-token' } : undefined,
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('returns failed shelves when the access cookie is missing', async () => {
    cookieGet.mockReturnValue(undefined);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchHomeSideShelves()).resolves.toEqual({
      watchlist: [],
      diary: [],
      friendsWatching: [],
      upcoming: [],
      watchlistFailed: true,
      diaryFailed: true,
      friendsWatchingFailed: true,
      upcomingFailed: true,
      upcomingDegraded: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps newest watchlist and diary pages and caps to the home limits', async () => {
    const watchlistItems = Array.from({ length: 26 }, (_, index) => ({
      content: {
        type: 'movie',
        id: `w-${index}`,
        title: `Watch ${index}`,
        year: 2000 + index,
        poster_url: null,
      },
    }));
    const diaryItems = Array.from({ length: 10 }, (_, index) => ({
      id: `d-${index}`,
      watched_at: '2026-03-01',
      rating: 4,
      content: {
        type: 'movie',
        id: `c-${index}`,
        title: `Diary ${index}`,
        year: 1999,
        poster_url: null,
      },
    }));

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/v1/me/watchlist')) {
        expect(url).toContain(`limit=${HOME_WATCHLIST_LIMIT}`);
        return jsonResponse({ items: watchlistItems });
      }
      if (url.includes('/api/v1/me/watch-entries')) {
        expect(url).toContain(`limit=${HOME_DIARY_LIMIT}`);
        return jsonResponse({ items: diaryItems });
      }
      if (url.includes('/api/v1/me/upcoming/rail')) {
        return jsonResponse({ items: [], degraded: false });
      }
      if (url.includes('/api/v1/users/me/following/activity')) {
        expect(url).toContain(`limit=${HOME_FRIENDS_WATCHING_FETCH_LIMIT}`);
        expect(url).toContain('verb=watched');
        expect(url).toContain('verb=rated');
        expect(url).toContain('verb=reviewed');
        return jsonResponse({
          items: [
            { id: 'skip-like', verb: 'liked', content: { id: 'x' } },
            { id: 'skip-no-content', verb: 'watched', content: null },
            ...Array.from({ length: 8 }, (_, index) => ({
              id: `w-${index}`,
              verb:
                index % 3 === 0
                  ? 'watched'
                  : index % 3 === 1
                    ? 'rated'
                    : 'reviewed',
              content: {
                type: 'movie',
                id: `c-${index}`,
                title: `Friend ${index}`,
                year: 2001,
                poster_url: null,
              },
            })),
          ],
        });
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const shelves = await fetchHomeSideShelves();
    expect(shelves.watchlistFailed).toBe(false);
    expect(shelves.diaryFailed).toBe(false);
    expect(shelves.friendsWatchingFailed).toBe(false);
    expect(shelves.upcomingFailed).toBe(false);
    expect(shelves.upcomingDegraded).toBe(false);
    expect(shelves.watchlist).toHaveLength(HOME_WATCHLIST_LIMIT);
    expect(shelves.diary).toHaveLength(HOME_DIARY_LIMIT);
    expect(shelves.friendsWatching).toHaveLength(HOME_FRIENDS_WATCHING_LIMIT);
    expect(shelves.watchlist[0]?.id).toBe('w-0');
    expect(shelves.diary[0]?.id).toBe('d-0');
    expect(shelves.friendsWatching[0]?.id).toBe('w-0');
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('maps upcomingDegraded from a successful rail payload', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/v1/me/watchlist')) {
        return jsonResponse({ items: [] });
      }
      if (url.includes('/api/v1/me/watch-entries')) {
        return jsonResponse({ items: [] });
      }
      if (url.includes('/api/v1/users/me/following/activity')) {
        return jsonResponse({ items: [] });
      }
      if (url.includes('/api/v1/me/upcoming/rail')) {
        return jsonResponse({
          items: [
            {
              type: 'movie',
              id: 'u-1',
              tmdb_id: null,
              title: 'Soon',
              poster_url: null,
              date: '2027-01-15',
              episode: null,
              via_person_id: null,
            },
          ],
          degraded: true,
        });
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const shelves = await fetchHomeSideShelves();
    expect(shelves.upcomingFailed).toBe(false);
    expect(shelves.upcomingDegraded).toBe(true);
    expect(shelves.upcoming).toHaveLength(1);
  });

  it('marks only the failed shelf when one library request errors', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/v1/me/watchlist')) {
        return jsonResponse({ items: [] });
      }
      if (url.includes('/api/v1/users/me/following/activity')) {
        return jsonResponse({ items: [] });
      }
      if (url.includes('/api/v1/me/upcoming/rail')) {
        return jsonResponse({ items: [], degraded: false });
      }
      return jsonResponse({ detail: 'nope' }, 503);
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchHomeSideShelves()).resolves.toEqual({
      watchlist: [],
      diary: [],
      friendsWatching: [],
      upcoming: [],
      watchlistFailed: false,
      diaryFailed: true,
      friendsWatchingFailed: false,
      upcomingFailed: false,
      upcomingDegraded: false,
    });
  });

  it('marks both shelves failed when upstream requests throw', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network');
      }),
    );

    await expect(fetchHomeSideShelves()).resolves.toEqual({
      watchlist: [],
      diary: [],
      friendsWatching: [],
      upcoming: [],
      watchlistFailed: true,
      diaryFailed: true,
      friendsWatchingFailed: true,
      upcomingFailed: true,
      upcomingDegraded: false,
    });
  });
});
