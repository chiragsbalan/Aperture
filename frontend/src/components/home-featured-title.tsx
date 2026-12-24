import { HomeFeaturedCopy } from '@/components/home-featured-copy';
import { TitleNavPoster } from '@/components/title-nav-poster';
import type { FeaturedMovieBlurb, TopMovie } from '@/lib/catalog';

interface HomeFeaturedTitleProps {
  item: TopMovie;
  blurb?: FeaturedMovieBlurb | null;
  /** Signed-in home uses the featured title as the page h1. */
  headingLevel?: 'h1' | 'h2';
}

/**
 * Featured Now in theatres title above the home rails. Poster morphs via
 * ``TitleNavPoster``; copy stays beside the art. Title, year, and tagline
 * scale to keep the tagline inside the poster height.
 */
export function HomeFeaturedTitle({
  item,
  blurb = null,
  headingLevel = 'h1',
}: HomeFeaturedTitleProps) {
  const HeadingTag = headingLevel;
  const yearLabel = item.year != null ? String(item.year) : null;
  const ariaLabel =
    yearLabel != null ? `${item.title} (${yearLabel})` : item.title;
  const tagline = blurb?.tagline ?? null;

  return (
    <article className="home-featured" aria-labelledby="home-featured-heading">
      <TitleNavPoster
        contentId={blurb?.contentId}
        tmdbId={item.tmdb_id}
        kind="movie"
        ariaLabel={ariaLabel}
        className="home-featured-link transition hover:opacity-90"
        posterFrameClassName="home-featured-art"
        posterUrl={item.poster_url}
        posterAlt=""
        sizes="(max-width: 640px) 92px, 148px"
        priority
      >
        <HomeFeaturedCopy>
          <p className="home-featured-kicker type-eyebrow text-muted">
            Now in theatres
          </p>
          <HeadingTag
            id="home-featured-heading"
            className="home-featured-heading mt-2 text-foreground"
          >
            {item.title}
          </HeadingTag>
          {yearLabel != null ? (
            <p className="home-featured-year text-muted">{yearLabel}</p>
          ) : null}
          {tagline != null ? (
            <p className="home-featured-tagline type-eyebrow text-muted">
              {tagline}
            </p>
          ) : null}
        </HomeFeaturedCopy>
      </TitleNavPoster>
    </article>
  );
}
