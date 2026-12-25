'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { useAuth } from '@/components/auth-provider';
import {
  fetchTrackContains,
  trackCatalogTarget,
  untrackCatalogTarget,
  type UpcomingTrackType,
} from '@/lib/upcoming';

function CalendarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="h-7 w-7 sm:h-8 sm:w-8"
    >
      <rect x="3.75" y="5.25" width="16.5" height="15" rx="1.5" />
      <path d="M8 3.75v3M16 3.75v3M3.75 9.75h16.5" />
    </svg>
  );
}

/**
 * Calendar icon that tracks a movie, TV show, or person for Upcoming.
 */
export function CatalogTrackButton({
  type,
  id,
  compact = false,
  onError,
}: {
  type: UpcomingTrackType;
  id: string;
  compact?: boolean;
  onError?: (message: string | null) => void;
}) {
  const { status: sessionStatus, clearAuth } = useAuth();
  const [tracked, setTracked] = useState(false);
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signedOut = sessionStatus === 'signed_out';
  const loginHref = '/login';

  useEffect(() => {
    if (sessionStatus === 'loading') {
      setReady(false);
      return;
    }
    if (sessionStatus === 'signed_out') {
      setTracked(false);
      setReady(true);
      return;
    }
    let cancelled = false;
    void fetchTrackContains(type, id).then((result) => {
      if (cancelled) {
        return;
      }
      if (!result.ok) {
        if (result.status === 401) {
          clearAuth();
        }
        setReady(true);
        return;
      }
      setTracked(result.tracked);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [clearAuth, id, sessionStatus, type]);

  async function toggle() {
    if (!ready || pending || signedOut) {
      return;
    }
    setPending(true);
    setError(null);
    onError?.(null);
    setTracked((current) => !current);
    const result = tracked
      ? await untrackCatalogTarget(type, id)
      : await trackCatalogTarget(type, id);
    setPending(false);
    if (!result.ok) {
      setTracked(tracked);
      setError(result.error);
      onError?.(result.error);
    }
  }

  const label = signedOut
    ? 'Log in to track release'
    : tracked
      ? 'Stop tracking'
      : 'Track release';
  const className = `library-action-icon library-action-upcoming inline-flex h-11 w-11 items-center justify-center disabled:opacity-50 sm:h-12 sm:w-12 ${
    tracked ? 'is-active' : ''
  }`;

  const control = signedOut ? (
    <Link
      href={loginHref}
      aria-label={label}
      title={label}
      className={className}
    >
      <span className="library-action-icon-glyph inline-flex">
        <CalendarIcon filled={false} />
      </span>
    </Link>
  ) : (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={tracked}
      aria-busy={pending || undefined}
      disabled={!ready || pending}
      onClick={() => {
        void toggle();
      }}
      className={className}
    >
      <span className="library-action-icon-glyph inline-flex">
        <CalendarIcon filled={tracked} />
      </span>
    </button>
  );

  if (compact) {
    return control;
  }

  return (
    <div className="flex flex-col items-start gap-2">
      {control}
      {error ? (
        <p className="text-sm text-[var(--color-danger)]" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
