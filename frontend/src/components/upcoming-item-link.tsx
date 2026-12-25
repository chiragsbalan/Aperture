'use client';

import Link from 'next/link';
import { type ReactNode } from 'react';

import { CatalogPoster } from '@/components/catalog-poster';
import { TitleNavPoster } from '@/components/title-nav-poster';
import { upcomingViaPersonId, type UpcomingItem } from '@/lib/upcoming';

/**
 * Full-row Upcoming hit target.
 *
 * Direct title tracks morph to the title page. Person-sourced titles open
 * the tracked person instead.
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
  const personId = upcomingViaPersonId(item);
  if (personId != null) {
    const poster = (
      <CatalogPoster
        url={item.poster_url}
        alt=""
        sizes={sizes}
        emptyLabel="TBA"
      />
    );
    return (
      <Link
        href={`/people/${personId}`}
        aria-label={ariaLabel}
        className={className}
      >
        {posterFrameClassName != null ? (
          <div className={posterFrameClassName}>{poster}</div>
        ) : (
          poster
        )}
        {children}
      </Link>
    );
  }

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
