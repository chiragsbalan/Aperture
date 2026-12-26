'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import {
  LibraryNavIcon,
  SettingsNavIcon,
  UserNavIcon,
} from '@/components/nav-chrome-icons';
import { ProfileAvatar } from '@/components/profile-avatar';
import {
  isLibraryPath,
  isOwnProfilePath,
  isSettingsPath,
} from '@/lib/nav-chrome';

const ICON_LINK_CLASS =
  'inline-flex h-11 min-w-11 items-center justify-center text-muted transition-colors hover:text-foreground focus-visible:text-foreground sm:h-12 sm:min-w-12';

function iconClass(current: boolean): string {
  return current ? `${ICON_LINK_CLASS} text-foreground` : ICON_LINK_CLASS;
}

/**
 * Signed-in header actions: Library, Settings, and the profile picture.
 */
export function HeaderAccount({
  username,
  displayName,
  avatarUrl = null,
}: {
  username: string | null;
  displayName: string | null;
  avatarUrl?: string | null;
}) {
  const pathname = usePathname();
  const ownUsername = username?.trim() || '';
  const profileHref = ownUsername ? `/u/${ownUsername}` : '/settings';
  const libraryCurrent = isLibraryPath(pathname);
  const settingsCurrent = isSettingsPath(pathname);
  const profileCurrent = isOwnProfilePath(pathname, ownUsername);

  return (
    <>
      <Link
        href="/library"
        aria-label="Library"
        aria-current={libraryCurrent ? 'page' : undefined}
        className={iconClass(libraryCurrent)}
      >
        <LibraryNavIcon className="h-5 w-5" />
      </Link>
      <Link
        href="/settings"
        aria-label="Settings"
        aria-current={settingsCurrent ? 'page' : undefined}
        className={iconClass(settingsCurrent)}
      >
        <SettingsNavIcon className="h-5 w-5" />
      </Link>
      <Link
        href={profileHref}
        aria-label={ownUsername ? `Profile (@${ownUsername})` : 'Profile'}
        aria-current={profileCurrent ? 'page' : undefined}
        className={`ml-0.5 inline-flex h-11 min-w-11 items-center justify-center rounded-[var(--radius-pill)] text-muted transition hover:text-foreground sm:ml-1 sm:h-12 sm:min-w-12 ${
          profileCurrent ? 'text-foreground' : ''
        }`}
      >
        {ownUsername ? (
          <ProfileAvatar
            username={ownUsername}
            displayName={displayName}
            avatarUrl={avatarUrl}
            size="sm"
            className="h-7 w-7 text-xs sm:h-8 sm:w-8 sm:text-sm"
          />
        ) : (
          <UserNavIcon className="h-6 w-6 sm:h-7 sm:w-7" />
        )}
      </Link>
    </>
  );
}
