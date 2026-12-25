import Link from 'next/link';

import { StarRating } from '@/components/star-rating';
import { TitleNavPoster } from '@/components/title-nav-poster';
import { activityPersonName, type ActivityEvent } from '@/lib/activity';
import { POSTER_GRID_SIZES } from '@/lib/poster';
import { initialsFromProfile } from '@/lib/profile';

interface HomeFriendsWatchingRailProps {
  items: ActivityEvent[];
  failed?: boolean;
}

function FriendAvatar({
  username,
  displayName,
  avatarUrl,
}: {
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
}) {
  const initials = initialsFromProfile(displayName, username);
  if (avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- same CSP hosts as ProfileAvatar
      <img
        src={avatarUrl}
        alt=""
        width={49}
        height={49}
        className="friends-watch-avatar-img"
        decoding="async"
      />
    );
  }
  return (
    <span className="friends-watch-avatar-fallback" aria-hidden="true">
      {initials}
    </span>
  );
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
            href="/following"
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
        <ul className="poster-grid home-rail-grid mt-5 sm:mt-6">
          {items.map((item) => {
            const content = item.content;
            if (content == null) {
              return null;
            }
            const friendName = activityPersonName(item.actor);
            const titleLabel =
              content.year != null
                ? `${content.title} (${content.year})`
                : content.title;
            return (
              <li key={item.id} className="min-w-0">
                <TitleNavPoster
                  contentId={content.id}
                  kind={content.type}
                  ariaLabel={`${friendName} logged ${titleLabel}`}
                  className="friends-watch-link block min-w-0 transition hover:opacity-90"
                  posterUrl={content.poster_url}
                  posterAlt=""
                  sizes={POSTER_GRID_SIZES}
                >
                  <span className="friends-watch-avatar">
                    <FriendAvatar
                      username={item.actor.username}
                      displayName={item.actor.display_name}
                      avatarUrl={item.actor.avatar_url}
                    />
                  </span>
                  <div className="friends-watch-meta">
                    <p className="block w-full truncate font-display text-sm font-medium text-foreground">
                      {friendName}
                    </p>
                    <StarRating rating={item.rating} />
                  </div>
                </TitleNavPoster>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
