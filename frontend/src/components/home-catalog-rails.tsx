import { HomeCatalogRail } from '@/components/home-catalog-rail';
import { HomeFeaturedTitle } from '@/components/home-featured-title';
import {
  HomeDiaryShelf,
  HomeFollowingShelf,
  HomeRecommendedShelf,
  HomeSideShelf,
} from '@/components/home-side-shelf';
import type { FeaturedMovieBlurb, TopMovie } from '@/lib/catalog';
import { HOME_CATALOG_RAIL_HEADINGS } from '@/lib/home-shell';
import type { HomeSideShelves } from '@/lib/library.server';
import { BROWSE_SHELF_ROUTES } from '@/lib/title-shelf';

interface HomeCatalogRailsProps {
  inTheatres: TopMovie[];
  movies: TopMovie[];
  shows: TopMovie[];
  /** Guest landing already has a page h1 — use h2 for the first rail. */
  firstHeadingLevel?: 'h1' | 'h2';
  /** Signed-in home: featured first Now in theatres title above the rails. */
  showFeatured?: boolean;
  featuredBlurb?: FeaturedMovieBlurb | null;
  /** Signed-in home: watchlist, diary, Recommended placeholder, dummy Following. */
  shelves?: HomeSideShelves | null;
}

/**
 * Shared Now in theatres / Top movies / Top TV rails for signed-in `/` and
 * the guest landing on `/`.
 */
export function HomeCatalogRails({
  inTheatres,
  movies,
  shows,
  firstHeadingLevel = 'h1',
  showFeatured = false,
  featuredBlurb = null,
  shelves = null,
}: HomeCatalogRailsProps) {
  const [theatresHeading, moviesHeading, showsHeading] =
    HOME_CATALOG_RAIL_HEADINGS;
  const featured = showFeatured ? inTheatres[0] : undefined;
  const theatresHeadingLevel = featured != null ? 'h2' : firstHeadingLevel;
  const showShelves = shelves != null;

  const body = (
    <div className="layout-content motion-fade-rise relative z-[1] space-y-12 text-left sm:space-y-16">
      {featured != null ? (
        <HomeFeaturedTitle
          item={featured}
          blurb={featuredBlurb}
          headingLevel={firstHeadingLevel}
        />
      ) : null}
      <HomeCatalogRail
        headingId="now-in-theatres-heading"
        headingLevel={theatresHeadingLevel}
        title={theatresHeading}
        description="Now playing in theatres."
        emptyMessage="Now in theatres is unavailable right now. Try again shortly."
        items={inTheatres}
        kind="movie"
        seeAllHref={BROWSE_SHELF_ROUTES.nowInTheatres}
      />
      <HomeCatalogRail
        headingId="top-movies-heading"
        title={moviesHeading}
        description={"A rotating sample from TMDb's all-time top rated."}
        emptyMessage="Top movies are unavailable right now. Try again shortly."
        items={movies}
        kind="movie"
        seeAllHref={BROWSE_SHELF_ROUTES.topMovies}
      />
      <HomeCatalogRail
        headingId="top-tv-shows-heading"
        title={showsHeading}
        description={"A rotating sample from TMDb's all-time top rated TV."}
        emptyMessage="Top TV shows are unavailable right now. Try again shortly."
        items={shows}
        kind="tv"
        seeAllHref={BROWSE_SHELF_ROUTES.topTv}
      />
    </div>
  );

  if (!showShelves || shelves == null) {
    return body;
  }

  return (
    <div className="home-side-stage">
      <div className="home-side-rail home-side-rail-left">
        <HomeSideShelf
          label="Watchlist"
          href="/library/watchlist"
          items={shelves.watchlist}
          emptyMessage="Nothing saved yet."
        />
        <HomeRecommendedShelf items={shelves.recommended} />
      </div>
      {body}
      <div className="home-side-rail home-side-rail-right">
        <HomeDiaryShelf entries={shelves.diary} />
        <HomeFollowingShelf
          items={
            shelves.watchlist.length > 0 || shelves.diary.length > 0
              ? shelves.following
              : []
          }
        />
      </div>
    </div>
  );
}
