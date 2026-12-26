# ADR-0024 — Mobile bottom navigation

- **Status:** Accepted
- **Date:** 2026-12-26
- **Related:** [ADR-0010](ADR-0010-guest-landing-home-shell.md) (guest header); [ADR-0023](ADR-0023-catalog-upcoming-tracking.md) (Upcoming)
- **Implements in:** Missed UI fixes (`feature/missed-ui-fixes`)
- **Amended:** 2026-12-26 — compact bar drops Settings; owner profile carries the gear.

## Context

Signed-in header chrome recently moved Library, Settings, and profile out of an account popup and into the top bar. On phones and portrait tablets that cluster crowds Search, and Upcoming is hard to reach because home side rails stay hidden until landscape from 1024px up.

## Decision

Use the same visibility query as home side rails: `(min-width: 1024px) and (orientation: landscape)`.

- **Signed-in, compact range:** header keeps the wordmark and Search. A fixed bottom bar holds Home, Upcoming, Library, and Profile. Tabs are icon-only. Profile uses the avatar. Settings moves to a gear icon on the owner profile. The bar is hidden from iPad mini landscape upward, where the header still carries Library, Settings, and the profile photo.
- **Guests:** no bottom bar. On the compact range the header adds **Log in**, which opens `/login` (signed-out landing with the login panel). Landscape from 1024px up keeps the existing guest header of wordmark and Search.
- Overlay sheets and search stay above the bar. Action toasts lift above it. Page content gains bottom clearance equal to the bar height.

## Alternatives considered

- Keep Library, Settings, and profile in the compact header. Rejected: Search already overflows on small widths.
- Add a Home tab only and leave the other destinations in the header. Rejected: the compact header still cannot hold five actions plus Search.
- Show the bottom bar for guests. Rejected: guest destinations are marketing, search, and login.

## Consequences

Compact signed-in navigation no longer depends on the header account cluster. Upcoming is a first-class destination on phones. Guest compact chrome now exposes Log in, which amends the ADR-0010 “no header Sign in” rule for that range only.
