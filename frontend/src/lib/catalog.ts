import { headers } from 'next/headers';
import { cache } from 'react';

import { upstreamApiBaseUrl } from '@/lib/api';
import {
  applyTrustedClientIpHeaders,
  clientIpFromForwardedFor,
} from '@/lib/trusted-client-headers';

const CATALOG_FETCH_TIMEOUT_MS = 12_000;

/**
 * Public rail display cap. Must stay aligned with backend
 * `TOP_MOVIES_MAX_PUBLIC_LIMIT` / `settings.top_movies_max_public_limit`
 * (default 24). Default fetch helpers use limit 12 to match
 * `top_movies_default_limit`.
 */
export const HOME_RAIL_MAX_PUBLIC_LIMIT = 24;

/**
 * Authenticated browse-shelf cap (top movies / top TV). Aligned with backend
 * `TOP_MOVIES_MAX_AUTH_LIMIT` / `settings.top_movies_max_auth_limit` (500).
 */
export const HOME_RAIL_MAX_AUTH_LIMIT = 500;

export interface CreditPersonRef {
  type: 'person';
  id: string;
  name: string;
  profile_url: string | null;
  character: string | null;
  job: string | null;
  billing_order: number | null;
}

export interface EpisodeDetail {
  id: string;
  episode_number: number;
  name: string | null;
  overview: string | null;
  air_date: string | null;
  runtime_minutes: number | null;
  still_url: string | null;
}

export interface SeasonDetail {
  id: string;
  season_number: number;
  name: string | null;
  overview: string | null;
  air_date: string | null;
  episode_count: number | null;
  poster_url: string | null;
  episodes: EpisodeDetail[];
}

export interface NamedId {
  id: number | null;
  name: string;
}

export interface StudioRef {
  id: number | null;
  name: string;
  origin_country: string | null;
}

export interface CountryRef {
  iso_3166_1: string;
  name: string | null;
}

export interface LanguageRef {
  iso_639_1: string | null;
  english_name: string | null;
  name: string | null;
}

export interface AlternativeTitle {
  iso_3166_1: string | null;
  title: string;
  type: string | null;
}

export interface ReleaseEvent {
  country: string | null;
  release_date: string | null;
  type: number | null;
  certification: string | null;
  note: string | null;
}

export interface VideoRef {
  key: string;
  name: string | null;
  site: string;
  type: string | null;
  official: boolean;
}

export interface MediaGallery {
  backdrops: string[];
  posters: string[];
}

export interface WatchProvider {
  provider_id: number | null;
  provider_name: string;
  logo_url: string | null;
  display_priority: number | null;
}

export interface WatchProviderRegion {
  link: string | null;
  flatrate: WatchProvider[];
  rent: WatchProvider[];
  buy: WatchProvider[];
  ads: WatchProvider[];
  free: WatchProvider[];
}

export interface CollectionRef {
  id: number | null;
  name: string;
  poster_url: string | null;
}

export interface SimilarTitle {
  tmdb_id: number;
  title: string;
  year: number | null;
  poster_url: string | null;
  content_id: string | null;
  content_type: string | null;
}

export interface TitleExtras {
  tagline: string | null;
  original_language: string | null;
  budget: number | null;
  revenue: number | null;
  collection: CollectionRef | null;
  genres: NamedId[];
  keywords: NamedId[];
  studios: StudioRef[];
  /** Present on TV extras; empty/omitted for movies. */
  networks?: StudioRef[];
  /** Typical episode length in minutes (TV). */
  episode_runtime_minutes?: number | null;
  countries: CountryRef[];
  spoken_languages: LanguageRef[];
  alternative_titles: AlternativeTitle[];
  releases: ReleaseEvent[];
  videos: VideoRef[];
  images: MediaGallery;
  watch_providers: Record<string, WatchProviderRegion>;
  similar: SimilarTitle[];
}

/** Hybrid community / TMDB score on the product 0–5 scale. */
export interface TitleRating {
  value: number;
  source: 'tmdb' | 'aperture';
  count: number;
}

export interface MovieDetail {
  type: 'movie';
  id: string;
  title: string;
  original_title: string | null;
  overview: string | null;
  poster_url: string | null;
  backdrop_url: string | null;
  popularity: string | null;
  release_date: string | null;
  runtime_minutes: number | null;
  status: string | null;
  cast: CreditPersonRef[];
  crew: CreditPersonRef[];
  extras: TitleExtras;
  rating?: TitleRating | null;
}

export interface TvDetail {
  type: 'tv_show';
  id: string;
  title: string;
  original_title: string | null;
  overview: string | null;
  poster_url: string | null;
  backdrop_url: string | null;
  popularity: string | null;
  first_air_date: string | null;
  last_air_date: string | null;
  status: string | null;
  number_of_seasons: number | null;
  number_of_episodes: number | null;
  seasons: SeasonDetail[];
  cast: CreditPersonRef[];
  crew: CreditPersonRef[];
  extras: TitleExtras;
  rating?: TitleRating | null;
}

export interface PersonCreditRef {
  type: 'movie' | 'tv_show';
  id: string;
  title: string;
  poster_url: string | null;
  credit_kind: string;
  character: string | null;
  job: string | null;
}

/** Warm or cold title card on person known-for / filmography (ADR-0017). */
export interface PersonTitleCard {
  type: 'movie' | 'tv';
  content_id: string | null;
  tmdb_id: number | null;
  title: string;
  year: number | null;
  poster_url: string | null;
  credit_kind: string | null;
  character: string | null;
  job: string | null;
  department: string | null;
  popularity: number | null;
  release_date: string | null;
  runtime_minutes: number | null;
  rating: TitleRating | null;
}

export interface PersonSocialLink {
  kind: string;
  label: string;
  url: string;
}

export interface PersonDetail {
  type: 'person';
  id: string;
  name: string;
  biography: string | null;
  birthday: string | null;
  deathday: string | null;
  place_of_birth: string | null;
  profile_url: string | null;
  known_for_department: string | null;
  also_known_as: string[];
  socials: PersonSocialLink[];
  known_for: PersonTitleCard[];
  filmography: PersonTitleCard[];
  departments: string[];
}

export type CatalogFetchResult<T> =
  { ok: true; data: T } | { ok: false; status: number; error: string };

async function fetchCatalogJson<T>(
  path: string,
  options?: { trustedClientIp?: boolean },
): Promise<CatalogFetchResult<T>> {
  let base: string;
  try {
    base = upstreamApiBaseUrl();
  } catch {
    return { ok: false, status: 0, error: 'API_URL is not configured' };
  }

  try {
    const requestHeaders = options?.trustedClientIp
      ? await catalogUpstreamHeaders()
      : new Headers({ Accept: 'application/json' });
    // Avoid sticky Data Cache in local dev so schema/fixture changes show up.
    const res = await fetch(`${base}${path}`, {
      ...(process.env.NODE_ENV === 'development'
        ? { cache: 'no-store' as const }
        : { next: { revalidate: 300 } }),
      headers: requestHeaders,
      signal: AbortSignal.timeout(CATALOG_FETCH_TIMEOUT_MS),
    });
    if (res.status === 404) {
      return { ok: false, status: 404, error: 'Not found' };
    }
    if (!res.ok) {
      await res.text().catch(() => undefined);
      return {
        ok: false,
        status: res.status,
        error: `Upstream error (HTTP ${res.status})`,
      };
    }
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: 0, error: 'Catalog request failed' };
  }
}

export interface LandingPoster {
  poster_url: string;
  title: string | null;
}

export interface LandingPostersResponse {
  posters: LandingPoster[];
}

export interface TopMovie {
  tmdb_id: number;
  title: string;
  poster_url: string;
  year: number | null;
}

export interface TopMoviesResponse {
  movies: TopMovie[];
}

export interface TopTvShowsResponse {
  shows: TopMovie[];
}

export interface NowInTheatresResponse {
  movies: TopMovie[];
}

const TMDB_POSTER_URL_RE = /^https:\/\/image\.tmdb\.org\/t\/p\//;

function catalogAcceptHeaders(extra?: Record<string, string>): Headers {
  return new Headers({
    Accept: 'application/json',
    ...extra,
  });
}

/**
 * Accept + trusted client-IP headers.
 *
 * Calling ``headers()`` opts the route into dynamic rendering. Public pages
 * that should be cached must use ``catalogAcceptHeaders`` instead.
 */
async function catalogUpstreamHeaders(
  extra?: Record<string, string>,
): Promise<Headers> {
  const requestHeaders = catalogAcceptHeaders(extra);
  const incoming = await headers();
  applyTrustedClientIpHeaders(
    requestHeaders,
    clientIpFromForwardedFor(incoming.get('x-forwarded-for')),
  );
  return requestHeaders;
}

/** Shared TMDb top-rated posters for landing / auth atmosphere. */
export async function fetchLandingPosterUrls(): Promise<string[]> {
  let base: string;
  try {
    base = upstreamApiBaseUrl();
  } catch {
    return [];
  }

  try {
    // Shorter revalidate than catalog detail — empty/degraded responses
    // should not stick in the Next Data Cache for five minutes.
    const res = await fetch(`${base}/api/v1/landing/posters`, {
      ...(process.env.NODE_ENV === 'development'
        ? { cache: 'no-store' as const }
        : { next: { revalidate: 60 } }),
      // No client IP: this fetch is shared across anonymous visitors.
      headers: catalogAcceptHeaders(),
      signal: AbortSignal.timeout(CATALOG_FETCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      await res.text().catch(() => undefined);
      return [];
    }
    const data = (await res.json()) as LandingPostersResponse;
    return (data.posters ?? [])
      .map((poster) => poster.poster_url)
      .filter((url) => TMDB_POSTER_URL_RE.test(url));
  } catch {
    return [];
  }
}

function isHomeRailTitle(item: TopMovie): boolean {
  return (
    typeof item.tmdb_id === 'number' &&
    item.tmdb_id > 0 &&
    typeof item.title === 'string' &&
    item.title.length > 0 &&
    typeof item.poster_url === 'string' &&
    TMDB_POSTER_URL_RE.test(item.poster_url)
  );
}

export interface HomeRailFetchOptions {
  /** Bearer access token — unlocks ``HOME_RAIL_MAX_AUTH_LIMIT`` on top lists. */
  accessToken?: string;
}

export interface HomeRailFetchResult {
  items: TopMovie[];
  /** True when the request used a Bearer token and the API accepted it. */
  authAccepted: boolean;
}

async function fetchHomeRailTitles(
  path: string,
  pick: (body: unknown) => TopMovie[] | undefined,
  limit = 12,
  options?: HomeRailFetchOptions & { maxLimit?: number },
): Promise<HomeRailFetchResult> {
  let base: string;
  try {
    base = upstreamApiBaseUrl();
  } catch {
    return { items: [], authAccepted: false };
  }

  const maxLimit = options?.maxLimit ?? HOME_RAIL_MAX_PUBLIC_LIMIT;
  const accessToken = options?.accessToken?.trim() || undefined;
  const capped = Math.min(maxLimit, Math.max(1, limit));

  async function once(
    token: string | undefined,
    requestLimit = capped,
  ): Promise<{ ok: boolean; status: number; items: TopMovie[] }> {
    const headers = await catalogUpstreamHeaders(
      token ? { Authorization: `Bearer ${token}` } : undefined,
    );
    const res = await fetch(`${base}${path}?limit=${requestLimit}`, {
      ...(process.env.NODE_ENV === 'development'
        ? { cache: 'no-store' as const }
        : { next: { revalidate: 60 } }),
      headers,
      signal: AbortSignal.timeout(CATALOG_FETCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      await res.text().catch(() => undefined);
      return { ok: false, status: res.status, items: [] };
    }
    const data: unknown = await res.json();
    return {
      ok: true,
      status: res.status,
      items: (pick(data) ?? []).filter(isHomeRailTitle),
    };
  }

  try {
    if (accessToken) {
      const authed = await once(accessToken);
      if (authed.ok) {
        return { items: authed.items, authAccepted: true };
      }
      // Expired / invalid access: fall back to the public rail.
      if (authed.status !== 401) {
        return { items: [], authAccepted: false };
      }
    }
    const publicLimit = Math.min(
      HOME_RAIL_MAX_PUBLIC_LIMIT,
      Math.max(1, limit),
    );
    const publicResult = await once(undefined, publicLimit);
    return {
      items: publicResult.ok ? publicResult.items : [],
      authAccepted: false,
    };
  } catch {
    return { items: [], authAccepted: false };
  }
}

/**
 * Shuffled sample from the TMDb top-rated pool for home rails (signed-in `/`
 * and guest `/` landing). Upstream is public but request-level rate limited;
 * browsers must not hit these via the BFF proxy (RSC → API only).
 *
 * Pass ``accessToken`` for browse shelves (up to ``HOME_RAIL_MAX_AUTH_LIMIT``).
 */
export async function fetchTopMovies(
  limit = 12,
  options?: HomeRailFetchOptions,
): Promise<HomeRailFetchResult> {
  const wantsAuth = Boolean(options?.accessToken?.trim());
  return fetchHomeRailTitles(
    '/api/v1/catalog/top-movies',
    (body) => (body as TopMoviesResponse).movies,
    limit,
    {
      ...options,
      maxLimit: wantsAuth
        ? HOME_RAIL_MAX_AUTH_LIMIT
        : HOME_RAIL_MAX_PUBLIC_LIMIT,
    },
  );
}

/** Shuffled sample from the TMDb top-rated TV for home rails. */
export async function fetchTopTvShows(
  limit = 12,
  options?: HomeRailFetchOptions,
): Promise<HomeRailFetchResult> {
  const wantsAuth = Boolean(options?.accessToken?.trim());
  return fetchHomeRailTitles(
    '/api/v1/catalog/top-tv-shows',
    (body) => (body as TopTvShowsResponse).shows,
    limit,
    {
      ...options,
      maxLimit: wantsAuth
        ? HOME_RAIL_MAX_AUTH_LIMIT
        : HOME_RAIL_MAX_PUBLIC_LIMIT,
    },
  );
}

/**
 * Most popular movies currently in theatres (TMDb now_playing, popularity
 * order). Same default count as top movies / top TV. Always public-capped.
 */
export async function fetchNowInTheatres(limit = 12): Promise<TopMovie[]> {
  const result = await fetchHomeRailTitles(
    '/api/v1/catalog/now-in-theatres',
    (body) => (body as NowInTheatresResponse).movies,
    limit,
    { maxLimit: HOME_RAIL_MAX_PUBLIC_LIMIT },
  );
  return result.items;
}

/**
 * Poster for the featured movie of the week (first now-in-theatres title).
 * Shared by the app-wide blurred page field.
 *
 * Uses public Accept headers only. Calling ``headers()`` here would opt every
 * route, including cached guest ``/``, into dynamic rendering.
 */
export const fetchFeaturedPosterUrl = cache(
  async (): Promise<string | null> => {
    const featured = await fetchPublicPosterUrl(
      '/api/v1/catalog/now-in-theatres?limit=6',
      (body) => (body as NowInTheatresResponse).movies,
    );
    if (featured != null) {
      return featured;
    }
    const landing = await fetchLandingPosterUrls();
    if (landing[0] != null) {
      return landing[0];
    }
    return fetchPublicPosterUrl(
      '/api/v1/catalog/top-movies?limit=6',
      (body) => (body as TopMoviesResponse).movies,
    );
  },
);

async function fetchPublicPosterUrl(
  path: string,
  pick: (body: unknown) => TopMovie[] | undefined,
): Promise<string | null> {
  let base: string;
  try {
    base = upstreamApiBaseUrl();
  } catch {
    return null;
  }
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(`${base}${path}`, {
        ...(process.env.NODE_ENV === 'development'
          ? { cache: 'no-store' as const }
          : { next: { revalidate: 60 } }),
        headers: catalogAcceptHeaders(),
        signal: AbortSignal.timeout(CATALOG_FETCH_TIMEOUT_MS),
      });
      if (!res.ok) {
        await res.text().catch(() => undefined);
        continue;
      }
      const data: unknown = await res.json();
      const featured = (pick(data) ?? []).find(isHomeRailTitle);
      if (featured?.poster_url) {
        return featured.poster_url;
      }
    } catch {
      // Retry once: a single timeout should not blank the page field.
    }
  }
  return null;
}

export interface HomeRailsResult {
  inTheatres: TopMovie[];
  movies: TopMovie[];
  shows: TopMovie[];
}

/**
 * Batched home rails (one upstream RTT). Prefer this over three separate
 * rail fetches on `/`.
 */
export async function fetchHomeCatalogRails(options?: {
  limit?: number;
  forwardClientIp?: boolean;
}): Promise<HomeRailsResult> {
  let base: string;
  try {
    base = upstreamApiBaseUrl();
  } catch {
    return { inTheatres: [], movies: [], shows: [] };
  }

  const limit = options?.limit ?? 12;
  const capped = Math.min(HOME_RAIL_MAX_PUBLIC_LIMIT, Math.max(1, limit));
  try {
    const res = await fetch(
      `${base}/api/v1/catalog/home-rails?limit=${capped}`,
      {
        ...(process.env.NODE_ENV === 'development'
          ? { cache: 'no-store' as const }
          : { next: { revalidate: 60 } }),
        headers: options?.forwardClientIp
          ? await catalogUpstreamHeaders()
          : catalogAcceptHeaders(),
        signal: AbortSignal.timeout(CATALOG_FETCH_TIMEOUT_MS),
      },
    );
    if (!res.ok) {
      await res.text().catch(() => undefined);
      return { inTheatres: [], movies: [], shows: [] };
    }
    const data = (await res.json()) as {
      in_theatres?: TopMovie[];
      movies?: TopMovie[];
      shows?: TopMovie[];
    };
    return {
      inTheatres: (data.in_theatres ?? []).filter(isHomeRailTitle),
      movies: (data.movies ?? []).filter(isHomeRailTitle),
      shows: (data.shows ?? []).filter(isHomeRailTitle),
    };
  } catch {
    return { inTheatres: [], movies: [], shows: [] };
  }
}

/** Dedupes generateMetadata + page fetch within one RSC request. */
export const fetchMovie = cache(function fetchMovie(
  id: string,
): Promise<CatalogFetchResult<MovieDetail>> {
  return fetchCatalogJson<MovieDetail>(
    `/api/v1/movies/${encodeURIComponent(id)}`,
  );
});

/** Dedupes generateMetadata + page fetch within one RSC request. */
export const fetchTv = cache(function fetchTv(
  id: string,
): Promise<CatalogFetchResult<TvDetail>> {
  return fetchCatalogJson<TvDetail>(`/api/v1/tv/${encodeURIComponent(id)}`);
});

/** Dedupes generateMetadata + page fetch within one RSC request. */
export const fetchPerson = cache(function fetchPerson(
  id: string,
): Promise<CatalogFetchResult<PersonDetail>> {
  // Trusted IP headers required for dual person-enrich RL (ADR-0017).
  return fetchCatalogJson<PersonDetail>(
    `/api/v1/people/${encodeURIComponent(id)}`,
    { trustedClientIp: true },
  );
});

export interface ResolveByTmdbResult {
  id: string;
  type: 'movie' | 'tv_show';
}

const RESOLVE_TIMEOUT_MS = 45_000;

async function resolveByTmdb(
  path: string,
  tmdbId: number,
): Promise<CatalogFetchResult<ResolveByTmdbResult>> {
  let base: string;
  try {
    base = upstreamApiBaseUrl();
  } catch {
    return { ok: false, status: 0, error: 'API_URL is not configured' };
  }

  try {
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      cache: 'no-store',
      headers: await catalogUpstreamHeaders({
        'Content-Type': 'application/json',
      }),
      body: JSON.stringify({ tmdb_id: tmdbId }),
      signal: AbortSignal.timeout(RESOLVE_TIMEOUT_MS),
    });
    if (res.status === 404) {
      return { ok: false, status: 404, error: 'Not found' };
    }
    if (!res.ok) {
      await res.text().catch(() => undefined);
      return {
        ok: false,
        status: res.status,
        error: `Upstream error (HTTP ${res.status})`,
      };
    }
    return { ok: true, data: (await res.json()) as ResolveByTmdbResult };
  } catch {
    return { ok: false, status: 0, error: 'Catalog resolve failed' };
  }
}

/** Resolve (and ingest if needed) a TMDb movie into the catalog. */
export function resolveMovieByTmdb(
  tmdbId: number,
): Promise<CatalogFetchResult<ResolveByTmdbResult>> {
  return resolveByTmdb('/api/v1/movies/resolve', tmdbId);
}

/** Resolve (and ingest if needed) a TMDb TV show into the catalog. */
export function resolveTvByTmdb(
  tmdbId: number,
): Promise<CatalogFetchResult<ResolveByTmdbResult>> {
  return resolveByTmdb('/api/v1/tv/resolve', tmdbId);
}

export interface FeaturedMovieBlurb {
  contentId: string | null;
  tagline: string | null;
}

/**
 * Tagline for the signed-in home featured title.
 * Resolve warms the catalog so the poster morph can use the UUID.
 */
export async function fetchFeaturedMovieBlurb(
  tmdbId: number,
): Promise<FeaturedMovieBlurb> {
  const resolved = await resolveMovieByTmdb(tmdbId);
  if (!resolved.ok) {
    return { contentId: null, tagline: null };
  }
  const movie = await fetchMovie(resolved.data.id);
  if (!movie.ok) {
    return { contentId: resolved.data.id, tagline: null };
  }
  const tagline = movie.data.extras.tagline?.trim() || null;
  return { contentId: movie.data.id, tagline };
}
