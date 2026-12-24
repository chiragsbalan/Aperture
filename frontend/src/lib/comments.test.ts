import { describe, expect, it } from 'vitest';

import {
  formatCommentTime,
  mentionQueryAtCursor,
  replaceMentionQuery,
  splitCommentMentions,
} from './comments';

describe('splitCommentMentions', () => {
  it('links handles that match username_at_write or the live username', () => {
    const parts = splitCommentMentions('Hey @oldhandle and @current too', [
      { username_at_write: 'oldhandle', username: 'current' },
    ]);
    expect(parts).toEqual([
      { kind: 'text', text: 'Hey ' },
      { kind: 'mention', text: '@oldhandle', username: 'current' },
      { kind: 'text', text: ' and ' },
      { kind: 'mention', text: '@current', username: 'current' },
      { kind: 'text', text: ' too' },
    ]);
  });

  it('leaves unknown handles as plain text', () => {
    const parts = splitCommentMentions('see @nobody', []);
    expect(parts).toEqual([{ kind: 'text', text: 'see @nobody' }]);
  });
});

describe('mentionQueryAtCursor', () => {
  it('returns the @prefix at the caret when it is long enough', () => {
    expect(mentionQueryAtCursor('hi @ch', 6)).toEqual({
      start: 3,
      query: 'ch',
    });
    expect(mentionQueryAtCursor('hi @c', 5)).toBeNull();
  });
});

describe('replaceMentionQuery', () => {
  it('inserts the live username and a trailing space', () => {
    expect(replaceMentionQuery('hi @ch', 6, 'chirag')).toEqual({
      value: 'hi @chirag ',
      cursor: 11,
    });
  });
});

describe('formatCommentTime', () => {
  it('uses compact relative labels for recent times', () => {
    const now = new Date('2026-09-15T12:00:00.000Z');
    expect(formatCommentTime('2026-09-15T11:59:20.000Z', now)).toBe('Just now');
    expect(formatCommentTime('2026-09-15T11:10:00.000Z', now)).toBe('50m');
  });
});
