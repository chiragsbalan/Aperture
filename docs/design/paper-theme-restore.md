# Paper theme restore notes

Paper (light) is disabled in the product UI. Night is the only live theme.
This note keeps the exact Paper specs so the light theme can be restored later.

Live Night tokens remain in `frontend/src/styles/tokens.css`. Type, space,
radius, and motion tokens were shared; Paper only overrode color and a few
elevation / overlay values.

## Type (shared with Night)

- Family: Outfit via `next/font/google` in `frontend/src/app/layout.tsx`
- CSS variables: `--font-outfit`, `--font-display`, `--font-body`
- Display and body both use Outfit
- Header wordmark: `.type-wordmark`
- Landing brand: `.type-brand`
- Title: `.type-title`
- Paper did not use a different font stack, scale, tracking, or leading

## How Paper used to apply

- `<html data-theme="light">`
- Tokens lived under `[data-theme='light']` in `tokens.css`
- Settings offered System / Light / Dark
- `frontend/src/lib/theme.ts` wrote `data-theme` from the preference
- `system` followed `prefers-color-scheme`
- `frontend/src/components/theme-sync.tsx` loaded signed-in
  `preferences.theme` and applied it
- Backend still stores `theme` as `system | light | dark` in user
  preferences JSONB (ADR-0005). The UI no longer reads or edits that field.

## Paper color and surface tokens

These are the exact values that used to live in
`[data-theme='light']`:

```css
[data-theme='light'] {
  color-scheme: light;

  /* Surfaces & text — Paper */
  --color-bg: #f3eee6;
  --color-bg-elevated: #ebe4d8;
  --color-surface: var(--color-bg-elevated);
  --color-fg: #1a1714;
  --color-fg-muted: #6b645c;
  --color-secondary: var(--color-fg-muted);

  /* Brand accent — ink red */
  --color-accent: #b42318;
  --color-accent-soft: rgba(180, 35, 24, 0.12);
  --color-accent-contrast: #f3eee6;
  --color-primary: var(--color-accent);
  --color-primary-soft: var(--color-accent-soft);
  --color-primary-contrast: var(--color-accent-contrast);

  --color-border: rgba(26, 23, 20, 0.16);
  --color-focus: #8f1c14;
  --color-danger: #b42318;
  --color-ok: #4a6fa5;

  --color-action-watchlist: #9a7a3a;
  --color-action-favorites: #c45c6a;
  --color-action-lists: #3d6f94;
  --color-action-log: #2f8f45;
  --color-action-vote: #6e6878;
  --color-rating-orange: #c47a28;

  --bg-glow-purple: transparent;
  --bg-glow-blue: transparent;
  --bg-glow-sheet: transparent;
  --bg-vignette: rgba(26, 23, 20, 0.08);
  --overlay-glow-purple: transparent;
  --overlay-glow-blue: transparent;
  --overlay-tint-purple: var(--color-accent);
  --overlay-tint-soft: var(--color-accent-soft);
  --overlay-header-glow-purple: var(--color-border);
  --overlay-header-glow-blue: var(--color-border);
  --overlay-surface-bg: var(--color-bg-elevated);
  --overlay-backdrop: rgba(12, 11, 9, 0.78);
  --overlay-shadow: 0 6px 16px rgba(26, 23, 20, 0.1);
  --bg-glow-mosaic-purple: transparent;
  --bg-glow-mosaic-blue: transparent;

  --elev-1: none;
  --elev-poster: 0 18px 40px rgba(26, 23, 20, 0.16);
}
```

`--guest-theme-fade-size` and `--guest-theme-fade-size-sm` were Night-block
tokens (`12rem` / `16rem`) and were not overridden for Paper.

## Shared chrome that followed Paper tokens

These did not have a separate Paper stylesheet. They read the tokens above:

- Page field `.light-leak` used `--color-bg`, `--color-accent`,
  `--color-rating-orange`, and `--bg-vignette`
- Guest mosaic veil used `--color-bg`
- Overlays used `--overlay-surface-bg`, `--overlay-backdrop`,
  `--overlay-shadow`
- Accent links, tabs, stars, and focus used `--color-accent` / `--color-focus`
- Library actions used `--color-action-*`

## Restore checklist

1. Put the `[data-theme='light']` block back in `tokens.css`.
2. Restore Settings System / Light / Dark and `theme-sync.tsx` preference
   loading.
3. Let `applyThemePreference` honor `system`, `light`, and `dark` again.
4. Update the always-apply identity / atmosphere / UI rules if Paper is
   live again.
