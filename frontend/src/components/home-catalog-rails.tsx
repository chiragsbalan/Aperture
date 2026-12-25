import { HomeCatalogRail } from '@/components/home-catalog-rail';
import { HomeFeaturedTitle } from '@/components/home-featured-title';
import { HomeFriendsWatchingRail } from '@/components/home-friends-watching-rail';
import {
  HomeComingSoonShelf,
  HomeDiaryShelf,
  HomeSideShelf,
  HomeUpcomingShelf,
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
  /** Signed-in home: watchlist, diary, and coming-soon bottom gutters. */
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
      {shelves != null ? (
        <HomeFriendsWatchingRail
          items={shelves.friendsWatching}
          failed={shelves.friendsWatchingFailed}
        />
      ) : null}
      <HomeCatalogRail
        headingId="now-in-theatres-heading"
        headingLevel={theatresHeadingLevel}
        title={theatresHeading}
        emptyMessage="Now in theatres is unavailable right now. Try again shortly."
        items={inTheatres}
        kind="movie"
        seeAllHref={BROWSE_SHELF_ROUTES.nowInTheatres}
      />
      <HomeCatalogRail
        headingId="top-movies-heading"
        title={moviesHeading}
        emptyMessage="Top movies are unavailable right now. Try again shortly."
        items={movies}
        kind="movie"
        seeAllHref={BROWSE_SHELF_ROUTES.topMovies}
      />
      <HomeCatalogRail
        headingId="top-tv-shows-heading"
        title={showsHeading}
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
          emptyMessage={
            shelves.watchlistFailed
              ? 'Watchlist is unavailable right now.'
              : 'Nothing saved yet.'
          }
        />
        <HomeComingSoonShelf label="Recommended" />
      </div>
      {body}
      <div className="home-side-rail home-side-rail-right">
        <HomeDiaryShelf entries={shelves.diary} failed={shelves.diaryFailed} />
        <HomeUpcomingShelf
          items={shelves.upcoming}
          failed={shelves.upcomingFailed}
          degraded={shelves.upcomingDegraded}
        />
      </div>
    </div>
  );
}
