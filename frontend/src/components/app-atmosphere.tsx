import { PosterBlurField } from '@/components/poster-blur-field';
import { fetchFeaturedPosterUrl } from '@/lib/catalog';

/**
 * Default page field for the app. Movie and TV title pages cover this with
 * ``TitleAtmosphere``. Guest landing and login keep the poster mosaic.
 */
export async function AppAtmosphere() {
  const posterUrl = await fetchFeaturedPosterUrl();
  return <PosterBlurField posterUrl={posterUrl} />;
}
