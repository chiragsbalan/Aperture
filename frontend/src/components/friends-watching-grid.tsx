import { StarRating } from '@/components/star-rating';
import { TitleNavPoster } from '@/components/title-nav-poster';
import {
  activityPersonName,
  isFriendWatchingLog,
  type ActivityEvent,
} from '@/lib/activity';
import { POSTER_GRID_SIZES } from '@/lib/poster';
import { initialsFromProfile } from '@/lib/profile';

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

/** Poster grid of friend logs: poster, friend photo, name, and stars. */
export function FriendsWatchingGrid({
  items,
  className = 'poster-grid home-rail-grid',
}: {
  items: ActivityEvent[];
  className?: string;
}) {
  return (
    <ul className={className}>
      {items.map((item) => {
        if (!isFriendWatchingLog(item) || item.content == null) {
          return null;
        }
        const content = item.content;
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
  );
}
