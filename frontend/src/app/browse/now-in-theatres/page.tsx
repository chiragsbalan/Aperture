import { BrowseShelfPage } from '@/components/browse-shelf-page';
import {
  fetchHomeCatalogRails,
  fetchNowInTheatres,
  HOME_RAIL_MAX_PUBLIC_LIMIT,
} from '@/lib/catalog';
import { HOME_CATALOG_RAIL_HEADINGS } from '@/lib/home-shell';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Now in theatres · Aperture',
  description: 'Popular movies playing in theatres right now.',
};

/** Fetch at request time so a build with no API cannot bake an empty shelf. */
export const dynamic = 'force-dynamic';

export default async function BrowseNowInTheatresPage() {
  let items = await fetchNowInTheatres(HOME_RAIL_MAX_PUBLIC_LIMIT);
  if (items.length === 0) {
    const rails = await fetchHomeCatalogRails({
      limit: HOME_RAIL_MAX_PUBLIC_LIMIT,
    });
    items = rails.inTheatres;
  }
  return (
    <BrowseShelfPage
      title={HOME_CATALOG_RAIL_HEADINGS[0]}
      description="Now playing in theatres."
      emptyMessage="Now in theatres is unavailable right now. Try again shortly."
      items={items}
      kind="movie"
    />
  );
}
