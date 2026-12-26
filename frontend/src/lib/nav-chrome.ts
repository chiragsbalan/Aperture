/**
 * @fileoverview Path helpers for signed-in header and bottom-nav current state.
 */

/** True on signed-in or guest home, including the middleware rewrite path. */
export function isHomePath(pathname: string): boolean {
  return pathname === '/' || pathname === '/internal/signed-in-home';
}

/** True on Library shelves and custom list detail. */
export function isLibraryPath(pathname: string): boolean {
  return pathname.startsWith('/library') || pathname.startsWith('/lists/');
}

/** True on Settings and nested settings routes. */
export function isSettingsPath(pathname: string): boolean {
  return pathname === '/settings' || pathname.startsWith('/settings/');
}

/** True on Upcoming and nested upcoming routes. */
export function isUpcomingPath(pathname: string): boolean {
  return pathname === '/upcoming' || pathname.startsWith('/upcoming/');
}

/** True on the signed-in user's own profile and nested profile tabs. */
export function isOwnProfilePath(pathname: string, username: string): boolean {
  if (username === '') {
    return false;
  }
  const href = `/u/${username}`;
  return pathname === href || pathname.startsWith(`${href}/`);
}
