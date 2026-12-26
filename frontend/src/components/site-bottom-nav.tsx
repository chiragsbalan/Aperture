'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { useAuth } from '@/components/auth-provider';
import {
  HomeNavIcon,
  LibraryNavIcon,
  UpcomingNavIcon,
  UserNavIcon,
} from '@/components/nav-chrome-icons';
import { ProfileAvatar } from '@/components/profile-avatar';
import {
  isHomePath,
  isLibraryPath,
  isOwnProfilePath,
  isSettingsPath,
  isUpcomingPath,
} from '@/lib/nav-chrome';

const TAB_CLASS =
  'inline-flex min-h-12 items-center justify-center transition-colors hover:text-foreground focus-visible:text-foreground';

function tabClass(current: boolean): string {
  return current ? `${TAB_CLASS} text-foreground` : `${TAB_CLASS} text-muted`;
}

/**
 * Signed-in primary destinations for phones, portrait tablets, and phone
 * landscape. Hidden from iPad mini landscape upward, where the header
 * already carries Library, Settings, and profile.
 */
export function SiteBottomNav() {
  const { status, me } = useAuth();
  const pathname = usePathname();
  const signedIn = status === 'signed_in';
  const ownUsername = me?.user?.username?.trim() || '';
  const profileHref = ownUsername ? `/u/${ownUsername}` : '/settings';
  const homeCurrent = isHomePath(pathname);
  const upcomingCurrent = isUpcomingPath(pathname);
  const libraryCurrent = isLibraryPath(pathname);
  const settingsCurrent = isSettingsPath(pathname);
  const profileCurrent =
    settingsCurrent || isOwnProfilePath(pathname, ownUsername);
  const [mounted, setMounted] = useState(false);

  useLayoutEffect(() => {
    setMounted(true);
  }, []);

  useLayoutEffect(() => {
    const root = document.documentElement;
    if (signedIn) {
      root.dataset.bottomNav = 'true';
    } else {
      delete root.dataset.bottomNav;
    }
    return () => {
      delete root.dataset.bottomNav;
    };
  }, [signedIn]);

  if (!signedIn || !mounted) {
    return null;
  }

  return createPortal(
    <nav className="site-bottom-nav" aria-label="Primary">
      <Link
        href="/"
        aria-label="Home"
        aria-current={homeCurrent ? 'page' : undefined}
        className={tabClass(homeCurrent)}
      >
        <HomeNavIcon className="h-5 w-5" />
      </Link>
      <Link
        href="/upcoming"
        aria-label="Upcoming"
        aria-current={upcomingCurrent ? 'page' : undefined}
        className={tabClass(upcomingCurrent)}
      >
        <UpcomingNavIcon className="h-5 w-5" />
      </Link>
      <Link
        href="/library"
        aria-label="Library"
        aria-current={libraryCurrent ? 'page' : undefined}
        className={tabClass(libraryCurrent)}
      >
        <LibraryNavIcon className="h-5 w-5" />
      </Link>
      <Link
        href={profileHref}
        aria-label={ownUsername ? `Profile (@${ownUsername})` : 'Profile'}
        aria-current={profileCurrent ? 'page' : undefined}
        className={tabClass(profileCurrent)}
      >
        {ownUsername ? (
          <ProfileAvatar
            username={ownUsername}
            displayName={me?.user?.display_name ?? null}
            avatarUrl={me?.user?.avatar_url ?? null}
            size="sm"
            className={
              profileCurrent
                ? 'h-7 w-7 text-xs outline outline-1 outline-offset-2 outline-[var(--color-fg)]'
                : 'h-7 w-7 text-xs'
            }
          />
        ) : (
          <UserNavIcon className="h-6 w-6" />
        )}
      </Link>
    </nav>,
    document.body,
  );
}
