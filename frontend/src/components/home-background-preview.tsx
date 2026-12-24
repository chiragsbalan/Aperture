'use client';

import { usePathname } from 'next/navigation';
import { useState, type CSSProperties, type ReactNode } from 'react';

import { SiteHeader } from '@/components/site-header';
import {
  HOME_BACKGROUND_EFFECTS,
  type HomeBackgroundEffect,
} from '@/lib/home-backgrounds';

interface HomeBackgroundPreviewProps {
  initialBg: HomeBackgroundEffect;
  featuredPosterUrl: string | null;
  mosaicPosters: string[];
  children: ReactNode;
}

/** Dummy signed-in home with a switcher for background studies. */
export function HomeBackgroundPreview({
  initialBg,
  featuredPosterUrl,
  mosaicPosters,
  children,
}: HomeBackgroundPreviewProps) {
  const pathname = usePathname();
  const [effect, setEffect] = useState<HomeBackgroundEffect>(initialBg);
  const washStyle: CSSProperties | undefined =
    featuredPosterUrl != null
      ? { backgroundImage: `url(${featuredPosterUrl})` }
      : undefined;

  function selectEffect(next: HomeBackgroundEffect) {
    setEffect(next);
    const params = new URLSearchParams();
    if (next !== 'current') {
      params.set('bg', next);
    }
    const query = params.toString();
    const nextUrl = query === '' ? pathname : `${pathname}?${query}`;
    window.history.replaceState(window.history.state, '', nextUrl);
  }

  return (
    <div
      className="layout-shell home-bg-preview relative flex min-h-dvh flex-col items-center"
      data-bg={effect}
    >
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <div className="home-bg-preview-layer home-bg-preview-grain" aria-hidden />
      <div
        className="home-bg-preview-layer home-bg-preview-wash"
        style={washStyle}
        aria-hidden
      />
      <div className="home-bg-preview-layer home-bg-preview-light" aria-hidden />
      <div className="home-bg-preview-layer home-bg-preview-iris" aria-hidden />
      <div
        className="home-bg-preview-layer home-bg-preview-projector"
        aria-hidden
      />
      <div className="home-bg-preview-layer home-bg-preview-mosaic" aria-hidden>
        <ul className="home-bg-preview-mosaic-layer">
          {mosaicPosters.map((url, index) => (
            <li
              key={`${url}-${index}`}
              style={{ backgroundImage: `url(${url})` }}
            />
          ))}
        </ul>
      </div>
      <div className="home-bg-preview-layer home-bg-preview-gate" aria-hidden />
      <div className="home-bg-preview-layer home-bg-preview-leak" aria-hidden />
      <SiteHeader />
      <main id="main-content" className="relative z-[1] w-full pb-24">
        {children}
      </main>
      <div
        className="home-bg-preview-switch overlay-surface"
        role="tablist"
        aria-label="Background effect"
      >
        {HOME_BACKGROUND_EFFECTS.map((item) => {
          const selected = item.id === effect;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              className={selected ? 'btn btn-primary' : 'btn'}
              onClick={() => {
                selectEffect(item.id);
              }}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
