'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { useAuth } from '@/components/auth-provider';
import {
  fetchTrackContains,
  trackCatalogTarget,
  untrackCatalogTarget,
} from '@/lib/upcoming';

function PersonFollowIcon({ following }: { following: boolean }) {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="h-8 w-8 sm:h-9 sm:w-9"
    >
      <circle cx="9.2" cy="8" r="3.1" />
      <path d="M3.8 18.4c.5-3.1 2.7-4.8 5.4-4.8s4.9 1.7 5.4 4.8" />
      {following ? (
        <path d="M15.1 11.1l1.7 1.7 3.3-3.5" />
      ) : (
        <path d="M17.2 8.2v5.2M14.6 10.8h5.2" />
      )}
    </svg>
  );
}

const followIconClassName =
  'library-action-icon library-action-upcoming inline-flex h-11 w-11 shrink-0 items-center justify-center disabled:opacity-50';

/**
 * Icon Follow / Following for a catalog person. Uses the Upcoming person
 * track so their future titles can appear on the calendar.
 */
export function PersonFollowButton({ personId }: { personId: string }) {
  const { status: sessionStatus, clearAuth } = useAuth();
  const [following, setFollowing] = useState(false);
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signedOut = sessionStatus === 'signed_out';
  const label = following ? 'Following' : 'Follow';

  useEffect(() => {
    if (sessionStatus === 'loading') {
      setReady(false);
      return;
    }
    if (sessionStatus === 'signed_out') {
      setFollowing(false);
      setReady(true);
      return;
    }
    let cancelled = false;
    void fetchTrackContains('person', personId).then((result) => {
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
      setFollowing(result.tracked);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [clearAuth, personId, sessionStatus]);

  const glyph = (
    <span className="library-action-icon-glyph inline-flex">
      <PersonFollowIcon following={following} />
    </span>
  );

  if (signedOut) {
    return (
      <Link
        href="/login"
        aria-label="Follow"
        title="Follow"
        className={followIconClassName}
      >
        {glyph}
      </Link>
    );
  }

  if (sessionStatus === 'loading' || !ready) {
    return (
      <button
        type="button"
        className={followIconClassName}
        aria-label="Follow"
        title="Follow"
        disabled
      >
        {glyph}
      </button>
    );
  }

  async function toggle() {
    if (!ready || pending) {
      return;
    }
    setPending(true);
    setError(null);
    setFollowing((current) => !current);
    const result = following
      ? await untrackCatalogTarget('person', personId)
      : await trackCatalogTarget('person', personId);
    setPending(false);
    if (!result.ok) {
      setFollowing(following);
      setError(
        following
          ? 'Could not unfollow this person.'
          : 'Could not follow this person.',
      );
    }
  }

  return (
    <div className="relative flex flex-col items-start">
      <button
        type="button"
        className={`${followIconClassName} ${following ? 'is-active' : ''}`}
        aria-label={label}
        title={label}
        aria-pressed={following}
        aria-busy={pending || undefined}
        disabled={!ready || pending}
        onClick={() => {
          void toggle();
        }}
      >
        {glyph}
      </button>
      {error ? (
        <p
          className="absolute left-0 top-full z-[1] mt-1 w-40 text-xs text-[var(--color-danger)]"
          role="alert"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
