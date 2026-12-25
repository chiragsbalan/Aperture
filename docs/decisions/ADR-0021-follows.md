# ADR-0021 — Follows graph

- **Status:** Accepted
- **Date:** 2026-12-24
- **Related:** [ADR-0009](ADR-0009-public-profiles.md) (public profiles, stub counters); [ADR-0002](ADR-0002-orm-schema.md) (UUIDv7, mixins); [ADR-0005](ADR-0005-auth.md) (session writes)
- **Implements in:** P4.4
- **Does not consume:** ADR-0007 (OpenSearch; still reserved)

## Context

Public profiles already show Followers and Following counters, but those values were stubbed at 0 and the people sheets stayed empty ([ADR-0009](ADR-0009-public-profiles.md)). PLAN P4 ships follows before the activity feed. Profiles remain always public. Users must not import Lists or Library.

## Decision

### Graph

Table `follows`: UUIDv7 `id`, `follower_user_id`, `following_user_id`, timestamps.

- Unique pair `(follower_user_id, following_user_id)`
- Check: no self-follow
- Foreign keys to `users.id` with `ON DELETE CASCADE` for hard delete only
- Indexes `(following_user_id, created_at DESC, id DESC)` and `(follower_user_id, created_at DESC, id DESC)`

The graph is asymmetric. Follow and unfollow are idempotent.

Soft-delete does not fire FK cascade. A trigger on `users.deleted_at` deletes every follow edge touching that user in the same transaction. Reads also join live users (`deleted_at IS NULL`) as defense in depth.

### API

- `POST /api/v1/users/{username}/follow` → 204. Session required. Self-follow → 422. Missing or soft-deleted target → 404.
- `DELETE /api/v1/users/{username}/follow` → 204. Session required. Idempotent.
- `GET /api/v1/users/{username}/followers` and `.../following` → `{ items, total, next_after_id? }`. Public. Keyset `limit` default 24, max 100. Cursor is the follow-edge id; order is `(created_at DESC, id DESC)`.
- `GET /api/v1/users/{username}` returns real `counts.followers` / `counts.following` and `is_following`: `true`/`false` for a signed-in visitor, `null` for guests and the owner.

Follow writes use a dedicated identity rate-limit bucket (`follow_rate_limit_*`, default 30/min). People-list GETs share the existing `users_public` IP bucket.

Users owns the graph. Counters stay assembled in `app.api`.

### Frontend

- Non-owner profiles show a Follow / Following `.btn` control. Guests go to `/login`.
- Followers and Following counters open the existing people sheet, now loaded from the list APIs.
- Deep links `/u/{username}/followers|following` still open the sheet on the profile.

## Alternatives considered

1. **Store follows in Auth** — rejected. The public graph is a Users concern.
2. **Offset pagination** — rejected for people lists. Keyset matches comments and stays stable as edges arrive.
3. **Hide follower lists from guests** — rejected. Profiles and the network are public.

## Consequences

- Profile counters and sheets show live data.
- Activity feed ([ADR-0022](ADR-0022-activity-feed.md)) joins `follows` without a second graph. Followed cards emit from this graph.
- Account close, when it ships, still relies on the `deleted_at` trigger plus read filters.

## Future evolution

- Follow recommendations
- Username reclaim after hard delete
