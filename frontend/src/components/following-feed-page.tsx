'use client';

import { useEffect, useState } from 'react';

import { ActivityFeed } from '@/components/activity-feed';
import { LoadMoreSentinel } from '@/components/load-more-sentinel';
import { ActivityFeedSkeleton } from '@/components/skeleton';
import { fetchFollowingActivity, type ActivityEvent } from '@/lib/activity';

/** Full following activity page for the signed-in viewer. */
export function FollowingFeedPage() {
  const [items, setItems] = useState<ActivityEvent[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const [error, setError] = useState<string | null>(null);
  const [nextAt, setNextAt] = useState<string | null>(null);
  const [nextId, setNextId] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const result = await fetchFollowingActivity();
      if (cancelled) {
        return;
      }
      if (!result.ok) {
        setStatus('error');
        setError(result.message);
        return;
      }
      setItems(result.page.items);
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
    setLoadMoreError(null);
    const result = await fetchFollowingActivity({
      afterOccurredAt: nextAt,
      afterId: nextId,
    });
    setLoadingMore(false);
    if (!result.ok) {
      setLoadMoreError(result.message);
      return;
    }
    setItems((current) => [...current, ...result.page.items]);
    setNextAt(result.page.next_after_occurred_at);
    setNextId(result.page.next_after_id);
  }

  return (
    <div className="layout-content pb-16 text-left sm:pb-24">
      <h1 className="type-page-lg">Following</h1>
      <div className="mt-8">
        {status === 'loading' ? (
          <div role="status" aria-busy="true">
            <span className="sr-only">Loading…</span>
            <ActivityFeedSkeleton className="mt-0" />
          </div>
        ) : null}

        {status === 'error' ? (
          <p className="text-[var(--color-danger)]" role="alert">
            {error}
          </p>
        ) : null}

        {status === 'ready' && items.length === 0 ? (
          <p className="text-muted">No activity from people you follow yet.</p>
        ) : null}

        {status === 'ready' && items.length > 0 ? (
          <>
            <ActivityFeed items={items} showActor />
            {nextAt != null && nextId != null ? (
              <>
                <LoadMoreSentinel
                  hasMore
                  loadingMore={loadingMore}
                  paused={loadMoreError != null}
                  onLoadMore={() => {
                    void handleLoadMore();
                  }}
                />
                {loadMoreError != null ? (
                  <p
                    className="mt-3 text-sm text-[var(--color-danger)]"
                    role="alert"
                  >
                    {loadMoreError}
                  </p>
                ) : null}
              </>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
