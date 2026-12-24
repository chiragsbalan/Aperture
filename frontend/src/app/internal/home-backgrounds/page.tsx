import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { HomeBackgroundPreview } from '@/components/home-background-preview';
import { HomeCatalogRails } from '@/components/home-catalog-rails';
import {
  fetchFeaturedMovieBlurb,
  fetchHomeCatalogRails,
  fetchLandingPosterUrls,
} from '@/lib/catalog';
import { isHomeBackgroundEffect } from '@/lib/home-backgrounds';
import { shouldShowSignedInHome } from '@/lib/home-shell.server';
import { fetchHomeSideShelves } from '@/lib/library.server';

export const metadata: Metadata = {
  title: 'Home backgrounds · Aperture',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

interface HomeBackgroundsPageProps {
  searchParams: Promise<{ bg?: string }>;
}

/** Signed-in dummy home for comparing background treatments. */
export default async function HomeBackgroundsPage({
  searchParams,
}: HomeBackgroundsPageProps) {
  if (!(await shouldShowSignedInHome())) {
    redirect('/login');
  }

  const params = await searchParams;
  const initialBg = isHomeBackgroundEffect(params.bg) ? params.bg : 'current';
  const [rails, shelves, mosaicPosters] = await Promise.all([
    fetchHomeCatalogRails({ forwardClientIp: true }),
    fetchHomeSideShelves(),
    fetchLandingPosterUrls(),
  ]);
  const featured = rails.inTheatres[0];
  const featuredBlurb =
    featured != null ? await fetchFeaturedMovieBlurb(featured.tmdb_id) : null;

  return (
    <HomeBackgroundPreview
      initialBg={initialBg}
      featuredPosterUrl={featured?.poster_url ?? null}
      mosaicPosters={mosaicPosters}
    >
      <HomeCatalogRails
        inTheatres={rails.inTheatres}
        movies={rails.movies}
        shows={rails.shows}
        showFeatured
        featuredBlurb={featuredBlurb}
        shelves={shelves}
      />
    </HomeBackgroundPreview>
  );
}
