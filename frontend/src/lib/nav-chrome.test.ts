import { describe, expect, it } from 'vitest';

import {
  isHomePath,
  isLibraryPath,
  isOwnProfilePath,
  isSettingsPath,
  isUpcomingPath,
} from './nav-chrome';

describe('isHomePath', () => {
  it('matches home and the signed-in rewrite path', () => {
    expect(isHomePath('/')).toBe(true);
    expect(isHomePath('/internal/signed-in-home')).toBe(true);
  });

  it('rejects other routes', () => {
    expect(isHomePath('/upcoming')).toBe(false);
    expect(isHomePath('/library/diary')).toBe(false);
  });
});

describe('isLibraryPath', () => {
  it('matches library shelves and custom lists', () => {
    expect(isLibraryPath('/library')).toBe(true);
    expect(isLibraryPath('/library/watchlist')).toBe(true);
    expect(isLibraryPath('/lists/abc')).toBe(true);
  });

  it('rejects unrelated routes', () => {
    expect(isLibraryPath('/')).toBe(false);
    expect(isLibraryPath('/upcoming')).toBe(false);
    expect(isLibraryPath('/u/testuser')).toBe(false);
  });
});

describe('isSettingsPath', () => {
  it('matches settings and nested settings routes', () => {
    expect(isSettingsPath('/settings')).toBe(true);
    expect(isSettingsPath('/settings/account')).toBe(true);
  });

  it('rejects unrelated routes', () => {
    expect(isSettingsPath('/')).toBe(false);
    expect(isSettingsPath('/library')).toBe(false);
  });
});

describe('isUpcomingPath', () => {
  it('matches upcoming and nested upcoming routes', () => {
    expect(isUpcomingPath('/upcoming')).toBe(true);
    expect(isUpcomingPath('/upcoming/day')).toBe(true);
  });

  it('rejects unrelated routes', () => {
    expect(isUpcomingPath('/')).toBe(false);
    expect(isUpcomingPath('/library')).toBe(false);
  });
});

describe('isOwnProfilePath', () => {
  it('matches the owner profile and nested tabs', () => {
    expect(isOwnProfilePath('/u/testuser', 'testuser')).toBe(true);
    expect(isOwnProfilePath('/u/testuser/movies', 'testuser')).toBe(true);
  });

  it('rejects other people and empty usernames', () => {
    expect(isOwnProfilePath('/u/other', 'testuser')).toBe(false);
    expect(isOwnProfilePath('/u/testuser', '')).toBe(false);
    expect(isOwnProfilePath('/settings', 'testuser')).toBe(false);
  });
});
