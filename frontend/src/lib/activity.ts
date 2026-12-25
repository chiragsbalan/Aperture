/** Profile and following activity feed helpers (P4.5). */

import { apiErrorMessage } from '@/lib/profile';
import type { LibraryContentSummary } from '@/lib/library';

export interface ActivityPerson {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
}

export interface ActivityListRef {
  id: string;
  title: string;
}

export interface ActivityEvent {
  id: string;
  verb: string;
  occurred_at: string;
  actor: ActivityPerson;
  content: LibraryContentSummary | null;
  list: ActivityListRef | null;
  target_user: ActivityPerson | null;
  review_owner: ActivityPerson | null;
  rating: number | null;
  watched_at: string | null;
  contains_spoilers: boolean;
  review_entry_id: string | null;
}

export interface ActivityPage {
  items: ActivityEvent[];
  next_after_occurred_at: string | null;
  next_after_id: string | null;
}

export function activityPersonName(person: ActivityPerson): string {
  const display = person.display_name?.trim();
  if (display) {
    return display;
  }
  return person.username;
}

function titleLabel(item: ActivityEvent): string {
  return item.content?.title ?? 'a title';
}

function ownerName(item: ActivityEvent): string {
  if (item.review_owner != null) {
    return activityPersonName(item.review_owner);
  }
  return 'someone';
}

/** Verb phrase for one activity card. No em dashes. */
export function activityAction(item: ActivityEvent): string {
  const title = titleLabel(item);
  const listTitle = item.list?.title ?? 'a list';
  switch (item.verb) {
    case 'watched':
      return `logged ${title}`;
    case 'rated':
      return `rated ${title}`;
    case 'reviewed':
      return `reviewed ${title}`;
    case 'watchlisted':
      return `added ${title} to Watchlist`;
    case 'listed':
      return item.content != null
        ? `added ${title} to ${listTitle}`
        : `created ${listTitle}`;
    case 'followed':
      return `followed ${
        item.target_user != null
          ? activityPersonName(item.target_user)
          : 'someone'
      }`;
    case 'liked':
      return `liked ${ownerName(item)}'s review of ${title}`;
    case 'disliked':
      return `disliked ${ownerName(item)}'s review of ${title}`;
    case 'commented':
      return `commented on ${ownerName(item)}'s review of ${title}`;
    default:
      return 'was active';
  }
}

/** Product copy for one activity card. No em dashes. */
export function activityLine(
  item: ActivityEvent,
  options: { showActor: boolean },
): string {
  const action = activityAction(item);
  if (!options.showActor) {
    return action.charAt(0).toUpperCase() + action.slice(1);
  }
  return `${activityPersonName(item.actor)} ${action}`;
}

function activityQuery(page?: {
  afterOccurredAt?: string | null;
  afterId?: string | null;
}): string {
  const params = new URLSearchParams({ limit: '24' });
  if (page?.afterOccurredAt && page.afterId) {
    params.set('after_occurred_at', page.afterOccurredAt);
    params.set('after_id', page.afterId);
  }
  return params.toString();
}

export async function fetchProfileActivity(
  username: string,
  cursor?: { afterOccurredAt?: string | null; afterId?: string | null },
): Promise<{ ok: true; page: ActivityPage } | { ok: false; message: string }> {
  const res = await fetch(
    `/api/proxy/api/v1/users/${encodeURIComponent(username)}/activity?${activityQuery(cursor)}`,
    { cache: 'no-store' },
  );
  if (!res.ok) {
    const data: unknown = await res.json().catch(() => null);
    return {
      ok: false,
      message: apiErrorMessage(
        data,
        `Could not load activity (HTTP ${res.status}).`,
      ),
    };
  }
  const page = (await res.json()) as ActivityPage;
  return { ok: true, page };
}

export async function fetchFollowingActivity(cursor?: {
  afterOccurredAt?: string | null;
  afterId?: string | null;
}): Promise<{ ok: true; page: ActivityPage } | { ok: false; message: string }> {
  const res = await fetch(
    `/api/proxy/api/v1/users/me/following/activity?${activityQuery(cursor)}`,
    { cache: 'no-store' },
  );
  if (res.status === 401) {
    return {
      ok: false,
      message: 'Sign in to see activity from people you follow.',
    };
  }
  if (!res.ok) {
    const data: unknown = await res.json().catch(() => null);
    return {
      ok: false,
      message: apiErrorMessage(
        data,
        `Could not load following activity (HTTP ${res.status}).`,
      ),
    };
  }
  const page = (await res.json()) as ActivityPage;
  return { ok: true, page };
}
