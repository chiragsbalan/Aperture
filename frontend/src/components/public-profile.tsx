'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { CollectionSheet } from '@/components/collection-sheet';
import { FollowButton } from '@/components/follow-button';
import { SettingsNavIcon } from '@/components/nav-chrome-icons';
import { ProfileAvatar } from '@/components/profile-avatar';
import { ProfileNav } from '@/components/profile-nav';
import {
  ProfilePeopleSheet,
  type PeopleCollection,
} from '@/components/profile-people-sheet';
import { ProfileTabStage } from '@/components/profile-tab-stage';
import { ProfileWatchedSheet } from '@/components/profile-watched-sheet';
import { ProfileHeaderSkeleton } from '@/components/skeleton';
import {
  apiErrorMessage,
  PROFILE_COLLECTIONS,
  profileOutboundLinks,
  type ProfileOutboundLink,
  type PublicProfile,
} from '@/lib/profile';

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ok'; profile: PublicProfile };

interface PublicProfileViewProps {
  username: string;
  children?: ReactNode;
}

interface ProfileOwnerContextValue {
  isOwner: boolean;
}

const ProfileOwnerContext = createContext<ProfileOwnerContextValue | null>(
  null,
);

const PROFILE_LINK_CLASS =
  'text-[var(--color-accent)] underline-offset-2 hover:underline';

function ProfileLinks({
  links,
  sheetOpen,
  onOpenSheet,
  onCloseSheet,
}: {
  links: ProfileOutboundLink[];
  sheetOpen: boolean;
  onOpenSheet: () => void;
  onCloseSheet: () => void;
}) {
  const first = links[0];
  if (first == null) {
    return null;
  }
  if (links.length === 1) {
    return (
      <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        <li>
          <a
            href={first.url}
            target="_blank"
            rel="noopener noreferrer"
            className={PROFILE_LINK_CLASS}
          >
            {first.label}
          </a>
        </li>
      </ul>
    );
  }
  return (
    <>
      <p className="text-sm">
        <button
          type="button"
          className={PROFILE_LINK_CLASS}
          onClick={onOpenSheet}
        >
          {first.label} + {links.length - 1}
        </button>
      </p>
      <CollectionSheet
        open={sheetOpen}
        title="Links"
        hideHeader
        onClose={onCloseSheet}
      >
        <ul className="divide-y divide-[var(--color-border)]">
          {links.map((link) => (
            <li key={`${link.label}-${link.url}`}>
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`block py-4 text-sm ${PROFILE_LINK_CLASS}`}
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      </CollectionSheet>
    </>
  );
}

/** True when the signed-in viewer owns the profile shell currently shown. */
export function useProfileIsOwner(): boolean {
  const value = useContext(ProfileOwnerContext);
  return value?.isOwner === true;
}

function formatCount(value: number | null | undefined): string | null {
  if (value == null) {
    return null;
  }
  return value.toLocaleString('en-US');
}

export function PublicProfileView({
  username,
  children,
}: PublicProfileViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [peopleSheet, setPeopleSheet] = useState<PeopleCollection | null>(null);
  const [peopleSheetCollection, setPeopleSheetCollection] =
    useState<PeopleCollection>('followers');
  const [watchedSheetOpen, setWatchedSheetOpen] = useState(false);
  const [linksSheetOpen, setLinksSheetOpen] = useState(false);
  const identityRef = useRef<HTMLDivElement>(null);
  const [avatarSize, setAvatarSize] = useState<number | null>(null);

  useEffect(() => {
    const people = searchParams.get('people');
    if (people === 'followers' || people === 'following') {
      setPeopleSheetCollection(people);
      setPeopleSheet(people);
      router.replace(`/u/${encodeURIComponent(username)}`, { scroll: false });
    }
  }, [searchParams, router, username]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await fetch(
          `/api/proxy/api/v1/users/${encodeURIComponent(username)}`,
          { cache: 'no-store' },
        );
        if (cancelled) {
          return;
        }
        if (res.status === 404) {
          setState({ status: 'error', message: 'Profile not found.' });
          return;
        }
        if (!res.ok) {
          const data: unknown = await res.json().catch(() => null);
          setState({
            status: 'error',
            message: apiErrorMessage(
              data,
              `Could not load profile (HTTP ${res.status}).`,
            ),
          });
          return;
        }
        const profile = (await res.json()) as PublicProfile;
        setState({ status: 'ok', profile });
      } catch {
        if (!cancelled) {
          setState({
            status: 'error',
            message: 'Failed to reach the API.',
          });
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [username]);

  const profile = state.status === 'ok' ? state.profile : null;

  useLayoutEffect(() => {
    const node = identityRef.current;
    if (node == null) {
      return;
    }
    const media = window.matchMedia('(min-width: 640px)');
    const sync = () => {
      if (!media.matches) {
        setAvatarSize(null);
        return;
      }
      setAvatarSize(node.getBoundingClientRect().height);
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(node);
    media.addEventListener('change', sync);
    return () => {
      observer.disconnect();
      media.removeEventListener('change', sync);
    };
  }, [profile]);

  if (state.status === 'error') {
    return (
      <div className="mt-8 space-y-4">
        <p role="alert" className="text-[var(--color-danger)]">
          {state.message}
        </p>
        <p className="text-sm text-muted">
          <Link
            href="/"
            className="text-foreground underline-offset-2 hover:underline"
          >
            Home
          </Link>
        </p>
      </div>
    );
  }

  const isOwner = state.status === 'ok' ? state.profile.is_owner : false;
  const title = profile
    ? profile.display_name?.trim() || profile.username
    : username;
  const watchedCount = profile
    ? (formatCount(profile.counts.movies + profile.counts.shows) ?? '0')
    : null;
  const counters: Array<{
    slug: PeopleCollection;
    label: string;
    value: string;
  }> | null = profile
    ? [
        {
          slug: 'followers',
          label: PROFILE_COLLECTIONS.followers.label,
          value: formatCount(profile.counts.followers) ?? '0',
        },
        {
          slug: 'following',
          label: PROFILE_COLLECTIONS.following.label,
          value: formatCount(profile.counts.following) ?? '0',
        },
      ]
    : null;

  return (
    <div className="text-left">
      {profile && counters ? (
        <header className="page-head flex flex-col gap-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
            <div
              className="h-24 w-24 shrink-0"
              style={
                avatarSize != null
                  ? { width: avatarSize, height: avatarSize }
                  : undefined
              }
            >
              <ProfileAvatar
                username={profile.username}
                displayName={profile.display_name}
                avatarUrl={profile.avatar_url}
                size="lg"
              />
            </div>
            <div ref={identityRef} className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="type-page-lg text-foreground">{title}</h1>
                  <p className="mt-1 text-muted">@{profile.username}</p>
                </div>
                {profile.is_owner ? (
                  <Link
                    href="/settings"
                    aria-label="Settings"
                    className="profile-settings-compact inline-flex h-11 w-11 shrink-0 items-center justify-center text-muted transition-colors hover:text-foreground focus-visible:text-foreground"
                  >
                    <SettingsNavIcon className="h-5 w-5" />
                  </Link>
                ) : null}
              </div>
              <div className="mt-3">
                {profile.is_owner ? (
                  <Link
                    href="/settings"
                    className="text-sm text-muted underline-offset-2 transition hover:text-foreground hover:underline"
                  >
                    Edit profile
                  </Link>
                ) : (
                  <FollowButton
                    username={profile.username}
                    isFollowing={profile.is_following}
                    onChanged={(nextFollowing) => {
                      setState((current) => {
                        if (current.status !== 'ok') {
                          return current;
                        }
                        const delta = nextFollowing ? 1 : -1;
                        return {
                          status: 'ok',
                          profile: {
                            ...current.profile,
                            is_following: nextFollowing,
                            counts: {
                              ...current.profile.counts,
                              followers: Math.max(
                                0,
                                current.profile.counts.followers + delta,
                              ),
                            },
                          },
                        };
                      });
                    }}
                  />
                )}
              </div>
            </div>
          </div>
          {profile.bio ? (
            <p className="max-w-2xl whitespace-pre-wrap text-foreground">
              {profile.bio}
            </p>
          ) : (
            <p className="text-sm text-muted">No bio yet.</p>
          )}
          <ProfileLinks
            links={profileOutboundLinks(profile)}
            sheetOpen={linksSheetOpen}
            onOpenSheet={() => {
              setLinksSheetOpen(true);
            }}
            onCloseSheet={() => {
              setLinksSheetOpen(false);
            }}
          />
          <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {watchedCount != null ? (
              <div>
                <dt className="sr-only">Watched</dt>
                <dd>
                  <button
                    type="button"
                    className="group block text-left"
                    aria-label={`Watched: ${watchedCount}`}
                    onClick={() => {
                      setWatchedSheetOpen(true);
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="block text-muted transition-colors duration-[var(--duration-fast)] group-hover:text-foreground"
                    >
                      Watched
                    </span>
                    <span
                      aria-hidden="true"
                      className="block font-medium text-foreground transition-colors duration-[var(--duration-fast)] group-hover:text-accent"
                    >
                      {watchedCount}
                    </span>
                  </button>
                </dd>
              </div>
            ) : null}
            {counters.map((item) => {
              const label = `${item.label}: ${item.value}`;
              return (
                <div key={item.slug}>
                  <dt className="sr-only">{item.label}</dt>
                  <dd>
                    <button
                      type="button"
                      className="group block text-left"
                      aria-label={label}
                      onClick={() => {
                        setPeopleSheetCollection(item.slug);
                        setPeopleSheet(item.slug);
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="block text-muted transition-colors duration-[var(--duration-fast)] group-hover:text-foreground"
                      >
                        {item.label}
                      </span>
                      <span
                        aria-hidden="true"
                        className="block font-medium text-foreground transition-colors duration-[var(--duration-fast)] group-hover:text-accent"
                      >
                        {item.value}
                      </span>
                    </button>
                  </dd>
                </div>
              );
            })}
          </dl>
        </header>
      ) : (
        <ProfileHeaderSkeleton />
      )}

      {profile != null ? (
        <ProfileOwnerContext.Provider value={{ isOwner }}>
          <ProfileNav username={username} />
          <ProfileTabStage>{children}</ProfileTabStage>
        </ProfileOwnerContext.Provider>
      ) : null}

      <ProfilePeopleSheet
        username={username}
        collection={peopleSheetCollection}
        open={peopleSheet != null}
        onDismiss={() => {
          setPeopleSheet(null);
        }}
        onClose={() => {
          setPeopleSheet(null);
        }}
      />
      <ProfileWatchedSheet
        username={username}
        open={watchedSheetOpen}
        onDismiss={() => {
          setWatchedSheetOpen(false);
        }}
        onClose={() => {
          setWatchedSheetOpen(false);
        }}
      />
    </div>
  );
}
