import { apiErrorMessage } from '@/lib/profile';
import type { LibraryContentType } from '@/lib/library';
import type { ReviewAuthor } from '@/lib/reviews';

export const COMMENT_WINDOW_LIMIT = 10;
export const COMMENT_BODY_MAX = 500;

export interface CommentMention {
  username_at_write: string;
  username: string;
}

export interface CommentReplyTo {
  username: string;
  display_name: string | null;
}

export interface ReviewComment {
  id: string;
  body: string;
  created_at: string;
  author: ReviewAuthor;
  reply_count: number;
  reply_to: CommentReplyTo | null;
  mentions: CommentMention[];
  parent_id: string | null;
}

export type ReviewCommentDetail = ReviewComment;

export interface CommentWindow {
  items: ReviewComment[];
  total: number;
  next_after_id?: string;
}

export interface UserSuggestItem {
  username: string;
  display_name: string | null;
  avatar_url: string | null;
}

export type CommentBodyPart =
  | { kind: 'text'; text: string }
  | { kind: 'mention'; text: string; username: string };

const HANDLE_RE = /@([a-z0-9_]{3,32})/gi;
const MENTION_TOKEN_RE = /(?:^|[^a-z0-9_])@([a-z0-9_]{0,32})$/i;

type ApiError = { ok: false; status: number; error: string };

function catalogPath(kind: LibraryContentType): 'movies' | 'tv' {
  return kind === 'tv' ? 'tv' : 'movies';
}

async function parseApiError(
  res: Response,
  fallback: string,
): Promise<ApiError> {
  let message = fallback;
  try {
    message = apiErrorMessage(await res.json(), fallback);
  } catch {
    // Keep fallback when the body is not JSON.
  }
  return { ok: false, status: res.status, error: message };
}

function commentsUrl(
  kind: LibraryContentType,
  contentId: string,
  entryId: string,
  commentId?: string,
): string {
  const path = catalogPath(kind);
  const base = `/api/proxy/api/v1/${path}/${encodeURIComponent(contentId)}/reviews/${encodeURIComponent(entryId)}/comments`;
  if (commentId == null) {
    return base;
  }
  return `${base}/${encodeURIComponent(commentId)}/replies`;
}

async function fetchCommentWindow(
  url: string,
  params: { afterId?: string; limit?: number; flat?: boolean },
  fallback: string,
): Promise<{ ok: true; data: CommentWindow } | ApiError> {
  const search = new URLSearchParams({
    limit: String(params.limit ?? COMMENT_WINDOW_LIMIT),
  });
  if (params.afterId != null && params.afterId !== '') {
    search.set('after_id', params.afterId);
  }
  if (params.flat === true) {
    search.set('flat', 'true');
  }
  const res = await fetch(`${url}?${search.toString()}`, { cache: 'no-store' });
  if (!res.ok) {
    return parseApiError(res, fallback);
  }
  return { ok: true, data: (await res.json()) as CommentWindow };
}

export async function fetchReviewComments(
  kind: LibraryContentType,
  contentId: string,
  entryId: string,
  params: { afterId?: string; limit?: number; flat?: boolean } = {},
): Promise<{ ok: true; data: CommentWindow } | ApiError> {
  return fetchCommentWindow(
    commentsUrl(kind, contentId, entryId),
    params,
    'Could not load comments.',
  );
}

export async function fetchReviewComment(
  kind: LibraryContentType,
  contentId: string,
  entryId: string,
  commentId: string,
): Promise<{ ok: true; comment: ReviewCommentDetail } | ApiError> {
  const path = catalogPath(kind);
  const res = await fetch(
    `/api/proxy/api/v1/${path}/${encodeURIComponent(contentId)}/reviews/${encodeURIComponent(entryId)}/comments/${encodeURIComponent(commentId)}`,
    { cache: 'no-store' },
  );
  if (!res.ok) {
    return parseApiError(res, 'Could not load this comment.');
  }
  return { ok: true, comment: (await res.json()) as ReviewCommentDetail };
}

export async function fetchReviewCommentReplies(
  kind: LibraryContentType,
  contentId: string,
  entryId: string,
  commentId: string,
  params: { afterId?: string; limit?: number } = {},
): Promise<{ ok: true; data: CommentWindow } | ApiError> {
  return fetchCommentWindow(
    commentsUrl(kind, contentId, entryId, commentId),
    params,
    'Could not load replies.',
  );
}

export async function postReviewComment(
  entryId: string,
  body: {
    body: string;
    parentId?: string;
    replyToUsername?: string;
  },
): Promise<{ ok: true; comment: ReviewComment } | ApiError> {
  const payload: {
    body: string;
    parent_id?: string;
    reply_to_username?: string;
  } = { body: body.body };
  if (body.parentId != null) {
    payload.parent_id = body.parentId;
  }
  if (body.replyToUsername != null && body.replyToUsername !== '') {
    payload.reply_to_username = body.replyToUsername;
  }
  const res = await fetch(
    `/api/proxy/api/v1/me/watch-entries/${encodeURIComponent(entryId)}/comments`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) {
    return parseApiError(res, 'Could not post comment.');
  }
  return { ok: true, comment: (await res.json()) as ReviewComment };
}

export async function deleteReviewComment(
  entryId: string,
  commentId: string,
): Promise<{ ok: true } | ApiError> {
  const res = await fetch(
    `/api/proxy/api/v1/me/watch-entries/${encodeURIComponent(entryId)}/comments/${encodeURIComponent(commentId)}`,
    { method: 'DELETE' },
  );
  if (!res.ok) {
    return parseApiError(res, 'Could not delete comment.');
  }
  return { ok: true };
}

export async function suggestUsers(
  query: string,
  limit = 8,
): Promise<{ ok: true; items: UserSuggestItem[] } | ApiError> {
  const search = new URLSearchParams({
    q: query,
    limit: String(limit),
  });
  const res = await fetch(
    `/api/proxy/api/v1/users/suggest?${search.toString()}`,
    { cache: 'no-store' },
  );
  if (!res.ok) {
    return parseApiError(res, 'Could not search usernames.');
  }
  const data = (await res.json()) as { items: UserSuggestItem[] };
  return { ok: true, items: data.items };
}

/**
 * Split a stored comment body into plain text and mention links.
 * Visible `@handle` stays as written; href uses the live username.
 */
export function splitCommentMentions(
  body: string,
  mentions: ReadonlyArray<CommentMention>,
): CommentBodyPart[] {
  const parts: CommentBodyPart[] = [];
  let cursor = 0;
  HANDLE_RE.lastIndex = 0;
  let match = HANDLE_RE.exec(body);
  while (match != null) {
    const start = match.index;
    const token = match[0];
    const written = match[1] ?? '';
    if (start > cursor) {
      parts.push({ kind: 'text', text: body.slice(cursor, start) });
    }
    const mention = mentions.find(
      (row) =>
        row.username_at_write.toLowerCase() === written.toLowerCase() ||
        row.username.toLowerCase() === written.toLowerCase(),
    );
    if (mention != null) {
      parts.push({
        kind: 'mention',
        text: token,
        username: mention.username,
      });
    } else {
      parts.push({ kind: 'text', text: token });
    }
    cursor = start + token.length;
    match = HANDLE_RE.exec(body);
  }
  if (cursor < body.length) {
    parts.push({ kind: 'text', text: body.slice(cursor) });
  }
  return mergeAdjacentText(parts);
}

function mergeAdjacentText(parts: CommentBodyPart[]): CommentBodyPart[] {
  const merged: CommentBodyPart[] = [];
  for (const part of parts) {
    const last = merged[merged.length - 1];
    if (part.kind === 'text' && last?.kind === 'text') {
      last.text += part.text;
      continue;
    }
    merged.push({ ...part });
  }
  return merged;
}

/** Active `@prefix` token ending at the caret, when it is at least 2 chars. */
export function mentionQueryAtCursor(
  value: string,
  cursor: number,
): { start: number; query: string } | null {
  const prefix = value.slice(0, cursor);
  const match = MENTION_TOKEN_RE.exec(prefix);
  if (match == null || match.index == null) {
    return null;
  }
  const atIndex = prefix.lastIndexOf('@');
  if (atIndex < 0) {
    return null;
  }
  const query = match[1] ?? '';
  if (query.length < 2) {
    return null;
  }
  return { start: atIndex, query };
}

export function replaceMentionQuery(
  value: string,
  cursor: number,
  username: string,
): { value: string; cursor: number } {
  const token = mentionQueryAtCursor(value, cursor);
  if (token == null) {
    const inserted = `@${username} `;
    const next = `${value.slice(0, cursor)}${inserted}${value.slice(cursor)}`;
    return { value: next, cursor: cursor + inserted.length };
  }
  const inserted = `@${username} `;
  const next = `${value.slice(0, token.start)}${inserted}${value.slice(cursor)}`;
  return { value: next, cursor: token.start + inserted.length };
}

/** Compact comment timestamp (`Just now`, `3h`, `15 Mar`). */
export function formatCommentTime(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const deltaMs = now.getTime() - date.getTime();
  if (deltaMs < 60_000) {
    return 'Just now';
  }
  const minutes = Math.floor(deltaMs / 60_000);
  if (minutes < 60) {
    return `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  if (days < 7) {
    return `${days}d`;
  }
  const sameYear = date.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: sameYear ? undefined : 'numeric',
  }).format(date);
}
