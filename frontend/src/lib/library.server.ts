/**
 * @fileoverview RSC-only library fetches for signed-in home shelves.
 */

import { cookies, headers } from 'next/headers';

import { upstreamApiBaseUrl } from '@/lib/api';
import { accessCookieName } from '@/lib/auth-cookies';
import { UPSTREAM_FETCH_TIMEOUT_MS } from '@/lib/bff-proxy';
import { fetchTopMovies, fetchTopTvShows } from '@/lib/catalog';
import type {
  HomePlaceholderTitle,
  LibraryContentSummary,
  SystemListResponse,
  WatchEntriesPage,
  WatchEntry,
} from '@/lib/library';
import {
  applyTrustedClientIpHeaders,
  clientIpFromForwardedFor,
} from '@/lib/trusted-client-headers';

const HOME_WATCHLIST_LIMIT = 12;
const HOME_DIARY_LIST = 8;
const HOME_PLACEHOLDER_MOVIE_LIMIT = 12;
const HOME_PLACEHOLDER_TV_LIMIT = 8;
export const HOME_RECOMMENDED_PLACEHOLDER_LIMIT = 12;
export const HOME_FOLLOWING_PLACEHOLDER_LIMIT = 8;

export interface HomeSideShelves {
  watchlist: LibraryContentSummary[];
  diary: WatchEntry[];
  recommended: HomePlaceholderTitle[];
  following: HomePlaceholderTitle[];
}

const EMPTY_SHELVES: HomeSideShelves = {
  watchlist: [],
  diary: [],
  recommended: [],
  following: [],
};

function toPlaceholderTitle(
  item: { tmdb_id: number; title: string; year: number | null; poster_url: string },
  kind: 'movie' | 'tv',
): HomePlaceholderTitle {
  return {
    tmdbId: item.tmdb_id,
    kind,
    title: item.title,
    year: item.year,
    posterUrl: item.poster_url,
  };
}

async function libraryUpstreamHeaders(access: string): Promise<Headers> {
  const requestHeaders = new Headers({
    Accept: 'application/json',
    Authorization: `Bearer ${access}`,
  });
  const incoming = await headers();
  applyTrustedClientIpHeaders(
    requestHeaders,
    clientIpFromForwardedFor(incoming.get('x-forwarded-for')),
  );
  return requestHeaders;
}

async function fetchLibraryJson<T>(
  path: string,
  access: string,
): Promise<T | null> {
  let base: string;
  try {
    base = upstreamApiBaseUrl();
  } catch {
    return null;
  }

  try {
    const res = await fetch(`${base}${path}`, {
      cache: 'no-store',
      headers: await libraryUpstreamHeaders(access),
      signal: AbortSignal.timeout(UPSTREAM_FETCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      await res.text().catch(() => undefined);
      return null;
    }
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** Newest watchlist titles and diary logs for the signed-in home gutters. */
export async function fetchHomeSideShelves(): Promise<HomeSideShelves> {
  const jar = await cookies();
  const access = jar.get(accessCookieName())?.value;
  if (!access) {
    return EMPTY_SHELVES;
  }

  const [watchlist, diary, movies, shows] = await Promise.all([
    fetchLibraryJson<SystemListResponse>(
      `/api/v1/me/watchlist?page=1&limit=${HOME_WATCHLIST_LIMIT}`,
      access,
    ),
    fetchLibraryJson<WatchEntriesPage>(
      `/api/v1/me/watch-entries?page=1&limit=${HOME_DIARY_LIST}`,
      access,
    ),
    fetchTopMovies(HOME_PLACEHOLDER_MOVIE_LIMIT, { accessToken: access }),
    fetchTopTvShows(HOME_PLACEHOLDER_TV_LIMIT, { accessToken: access }),
  ]);

  const recommended = movies.items
    .slice(0, HOME_RECOMMENDED_PLACEHOLDER_LIMIT)
    .map((item) => toPlaceholderTitle(item, 'movie'));
  const following = [
    ...shows.items.map((item) => toPlaceholderTitle(item, 'tv')),
    ...movies.items
      .slice(HOME_RECOMMENDED_PLACEHOLDER_LIMIT)
      .map((item) => toPlaceholderTitle(item, 'movie')),
  ].slice(0, HOME_FOLLOWING_PLACEHOLDER_LIMIT);

  return {
    watchlist: (watchlist?.items ?? [])
      .slice(0, HOME_WATCHLIST_LIMIT)
      .map((item) => item.content),
    diary: (diary?.items ?? []).slice(0, HOME_DIARY_LIST),
    recommended,
    following,
  };
}
