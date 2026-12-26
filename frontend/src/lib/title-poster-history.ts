/**
 * @fileoverview Track browser history direction for poster morphs.
 *
 * ``popstate`` fires for Back and Forward. Poster flights need the direction
 * so a Forward restore of a title page does not run the Back-to-list FLIP.
 */

export type TitlePosterHistoryDirection = 'back' | 'forward' | 'unknown';

let installed = false;
let cursor = 0;
let trail: string[] = [];

function hrefNow(): string {
  return `${window.location.pathname}${window.location.search}`;
}

function hrefFromUrl(url: string | URL | null | undefined): string {
  if (url == null || url === '') {
    return hrefNow();
  }
  try {
    const parsed = new URL(String(url), window.location.href);
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return hrefNow();
  }
}

/** Patch history once so Back/Forward can be distinguished on popstate. */
export function installTitlePosterHistoryTracker(): void {
  if (installed || typeof window === 'undefined') {
    return;
  }
  installed = true;
  trail = [hrefNow()];
  cursor = 0;

  const push = window.history.pushState.bind(window.history);
  const replace = window.history.replaceState.bind(window.history);

  window.history.pushState = (data, unused, url) => {
    const result = push(data, unused, url);
    trail = trail.slice(0, cursor + 1);
    trail.push(hrefFromUrl(url));
    cursor += 1;
    return result;
  };

  window.history.replaceState = (data, unused, url) => {
    const result = replace(data, unused, url);
    trail[cursor] = hrefFromUrl(url);
    return result;
  };
}

/** Read whether the current popstate moved backward or forward. */
export function consumeTitlePosterHistoryDirection(): TitlePosterHistoryDirection {
  const url = hrefNow();
  if (cursor > 0 && trail[cursor - 1] === url) {
    cursor -= 1;
    return 'back';
  }
  if (cursor + 1 < trail.length && trail[cursor + 1] === url) {
    cursor += 1;
    return 'forward';
  }
  const index = trail.lastIndexOf(url);
  if (index >= 0) {
    const direction: TitlePosterHistoryDirection =
      index < cursor ? 'back' : index > cursor ? 'forward' : 'unknown';
    cursor = index;
    return direction;
  }
  trail = [url];
  cursor = 0;
  return 'unknown';
}

/** True on movie and TV title detail routes, including TMDb resolve paths. */
export function isTitleDetailPath(pathname: string): boolean {
  return pathname.startsWith('/movies/') || pathname.startsWith('/tv/');
}
