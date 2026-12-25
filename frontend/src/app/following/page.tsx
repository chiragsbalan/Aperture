import { FollowingFeedPage } from '@/components/following-feed-page';
import { SiteHeader } from '@/components/site-header';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Following · Aperture',
  description: 'Activity from people you follow on Aperture.',
};

export default function FollowingPage() {
  return (
    <div className="layout-shell light-leak relative flex min-h-dvh flex-col items-center">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <SiteHeader />
      <main id="main-content" className="relative z-[1] w-full">
        <FollowingFeedPage />
      </main>
    </div>
  );
}
