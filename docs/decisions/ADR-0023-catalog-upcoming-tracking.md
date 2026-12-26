# ADR-0023 — Catalog Upcoming tracking

- **Status:** Accepted
- **Date:** 2026-12-25
- **Related:** [ADR-0008](ADR-0008-personal-library-lists.md) (Watchlist stays independent); [ADR-0013](ADR-0013-lean-catalog-option-b.md) (lean TV stubs); [ADR-0017](ADR-0017-person-profile-enrichment.md) (person credits); [ADR-0021](ADR-0021-follows.md) (Follow stays person-to-person)
- **Implements in:** Upcoming tracking slice
- **Does not consume:** ADR-0007 (OpenSearch; still reserved)

## Context

Signed-in home already reserved a bottom-right “Upcoming releases” shelf. Users need a private way to track movie, TV, and person release dates without overloading Watchlist or Follow. TV next-episode dates are not on the lean stub today, and season hydrate on calendar read is too expensive.

## Decision

### Storage

New domain `app.upcoming` owns `catalog_tracks`: UUIDv7 `id`, `owner_user_id`, `target_kind` (`movie` | `tv_show` | `person`), nullable `content_id` / `person_id`, timestamps.

- Exactly one target; kind matches the filled id
- Unique per owner and target
- Soft-delete trigger on `users.deleted_at` deletes that owner’s tracks
- Watchlist, Favorites, and Follow stay unchanged

`tv_shows` gains nullable `next_air_date`, `next_season_number`, and `next_episode_number`, filled from TMDb `next_episode_to_air` on stub refresh and ingest.

### Dates and assembly

- Persist tracks only. Derive the calendar and home rail at read time.
- Movies use catalog `release_date`. TV uses stub `next_air_date` only. Upcoming reads never season-hydrate.
- Person tracks expand at read from cached credit titles, then Postgres credits. No write-time person-to-title table.
- Server today is the UTC calendar date. Past dated items drop from views and stay tracked.
- Missing dates go to a Date TBA section outside the month grid. The home rail shows dated items only.
- Display merge is one row per title. Contains/toggle stays per entity.
- A title that appears only because a person is tracked carries `via_person_id` plus the person name and credit. The credit is the person's strongest role on that title: directing, creating, principal acting, principal writing, principal producing, minor acting, department heads, other crew, then assistant jobs. Known-for is only a tiebreaker. Date TBA is the parent section under the calendar whenever there are directly tracked undated movies, directly tracked undated shows, or followed people. Movies, Shows, and People are collapsible groups inside it, each with a disclosure chevron before the label. Opening a person shows that person's upcoming titles in a scrollable sheet. Movie and TV rows on Upcoming open the title page.

### Caps and degrade

- 200 tracks per user
- Expand at most 20 tracked people per request
- At most 40 upcoming titles per person
- At most 3 lean TV stub refreshes per Upcoming request
- Derived Redis cache about 15 minutes; degraded payloads 60 seconds
- Enrich or TMDb misses return partial HTTP 200 with `degraded: true`

### API and UI

Session-required `/api/v1/me/upcoming/tracks`, `/contains`, `/calendar`, `/rail`. `/upcoming` is a month grid with a year-and-month dial in the same popup. Years run from the join year through the latest dated tracked year. Empty years and months are dimmed and stay selectable. A past year-month is dimmed with no status line. Search applies the selected month. It is not a `TitleShelfView`. The grid includes days from the previous and next month; those whole cells are greyed. Calendar day cells show posters only. TV episode codes such as `S3E1` appear in the day list and the Date TBA list. Day-sheet rows also show the followed person's credit when the title is on the calendar through that person. Date TBA uses two columns from the `sm` breakpoint up. Date TBA, day-sheet, and person-sheet rows are fully clickable. A cell shows at most two poster rows and fades the stack when more titles sit behind the day list: four posters on phones and portrait views, six on narrow landscape, and eight on landscape from 1024px up. The home rail uses diary-row language and See more to `/upcoming`. Title pages keep the calendar track icon. Person pages show a person-plus icon beside the name; that control uses the same person track APIs. The accessible name is Follow or Following.

## Alternatives considered

- Build Upcoming from Watchlist and Favorites. Rejected: tracking is independent.
- Reuse Follow for titles and people. Rejected: Follow is person-to-person.
- Season-hydrate TV on calendar read. Rejected: too many TMDb calls.
- Materialize person expansions at write time. Rejected: stale rows and extra tables.

## Consequences

Upcoming stays private and cacheable. Existing catalog rows need a stub refresh before TV next-air dates appear. Person expansion is only as complete as enrich cache or Postgres credits.
