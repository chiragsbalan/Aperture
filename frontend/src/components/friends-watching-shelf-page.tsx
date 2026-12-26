'use client';

import { useEffect, useState } from 'react';

import { FriendsWatchingGrid } from '@/components/friends-watching-grid';
import { TitleShelfView } from '@/components/title-shelf-view';
import {
  fetchFollowingActivity,
  FRIEND_WATCHING_VERBS,
  isFriendWatchingLog,
  type ActivityEvent,
} from '@/lib/activity';

function shelfItems(events: ActivityEvent[]) {
  return events.filter(isFriendWatchingLog).map((event) => ({
    key: event.id,
    contentId: event.content?.id ?? null,
    kind: (event.content?.type === 'tv' ? 'tv' : 'movie') as 'movie' | 'tv',
    title: event.content?.title ?? '',
    year: event.content?.year ?? null,
    posterUrl: event.content?.poster_url ?? null,
  }));
}

/** Full Friends are watching shelf in the same poster format as the home rail. */
export function FriendsWatchingShelfPage() {
  const [items, setItems] = useState<ActivityEvent[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const [error, setError] = useState<string | null>(null);
  const [nextAt, setNextAt] = useState<string | null>(null);
  const [nextId, setNextId] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const result = await fetchFollowingActivity({
        verbs: FRIEND_WATCHING_VERBS,
      });
      if (cancelled) {
        return;
      }
      if (!result.ok) {
        setStatus('error');
        setError(result.message);
        return;
      }
      setItems(result.page.items.filter(isFriendWatchingLog));
      setNextAt(result.page.next_after_occurred_at);
      setNextId(result.page.next_after_id);
      setStatus('ready');
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleLoadMore() {
    if (nextAt == null || nextId == null || loadingMore) {
      return;
    }
    setLoadingMore(true);
    const result = await fetchFollowingActivity({
      afterOccurredAt: nextAt,
      afterId: nextId,
      verbs: FRIEND_WATCHING_VERBS,
    });
    setLoadingMore(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setItems((current) => [
      ...current,
      ...result.page.items.filter(isFriendWatchingLog),
    ]);
    setNextAt(result.page.next_after_occurred_at);
    setNextId(result.page.next_after_id);
  }

  const gridItems = shelfItems(items);
  const hasMore = nextAt != null && nextId != null;

  return (
    <TitleShelfView
      title="Friends are watching"
      emptyMessage="No friend logs yet."
      status={
        status === 'loading'
          ? 'loading'
          : status === 'error'
            ? 'error'
            : 'ready'
      }
      errorMessage={error ?? undefined}
      items={gridItems}
      total={gridItems.length}
      hasMore={hasMore}
      loadingMore={loadingMore}
      onLoadMore={() => {
        void handleLoadMore();
      }}
      renderGrid={
        gridItems.length > 0 ? (
          <FriendsWatchingGrid items={items} className="poster-grid mt-10" />
        ) : undefined
      }
    />
  );
}
