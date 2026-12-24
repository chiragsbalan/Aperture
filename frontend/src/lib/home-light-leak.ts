/**
 * @fileoverview Random light-leak spots for the app page field.
 *
 * Picks three different viewport sides, then a random point along each side.
 * Always write ``--leak-*`` on ``document.documentElement`` via ``setProperty``.
 */

/** Viewport edges a leak can sit on. */
export type HomeLightLeakSide = 'top' | 'right' | 'bottom' | 'left';

/** The four sides, shuffled before three are chosen. */
export const HOME_LIGHT_LEAK_SIDES: readonly HomeLightLeakSide[] = [
  'top',
  'right',
  'bottom',
  'left',
];

/** Number of leak spots on signed-in home. */
export const HOME_LIGHT_LEAK_COUNT = 3;

/** Keep spots off the corners so each leak reads as belonging to one side. */
export const HOME_LIGHT_LEAK_ALONG_MIN = 12;

/** Random span added to {@link HOME_LIGHT_LEAK_ALONG_MIN}. */
export const HOME_LIGHT_LEAK_ALONG_SPAN = 76;

/** ``window`` flag so ``pageshow`` is bound once across script re-runs. */
export const HOME_LIGHT_LEAK_BIND_FLAG = '__apertureHomeLightLeakBound';

export type HomeLightLeakRandom = () => number;

/** Computed ``--leak-*`` custom properties for one random layout. */
export type HomeLightLeakStyleProps = Record<string, string>;

interface HomeLightLeakSpot {
  x: string;
  y: string;
}

function shuffleInPlace<T>(items: T[], random: HomeLightLeakRandom): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const tmp = items[i]!;
    items[i] = items[j]!;
    items[j] = tmp;
  }
}

function spotOnSide(
  side: HomeLightLeakSide,
  random: HomeLightLeakRandom,
): HomeLightLeakSpot {
  const along = `${(
    HOME_LIGHT_LEAK_ALONG_MIN +
    random() * HOME_LIGHT_LEAK_ALONG_SPAN
  ).toFixed(1)}%`;
  switch (side) {
    case 'top':
      return { x: along, y: '0%' };
    case 'right':
      return { x: '100%', y: along };
    case 'bottom':
      return { x: along, y: '100%' };
    case 'left':
      return { x: '0%', y: along };
    default:
      return { x: '0%', y: '0%' };
  }
}

/**
 * Pure layout generator for the three signed-in home light leaks.
 *
 * ``random`` must return values in ``[0, 1)`` (same contract as ``Math.random``).
 */
export function computeHomeLightLeakStyleProps(
  random: HomeLightLeakRandom = Math.random,
): HomeLightLeakStyleProps {
  const sides = [...HOME_LIGHT_LEAK_SIDES];
  shuffleInPlace(sides, random);
  const props: HomeLightLeakStyleProps = {};
  for (let n = 0; n < HOME_LIGHT_LEAK_COUNT; n++) {
    const side = sides[n]!;
    const spot = spotOnSide(side, random);
    const idx = n + 1;
    props[`--leak-${idx}-x`] = spot.x;
    props[`--leak-${idx}-y`] = spot.y;
  }
  return props;
}

/**
 * Apply a fresh random leak layout via ``setProperty`` on ``root``.
 *
 * Production call sites should pass ``document.documentElement`` (the default).
 */
export function applyRandomHomeLightLeak(
  root: {
    style: { setProperty: (name: string, value: string) => void };
  } = document.documentElement,
  random: HomeLightLeakRandom = Math.random,
): void {
  const props = computeHomeLightLeakStyleProps(random);
  for (const [name, value] of Object.entries(props)) {
    root.style.setProperty(name, value);
  }
}

/**
 * Build the ``beforeInteractive`` IIFE from shared constants + one algorithm
 * template (pageshow bfcache re-roll + global bind guard included).
 */
export function buildHomeLightLeakRandomizeScript(): string {
  const sidesLiteral = JSON.stringify([...HOME_LIGHT_LEAK_SIDES]);
  const bindFlagLiteral = JSON.stringify(HOME_LIGHT_LEAK_BIND_FLAG);

  return `(() => {
  var BIND_FLAG = ${bindFlagLiteral};
  function shuffle(items) {
    for (var i = items.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = items[i];
      items[i] = items[j];
      items[j] = tmp;
    }
  }
  function spotOnSide(side) {
    var along = (${HOME_LIGHT_LEAK_ALONG_MIN} + Math.random() * ${HOME_LIGHT_LEAK_ALONG_SPAN}).toFixed(1) + '%';
    if (side === 'top') return { x: along, y: '0%' };
    if (side === 'right') return { x: '100%', y: along };
    if (side === 'bottom') return { x: along, y: '100%' };
    return { x: '0%', y: along };
  }
  function apply() {
    try {
      var root = document.documentElement;
      var sides = ${sidesLiteral}.slice();
      shuffle(sides);
      for (var n = 0; n < ${HOME_LIGHT_LEAK_COUNT}; n++) {
        var spot = spotOnSide(sides[n]);
        var idx = n + 1;
        root.style.setProperty('--leak-' + idx + '-x', spot.x);
        root.style.setProperty('--leak-' + idx + '-y', spot.y);
      }
    } catch (e) {}
  }
  apply();
  try {
    if (!window[BIND_FLAG]) {
      window[BIND_FLAG] = true;
      window.addEventListener('pageshow', function (event) {
        if (!event.persisted) return;
        apply();
      });
    }
  } catch (e) {}
})();`;
}

/**
 * Inline IIFE for root layout ``beforeInteractive`` — generated from
 * {@link buildHomeLightLeakRandomizeScript}.
 */
export const HOME_LIGHT_LEAK_RANDOMIZE_SCRIPT =
  buildHomeLightLeakRandomizeScript();
