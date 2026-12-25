'use client';

import { useEffect, useRef } from 'react';

import { LoadingEllipsis } from '@/components/skeleton';

const VIEWPORT_PREFETCH_PX = 280;
const SHEET_PREFETCH_PX = 80;

/**
 * Auto-loads the next page when this sentinel nears the viewport or sheet.
 * Parents must set ``loadingMore`` while a fetch is in flight so the observer
 * does not re-fire in a tight loop. Pass ``paused`` after a failed page so a
 * stuck error does not retry until the sentinel leaves and re-enters view.
 */
export function LoadMoreSentinel({
  hasMore,
  loadingMore,
  paused = false,
  onLoadMore,
  className = 'mt-8',
}: {
  hasMore: boolean;
  loadingMore: boolean;
  paused?: boolean;
  onLoadMore: () => void;
  className?: string;
}) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const onLoadMoreRef = useRef(onLoadMore);
  const inFlightRef = useRef(false);
  const leftWhilePausedRef = useRef(false);
  onLoadMoreRef.current = onLoadMore;

  useEffect(() => {
    if (!loadingMore) {
      inFlightRef.current = false;
    }
  }, [loadingMore]);

  useEffect(() => {
    if (!paused) {
      leftWhilePausedRef.current = false;
      return;
    }
    const node = sentinelRef.current;
    if (node == null) {
      leftWhilePausedRef.current = true;
      return;
    }
    const sheetRoot = node.closest('.scroll-fade-y');
    const root = sheetRoot instanceof Element ? sheetRoot : null;
    const prefetchPx = root != null ? SHEET_PREFETCH_PX : VIEWPORT_PREFETCH_PX;
    const rect = node.getBoundingClientRect();
    const near =
      root == null
        ? rect.top < window.innerHeight + prefetchPx
        : rect.top < root.getBoundingClientRect().bottom + prefetchPx;
    leftWhilePausedRef.current = !near;
  }, [paused]);

  useEffect(() => {
    if (!hasMore || loadingMore) {
      return;
    }

    const node = sentinelRef.current;
    if (node == null) {
      return;
    }

    const sheetRoot = node.closest('.scroll-fade-y');
    const root = sheetRoot instanceof Element ? sheetRoot : null;
    const prefetchPx = root != null ? SHEET_PREFETCH_PX : VIEWPORT_PREFETCH_PX;

    const tryLoad = () => {
      if (paused && !leftWhilePausedRef.current) {
        return;
      }
      if (inFlightRef.current) {
        return;
      }
      inFlightRef.current = true;
      leftWhilePausedRef.current = false;
      onLoadMoreRef.current();
    };

    const nearRoot = () => {
      const rect = node.getBoundingClientRect();
      if (root == null) {
        return rect.top < window.innerHeight + prefetchPx;
      }
      return rect.top < root.getBoundingClientRect().bottom + prefetchPx;
    };

    if (!paused && nearRoot()) {
      tryLoad();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        if (!visible) {
          if (paused) {
            leftWhilePausedRef.current = true;
          }
          return;
        }
        tryLoad();
      },
      {
        root,
        rootMargin: `${prefetchPx}px 0px`,
        threshold: 0,
      },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [hasMore, loadingMore, paused]);

  if (!hasMore) {
    return null;
  }

  return (
    <div
      ref={sentinelRef}
      className={className}
      aria-busy={loadingMore || undefined}
    >
      {loadingMore ? (
        <LoadingEllipsis />
      ) : (
        <div className="h-8" aria-hidden />
      )}
    </div>
  );
}
