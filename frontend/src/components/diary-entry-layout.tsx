'use client';

import { StarRating } from '@/components/star-rating';
import { TitlePosterLink } from '@/components/title-poster-link';
import { formatDiaryDayLabel } from '@/lib/diary';
import { hrefForLibraryContent, type WatchEntry } from '@/lib/library';

/**
 * Diary sheet layout: poster with date, stars, and title, then the full
 * review underneath the poster.
 */
export function DiaryEntryLayout({ entry }: { entry: WatchEntry }) {
  const dayLabel = formatDiaryDayLabel(entry.watched_at);
  const hasNote = entry.note != null && entry.note.trim() !== '';
  const titleLabel =
    entry.content.year != null
      ? `${entry.content.title} (${entry.content.year})`
      : entry.content.title;

  return (
    <div>
      <TitlePosterLink
        href={hrefForLibraryContent(entry.content)}
        contentId={entry.content.id}
        posterUrl={entry.content.poster_url}
        posterAlt={`${entry.content.title} poster`}
        ariaLabel={titleLabel}
        sizes="80px"
        className="flex gap-3 transition hover:opacity-90"
        posterFrameClassName="block w-16 shrink-0 overflow-hidden sm:w-20"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <time
              dateTime={entry.watched_at}
              className="block text-xs text-muted"
            >
              {dayLabel}
            </time>
            {entry.rating != null ? (
              <div className="shrink-0">
                <StarRating rating={entry.rating} size="lg" />
              </div>
            ) : null}
          </div>
          <p className="mt-1 text-sm font-medium text-foreground">
            {entry.content.title}
            {entry.content.year != null ? (
              <span className="font-normal text-muted">
                {' '}
                ({entry.content.year})
              </span>
            ) : null}
          </p>
        </div>
      </TitlePosterLink>
      {hasNote ? (
        <p className="mt-3 text-sm text-foreground">{entry.note}</p>
      ) : null}
    </div>
  );
}
