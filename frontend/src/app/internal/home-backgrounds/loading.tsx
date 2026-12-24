import { HomeRailsSkeleton } from '@/components/skeleton';
import { SiteHeader } from '@/components/site-header';

/** Dummy home background preview while catalog and library data load. */
export default function HomeBackgroundsLoading() {
  return (
    <div className="layout-shell light-leak relative flex min-h-dvh flex-col overflow-x-hidden">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <SiteHeader />
      <main id="main-content" className="relative z-[1] w-full">
        <HomeRailsSkeleton featured shelves />
      </main>
    </div>
  );
}
