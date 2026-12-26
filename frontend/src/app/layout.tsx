import { AppAtmosphere } from '@/components/app-atmosphere';
import { AuthProvider } from '@/components/auth-provider';
import { NavigationPending } from '@/components/navigation-pending';
import { SiteBottomNav } from '@/components/site-bottom-nav';
import { ThemeSync } from '@/components/theme-sync';
import { TitlePosterBackMorph } from '@/components/title-poster-back-morph';
import { TitlePosterFlightAbandon } from '@/components/title-poster-flight-abandon';
import { SHELL_ATMOSPHERE_RANDOMIZE_SCRIPT } from '@/lib/shell-atmosphere';
import type { Metadata, Viewport } from 'next';
import { Outfit } from 'next/font/google';
import Script from 'next/script';
import { Suspense } from 'react';

import './globals.css';

const outfit = Outfit({
  variable: '--font-outfit',
  subsets: ['latin'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Aperture',
  description: 'A cinematic window into film and television.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

/**
 * Vercel function region. Singapore sits next to the Render API.
 * ``frontend/vercel.json`` sets the same region for route handlers.
 */
export const preferredRegion = 'sin1';

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="dark"
      className={outfit.variable}
      // beforeInteractive scripts set ``--shell-glow-*`` on ``<html>`` before
      // hydrate; without this React warns on the mismatch.
      suppressHydrationWarning
    >
      <body className="antialiased">
        <Script
          id="shell-atmosphere-randomize"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: SHELL_ATMOSPHERE_RANDOMIZE_SCRIPT,
          }}
        />
        <AuthProvider>
          <ThemeSync />
          <TitlePosterBackMorph />
          <TitlePosterFlightAbandon />
          <Suspense fallback={null}>
            <NavigationPending />
          </Suspense>
          <Suspense fallback={null}>
            <AppAtmosphere />
          </Suspense>
          <div className="relative z-[1]">{children}</div>
          <SiteBottomNav />
        </AuthProvider>
      </body>
    </html>
  );
}
