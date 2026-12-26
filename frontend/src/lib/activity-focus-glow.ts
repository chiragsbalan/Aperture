'use client';

import { useEffect, useState } from 'react';

import { MOTION_DURATION_FOCUS_GLOW_MS } from '@/lib/motion';

/**
 * Brief glow after opening a review or comment from activity.
 * Clears itself so the destination looks like a normal open.
 */
export function useActivityFocusGlow(active: boolean): boolean {
  const [glow, setGlow] = useState(false);

  useEffect(() => {
    if (!active) {
      setGlow(false);
      return;
    }
    const reduce = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    if (reduce) {
      setGlow(false);
      return;
    }
    setGlow(true);
    const timer = window.setTimeout(() => {
      setGlow(false);
    }, MOTION_DURATION_FOCUS_GLOW_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [active]);

  return glow;
}
