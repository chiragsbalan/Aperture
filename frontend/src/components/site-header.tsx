'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Suspense, type MouseEvent } from 'react';

import { useAuth } from '@/components/auth-provider';
import { BrandMark } from '@/components/brand-mark';
import { HeaderAccount } from '@/components/header-account';
import { SearchPageForm } from '@/components/search-page-form';
import { SiteSearch } from '@/components/site-search';
import { requestReturnToMarketing } from '@/lib/guest-landing-return';

function HeaderSearch() {
  const pathname = usePathname();
  // On /search: expanded field in the same nav slot as the icon trigger.
  // Elsewhere: icon that opens the search overlay.
  if (pathname === '/search') {
    return (
      <Suspense
        fallback={
          <div
            className="h-11 w-28 shrink-0 sm:h-12 sm:w-32"
            aria-hidden="true"
          />
        }
      >
        <SearchPageForm />
      </Suspense>
    );
  }
  return <SiteSearch key={pathname} />;
}

/**
 * Sparse chrome: brand → `/` and search. Signed-in Library / Settings /
 * profile icons stay in the header from iPad mini landscape upward; below
 * that they move to the bottom bar. Guests get a Log in link on that same
 * compact range. Search and account share one right-aligned cluster.
 */
function onBrandClick(event: MouseEvent<HTMLAnchorElement>) {
  if (
    event.button !== 0 ||
    event.metaKey ||
    event.altKey ||
    event.ctrlKey ||
    event.shiftKey
  ) {
    return;
  }
  if (requestReturnToMarketing()) {
    event.preventDefault();
  }
}

export function SiteHeader() {
  const { status, me } = useAuth();
  const pathname = usePathname();

  return (
    <header className="absolute inset-x-0 top-0 z-[var(--z-header)] flex items-center gap-3 px-5 pt-5 pb-0 sm:gap-4 sm:px-6 sm:py-6">
      <Link
        href="/"
        onClick={onBrandClick}
        className="type-wordmark inline-flex shrink-0 items-center gap-2 text-foreground"
      >
        <BrandMark className="h-5 w-5" />
        Aperture
      </Link>
      <nav
        aria-label="Header"
        className="ml-auto flex min-w-0 items-center gap-0"
      >
        <HeaderSearch />
        {status === 'signed_in' ? (
          <div className="header-account-desktop">
            <HeaderAccount
              username={me?.user?.username?.trim() || null}
              displayName={me?.user?.display_name ?? null}
              avatarUrl={me?.user?.avatar_url ?? null}
            />
          </div>
        ) : null}
        {status === 'signed_out' &&
        pathname !== '/login' &&
        pathname !== '/signup' ? (
          <Link href="/login" className="header-guest-login">
            Log in
          </Link>
        ) : null}
      </nav>
    </header>
  );
}
