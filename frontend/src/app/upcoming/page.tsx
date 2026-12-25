import type { Metadata } from 'next';

import { SiteHeader } from '@/components/site-header';
import { UpcomingCalendarPage } from '@/components/upcoming-calendar';

export const metadata: Metadata = {
  title: 'Upcoming · Aperture',
  description: 'Tracked movie, TV, and person release dates.',
};

export default function UpcomingPage() {
  return (
    <div className="layout-shell light-leak relative flex min-h-dvh flex-col items-center">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <SiteHeader />
      <main id="main-content" className="relative z-[1] w-full">
        <UpcomingCalendarPage />
      </main>
    </div>
  );
}
