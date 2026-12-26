'use client';

import { type ReactNode } from 'react';

import { CatalogPoster } from '@/components/catalog-poster';
import { TitleNavPoster } from '@/components/title-nav-poster';
import { type UpcomingItem } from '@/lib/upcoming';

/**
 * Full-row Upcoming hit target. Movie and TV posters open the title page.
 */
export function UpcomingItemLink({
  item,
  ariaLabel,
  className,
  posterFrameClassName,
  sizes,
  children,
}: {
  item: UpcomingItem;
  ariaLabel: string;
  className?: string;
  posterFrameClassName?: string;
  sizes: string;
  children?: ReactNode;
}) {
  const hasTitleTarget =
    (item.id != null && item.id !== '') ||
    (item.tmdb_id != null && item.tmdb_id > 0);
  if (hasTitleTarget) {
    return (
      <TitleNavPoster
        contentId={item.id}
        tmdbId={item.tmdb_id}
        kind={item.type}
        posterUrl={item.poster_url}
        posterAlt=""
        ariaLabel={ariaLabel}
        sizes={sizes}
        emptyLabel="TBA"
        className={className}
        posterFrameClassName={posterFrameClassName}
      >
        {children}
      </TitleNavPoster>
    );
  }

  const poster = (
    <CatalogPoster
      url={item.poster_url}
      alt=""
      sizes={sizes}
      emptyLabel="TBA"
    />
  );
  return (
    <div className={className}>
      {posterFrameClassName != null ? (
        <div className={posterFrameClassName}>{poster}</div>
      ) : (
        poster
      )}
      {children}
    </div>
  );
}
