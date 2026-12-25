/**
 * @fileoverview RSC-only library fetches for signed-in home shelves.
 */

import { cookies, headers } from 'next/headers';

import { upstreamApiBaseUrl } from '@/lib/api';
import { accessCookieName } from '@/lib/auth-cookies';
import { UPSTREAM_FETCH_TIMEOUT_MS } from '@/lib/bff-proxy';
import type { ActivityEvent, ActivityPage } from '@/lib/activity';
import type {
  LibraryContentSummary,
  SystemListResponse,
  WatchEntriesPage,
  WatchEntry,
} from '@/lib/library';
import type { UpcomingItem, UpcomingRail } from '@/lib/upcoming';
import {
  applyTrustedClientIpHeaders,
  clientIpFromForwardedFor,
} from '@/lib/trusted-client-headers';

export const HOME_WATCHLIST_LIMIT = 24;
export const HOME_DIARY_LIMIT = 8;
export const HOME_FRIENDS_WATCHING_LIMIT = 6;
export const HOME_UPCOMING_LIMIT = 12;
/** Over-fetch so hydrate drops still leave a full rail of six. */
export const HOME_FRIENDS_WATCHING_FETCH_LIMIT = 18;

function isHomeFriendLog(item: ActivityEvent): boolean {
  return (
    (item.verb === 'watched' ||
      item.verb === 'rated' ||
      item.verb === 'reviewed') &&
    item.content != null
  );
}

export interface HomeSideShelves {
  watchlist: LibraryContentSummary[];
  diary: WatchEntry[];
  friendsWatching: ActivityEvent[];
  upcoming: UpcomingItem[];
  watchlistFailed: boolean;
  diaryFailed: boolean;
  friendsWatchingFailed: boolean;
  upcomingFailed: boolean;
  upcomingDegraded: boolean;
}

const FAILED_SHELVES: HomeSideShelves = {
  watchlist: [],
  diary: [],
  friendsWatching: [],
  upcoming: [],
  watchlistFailed: true,
  diaryFailed: true,
  friendsWatchingFailed: true,
  upcomingFailed: true,
  upcomingDegraded: false,
};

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

/** Newest watchlist, diary, and friend-log shelves for signed-in home. */
export async function fetchHomeSideShelves(): Promise<HomeSideShelves> {
  const jar = await cookies();
  const access = jar.get(accessCookieName())?.value;
  if (!access) {
    return FAILED_SHELVES;
  }

  const [watchlist, diary, friendsWatching, upcoming] = await Promise.all([
    fetchLibraryJson<SystemListResponse>(
      `/api/v1/me/watchlist?page=1&limit=${HOME_WATCHLIST_LIMIT}`,
      access,
    ),
    fetchLibraryJson<WatchEntriesPage>(
      `/api/v1/me/watch-entries?page=1&limit=${HOME_DIARY_LIMIT}`,
      access,
    ),
    fetchLibraryJson<ActivityPage>(
      `/api/v1/users/me/following/activity?limit=${HOME_FRIENDS_WATCHING_FETCH_LIMIT}&verb=watched&verb=rated&verb=reviewed`,
      access,
    ),
    fetchLibraryJson<UpcomingRail>(
      `/api/v1/me/upcoming/rail?limit=${HOME_UPCOMING_LIMIT}`,
      access,
    ),
  ]);

  return {
    watchlist: (watchlist?.items ?? [])
      .slice(0, HOME_WATCHLIST_LIMIT)
      .map((item) => item.content),
    diary: (diary?.items ?? []).slice(0, HOME_DIARY_LIMIT),
    friendsWatching: (friendsWatching?.items ?? [])
      .filter(isHomeFriendLog)
      .slice(0, HOME_FRIENDS_WATCHING_LIMIT),
    upcoming: (upcoming?.items ?? []).slice(0, HOME_UPCOMING_LIMIT),
    watchlistFailed: watchlist == null,
    diaryFailed: diary == null,
    friendsWatchingFailed: friendsWatching == null,
    upcomingFailed: upcoming == null,
    upcomingDegraded: upcoming?.degraded === true,
  };
}
