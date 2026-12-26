# ADR-0009 — Public profiles (shell + library surfaces)

- **Status:** Accepted
- **Date:** 2026-08-03
- **Related:** [ADR-0005](ADR-0005-auth.md) (Users profile ownership); [ADR-0008](ADR-0008-personal-library-lists.md) (list visibility + diary AuthZ); profile-complete track `pc.1`–`pc.8`
- **Implements in:** `pc.1` Profile shell + public diary wall; `pc.2` public Watchlist + Lists tabs; later slices add reviews/follows/activity/stats under `/u/{username}/…`
- **Amended:** 2026-08-05 (pc.2) — Watchlist/Lists nav; fixed system visibility; diary ratings cross-ref; shared public IP rate-limit bucket
- **Amended:** 2026-09-15 (P4.2) — profile **Reviews** tab ships; Activity tab still stub; title Activity APIs join public IP bucket
- **Amended:** 2026-09-15 (P4.3) — title review comment/reply GETs join the public IP bucket ([ADR-0020](ADR-0020-review-comments.md))
- **Amended:** 2026-12-24 (P4.4) — real follow counters, `is_following`, public followers/following lists ([ADR-0021](ADR-0021-follows.md))
- **Amended:** 2026-12-25 (P4.5) — public profile Activity timeline ([ADR-0022](ADR-0022-activity-feed.md))

## Context

P1.4 shipped a minimal public profile (`GET /users/{username}` → username / display_name / bio). The product needs a Letterboxd-depth public profile while keeping Aperture’s modular monolith boundaries (Users must not import Lists/Library). Profiles themselves are always public. **Custom lists** may be private; **watchlist is always public** and **favorites are always private** (pc.2 / ADR-0008).

## Decision

### Profile identity

- Profiles are **always public** when the user exists and is not soft-deleted (`deleted_at IS NULL`).
- Soft-deleted usernames return **404** on all public profile routes. Usernames remain reserved until hard delete / admin reclaim.
- Shell fields (Users-owned): `username`, `display_name`, `bio`, optional `avatar_url` / `website_url` (HTTPS only), `links` JSONB (≤3 `{label,url}`).
- No avatar file upload in this track — HTTPS URL string only.

### API shape

- `GET /api/v1/users/{username}` returns shell + `is_owner` + `counts` (`movies`, `shows`, `followers`, `following`).
- **Counters assembled in `app.api`** (orchestrating Library for distinct logged titles). Users domain never imports Lists/Library.
- `movies` / `shows` = distinct diary titles by type. **P4.4** ([ADR-0021](ADR-0021-follows.md)) returns live `followers` / `following` counts and `is_following`. UI must not show fabricated demo people.
- `GET /api/v1/users/{username}/watch-entries` — **always public** diary page (includes optional `rating` / `note`). Soft-deleted / missing username → **404**. Owner mutate/list remains on `/api/v1/me/watch-entries` (see [ADR-0008](ADR-0008-personal-library-lists.md)).
- `GET /api/v1/users/{username}/watchlist` — always-public watchlist page; empty when no system row exists (**no** lazy-create on public read).
- `GET /api/v1/users/{username}/lists` — custom-list index only (owners see all; visitors see `public`).
- **Public IP rate-limit bucket** (`users_public_rate_limit_*`, CacheBackend / Redis when available) covers: profile shell, public diary, public watchlist, public lists index, public by-id custom list GETs (`GET /lists/{id}`, `/items`), **and** title Activity GETs (`GET /movies|tv/{id}/reviews`, `/reviews/{entry_id}`, `/reviews/{entry_id}/comments`, `/reviews/{entry_id}/comments/{comment_id}`, `/reviews/{entry_id}/comments/{comment_id}/replies`, `/ratings`, `/lists`) plus `GET /users/{username}/reviews`, **P4.4** `GET /users/{username}/followers|following`, and **P4.5** `GET /users/{username}/activity`. Trusted client IP — same pattern as search. Signed-in username suggest (`GET /users/suggest`) uses a dedicated identity bucket, not this IP bucket ([ADR-0020](ADR-0020-review-comments.md)). Follow writes use a dedicated identity bucket ([ADR-0021](ADR-0021-follows.md)).

### Frontend

- Routes under `/u/[username]` with layout shell + ProfileNav tabs: **Watchlist**, **Lists**, **Diary** (index / wall), **Reviews**, **Activity**. Overlapping library tabs follow Library order; Reviews then Activity stay at the end.
- **pc.1** owns the public diary wall (`ProfileDiary` on the profile index): paginated entries with client page + accumulated-view caches (`PUBLIC_DIARY_TTL_MS`), clear-all invalidation on diary mutations and on logout. Owner edit/delete uses shell `is_owner` context (no duplicate profile GET).
- **pc.2** adds always-public **Watchlist** tab (`/u/{username}/watchlist`) and **Lists** tab (`/u/{username}/lists`). Favorites are never on the public profile (owner-only `/library/favorites`).
- **P4.2** ([ADR-0019](ADR-0019-watch-log-as-review.md)) ships the **Reviews** tab (`/u/{username}/reviews`): paginated qualifying watch logs (note + rating), same eligibility and spoiler/vote behavior as title reviews.
- **P4.5** ([ADR-0022](ADR-0022-activity-feed.md)) ships the **Activity** tab (`/u/{username}/activity`): that person’s public actions. Guests may read it.
- Standalone Movies / Shows collection pages (`/u/{username}/movies|shows`) derive unique titles from the **public** diary for every viewer. **P4.4** loads Followers/Following sheets from the live graph.
- Account menu: header opens `/u/{username}`; nav is Library + Settings only. Owner Library (`/library/*`) is private workspace only.
- Owner “Edit profile” → `/settings` (avatar/website/links). Avatar upload/CDN is **[ADR-0014](ADR-0014-avatar-r2-cdn.md)** (R2 + custom domain); until R2 is configured, upload returns 503 and UI stays initials-only.
- Profile tab content may mount while the shell header is still loading so tab fetches overlap the profile GET.

## Alternatives considered

1. **Monolithic profile DTO with embedded shelves** — rejected; tab payloads stay domain-owned for pagination and AuthZ.
2. **Counters inside Users service** — rejected; breaks import-linter (Users ↛ Lists/Library).
3. **Profile-level privacy** — rejected; product lock is always-public profiles.
4. **Demo followers/following in production UI** — rejected; show real counts (0 until pc.6) only.

## Consequences

- **pc.1** ships the public diary wall and public Movies/Shows shelves derived from it.
- **pc.2** ships public Lists + always-public watchlist; favorites stay private.
- **P4.2** ships profile Reviews. **P4.5** ships the Activity tab from `activity_events`.
- Client diary caches are best-effort: TTL expiry plus clear-all on mutate/logout; logout-only clear is not a hard security boundary for previously viewed public pages.
- Aggressive diary/list pagination shares the public IP budget — tune `USERS_PUBLIC_RATE_LIMIT_MAX_PER_IP` if legitimate browsing hits 429.
- Diary half-star ratings on public walls are **[ADR-0008](ADR-0008-personal-library-lists.md) / pc.2** (optional `watch_entries.rating`), not a separate ratings ADR.
- **ADR numbering note:** [ADR-0010](ADR-0010-guest-landing-home-shell.md) is guest/signed-in home shell; [ADR-0011](ADR-0011-title-poster-morph.md) / [ADR-0012](ADR-0012-brand-shell-atmosphere.md) are UI morph/atmosphere. Later profile slices (reviews, follows, activity, title-level ratings if any) take the **next free** ADR ids after 0012 — not the old “0010–0013” reservation.

## Future evolution

- Location field; richer link types. (Avatar upload / CDN → [ADR-0014](ADR-0014-avatar-r2-cdn.md).)
- Activity notifications after the feed (P4.6).
