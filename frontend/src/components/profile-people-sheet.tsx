'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { CollectionSheet } from '@/components/collection-sheet';
import { ProfileAvatar } from '@/components/profile-avatar';
import type { ProfileCollectionPersonItem } from '@/components/profile-collection';
import { ListRowsSkeleton } from '@/components/skeleton';
import { fetchFollowPeople } from '@/lib/follows';
import {
  apiErrorMessage,
  PROFILE_COLLECTIONS,
  type PublicProfile,
} from '@/lib/profile';

export type PeopleCollection = 'followers' | 'following';

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      items: ProfileCollectionPersonItem[];
      displayName: string;
      nextAfterId: string | null;
    };

interface ProfilePeopleSheetProps {
  username: string;
  collection: PeopleCollection;
  open: boolean;
  /** Begin close (set open=false); keeps mount for leave animation. */
  onDismiss: () => void;
  /** After leave animation — parent may clear sheet state. */
  onClose: () => void;
}

function toPersonItem(item: {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
}): ProfileCollectionPersonItem {
  return {
    kind: 'person',
    id: item.id,
    username: item.username,
    displayName: item.display_name,
    avatarUrl: item.avatar_url,
  };
}

/**
 * Followers / Following sheet over the profile (no route change).
 */
export function ProfilePeopleSheet({
  username,
  collection,
  open,
  onDismiss,
  onClose,
}: ProfilePeopleSheetProps) {
  const meta = PROFILE_COLLECTIONS[collection];
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    let cancelled = false;

    async function load() {
      setState({ status: 'loading' });
      try {
        const profileRes = await fetch(
          `/api/proxy/api/v1/users/${encodeURIComponent(username)}`,
          { cache: 'no-store' },
        );
        if (cancelled) {
          return;
        }
        if (!profileRes.ok) {
          const data: unknown = await profileRes.json().catch(() => null);
          setState({
            status: 'error',
            message: apiErrorMessage(
              data,
              `Could not load profile (HTTP ${profileRes.status}).`,
            ),
          });
          return;
        }
        const profile = (await profileRes.json()) as PublicProfile;
        const displayName = profile.display_name?.trim() || profile.username;
        const page = await fetchFollowPeople(username, collection);
        if (cancelled) {
          return;
        }
        if (!page.ok) {
          setState({ status: 'error', message: page.message });
          return;
        }
        setState({
          status: 'ready',
          items: page.page.items.map(toPersonItem),
          displayName,
          nextAfterId: page.page.next_after_id ?? null,
        });
      } catch {
        if (!cancelled) {
          setState({
            status: 'error',
            message: 'Failed to reach the API.',
          });
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [username, collection, open]);

  async function loadMore() {
    if (state.status !== 'ready' || !state.nextAfterId || loadingMore) {
      return;
    }
    setLoadingMore(true);
    const page = await fetchFollowPeople(
      username,
      collection,
      state.nextAfterId,
    );
    setLoadingMore(false);
    if (!page.ok) {
      setState({ status: 'error', message: page.message });
      return;
    }
    setState({
      status: 'ready',
      items: [...state.items, ...page.page.items.map(toPersonItem)],
      displayName: state.displayName,
      nextAfterId: page.page.next_after_id ?? null,
    });
  }

  const displayName = state.status === 'ready' ? state.displayName : username;
  const emptyMessage = meta.emptyMessage(displayName);

  return (
    <CollectionSheet
      open={open}
      title={meta.title}
      onDismiss={onDismiss}
      onClose={onClose}
    >
      {state.status === 'loading' ? (
        <div role="status" aria-busy="true">
          <span className="sr-only">Loading…</span>
          <ListRowsSkeleton rows={5} className="mt-0" />
        </div>
      ) : null}

      {state.status === 'error' ? (
        <p className="text-[var(--color-danger)]" role="alert">
          {state.message}
        </p>
      ) : null}

      {state.status === 'ready' && state.items.length === 0 ? (
        <p className="text-muted">{emptyMessage}</p>
      ) : null}

      {state.status === 'ready' && state.items.length > 0 ? (
        <ul className="divide-y divide-[var(--color-border)]">
          {state.items.map((item) => {
            const label = item.displayName?.trim() || item.username;
            return (
              <li key={item.id}>
                <Link
                  href={`/u/${encodeURIComponent(item.username)}`}
                  className="flex items-center gap-4 py-4 transition hover:opacity-90"
                >
                  <ProfileAvatar
                    username={item.username}
                    displayName={item.displayName}
                    avatarUrl={item.avatarUrl}
                    size="md"
                  />
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-foreground">
                      {label}
                    </span>
                    <span className="block truncate text-sm text-muted">
                      @{item.username}
                      {item.subtitle ? ` · ${item.subtitle}` : ''}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}

      {state.status === 'ready' && state.nextAfterId ? (
        <button
          type="button"
          className="btn btn-lg mt-4"
          disabled={loadingMore}
          onClick={() => {
            void loadMore();
          }}
        >
          {loadingMore ? 'Loading…' : 'Load more'}
        </button>
      ) : null}
    </CollectionSheet>
  );
}
