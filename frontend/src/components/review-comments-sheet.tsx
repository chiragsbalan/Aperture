'use client';

import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';

import { CommentBody } from '@/components/comment-body';
import { CollectionSheet } from '@/components/collection-sheet';
import { ProfileAvatar } from '@/components/profile-avatar';
import { LoadingEllipsis, SkeletonBlock } from '@/components/skeleton';
import { TrashOutlineIcon } from '@/components/shelf-chrome-icons';
import {
  COMMENT_BODY_MAX,
  COMMENT_WINDOW_LIMIT,
  deleteReviewComment,
  fetchReviewComments,
  formatCommentTime,
  mentionQueryAtCursor,
  postReviewComment,
  replaceMentionQuery,
  suggestUsers,
  type ReviewComment,
  type UserSuggestItem,
} from '@/lib/comments';
import { useActivityFocusGlow } from '@/lib/activity-focus-glow';
import type { LibraryContentType } from '@/lib/library';

function threadIdFor(comment: ReviewComment): string {
  return comment.parent_id ?? comment.id;
}

function CommentWindowSentinel({
  hasMore,
  loadingMore,
  onLoadMore,
}: {
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const onLoadMoreRef = useRef(onLoadMore);
  onLoadMoreRef.current = onLoadMore;

  useEffect(() => {
    if (!hasMore || loadingMore) {
      return;
    }
    const node = sentinelRef.current;
    if (node == null) {
      return;
    }
    const root = node.closest('.scroll-fade-y');
    const tryLoad = () => {
      onLoadMoreRef.current();
    };
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) {
          return;
        }
        tryLoad();
      },
      { root, rootMargin: '80px 0px', threshold: 0 },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [hasMore, loadingMore]);

  if (!hasMore) {
    return null;
  }

  return (
    <div
      ref={sentinelRef}
      className="py-2"
      aria-busy={loadingMore || undefined}
    >
      {loadingMore ? <LoadingEllipsis /> : <div className="h-8" aria-hidden />}
    </div>
  );
}

function CommentRow({
  comment,
  focused,
  signedIn,
  viewerUsername,
  reviewOwnerUsername,
  pendingDelete,
  deletePending,
  onReply,
  onAskDelete,
  onCancelDelete,
  onConfirmDelete,
}: {
  comment: ReviewComment;
  focused: boolean;
  signedIn: boolean;
  viewerUsername: string | null;
  reviewOwnerUsername: string;
  pendingDelete: boolean;
  deletePending: boolean;
  onReply: () => void;
  onAskDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
}) {
  const displayName =
    comment.author.display_name?.trim() || `@${comment.author.username}`;
  const canDelete =
    viewerUsername != null &&
    (viewerUsername === comment.author.username ||
      viewerUsername === reviewOwnerUsername);
  const timeLabel = formatCommentTime(comment.created_at);
  const glow = useActivityFocusGlow(focused);

  return (
    <article
      id={`comment-${comment.id}`}
      data-comment-id={comment.id}
      className={glow ? 'activity-focus-glow' : undefined}
    >
      <div className="flex gap-3">
        <Link
          href={`/u/${encodeURIComponent(comment.author.username)}`}
          className="mt-0.5 shrink-0"
        >
          <ProfileAvatar
            username={comment.author.username}
            displayName={comment.author.display_name}
            avatarUrl={comment.author.avatar_url}
            size="sm"
          />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <Link
              href={`/u/${encodeURIComponent(comment.author.username)}`}
              className="truncate text-sm text-foreground underline decoration-[var(--color-border)] underline-offset-4 transition hover:decoration-accent"
            >
              {displayName}
            </Link>
            {timeLabel !== '' ? (
              <time
                dateTime={comment.created_at}
                className="text-xs text-muted"
              >
                {timeLabel}
              </time>
            ) : null}
          </div>
          {comment.reply_to != null ? (
            <p className="mt-1 text-xs text-muted">
              Replying to{' '}
              <Link
                href={`/u/${encodeURIComponent(comment.reply_to.username)}`}
                className="text-foreground underline decoration-[var(--color-border)] underline-offset-4 transition hover:decoration-accent"
              >
                @{comment.reply_to.username}
              </Link>
            </p>
          ) : null}
          <div className="mt-1">
            <CommentBody body={comment.body} mentions={comment.mentions} />
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            {signedIn ? (
              <button
                type="button"
                className="text-sm text-muted underline-offset-2 hover:text-foreground hover:underline"
                onClick={onReply}
              >
                Reply
              </button>
            ) : null}
            {canDelete && !pendingDelete ? (
              <button
                type="button"
                className="inline-flex text-muted hover:text-[var(--color-danger)]"
                aria-label="Delete comment"
                title="Delete comment"
                onClick={onAskDelete}
              >
                <TrashOutlineIcon className="h-4 w-4" />
              </button>
            ) : null}
          </div>
          {pendingDelete ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn btn-danger"
                disabled={deletePending}
                onClick={onConfirmDelete}
              >
                Delete
              </button>
              <button
                type="button"
                className="btn"
                disabled={deletePending}
                onClick={onCancelDelete}
              >
                Cancel
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}

export function ReviewCommentsSheet({
  open,
  onClose,
  onDismiss,
  kind,
  contentId,
  entryId,
  reviewOwnerUsername,
  signedIn,
  viewerUsername,
  onCountDelta,
  focusCommentId = null,
}: {
  open: boolean;
  onClose: () => void;
  onDismiss: () => void;
  kind: LibraryContentType;
  contentId: string;
  entryId: string;
  reviewOwnerUsername: string;
  signedIn: boolean;
  viewerUsername: string | null;
  onCountDelta: (delta: number) => void;
  focusCommentId?: string | null;
}) {
  const composerId = useId();
  const listboxId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [items, setItems] = useState<ReviewComment[]>([]);
  const [total, setTotal] = useState(0);
  const [nextAfterId, setNextAfterId] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replyTarget, setReplyTarget] = useState<{
    threadId: string;
    username: string | null;
  } | null>(null);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [suggestItems, setSuggestItems] = useState<UserSuggestItem[]>([]);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestActive, setSuggestActive] = useState(0);
  const [suggestAnchor, setSuggestAnchor] = useState({
    top: 0,
    left: 0,
    width: 0,
  });
  const [focusedCommentId, setFocusedCommentId] = useState<string | null>(null);
  const focusedOnceRef = useRef(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    let cancelled = false;
    setStatus('loading');
    setError(null);
    setItems([]);
    setReplyTarget(null);
    setDraft('');
    setPendingDeleteId(null);
    setFocusedCommentId(null);
    focusedOnceRef.current = false;

    async function load() {
      const result = await fetchReviewComments(kind, contentId, entryId, {
        limit: COMMENT_WINDOW_LIMIT,
        flat: true,
      });
      if (cancelled) {
        return;
      }
      if (!result.ok) {
        setStatus('error');
        setError(result.error);
        return;
      }
      let nextItems = result.data.items;
      let nextAfterId = result.data.next_after_id ?? null;
      let total = result.data.total;
      if (focusCommentId != null && focusCommentId !== '') {
        // Walk oldest-first windows until the deep-linked comment is in
        // chronological order. Do not prepend it ahead of earlier rows.
        let pages = 0;
        while (
          !nextItems.some((row) => row.id === focusCommentId) &&
          nextAfterId != null &&
          pages < 50
        ) {
          const more = await fetchReviewComments(kind, contentId, entryId, {
            afterId: nextAfterId,
            limit: COMMENT_WINDOW_LIMIT,
            flat: true,
          });
          if (cancelled) {
            return;
          }
          if (!more.ok) {
            break;
          }
          const seen = new Set(nextItems.map((row) => row.id));
          nextItems = [
            ...nextItems,
            ...more.data.items.filter((row) => !seen.has(row.id)),
          ];
          nextAfterId = more.data.next_after_id ?? null;
          total = more.data.total;
          pages += 1;
        }
        if (nextItems.some((row) => row.id === focusCommentId)) {
          setFocusedCommentId(focusCommentId);
        }
      }
      setItems(nextItems);
      setTotal(total);
      setNextAfterId(nextAfterId);
      setStatus('ready');
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [open, kind, contentId, entryId, focusCommentId]);

  useEffect(() => {
    if (
      status !== 'ready' ||
      focusedCommentId == null ||
      focusedOnceRef.current
    ) {
      return;
    }
    const node = document.getElementById(`comment-${focusedCommentId}`);
    if (node == null) {
      return;
    }
    focusedOnceRef.current = true;
    node.scrollIntoView({ block: 'center' });
  }, [status, focusedCommentId, items]);

  const loadMore = useCallback(async () => {
    if (loadingMore || nextAfterId == null) {
      return;
    }
    setLoadingMore(true);
    const result = await fetchReviewComments(kind, contentId, entryId, {
      afterId: nextAfterId,
      limit: COMMENT_WINDOW_LIMIT,
      flat: true,
    });
    setLoadingMore(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setTotal(result.data.total);
    setNextAfterId(result.data.next_after_id ?? null);
    setItems((current) => {
      const seen = new Set(current.map((row) => row.id));
      return [
        ...current,
        ...result.data.items.filter((row) => !seen.has(row.id)),
      ];
    });
  }, [contentId, entryId, kind, loadingMore, nextAfterId]);

  function startReply(threadId: string, username: string) {
    setReplyTarget({ threadId, username });
    window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  }

  function syncSuggestAnchor() {
    const field = textareaRef.current;
    if (field == null) {
      return;
    }
    const rect = field.getBoundingClientRect();
    setSuggestAnchor({
      top: rect.top - 6,
      left: rect.left,
      width: rect.width,
    });
  }

  useEffect(() => {
    if (!signedIn || !open) {
      setSuggestOpen(false);
      setSuggestItems([]);
      return;
    }
    const cursor = textareaRef.current?.selectionStart ?? draft.length;
    const token = mentionQueryAtCursor(draft, cursor);
    if (token == null) {
      setSuggestOpen(false);
      setSuggestItems([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        const result = await suggestUsers(token.query);
        if (cancelled) {
          return;
        }
        if (!result.ok) {
          setSuggestOpen(false);
          return;
        }
        setSuggestItems(result.items);
        setSuggestActive(0);
        setSuggestOpen(result.items.length > 0);
        syncSuggestAnchor();
      })();
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [draft, open, signedIn]);

  useEffect(() => {
    if (!suggestOpen) {
      return;
    }
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setSuggestOpen(false);
      }
    }
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [suggestOpen]);

  function applySuggestion(username: string) {
    const field = textareaRef.current;
    const cursor = field?.selectionStart ?? draft.length;
    const next = replaceMentionQuery(draft, cursor, username);
    setDraft(next.value);
    setSuggestOpen(false);
    window.requestAnimationFrame(() => {
      field?.focus();
      field?.setSelectionRange(next.cursor, next.cursor);
    });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!signedIn || pending) {
      return;
    }
    const body = draft.trim();
    if (body === '') {
      return;
    }
    setPending(true);
    setError(null);
    const result = await postReviewComment(entryId, {
      body,
      parentId: replyTarget?.threadId,
      replyToUsername: replyTarget?.username ?? undefined,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const created = result.comment;
    setDraft('');
    onCountDelta(1);
    setTotal((current) => current + 1);
    setItems((current) => {
      let next = current;
      if (replyTarget != null) {
        const threadId = replyTarget.threadId;
        next = next.map((row) =>
          row.id === threadId
            ? { ...row, reply_count: row.reply_count + 1 }
            : row,
        );
      }
      if (nextAfterId == null) {
        return [...next, created];
      }
      return next;
    });
    setReplyTarget(null);
  }

  async function confirmDelete(comment: ReviewComment) {
    setDeletePending(true);
    setError(null);
    const result = await deleteReviewComment(entryId, comment.id);
    setDeletePending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPendingDeleteId(null);
    const threadId = threadIdFor(comment);
    if (comment.parent_id == null) {
      const removed = 1 + comment.reply_count;
      onCountDelta(-removed);
      setTotal((current) => Math.max(0, current - removed));
      setItems((current) =>
        current.filter(
          (row) => row.id !== comment.id && row.parent_id !== comment.id,
        ),
      );
      if (replyTarget?.threadId === comment.id) {
        setReplyTarget(null);
      }
      return;
    }
    onCountDelta(-1);
    setTotal((current) => Math.max(0, current - 1));
    setItems((current) =>
      current
        .filter((row) => row.id !== comment.id)
        .map((row) =>
          row.id === threadId
            ? { ...row, reply_count: Math.max(0, row.reply_count - 1) }
            : row,
        ),
    );
  }

  function onComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (suggestOpen && suggestItems.length > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSuggestActive((current) => (current + 1) % suggestItems.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSuggestActive(
          (current) =>
            (current - 1 + suggestItems.length) % suggestItems.length,
        );
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        const picked = suggestItems[suggestActive];
        if (picked != null) {
          applySuggestion(picked.username);
        }
        return;
      }
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  const composer = signedIn ? (
    <form onSubmit={handleSubmit} className="space-y-2">
      {replyTarget != null ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {replyTarget.username != null ? (
            <span className="inline-flex items-center gap-1 text-accent">
              @{replyTarget.username}
              <button
                type="button"
                className="text-muted hover:text-foreground"
                aria-label="Clear mention"
                onClick={() => {
                  setReplyTarget({ ...replyTarget, username: null });
                }}
              >
                ×
              </button>
            </span>
          ) : (
            <span className="text-muted">Reply in thread</span>
          )}
        </div>
      ) : null}
      <div className="flex items-end gap-2">
        <label htmlFor={composerId} className="sr-only">
          Add a comment
        </label>
        <textarea
          ref={textareaRef}
          id={composerId}
          rows={1}
          maxLength={COMMENT_BODY_MAX}
          value={draft}
          placeholder="Add a comment."
          aria-controls={suggestOpen ? listboxId : undefined}
          className="min-h-10 w-full resize-none border border-[var(--color-border)] bg-transparent px-3 py-2 text-sm"
          disabled={pending}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
          onKeyDown={onComposerKeyDown}
        />
        <button
          type="submit"
          className="btn btn-primary shrink-0"
          disabled={pending || draft.trim() === ''}
        >
          Post
        </button>
      </div>
    </form>
  ) : (
    <Link href="/login" className="btn">
      Log in to comment
    </Link>
  );

  const suggestList =
    suggestOpen && suggestItems.length > 0
      ? createPortal(
          <ul
            id={listboxId}
            role="listbox"
            aria-label="Suggested usernames"
            className="form-select-panel overlay-surface overlay-panel-motion"
            style={{
              top: suggestAnchor.top,
              left: suggestAnchor.left,
              width: suggestAnchor.width,
              transform: 'translateY(-100%)',
            }}
          >
            {suggestItems.map((item, index) => {
              const active = index === suggestActive;
              const label = item.display_name?.trim() || item.username;
              return (
                <li key={item.username} role="presentation">
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={['form-select-option', active ? 'is-active' : '']
                      .filter(Boolean)
                      .join(' ')}
                    onMouseEnter={() => {
                      setSuggestActive(index);
                    }}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      applySuggestion(item.username);
                    }}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <ProfileAvatar
                        username={item.username}
                        displayName={item.display_name}
                        avatarUrl={item.avatar_url}
                        size="sm"
                      />
                      <span className="truncate">{label}</span>
                      <span className="truncate text-muted">
                        @{item.username}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>,
          document.body,
        )
      : null;

  return (
    <CollectionSheet
      open={open}
      title="Comments"
      onClose={onClose}
      onDismiss={onDismiss}
      footer={
        <>
          {suggestList}
          {composer}
        </>
      }
    >
      {status === 'loading' ? (
        <div role="status" aria-busy="true" className="space-y-4">
          <span className="sr-only">Loading comments…</span>
          <SkeletonBlock className="h-16 w-full" />
          <SkeletonBlock className="h-16 w-full" />
        </div>
      ) : null}

      {status === 'error' ? (
        <p className="text-sm text-[var(--color-danger)]" role="alert">
          {error ?? 'Could not load comments.'}
        </p>
      ) : null}

      {status === 'ready' && items.length === 0 ? (
        <p className="text-xs text-muted sm:text-sm">No comments yet.</p>
      ) : null}

      {status === 'ready' && total > 0 ? (
        <span className="sr-only">{`${total} comments`}</span>
      ) : null}

      {status === 'ready' && items.length > 0 ? (
        <ul className="space-y-5">
          {items.map((comment) => (
            <li key={comment.id}>
              <CommentRow
                comment={comment}
                focused={focusedCommentId === comment.id}
                signedIn={signedIn}
                viewerUsername={viewerUsername}
                reviewOwnerUsername={reviewOwnerUsername}
                pendingDelete={pendingDeleteId === comment.id}
                deletePending={deletePending}
                onReply={() => {
                  startReply(threadIdFor(comment), comment.author.username);
                }}
                onAskDelete={() => {
                  setPendingDeleteId(comment.id);
                }}
                onCancelDelete={() => {
                  setPendingDeleteId(null);
                }}
                onConfirmDelete={() => {
                  void confirmDelete(comment);
                }}
              />
            </li>
          ))}
        </ul>
      ) : null}

      {status === 'ready' ? (
        <CommentWindowSentinel
          hasMore={nextAfterId != null}
          loadingMore={loadingMore}
          onLoadMore={() => {
            void loadMore();
          }}
        />
      ) : null}

      {error != null && status === 'ready' ? (
        <p className="mt-3 text-sm text-[var(--color-danger)]" role="alert">
          {error}
        </p>
      ) : null}
    </CollectionSheet>
  );
}
