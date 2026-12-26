import type { Metadata } from 'next';

import { FriendsWatchingShelfPage } from '@/components/friends-watching-shelf-page';
import { SiteHeader } from '@/components/site-header';

export const metadata: Metadata = {
  title: 'Friends are watching · Aperture',
  description: 'Titles recently logged by people you follow.',
};

export default function BrowseFriendsWatchingPage() {
  return (
    <div className="layout-shell relative flex min-h-dvh flex-col items-center">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <SiteHeader />
      <main id="main-content" className="relative z-[1] w-full pb-24">
        <FriendsWatchingShelfPage />
      </main>
    </div>
  );
}
