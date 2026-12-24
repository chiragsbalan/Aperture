'use client';

import Link from 'next/link';
import { useState } from 'react';

import { followProfile, unfollowProfile } from '@/lib/follows';

interface FollowButtonProps {
  username: string;
  isFollowing: boolean | null;
  onChanged: (nextFollowing: boolean) => void;
}

/** Follow / Following toggle for a signed-in visitor. Guests go to login. */
export function FollowButton({
  username,
  isFollowing,
  onChanged,
}: FollowButtonProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isFollowing == null) {
    return (
      <Link href="/login" className="btn btn-primary">
        Follow
      </Link>
    );
  }

  async function toggle() {
    if (pending || isFollowing == null) {
      return;
    }
    setPending(true);
    setError(null);
    const result = isFollowing
      ? await unfollowProfile(username)
      : await followProfile(username);
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    onChanged(!isFollowing);
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        className={isFollowing ? 'btn' : 'btn btn-primary'}
        aria-pressed={isFollowing}
        disabled={pending}
        onClick={() => {
          void toggle();
        }}
      >
        {isFollowing ? 'Following' : 'Follow'}
      </button>
      {error ? (
        <p className="text-xs text-[var(--color-danger)]" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
