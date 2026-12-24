import { describe, expect, it } from 'vitest';

import {
  HOME_LIGHT_LEAK_ALONG_MIN,
  HOME_LIGHT_LEAK_ALONG_SPAN,
  HOME_LIGHT_LEAK_BIND_FLAG,
  HOME_LIGHT_LEAK_COUNT,
  HOME_LIGHT_LEAK_RANDOMIZE_SCRIPT,
  HOME_LIGHT_LEAK_SIDES,
  applyRandomHomeLightLeak,
  buildHomeLightLeakRandomizeScript,
  computeHomeLightLeakStyleProps,
} from './home-light-leak';

/** Deterministic ``[0, 1)`` stream for seeded shuffle / position tests. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

function leakSide(x: string, y: string): string {
  if (x === '0%') {
    return 'left';
  }
  if (x === '100%') {
    return 'right';
  }
  if (y === '0%') {
    return 'top';
  }
  if (y === '100%') {
    return 'bottom';
  }
  return 'unknown';
}

describe('computeHomeLightLeakStyleProps', () => {
  it('places three leaks on three different sides', () => {
    const props = computeHomeLightLeakStyleProps(seededRandom(42));
    const sides = [1, 2, 3].map((idx) =>
      leakSide(props[`--leak-${idx}-x`]!, props[`--leak-${idx}-y`]!),
    );
    expect(new Set(sides).size).toBe(HOME_LIGHT_LEAK_COUNT);
    for (const side of sides) {
      expect(HOME_LIGHT_LEAK_SIDES).toContain(side);
    }
  });

  it('keeps along-side positions inside the configured range', () => {
    const props = computeHomeLightLeakStyleProps(seededRandom(7));
    for (let idx = 1; idx <= HOME_LIGHT_LEAK_COUNT; idx++) {
      const x = props[`--leak-${idx}-x`]!;
      const y = props[`--leak-${idx}-y`]!;
      const along = x === '0%' || x === '100%' ? y : x;
      const value = Number.parseFloat(along);
      expect(value).toBeGreaterThanOrEqual(HOME_LIGHT_LEAK_ALONG_MIN);
      expect(value).toBeLessThan(
        HOME_LIGHT_LEAK_ALONG_MIN + HOME_LIGHT_LEAK_ALONG_SPAN,
      );
    }
  });

  it('is deterministic for the same seed', () => {
    const a = computeHomeLightLeakStyleProps(seededRandom(11));
    const b = computeHomeLightLeakStyleProps(seededRandom(11));
    expect(a).toEqual(b);
  });

  it('differs across seeds', () => {
    const a = computeHomeLightLeakStyleProps(seededRandom(1));
    const b = computeHomeLightLeakStyleProps(seededRandom(2));
    expect(a).not.toEqual(b);
  });
});

describe('applyRandomHomeLightLeak', () => {
  it('writes only via setProperty (never cssText)', () => {
    const setPropertyCalls: Array<[string, string]> = [];
    const root = {
      style: {
        setProperty(name: string, value: string) {
          setPropertyCalls.push([name, value]);
        },
      },
    };
    applyRandomHomeLightLeak(root, seededRandom(3));
    expect(setPropertyCalls).toHaveLength(HOME_LIGHT_LEAK_COUNT * 2);
    for (const [name] of setPropertyCalls) {
      expect(name.startsWith('--leak-')).toBe(true);
    }
    expect(Object.fromEntries(setPropertyCalls)).toEqual(
      computeHomeLightLeakStyleProps(seededRandom(3)),
    );
  });
});

describe('buildHomeLightLeakRandomizeScript / sync lock', () => {
  const script = HOME_LIGHT_LEAK_RANDOMIZE_SCRIPT;

  it('matches a fresh buildHomeLightLeakRandomizeScript() call', () => {
    expect(script).toBe(buildHomeLightLeakRandomizeScript());
  });

  it('targets document.documentElement and uses setProperty only', () => {
    expect(script).toContain('document.documentElement');
    expect(script).toContain('setProperty');
    expect(script).not.toContain('cssText');
  });

  it('embeds shared constants', () => {
    expect(script).toContain(JSON.stringify([...HOME_LIGHT_LEAK_SIDES]));
    expect(script).toContain(`n < ${HOME_LIGHT_LEAK_COUNT}`);
    expect(script).toContain(String(HOME_LIGHT_LEAK_ALONG_MIN));
    expect(script).toContain(String(HOME_LIGHT_LEAK_ALONG_SPAN));
    expect(script).toContain(JSON.stringify(HOME_LIGHT_LEAK_BIND_FLAG));
  });

  it('binds pageshow only when event.persisted (with global bind guard)', () => {
    expect(script).toContain("addEventListener('pageshow'");
    expect(script).toContain('event.persisted');
    expect(script).toContain(
      `var BIND_FLAG = ${JSON.stringify(HOME_LIGHT_LEAK_BIND_FLAG)}`,
    );
    expect(script).toMatch(/if\s*\(\s*!window\[BIND_FLAG\]\s*\)/);
    expect(script).toContain('window[BIND_FLAG] = true');
  });
});
