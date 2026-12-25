"""Users domain service (profile shell, settings, public profiles)."""

from __future__ import annotations

import re
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.users import activity as activity_events
from app.users import repository as users_repository
from app.users.models import ActivityEvent, User
from app.users.preferences import (
    PreferencesDict,
    merge_preference_patch,
    normalize_preferences,
)
from app.users.usernames import (
    is_reserved_username,
    is_valid_username,
    normalize_username,
    username_from_display_names,
    username_with_unique_suffix,
)

USERNAME_RENAME_COOLDOWN = timedelta(days=30)


class ProfileNotFoundError(Exception):
    """No Users profile for the identity."""


class UsernameConflictError(Exception):
    """Username already taken or reserved."""


class UsernameInvalidError(Exception):
    """Username fails format rules."""


class UsernameRenameCooldownError(Exception):
    """Username rename attempted before the cooldown elapsed."""

    def __init__(self, available_at: datetime) -> None:
        super().__init__('username rename cooldown active')
        self.available_at = available_at


@dataclass(frozen=True, slots=True)
class UserProfile:
    """Users-owned profile fields safe to expose to Auth/API layers."""

    id: uuid.UUID
    username: str | None
    display_name: str | None
    avatar_url: str | None = None


@dataclass(frozen=True, slots=True)
class OwnedProfile:
    """Full own-profile view for settings APIs."""

    id: uuid.UUID
    username: str
    display_name: str | None
    bio: str | None
    avatar_url: str | None
    website_url: str | None
    links: list[dict[str, str]]
    preferences: PreferencesDict
    username_changed_at: datetime | None
    username_rename_available_at: datetime | None


@dataclass(frozen=True, slots=True)
class PublicProfile:
    """Public profile shell fields (counts assembled in the API layer)."""

    id: uuid.UUID
    identity_id: uuid.UUID
    username: str
    display_name: str | None
    bio: str | None
    avatar_url: str | None
    website_url: str | None
    links: list[dict[str, str]]


def _display_name_from_parts(
    given_name: str | None,
    family_name: str | None,
) -> str | None:
    parts = [
        part.strip()
        for part in (given_name, family_name)
        if part is not None and part.strip()
    ]
    if not parts:
        return None
    return ' '.join(parts)[:120]


def _rename_available_at(changed_at: datetime | None) -> datetime | None:
    if changed_at is None:
        return None
    return changed_at + USERNAME_RENAME_COOLDOWN


def _links_as_dicts(raw: object) -> list[dict[str, str]]:
    if not isinstance(raw, list):
        return []
    links: list[dict[str, str]] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        label = item.get('label')
        url = item.get('url')
        if isinstance(label, str) and isinstance(url, str):
            links.append({'label': label, 'url': url})
    return links


def _to_owned(user: User) -> OwnedProfile:
    username = user.username
    if not isinstance(username, str) or not username:
        raise ProfileNotFoundError('profile missing username')
    changed_at = user.username_changed_at
    return OwnedProfile(
        id=user.id,
        username=username,
        display_name=user.display_name,
        bio=user.bio,
        avatar_url=user.avatar_url,
        website_url=user.website_url,
        links=_links_as_dicts(user.links),
        preferences=normalize_preferences(user.preferences),
        username_changed_at=changed_at,
        username_rename_available_at=_rename_available_at(changed_at),
    )


async def allocate_unique_username(
    session: AsyncSession,
    *,
    base: str,
) -> str:
    """Return ``base`` or ``base`` + short unique suffix when taken/reserved.

    Soft-deleted usernames count as taken (ADR-0018; reclaim deferred).
    """
    normalized = normalize_username(base)
    if not is_valid_username(normalized):
        normalized = 'user'
    if not is_reserved_username(normalized):
        held = await users_repository.get_username_holder_id(
            session,
            normalized,
            include_deleted=True,
        )
        if held is None:
            return normalized
    for _ in range(32):
        suffix = secrets.token_hex(3)
        candidate = username_with_unique_suffix(normalized, suffix)
        if is_reserved_username(candidate):
            continue
        held = await users_repository.get_username_holder_id(
            session,
            candidate,
            include_deleted=True,
        )
        if held is None:
            return candidate
    raise RuntimeError('could not allocate unique username')


async def username_is_taken(
    session: AsyncSession,
    *,
    username: str,
) -> bool:
    """True when any users row (including soft-deleted) holds ``username``."""
    normalized = normalize_username(username)
    if not is_valid_username(normalized):
        return False
    holder = await users_repository.get_username_holder_id(
        session,
        normalized,
        include_deleted=True,
    )
    return holder is not None


async def create_profile_for_identity(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    username: str,
) -> UserProfile:
    """Create the Users-owned profile row during registration."""
    normalized = normalize_username(username)
    if not is_valid_username(normalized):
        raise ValueError('invalid username')
    if is_reserved_username(normalized):
        raise ValueError('username unavailable')
    held = await users_repository.get_username_holder_id(
        session,
        normalized,
        include_deleted=True,
    )
    if held is not None:
        raise ValueError('username unavailable')
    user = await users_repository.create_user(
        session,
        identity_id=identity_id,
        username=normalized,
    )
    from app.users.username_availability import bloom_add_username

    await bloom_add_username(normalized)
    return UserProfile(
        id=user.id,
        username=user.username,
        display_name=user.display_name,
        avatar_url=user.avatar_url,
    )


async def create_profile_for_google(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    given_name: str | None,
    family_name: str | None,
) -> UserProfile:
    """Create a profile seeded from Google given/family names."""
    base = username_from_display_names(given_name, family_name)
    username = await allocate_unique_username(session, base=base)
    display_name = _display_name_from_parts(given_name, family_name)
    user = await users_repository.create_user(
        session,
        identity_id=identity_id,
        username=username,
        display_name=display_name,
    )
    from app.users.username_availability import bloom_add_username

    await bloom_add_username(username)
    return UserProfile(
        id=user.id,
        username=user.username,
        display_name=user.display_name,
        avatar_url=user.avatar_url,
    )


async def get_profile_for_identity(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
) -> UserProfile | None:
    """Load the profile linked to ``identity_id``."""
    user = await users_repository.get_user_by_identity_id(session, identity_id)
    if user is None:
        return None
    return UserProfile(
        id=user.id,
        username=user.username,
        display_name=user.display_name,
        avatar_url=user.avatar_url,
    )


async def get_identity_id_by_username(
    session: AsyncSession,
    *,
    username: str,
) -> uuid.UUID | None:
    """Resolve an identity id from a normalized username, if any."""
    normalized = normalize_username(username)
    if not is_valid_username(normalized):
        return None
    user = await users_repository.get_user_by_username(session, normalized)
    if user is None:
        return None
    return user.identity_id


async def get_owned_profile(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
) -> OwnedProfile:
    """Load the editable own-profile for ``identity_id``."""
    user = await users_repository.get_user_by_identity_id(session, identity_id)
    if user is None or user.username is None:
        raise ProfileNotFoundError('profile not found')
    return _to_owned(user)


async def get_public_profile(
    session: AsyncSession,
    *,
    username: str,
) -> PublicProfile:
    """Load a public profile by username (soft-deleted → not found)."""
    normalized = normalize_username(username)
    if not is_valid_username(normalized) or is_reserved_username(normalized):
        raise ProfileNotFoundError('profile not found')
    user = await users_repository.get_user_by_username(session, normalized)
    if user is None or user.username is None:
        raise ProfileNotFoundError('profile not found')
    return PublicProfile(
        id=user.id,
        identity_id=user.identity_id,
        username=user.username,
        display_name=user.display_name,
        bio=user.bio,
        avatar_url=user.avatar_url,
        website_url=user.website_url,
        links=_links_as_dicts(user.links),
    )


async def update_owned_profile(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    username: str | None = None,
    display_name: str | None | object = ...,
    bio: str | None | object = ...,
    avatar_url: str | None | object = ...,
    website_url: str | None | object = ...,
    links: list[dict[str, str]] | object = ...,
    theme: str | None = None,
    spoilers: str | None = None,
    language: str | None = None,
    update_preferences: bool = False,
) -> OwnedProfile:
    """Update own profile and optional preferences under a row lock."""
    user = await users_repository.get_user_by_identity_id(
        session,
        identity_id,
        for_update=True,
    )
    if user is None or user.username is None:
        raise ProfileNotFoundError('profile not found')

    next_username: str | None = None
    next_changed_at: datetime | object = ...
    if username is not None and username != user.username:
        normalized = normalize_username(username)
        if not is_valid_username(normalized):
            raise UsernameInvalidError('invalid username')
        if is_reserved_username(normalized):
            raise UsernameConflictError('username unavailable')
        available_at = _rename_available_at(user.username_changed_at)
        now = datetime.now(UTC)
        if available_at is not None and now < available_at:
            raise UsernameRenameCooldownError(available_at)
        holder_id = await users_repository.get_username_holder_id(
            session,
            normalized,
            include_deleted=True,
        )
        if holder_id is not None and holder_id != user.id:
            raise UsernameConflictError('username unavailable')
        next_username = normalized
        next_changed_at = now

    try:
        await users_repository.update_user_profile(
            session,
            user,
            username=next_username,
            display_name=display_name,
            bio=bio,
            avatar_url=avatar_url,
            website_url=website_url,
            links=links,
            username_changed_at=next_changed_at,
        )
        if update_preferences:
            current = normalize_preferences(user.preferences)
            merged = merge_preference_patch(
                current,
                theme=theme,
                spoilers=spoilers,
                language=language,
            )
            await users_repository.update_user_preferences(session, user, merged)
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise UsernameConflictError('username unavailable') from exc

    if next_username is not None:
        from app.users.username_availability import bloom_add_username

        await bloom_add_username(next_username)

    refreshed = await users_repository.get_user_by_identity_id(session, identity_id)
    if refreshed is None or refreshed.username is None:
        raise ProfileNotFoundError('profile not found')
    return _to_owned(refreshed)


async def suggest_users(
    session: AsyncSession,
    *,
    query: str,
    limit: int,
) -> list[User]:
    """Prefix-search live usernames for mention autocomplete."""
    prefix = normalize_username(query)
    if not re.fullmatch(r'[a-z0-9_]{2,32}', prefix):
        return []
    return await users_repository.suggest_usernames(
        session,
        prefix=prefix,
        limit=limit,
    )


async def update_owned_preferences(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    theme: str | None = None,
    spoilers: str | None = None,
    language: str | None = None,
) -> OwnedProfile:
    """Merge preference patch onto the owner's stored preferences."""
    return await update_owned_profile(
        session,
        identity_id=identity_id,
        update_preferences=True,
        theme=theme,
        spoilers=spoilers,
        language=language,
    )


class SelfFollowError(Exception):
    """Caller attempted to follow their own profile."""


@dataclass(frozen=True, slots=True)
class FollowPerson:
    """One live person in a followers / following window.

    ``id`` is the follow-edge id so keyset cursors stay stable.
    """

    id: uuid.UUID
    username: str
    display_name: str | None
    avatar_url: str | None


@dataclass(frozen=True, slots=True)
class FollowPeoplePage:
    """Keyset page of followers or following."""

    items: list[FollowPerson]
    total: int
    next_after_id: uuid.UUID | None


async def _live_user_by_username(
    session: AsyncSession,
    username: str,
) -> User:
    profile = await get_public_profile(session, username=username)
    user = await users_repository.get_user_by_id(session, profile.id)
    if user is None or user.deleted_at is not None or user.username is None:
        raise ProfileNotFoundError('profile not found')
    return user


async def follow_user(
    session: AsyncSession,
    *,
    follower_identity_id: uuid.UUID,
    target_username: str,
) -> None:
    """Create a follow edge. Idempotent when the edge already exists."""
    follower = await users_repository.get_user_by_identity_id(
        session,
        follower_identity_id,
    )
    if follower is None:
        raise ProfileNotFoundError('profile not found')
    target = await _live_user_by_username(session, target_username)
    if follower.id == target.id:
        raise SelfFollowError('cannot follow yourself')
    existing = await users_repository.get_follow(
        session,
        follower_user_id=follower.id,
        following_user_id=target.id,
    )
    if existing is not None:
        return
    try:
        edge = await users_repository.insert_follow(
            session,
            follower_user_id=follower.id,
            following_user_id=target.id,
        )
    except IntegrityError:
        await session.rollback()
        # Concurrent duplicate insert is treated as success (idempotent POST).
        return
    await activity_events.upsert_event(
        session,
        actor_user_id=follower.id,
        verb=activity_events.VERB_FOLLOWED,
        object_type=activity_events.OBJECT_FOLLOW,
        object_id=edge.id,
        occurred_at=activity_events.utcnow(),
        payload={'following_user_id': str(target.id)},
    )
    await session.commit()


async def unfollow_user(
    session: AsyncSession,
    *,
    follower_identity_id: uuid.UUID,
    target_username: str,
) -> None:
    """Remove a follow edge. Idempotent when the edge is already absent."""
    follower = await users_repository.get_user_by_identity_id(
        session,
        follower_identity_id,
    )
    if follower is None:
        raise ProfileNotFoundError('profile not found')
    target = await _live_user_by_username(session, target_username)
    edge = await users_repository.get_follow(
        session,
        follower_user_id=follower.id,
        following_user_id=target.id,
    )
    if edge is not None:
        await activity_events.delete_event(
            session,
            object_type=activity_events.OBJECT_FOLLOW,
            object_id=edge.id,
        )
    await users_repository.delete_follow(
        session,
        follower_user_id=follower.id,
        following_user_id=target.id,
    )
    await session.commit()


async def is_following(
    session: AsyncSession,
    *,
    viewer_identity_id: uuid.UUID,
    target_user_id: uuid.UUID,
) -> bool:
    """True when the viewer currently follows ``target_user_id``."""
    viewer = await users_repository.get_user_by_identity_id(
        session,
        viewer_identity_id,
    )
    if viewer is None:
        return False
    edge = await users_repository.get_follow(
        session,
        follower_user_id=viewer.id,
        following_user_id=target_user_id,
    )
    return edge is not None


async def follow_counts(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
) -> tuple[int, int]:
    """Return ``(followers, following)`` for a live user."""
    followers = await users_repository.count_followers(session, user_id)
    following = await users_repository.count_following(session, user_id)
    return followers, following


async def list_follow_people(
    session: AsyncSession,
    *,
    username: str,
    followers: bool,
    after_id: uuid.UUID | None,
    limit: int,
) -> FollowPeoplePage:
    """Return a newest-first window of live followers or following."""
    target = await _live_user_by_username(session, username)
    total = (
        await users_repository.count_followers(session, target.id)
        if followers
        else await users_repository.count_following(session, target.id)
    )
    window = await users_repository.list_follow_people(
        session,
        user_id=target.id,
        followers=followers,
        after_id=after_id,
        limit=limit + 1,
    )
    has_more = len(window) > limit
    page = window[:limit]
    items = [
        FollowPerson(
            id=edge.id,
            username=person.username or '',
            display_name=person.display_name,
            avatar_url=person.avatar_url,
        )
        for edge, person in page
        if person.username
    ]
    next_after_id = page[-1][0].id if has_more and page else None
    return FollowPeoplePage(
        items=items,
        total=total,
        next_after_id=next_after_id,
    )


async def purge_follows_for_user(
    session: AsyncSession,
    user_id: uuid.UUID,
) -> None:
    """Delete follow edges for a closing account. Caller commits."""
    await users_repository.purge_follows_for_user(session, user_id)


async def list_profile_activity_events(
    session: AsyncSession,
    *,
    username: str,
    limit: int,
    after_occurred_at: datetime | None,
    after_id: uuid.UUID | None,
    verbs: tuple[str, ...] | None = None,
) -> list[ActivityEvent]:
    """Return a newest-first raw window of one profile's public events."""
    target = await _live_user_by_username(session, username)
    return await activity_events.list_actor_events(
        session,
        actor_user_id=target.id,
        limit=limit,
        after_occurred_at=after_occurred_at,
        after_id=after_id,
        verbs=verbs,
    )


async def list_following_activity_events(
    session: AsyncSession,
    *,
    viewer_identity_id: uuid.UUID,
    limit: int,
    after_occurred_at: datetime | None,
    after_id: uuid.UUID | None,
    verbs: tuple[str, ...] | None = None,
) -> list[ActivityEvent]:
    """Return followee raw events for the signed-in viewer, excluding self."""
    viewer = await users_repository.get_user_by_identity_id(
        session,
        viewer_identity_id,
    )
    if viewer is None:
        raise ProfileNotFoundError('profile not found')
    return await activity_events.list_following_events(
        session,
        viewer_user_id=viewer.id,
        limit=limit,
        after_occurred_at=after_occurred_at,
        after_id=after_id,
        verbs=verbs,
    )
