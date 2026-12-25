/** Follow graph helpers for public profiles (P4.4). */

import { apiErrorMessage, type FollowPeoplePage } from '@/lib/profile';

export async function followProfile(
  username: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const res = await fetch(
    `/api/proxy/api/v1/users/${encodeURIComponent(username)}/follow`,
    { method: 'POST' },
  );
  if (res.status === 204) {
    return { ok: true };
  }
  const data: unknown = await res.json().catch(() => null);
  return {
    ok: false,
    message: apiErrorMessage(data, 'Could not follow this profile.'),
  };
}

export async function unfollowProfile(
  username: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const res = await fetch(
    `/api/proxy/api/v1/users/${encodeURIComponent(username)}/follow`,
    { method: 'DELETE' },
  );
  if (res.status === 204) {
    return { ok: true };
  }
  const data: unknown = await res.json().catch(() => null);
  return {
    ok: false,
    message: apiErrorMessage(data, 'Could not unfollow this profile.'),
  };
}

export async function fetchFollowPeople(
  username: string,
  collection: 'followers' | 'following',
  afterId?: string | null,
): Promise<
  { ok: true; page: FollowPeoplePage } | { ok: false; message: string }
> {
  const params = new URLSearchParams({ limit: '24' });
  if (afterId) {
    params.set('after_id', afterId);
  }
  const path =
    `/api/proxy/api/v1/users/${encodeURIComponent(username)}` +
    `/${collection}?${params.toString()}`;
  const res = await fetch(path, { cache: 'no-store' });
  if (!res.ok) {
    const data: unknown = await res.json().catch(() => null);
    return {
      ok: false,
      message: apiErrorMessage(
        data,
        `Could not load ${collection} (HTTP ${res.status}).`,
      ),
    };
  }
  const page = (await res.json()) as FollowPeoplePage;
  return { ok: true, page };
}
