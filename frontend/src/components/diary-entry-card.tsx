'use client';

import { StarRating } from '@/components/star-rating';
import { TitlePosterLink } from '@/components/title-poster-link';
import { formatDiaryDayLabel } from '@/lib/diary';
import { hrefForLibraryContent, type WatchEntry } from '@/lib/library';

interface DiaryEntryCardProps {
  entry: WatchEntry;
  /**
   * When set (owner diary), the meta column opens the log detail sheet.
   * The poster always navigates to the title page.
   */
  onOpen?: (entry: WatchEntry) => void;
  /** True while this card is animating out after delete. */
  leaving?: boolean;
}

/**
 * Diary watch: poster with date and optional stars on the first line, then a
 * clamped review.
 */
export function DiaryEntryCard({
  entry,
  onOpen,
  leaving = false,
}: DiaryEntryCardProps) {
  const dayLabel = formatDiaryDayLabel(entry.watched_at);
  const hasNote = entry.note != null && entry.note.trim() !== '';
  const interactive = onOpen != null;
  const titleLabel =
    entry.content.year != null
      ? `${entry.content.title} (${entry.content.year})`
      : entry.content.title;

  const meta = (
    <>
      <div className="flex items-center gap-2">
        <time dateTime={entry.watched_at} className="block text-xs text-muted">
          {dayLabel}
        </time>
        {entry.rating != null ? (
          <div className="diary-entry-card-stars shrink-0">
            <StarRating rating={entry.rating} />
          </div>
        ) : null}
      </div>
      {hasNote ? (
        <p className="diary-entry-card-review mt-1 text-sm text-foreground">
          {entry.note}
        </p>
      ) : (
        <p className="diary-entry-card-review mt-1 text-sm text-muted">
          {entry.content.title}
        </p>
      )}
    </>
  );

  return (
    <li
      className={['diary-entry-item min-w-0', leaving ? 'is-leaving' : '']
        .filter(Boolean)
        .join(' ')}
    >
      <div className="diary-entry-card-body">
        <TitlePosterLink
          href={hrefForLibraryContent(entry.content)}
          contentId={entry.content.id}
          posterUrl={entry.content.poster_url}
          posterAlt={`${entry.content.title} poster`}
          ariaLabel={titleLabel}
          sizes="80px"
          className="block w-16 shrink-0 overflow-hidden transition hover:opacity-90 sm:w-20"
        />
        {interactive ? (
          <button
            type="button"
            className="diary-entry-card-meta rounded-[var(--radius-sm)] text-left outline-none transition hover:bg-[var(--color-fg)]/[0.03] focus-visible:ring-2 focus-visible:ring-[var(--color-focus)]"
            onClick={() => {
              onOpen(entry);
            }}
            aria-label={`Open log for ${titleLabel}`}
          >
            {meta}
          </button>
        ) : (
          <div className="diary-entry-card-meta">{meta}</div>
        )}
      </div>
    </li>
  );
}
