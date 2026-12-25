'use client';

import { useEffect, useState } from 'react';

import { ActivityFeed } from '@/components/activity-feed';
import { LoadMoreSentinel } from '@/components/load-more-sentinel';
import { ActivityFeedSkeleton } from '@/components/skeleton';
import { fetchProfileActivity, type ActivityEvent } from '@/lib/activity';

interface ProfileActivityProps {
  username: string;
}

/** Profile Activity tab: this person's public actions. */
export function ProfileActivity({ username }: ProfileActivityProps) {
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
    setStatus('loading');
    setError(null);
    setLoadMoreError(null);

    async function load() {
      const result = await fetchProfileActivity(username);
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
  }, [username]);

  async function handleLoadMore() {
    if (nextAt == null || nextId == null || loadingMore) {
      return;
    }
    setLoadingMore(true);
    setLoadMoreError(null);
    const result = await fetchProfileActivity(username, {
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
    <section className="text-left">
      {status === 'loading' ? (
        <div role="status" aria-busy="true">
          <span className="sr-only">Loading…</span>
          <ActivityFeedSkeleton className="mt-0" />
        </div>
      ) : null}

      {status === 'error' ? (
        <p className="pt-4 text-[var(--color-danger)]" role="alert">
          {error}
        </p>
      ) : null}

      {status === 'ready' && items.length === 0 ? (
        <p className="pt-4 text-muted">No activity yet.</p>
      ) : null}

      {status === 'ready' && items.length > 0 ? (
        <>
          <ActivityFeed items={items} showActor={false} />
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
    </section>
  );
}
