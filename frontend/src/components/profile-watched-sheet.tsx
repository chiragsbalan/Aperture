'use client';

import { useEffect, useState } from 'react';

import { CollectionSheet } from '@/components/collection-sheet';
import { ListRowsSkeleton } from '@/components/skeleton';
import { TitlePosterLink } from '@/components/title-poster-link';
import {
  fetchPublicWatchEntries,
  hrefForLibraryContent,
  type WatchEntry,
} from '@/lib/library';
import { apiErrorMessage, type PublicProfile } from '@/lib/profile';

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      items: WatchEntry[];
      displayName: string;
    };

interface ProfileWatchedSheetProps {
  username: string;
  open: boolean;
  onDismiss: () => void;
  onClose: () => void;
}

function formatLoggedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

function typeLabel(type: WatchEntry['content']['type']): string {
  return type === 'tv' ? 'Show' : 'Movie';
}

async function loadLoggedEntries(
  username: string,
): Promise<{ ok: true; items: WatchEntry[] } | { ok: false; message: string }> {
  const all: WatchEntry[] = [];
  let page = 1;
  let total = Number.POSITIVE_INFINITY;
  while (all.length < total && page <= 20) {
    const result = await fetchPublicWatchEntries(username, page, 50);
    if (!result.ok) {
      return { ok: false, message: result.error };
    }
    all.push(...result.data.items);
    total = result.data.total;
    if (result.data.items.length === 0) {
      break;
    }
    page += 1;
  }
  all.sort((left, right) => {
    const byLogged = right.created_at.localeCompare(left.created_at);
    if (byLogged !== 0) {
      return byLogged;
    }
    return right.id.localeCompare(left.id);
  });
  return { ok: true, items: all };
}

/**
 * Combined movies + shows sheet over the profile (no route change).
 * Rows follow the time each title was logged.
 */
export function ProfileWatchedSheet({
  username,
  open,
  onDismiss,
  onClose,
}: ProfileWatchedSheetProps) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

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
        const diary = await loadLoggedEntries(username);
        if (cancelled) {
          return;
        }
        if (!diary.ok) {
          setState({ status: 'error', message: diary.message });
          return;
        }
        setState({
          status: 'ready',
          items: diary.items,
          displayName,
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
  }, [username, open]);

  const displayName = state.status === 'ready' ? state.displayName : username;
  const emptyMessage = `${displayName} has not logged any movies or shows yet.`;

  return (
    <CollectionSheet
      open={open}
      title="Watched"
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
          {state.items.map((entry) => {
            const titleLabel =
              entry.content.year != null
                ? `${entry.content.title} (${entry.content.year})`
                : entry.content.title;
            return (
              <li key={entry.id}>
                <TitlePosterLink
                  href={hrefForLibraryContent(entry.content)}
                  contentId={entry.content.id}
                  posterUrl={entry.content.poster_url}
                  posterAlt=""
                  sizes="48px"
                  ariaLabel={titleLabel}
                  className="flex items-center gap-4 py-4 transition hover:opacity-90"
                  posterFrameClassName="w-12 shrink-0 overflow-hidden"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-foreground">
                      {entry.content.title}
                    </span>
                    <span className="block truncate text-sm text-muted">
                      {typeLabel(entry.content.type)}
                      {entry.content.year != null
                        ? ` · ${entry.content.year}`
                        : ''}
                      {` · ${formatLoggedAt(entry.created_at)}`}
                    </span>
                  </span>
                </TitlePosterLink>
              </li>
            );
          })}
        </ul>
      ) : null}
    </CollectionSheet>
  );
}
