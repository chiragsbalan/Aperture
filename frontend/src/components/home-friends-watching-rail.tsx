import Link from 'next/link';

import { FriendsWatchingGrid } from '@/components/friends-watching-grid';
import type { ActivityEvent } from '@/lib/activity';
import { BROWSE_SHELF_ROUTES } from '@/lib/title-shelf';

interface HomeFriendsWatchingRailProps {
  items: ActivityEvent[];
  failed?: boolean;
}

/**
 * Signed-in home rail of titles recently logged by people the viewer follows.
 * Poster, friend photo, friend name, and the friend's rating when present.
 */
export function HomeFriendsWatchingRail({
  items,
  failed = false,
}: HomeFriendsWatchingRailProps) {
  if (!failed && items.length === 0) {
    return null;
  }

  return (
    <section
      className="w-full text-left"
      aria-labelledby="friends-watching-heading"
    >
      <div className="section-head">
        <h2 id="friends-watching-heading" className="type-rail text-foreground">
          Friends are watching
        </h2>
        {items.length > 0 ? (
          <Link
            href={BROWSE_SHELF_ROUTES.friendsWatching}
            aria-label="See all Friends are watching"
            className="shrink-0 text-sm text-muted underline-offset-2 transition hover:text-foreground hover:underline"
          >
            See all
          </Link>
        ) : null}
      </div>
      {failed ? (
        <p className="mt-5 text-sm text-muted sm:mt-6" role="status">
          Friend logs are unavailable right now. Try again shortly.
        </p>
      ) : (
        <FriendsWatchingGrid
          items={items}
          className="poster-grid home-rail-grid mt-5 sm:mt-6"
        />
      )}
    </section>
  );
}
