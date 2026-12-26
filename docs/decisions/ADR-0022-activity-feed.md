# ADR-0022 — Activity feed

- **Status:** Accepted
- **Date:** 2026-12-25
- **Related:** [ADR-0009](ADR-0009-public-profiles.md) (public profiles, Activity tab); [ADR-0010](ADR-0010-guest-landing-home-shell.md) (signed-in home); [ADR-0019](ADR-0019-watch-log-as-review.md) (watch-log-as-review, spoilers); [ADR-0020](ADR-0020-review-comments.md) (comments); [ADR-0021](ADR-0021-follows.md) (follows graph)
- **Implements in:** P4.5
- **Does not consume:** ADR-0007 (OpenSearch; still reserved)

## Context

P4.4 shipped the follows graph. Profile Activity is still a stub, and signed-in home still shows a Following “Coming soon” shelf. PLAN P4 ships the activity feed after follows and before outbox / notifications. Users must not import Library, Lists, or Metadata. Title Activity (`/movies|tv/{id}/activity`) is a separate catalog surface.

## Decision

### Storage

Users owns `activity_events`: UUIDv7 `id`, `actor_user_id`, `verb`, `object_type`, `object_id`, `occurred_at`, JSONB `payload`, timestamps.

- Unique `(object_type, object_id)` so one source row maps to one card
- Index `(actor_user_id, occurred_at DESC, id DESC)` for profile timelines
- Index `(occurred_at DESC, id DESC)` for following fan-out
- Foreign key to `users.id` with `ON DELETE CASCADE` for hard delete only
- Payload stores ids, titles, ratings, and spoiler flags. It never stores review note text or comment bodies.

The feed records **current public actions**. It is not an audit log.

### Verbs

One diary log is one card:

| Log contents | Verb |
| --- | --- |
| Note and rating | `reviewed` |
| Rating, no note | `rated` |
| Anything else, including note-only | `watched` |

Also emit `watchlisted`, `listed` (public custom list create or add), `followed`, `liked`, `disliked`, and `commented`.

Never emit favorites or private custom-list membership.

A rewatch is a new log, so it is a new card. Adding a rating or a qualifying review rewrites the same diary card and bumps `occurred_at`. Other diary edits keep `occurred_at` and update payload.

### Mutations

Writes happen in the same database transaction as the source action.

- Edit a log: rewrite the card. If it is no longer a qualifying review, delete like, dislike, and comment cards for that entry.
- Delete a log, remove a list or watchlist item, unfollow, clear a vote, or delete a comment: delete the matching card. Deleting a top-level comment also deletes reply cards.
- Logging a title also removes its watchlist card in the same commit.
- Make a list private: delete that list’s `listed` cards. Make it public: emit cards for the list and its current items, dated from original `created_at`.
- Rename a list: update `list_title` on those cards.
- Soft-delete a user: a trigger deletes events they acted on, follow events that target them, and social events on their reviews. Reads also join live actors.

### Reads

- `GET /api/v1/users/{username}/activity` is public. Guests may read it. Missing or soft-deleted username → 404.
- `GET /api/v1/me/following/activity` requires a session, returns only people the viewer follows, and excludes the viewer.
- Both use `limit` default 24, max 100, and a composite cursor `(occurred_at, id)` newest first.
- Optional repeated `verb` query values restrict the page to those verbs. Unknown verbs are 422.

`app.api` hydrates titles, people, and list visibility. Users returns raw events. Review notes and comment excerpts stay off feed cards. Reads drop events whose list is now private.

Profile and following GETs share the existing `users_public` IP bucket. Following still requires a session.

### Backfill

The Alembic revision is DDL only. Render migrate-on-start must not copy history. An idempotent CLI (`python -m app.api.activity_cli`) upserts existing public diary logs, watchlist items, public custom lists and items, follows, votes, and comments. Production backfill is an explicit ops step after deploy. New actions appear immediately. Older history appears after that CLI finishes.

### Frontend

- Profile Activity replaces the stub. The tab name stays in ProfileNav. Rows are compact text, Letterboxd-style: title, person, and list names are inline links. Cards do not show posters, review notes, or comment excerpts. Clicking a row outside those links opens the destination named on the card: the title, the list, the followed profile, the review, or the comment thread on that title.
- Signed-in home Friends are watching shows recent logs from people the viewer follows. See all goes to `/following`. The right-rail gutter under Diary is Upcoming releases, marked Work in progress.
- Title Activity routes stay unchanged.

## Alternatives considered

1. **Fan-out on write into per-viewer inboxes** — rejected for this slice. Reads join `follows` and `activity_events`. Notifications wait for the outbox slice.
2. **Derive the feed live from diary, lists, and follows** — rejected. Verb rewrites, private-list hiding, and social cards need a stable event row.
3. **Backfill inside the migration** — rejected. Migrate-on-start would stall deploys and mix DDL with a large data copy.
4. **Show review notes on cards** — rejected. Spoiler rules stay on Reviews. Feed cards omit note text.

## Consequences

- Profile Activity, `/following`, and Friends are watching show live public actions.
- Every library, lists, follow, vote, and comment write path must emit, rewrite, or delete events.
- Fan-out-on-read may slow down for large follow graphs.
- History on a fresh deploy is incomplete until the backfill CLI runs.

## Future evolution

- Notifications, email, and outbox / arq (PLAN P4.6)
- Global discover feed
- Follow recommendations
