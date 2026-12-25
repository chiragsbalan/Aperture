'use client';

import { useEffect } from 'react';

import { applyNightTheme } from '@/lib/theme';

/**
 * Forces Night on the document root. Paper / system theme switching is off.
 */
export function ThemeSync() {
  useEffect(() => {
    applyNightTheme();
  }, []);

  return null;
}
