import { describe, expect, it } from 'vitest';

import { activityDestination, type ActivityEvent } from './activity';

function event(overrides: Partial<ActivityEvent>): ActivityEvent {
  return {
    id: 'evt',
    verb: 'watched',
    occurred_at: '2026-12-25T00:00:00Z',
    actor: {
      id: 'actor',
      username: 'ada',
      display_name: 'Ada',
      avatar_url: null,
    },
    content: {
      type: 'movie',
      id: 'movie-1',
      title: 'Woman in the Dunes',
      year: 1964,
      poster_url: null,
    },
    list: null,
    target_user: null,
    review_owner: null,
    rating: null,
    watched_at: null,
    contains_spoilers: false,
    review_entry_id: null,
    comment_id: null,
    comment_parent_id: null,
    ...overrides,
  };
}

describe('activityDestination', () => {
  it('opens the title for logs, ratings, and watchlist adds', () => {
    expect(activityDestination(event({ verb: 'watched' }))).toBe(
      '/movies/movie-1',
    );
    expect(activityDestination(event({ verb: 'rated' }))).toBe(
      '/movies/movie-1',
    );
    expect(activityDestination(event({ verb: 'watchlisted' }))).toBe(
      '/movies/movie-1',
    );
  });

  it('opens the named review for reviews and votes', () => {
    expect(
      activityDestination(
        event({ verb: 'reviewed', review_entry_id: 'entry-1' }),
      ),
    ).toBe('/movies/movie-1?review=entry-1');
    expect(
      activityDestination(event({ verb: 'liked', review_entry_id: 'entry-1' })),
    ).toBe('/movies/movie-1?review=entry-1');
  });

  it('opens the named comment on that review', () => {
    expect(
      activityDestination(
        event({
          verb: 'commented',
          review_entry_id: 'entry-1',
          comment_id: 'comment-1',
        }),
      ),
    ).toBe('/movies/movie-1?review=entry-1&comment=comment-1');
  });

  it('opens a created list and a followed profile', () => {
    expect(
      activityDestination(
        event({
          verb: 'listed',
          content: null,
          list: { id: 'list-1', title: 'Night films' },
        }),
      ),
    ).toBe('/lists/list-1');
    expect(
      activityDestination(
        event({
          verb: 'followed',
          content: null,
          target_user: {
            id: 'user-2',
            username: 'jonas',
            display_name: 'Jonas Reid',
            avatar_url: null,
          },
        }),
      ),
    ).toBe('/u/jonas');
  });
});
