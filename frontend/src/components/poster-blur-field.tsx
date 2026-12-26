'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';

const TMDB_POSTER_URL_RE = /^https:\/\/image\.tmdb\.org\/t\/p\//;

async function fetchFallbackPosterUrl(): Promise<string | null> {
  try {
    const res = await fetch('/api/catalog/featured-poster', {
      cache: 'no-store',
    });
    if (!res.ok) {
      return null;
    }
    const data = (await res.json()) as { poster_url?: string | null };
    const poster = data.poster_url;
    if (typeof poster === 'string' && TMDB_POSTER_URL_RE.test(poster)) {
      return poster;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Viewport-fixed blurred poster used as the default app page field.
 * Decorative only. Recovers on the client when the layout fetch missed.
 */
export function PosterBlurField({ posterUrl }: { posterUrl?: string | null }) {
  const [url, setUrl] = useState(posterUrl ?? null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  useEffect(() => {
    setUrl(posterUrl ?? null);
  }, [posterUrl]);

  useEffect(() => {
    if (url != null && url !== '') {
      return;
    }
    let cancelled = false;
    void fetchFallbackPosterUrl().then((next) => {
      if (!cancelled && next != null && next !== failedUrl) {
        setUrl(next);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [failedUrl, url]);

  if (url == null || url === '') {
    return null;
  }
  return (
    <div className="poster-blur-field" aria-hidden>
      <Image
        src={url}
        alt=""
        width={500}
        height={750}
        className="poster-blur-field-art"
        onError={() => {
          setFailedUrl(url);
          setUrl(null);
        }}
      />
    </div>
  );
}
