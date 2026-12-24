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
      watchlistFailed: true,
      diaryFailed: true,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps newest watchlist and diary pages and caps to the home limits', async () => {
    const watchlistItems = Array.from({ length: 14 }, (_, index) => ({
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
      throw new Error(`unexpected fetch ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const shelves = await fetchHomeSideShelves();
    expect(shelves.watchlistFailed).toBe(false);
    expect(shelves.diaryFailed).toBe(false);
    expect(shelves.watchlist).toHaveLength(HOME_WATCHLIST_LIMIT);
    expect(shelves.diary).toHaveLength(HOME_DIARY_LIMIT);
    expect(shelves.watchlist[0]?.id).toBe('w-0');
    expect(shelves.diary[0]?.id).toBe('d-0');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('marks only the failed shelf when one library request errors', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/v1/me/watchlist')) {
        return jsonResponse({ items: [] });
      }
      return jsonResponse({ detail: 'nope' }, 503);
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchHomeSideShelves()).resolves.toEqual({
      watchlist: [],
      diary: [],
      watchlistFailed: false,
      diaryFailed: true,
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
      watchlistFailed: true,
      diaryFailed: true,
    });
  });
});
