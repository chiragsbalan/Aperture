import { NextResponse } from 'next/server';

import { fetchFeaturedPosterUrl } from '@/lib/catalog';

export const dynamic = 'force-dynamic';

/** Public featured poster for the app-wide blurred page field. */
export async function GET(): Promise<NextResponse> {
  const posterUrl = await fetchFeaturedPosterUrl();
  return NextResponse.json({ poster_url: posterUrl });
}
