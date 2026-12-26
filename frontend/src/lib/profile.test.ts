import { describe, expect, it } from 'vitest';

import {
  apiErrorMessage,
  initialsFromProfile,
  profileOutboundLinks,
  PROFILE_TABS,
} from './profile';

describe('initialsFromProfile', () => {
  it('uses display name words when present', () => {
    expect(initialsFromProfile('Ada Lovelace', 'ada')).toBe('AL');
  });

  it('falls back to username', () => {
    expect(initialsFromProfile(null, 'chirag_b')).toBe('CB');
    expect(initialsFromProfile('', 'ab')).toBe('AB');
  });
});

describe('PROFILE_TABS', () => {
  it('follows Library order and keeps profile-only tabs last', () => {
    expect(PROFILE_TABS.map((tab) => tab.label)).toEqual([
      'Watchlist',
      'Lists',
      'Diary',
      'Reviews',
      'Activity',
    ]);
  });
});

describe('profileOutboundLinks', () => {
  it('puts Website first, then extra links', () => {
    expect(
      profileOutboundLinks({
        website_url: 'https://example.com',
        links: [
          { label: 'Letterboxd', url: 'https://letterboxd.com/ada' },
          { label: 'Notes', url: 'https://notes.example' },
        ],
      }),
    ).toEqual([
      { label: 'Website', url: 'https://example.com' },
      { label: 'Letterboxd', url: 'https://letterboxd.com/ada' },
      { label: 'Notes', url: 'https://notes.example' },
    ]);
  });
});

describe('apiErrorMessage', () => {
  it('reads string and object detail shapes', () => {
    expect(apiErrorMessage({ detail: 'Nope' }, 'fallback')).toBe('Nope');
    expect(
      apiErrorMessage(
        { detail: { message: 'Cooldown', username_rename_available_at: 'x' } },
        'fallback',
      ),
    ).toBe('Cooldown');
  });
});
