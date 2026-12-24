'use client';

import { StarRating } from '@/components/star-rating';
import { TitlePosterLink } from '@/components/title-poster-link';
import { formatDiaryDayLabel } from '@/lib/diary';
import { hrefForLibraryContent, type WatchEntry } from '@/lib/library';

/**
 * Shared diary log layout: poster left, review + day date + stars right.
 */
export function DiaryEntryLayout({ entry }: { entry: WatchEntry }) {
  const dayLabel = formatDiaryDayLabel(entry.watched_at);
  const hasNote = entry.note != null && entry.note.trim() !== '';
  const titleLabel =
    entry.content.year != null
      ? `${entry.content.title} (${entry.content.year})`
      : entry.content.title;

  return (
    <div className="flex gap-3">
      <TitlePosterLink
        href={hrefForLibraryContent(entry.content)}
        contentId={entry.content.id}
        posterUrl={entry.content.poster_url}
        posterAlt={`${entry.content.title} poster`}
        ariaLabel={titleLabel}
        sizes="80px"
        className="block w-16 shrink-0 overflow-hidden transition hover:opacity-90 sm:w-20"
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">
          {entry.content.title}
          {entry.content.year != null ? (
            <span className="font-normal text-muted">
              {' '}
              ({entry.content.year})
            </span>
          ) : null}
        </p>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          {hasNote ? (
            <p className="min-w-0 text-sm text-foreground">{entry.note}</p>
          ) : null}
          <time
            dateTime={entry.watched_at}
            className="shrink-0 text-xs text-muted"
          >
            {dayLabel}
          </time>
        </div>
        <div className="mt-1.5">
          <StarRating rating={entry.rating} />
        </div>
      </div>
    </div>
  );
}
