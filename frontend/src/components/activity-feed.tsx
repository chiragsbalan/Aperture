'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

import { ProfileAvatar } from '@/components/profile-avatar';
import { StarRating } from '@/components/star-rating';
import { TitleTextLink } from '@/components/title-text-link';
import {
  activityDestination,
  activityLine,
  activityPersonName,
  type ActivityEvent,
  type ActivityPerson,
} from '@/lib/activity';

interface ActivityFeedProps {
  items: ActivityEvent[];
  showActor: boolean;
}

const PERSON_LINK =
  'relative z-10 underline decoration-[var(--color-border)] underline-offset-4 hover:decoration-accent';

function formatOccurredAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function leadVerb(verb: string, showActor: boolean): string {
  if (showActor) {
    return verb;
  }
  return verb.charAt(0).toUpperCase() + verb.slice(1);
}

function PersonName({ person }: { person: ActivityPerson | null }) {
  if (person == null) {
    return <>someone</>;
  }
  return (
    <Link
      href={`/u/${encodeURIComponent(person.username)}`}
      className={PERSON_LINK}
    >
      {activityPersonName(person)}
    </Link>
  );
}

function TitleName({ content }: { content: ActivityEvent['content'] }) {
  if (content == null) {
    return <>a title</>;
  }
  return (
    <TitleTextLink
      contentId={content.id}
      kind={content.type}
      className="relative z-10"
    >
      {content.title}
    </TitleTextLink>
  );
}

function ListName({ list }: { list: ActivityEvent['list'] }) {
  if (list == null) {
    return <>a list</>;
  }
  return (
    <Link
      href={`/lists/${encodeURIComponent(list.id)}`}
      className={PERSON_LINK}
    >
      {list.title}
    </Link>
  );
}

/** Linked sentence for one activity row. No em dashes. */
export function ActivityCopy({
  item,
  showActor,
}: {
  item: ActivityEvent;
  showActor: boolean;
}) {
  const title = <TitleName content={item.content} />;
  const owner = <PersonName person={item.review_owner} />;
  let body: ReactNode;
  switch (item.verb) {
    case 'watched':
      body = (
        <>
          {leadVerb('logged', showActor)} {title}
        </>
      );
      break;
    case 'rated':
      body = (
        <>
          {leadVerb('rated', showActor)} {title}
        </>
      );
      break;
    case 'reviewed':
      body = (
        <>
          {leadVerb('reviewed', showActor)} {title}
        </>
      );
      break;
    case 'watchlisted':
      body = (
        <>
          {leadVerb('added', showActor)} {title} to Watchlist
        </>
      );
      break;
    case 'listed':
      body =
        item.content != null ? (
          <>
            {leadVerb('added', showActor)} {title} to{' '}
            <ListName list={item.list} />
          </>
        ) : (
          <>
            {leadVerb('created', showActor)} <ListName list={item.list} />
          </>
        );
      break;
    case 'followed':
      body = (
        <>
          {leadVerb('followed', showActor)}{' '}
          <PersonName person={item.target_user} />
        </>
      );
      break;
    case 'liked':
      body = (
        <>
          {leadVerb('liked', showActor)} {owner}&apos;s review of {title}
        </>
      );
      break;
    case 'disliked':
      body = (
        <>
          {leadVerb('disliked', showActor)} {owner}&apos;s review of {title}
        </>
      );
      break;
    case 'commented':
      body = (
        <>
          {leadVerb('commented', showActor)} on {owner}&apos;s review of {title}
        </>
      );
      break;
    default:
      body = <>{leadVerb('was active', showActor)}</>;
  }

  return (
    <>
      {showActor ? (
        <>
          <PersonName person={item.actor} /> {body}
        </>
      ) : (
        body
      )}
    </>
  );
}

/** Compact text activity rows. Titles and people are inline links. */
export function ActivityFeed({ items, showActor }: ActivityFeedProps) {
  return (
    <ul className="divide-y divide-[var(--color-border)]">
      {items.map((item) => {
        const when = formatOccurredAt(item.occurred_at);
        const destination = activityDestination(item);
        return (
          <li
            key={item.id}
            className="relative flex gap-3 py-4 sm:items-baseline sm:gap-4"
          >
            {destination != null ? (
              <Link
                href={destination}
                className="absolute inset-0 z-0"
                aria-label={activityLine(item, { showActor })}
              />
            ) : null}
            {showActor ? (
              <Link
                href={`/u/${encodeURIComponent(item.actor.username)}`}
                className="relative z-10 mt-0.5 shrink-0 sm:mt-0"
                aria-label={activityPersonName(item.actor)}
              >
                <ProfileAvatar
                  username={item.actor.username}
                  displayName={item.actor.display_name}
                  avatarUrl={item.actor.avatar_url}
                  size="sm"
                />
              </Link>
            ) : null}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <div className="min-w-0 text-sm text-foreground">
                  <ActivityCopy item={item} showActor={showActor} />
                  {item.rating != null ? (
                    <span className="ml-1.5 inline-flex translate-y-[0.12em] [&_svg]:text-[0.85em]">
                      <StarRating rating={item.rating} />
                    </span>
                  ) : null}
                </div>
                {when ? (
                  <time
                    dateTime={item.occurred_at}
                    className="shrink-0 text-xs text-muted"
                  >
                    {when}
                  </time>
                ) : null}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
