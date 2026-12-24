import { HomeRailsSkeleton } from '@/components/skeleton';
import { SiteHeader } from '@/components/site-header';

/** Signed-in `/` rewrite — featured title plus rails while the shell loads. */
export default function SignedInHomeLoading() {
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
