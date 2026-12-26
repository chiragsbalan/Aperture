# ADR-0020 — Review comments (two-level threads, mentions, keyset windows)

- **Status:** Accepted
- **Date:** 2026-09-15
- **Related:** [ADR-0019](ADR-0019-watch-log-as-review.md) (attach, eligibility, no RSC bodies); [ADR-0002](ADR-0002-orm-schema.md) (UUIDv7, mixins, `ix_`); [ADR-0009](ADR-0009-public-profiles.md) (guest read, `users_public` bucket); [ADR-0018](ADR-0018-username-availability-check.md) (suggest ≠ availability)
- **Implements in:** P4.3
- **Does not consume:** ADR-0007 (OpenSearch; still reserved)

## Context

P4.2 shipped public reviews as qualifying watch logs (note + rating) with helpfulness votes and spoiler gating ([ADR-0019](ADR-0019-watch-log-as-review.md)). Title pages needed conversation **on a review**, Instagram-style: one extra reply level under each top-level comment, with an `@` tag for who you are answering. Notifications, comment likes, and Reddit-style trees are later P4 work.

Spoiler bodies and vote pressed-state already cannot live in cached title RSC (`revalidate=300`). Comment bodies have the same constraint.

## Decision

Comments attach only to **eligible reviews**. There is no free-floating title comment table. Diary-only logs (no note or no rating) 404 on comment APIs (IDOR-style, same as votes).

### Thread model

Two levels only:

- `parent_id` null = top-level comment on the review
- `parent_id` set = reply in that comment’s flat thread

Reply-to-a-reply is **coerced** in the library service: the new row’s parent becomes the top-level comment, and `reply_to_user_id` defaults to the author of the reply that was tapped. The `@` tag addresses a person inside the thread; it is not a third nest.

The comments sheet lists every comment and reply in one chronological column. Rows are not indented and replies are not collapsed under a parent. A reply still shows **Replying to @username** so the addressee stays clear. Reply on any row still posts into that row’s top-level thread.

Postgres enforces depth 1 with trigger `review_comments_reject_nested_parent` (`BEFORE INSERT OR UPDATE`): if `NEW.parent_id` is set and that parent itself has a parent, the statement fails. The happy path never hits the trigger because the service coerces first. This is the first trigger in the repo. Counter deltas stay in the application (not in the trigger) so deletes do not double-decrement.

A composite foreign key `(parent_id, watch_entry_id) → review_comments(id, watch_entry_id)` keeps replies on the same review as their parent.

### Schema

Table `review_comments`: `UuidPrimaryKeyMixin` + `TimestampMixin` (same as `review_votes`; v1 has no edit so `updated_at` is unused). Hard delete. No `SoftDeleteMixin`.

- `watch_entry_id` CASCADE from `watch_entries`
- `author_user_id` CASCADE from `users` (soft-delete is the live account-close path)
- `parent_id` nullable; composite same-entry FK CASCADE
- `reply_to_user_id` SET NULL
- `body` max 500, CHECK trimmed non-empty
- `reply_count` ≥ 0 on top-level rows (replies stay 0)

Table `review_comment_mentions`: unique `(comment_id, user_id)`, `username_at_write` (handle as resolved at post time), both FKs CASCADE.

`watch_entries.comment_count` is denormalized **physical** row count (top-level + replies), updated in the same transaction as insert/delete. List APIs still hide rows whose author is soft-deleted. Badge can therefore exceed visible rows until a later sync.

API delete of a top-level comment: subtract `1 + reply_count` from `comment_count`, then delete the parent (CASCADE replies). Delete of a reply: `-1` on `comment_count` and the parent’s `reply_count`.

v1 caps (service 422): 500 comments per review; 200 replies per thread. Body max 500.

### Mentions and rename

Parsed `@[a-z0-9_]{3,32}` tokens resolve to live users at write. Stored body text is **not** rewritten on username rename. Mention rows keep `username_at_write`; public payloads also include the **current** `username`. The UI links `@oldhandle` to `/u/{current}`.

`GET /api/v1/users/suggest` is a signed-in prefix search (min 2 characters, limit ≤ 8). It is **not** the ADR-0018 anonymous availability probe: session auth, dedicated identity rate limit, no BFF-secret gate.

### API

Public (catalog layer, library service, `Cache-Control: private, no-store`, `users_public` IP bucket):

- `GET /api/v1/movies|tv/{content_id}/reviews/{entry_id}/comments?limit=&after_id=`
- `GET /api/v1/movies|tv/{content_id}/reviews/{entry_id}/comments?flat=true&limit=&after_id=`
- `GET /api/v1/movies|tv/{content_id}/reviews/{entry_id}/comments/{comment_id}`
- `GET /api/v1/movies|tv/{content_id}/reviews/{entry_id}/comments/{comment_id}/replies?limit=&after_id=`

The default list is oldest-first **top-level** comments. `flat=true` returns comments and replies together, oldest-first, for the sheet. Each item includes `parent_id` (`null` on a top-level row). The replies GET remains for a single thread.

No `page`. Keyset windows, oldest-first, default **limit 10** (max 50). Response `{ items, total, next_after_id }`. Title path must match the review or the response is 404.

Writes (session, dedicated `library:rl:comment:*` identity bucket, 30/min):

- `POST /api/v1/me/watch-entries/{entry_id}/comments`
- `DELETE /api/v1/me/watch-entries/{entry_id}/comments/{comment_id}` → 204

Delete is allowed for the comment author **or** the review owner. Guests read; they cannot write. Missing / ineligible / wrong-title ids are 404.

Comment bodies must not be baked into cached title RSC.

## Alternatives considered

1. **Unlimited / Reddit depth** — rejected. Storage stays two levels; depth CHECKs stay simple.
2. **Nested reply rail in the sheet** — rejected for the current UI. The sheet is a flat chronological list. Conversation still uses two-level `parent_id` plus **Replying to @username**.
3. **Title-attached comments** — rejected. Conversation belongs on a review, not a second title surface.
4. **Treat the review body as the conversation root** — rejected. Reviews stay watch logs ([ADR-0019](ADR-0019-watch-log-as-review.md)); comments are a separate table.
5. **Comment like/dislike in v1** — rejected. Votes stay on reviews only.
6. **Inline expanded threads on the title Similar/Reviews strip** — rejected. Explodes tab-stage height; CollectionSheet matches overlay language.
7. **Soft-delete tombstones** — rejected. Hard delete matches diary delete; CASCADE on the top-level row removes the thread.
8. **Notification inbox in v1** — rejected. Mention rows are the hook for later outbox/arq.
9. **Edit / `updated_at` contract** — rejected for v1. Mixin still stores `updated_at` unused; users delete and rewrite.
10. **Spoiler-gate comments with the review body** — rejected for v1. Threads stay readable beside a gated review.
11. **WebSockets** — rejected. Refresh on send.
12. **`@` in body only** — rejected. Structured `reply_to_user_id` plus a mention table survive rename.
13. **Amend ADR-0019 in place** — rejected. Comments are a bounded decision; 0019 cross-links here.
14. **`CreatedAtMixin` / skip `updated_at`** — rejected. Match `ReviewVote` `TimestampMixin`.
15. **Service-only depth cap** — rejected. Concurrent or raw SQL could nest; the trigger is the lock.
16. **Offset `page`** — rejected. Keyset `after_id` windows of 10 for infinite load.

## Consequences

- First Postgres trigger in the repo is depth-only; counters stay in the library service.
- Denormalized `comment_count` / `reply_count` need subtree-aware deletes.
- Mention rows exist without an inbox.
- Review authors can moderate comments on their own review.
- Comments are visible when the review body is spoiler-gated.
- Library may import Users; Users suggest must not import Library.
- Stored `@handle` text can be stale; the href uses the live username.
- Badge `comment_count` can include hidden soft-deleted authors.

## Future evolution

- Comment votes
- Notification inbox (mention rows as the hook)
- Edit / history
- Spoiler flags on comments
- `#comment-` permalinks
- Report / block / mute
- Drop the 200 replies-per-thread cap (and consider dropping 500 comments per review)
- Sync `comment_count` on author soft-delete
- User hard-purge counter repair
