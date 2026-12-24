import Image from 'next/image';

import type { WatchProvider, WatchProviderRegion } from '@/lib/catalog';
import { watchProviderUrl } from '@/lib/watch-provider-links';

const REGION_PREFERENCE = ['IN', 'US', 'GB', 'CA', 'AU'];
const MAX_SITES = 5;

type OfferTag = 'STREAM' | 'RENT' | 'BUY';

const OFFER_LABELS: Record<OfferTag, string> = {
  STREAM: 'Stream',
  RENT: 'Rent',
  BUY: 'Buy',
};

const REGION_NAMES =
  typeof Intl !== 'undefined' && 'DisplayNames' in Intl
    ? new Intl.DisplayNames(['en'], { type: 'region' })
    : null;

function regionDisplayName(code: string): string {
  return REGION_NAMES?.of(code.toUpperCase()) ?? code;
}

interface MergedProvider {
  providerId: number | null;
  providerName: string;
  logoUrl: string | null;
  displayPriority: number;
  tags: OfferTag[];
  rank: number;
}

function pickRegion(
  providers: Record<string, WatchProviderRegion>,
): { region: string; data: WatchProviderRegion } | null {
  for (const code of REGION_PREFERENCE) {
    const data = providers[code];
    if (
      data &&
      (data.flatrate.length ||
        data.rent.length ||
        data.buy.length ||
        data.free.length ||
        data.ads.length)
    ) {
      return { region: code, data };
    }
  }
  for (const [region, data] of Object.entries(providers)) {
    if (
      data.flatrate.length ||
      data.rent.length ||
      data.buy.length ||
      data.free.length ||
      data.ads.length
    ) {
      return { region, data };
    }
  }
  return null;
}

function mergeProviders(data: WatchProviderRegion): MergedProvider[] {
  const byKey = new Map<string, MergedProvider>();

  function upsert(provider: WatchProvider, tag: OfferTag, rank: number) {
    const key = String(
      provider.provider_id ?? provider.provider_name.toLowerCase(),
    );
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        providerId: provider.provider_id,
        providerName: provider.provider_name,
        logoUrl: provider.logo_url,
        displayPriority: provider.display_priority ?? 999,
        tags: [tag],
        rank,
      });
      return;
    }
    if (!existing.tags.includes(tag)) {
      existing.tags.push(tag);
      existing.tags.sort((a, b) => {
        const order: Record<OfferTag, number> = {
          STREAM: 0,
          RENT: 1,
          BUY: 2,
        };
        return order[a] - order[b];
      });
    }
    existing.rank = Math.min(existing.rank, rank);
    existing.displayPriority = Math.min(
      existing.displayPriority,
      provider.display_priority ?? 999,
    );
    if (!existing.logoUrl && provider.logo_url) {
      existing.logoUrl = provider.logo_url;
    }
  }

  for (const provider of [...data.flatrate, ...data.free, ...data.ads]) {
    upsert(provider, 'STREAM', 0);
  }
  for (const provider of data.rent) {
    upsert(provider, 'RENT', 1);
  }
  for (const provider of data.buy) {
    upsert(provider, 'BUY', 2);
  }

  return [...byKey.values()]
    .sort((a, b) => {
      if (a.rank !== b.rank) {
        return a.rank - b.rank;
      }
      return a.displayPriority - b.displayPriority;
    })
    .slice(0, MAX_SITES);
}

/**
 * Streaming / rent / buy list sized to match the poster column.
 */
export function WhereToWatch({
  providers,
  title,
}: {
  providers: Record<string, WatchProviderRegion>;
  title: string;
}) {
  const picked = pickRegion(providers);
  if (!picked) {
    return null;
  }
  const sites = mergeProviders(picked.data);
  if (sites.length === 0) {
    return null;
  }

  const regionLabel = regionDisplayName(picked.region);

  return (
    <section className="mt-6 w-full text-left">
      <h2 className="text-xs text-muted sm:text-sm">
        {`Where to watch (${regionLabel})`}
      </h2>
      <ul className="mt-2 divide-y divide-[var(--color-border)]">
        {sites.map((site) => {
          const href = watchProviderUrl({
            providerId: site.providerId,
            providerName: site.providerName,
            title,
            region: picked.region,
          });
          const offerLabel = site.tags
            .map((tag) => OFFER_LABELS[tag])
            .join(', ');
          return (
            <li key={`${site.providerId}-${site.providerName}`}>
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2.5 py-2.5 transition hover:opacity-90"
              >
                <span className="provider-logo-mask relative h-8 w-8 shrink-0 overflow-hidden">
                  {site.logoUrl ? (
                    <Image
                      src={site.logoUrl}
                      alt=""
                      width={32}
                      height={32}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span
                      aria-hidden
                      className="block h-full w-full bg-[var(--color-border)]"
                    />
                  )}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                  {site.providerName}
                  <span className="sr-only"> (opens in a new tab)</span>
                </span>
                {offerLabel ? (
                  <span className="shrink-0 text-xs text-muted sm:text-sm">
                    {offerLabel}
                  </span>
                ) : null}
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
