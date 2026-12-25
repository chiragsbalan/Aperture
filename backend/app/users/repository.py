"""Persistence for Users domain."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import delete, func, or_, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from app.users.models import Follow, User
from app.users.preferences import DEFAULT_PREFERENCES, PreferencesDict


async def create_user(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    username: str | None = None,
    display_name: str | None = None,
) -> User:
    """Insert a profile shell row for ``identity_id``."""
    user = User(
        identity_id=identity_id,
        username=username,
        display_name=display_name,
        preferences=dict(DEFAULT_PREFERENCES),
    )
    session.add(user)
    await session.flush()
    return user


async def get_user_by_identity_id(
    session: AsyncSession,
    identity_id: uuid.UUID,
    *,
    for_update: bool = False,
) -> User | None:
    """Return the user profile for an identity, if any."""
    stmt = select(User).where(
        User.identity_id == identity_id,
        User.deleted_at.is_(None),
    )
    if for_update:
        stmt = stmt.with_for_update()
    result = await session.execute(stmt)
    return result.scalar_one_or_none()


async def get_user_by_username(
    session: AsyncSession,
    username: str,
) -> User | None:
    """Return a non-deleted user with the given normalized username."""
    result = await session.execute(
        select(User).where(
            User.username == username,
            User.deleted_at.is_(None),
        )
    )
    return result.scalar_one_or_none()


async def get_user_by_id(
    session: AsyncSession,
    user_id: uuid.UUID,
    *,
    for_update: bool = False,
) -> User | None:
    """Return a user by primary key (includes soft-deleted rows)."""
    stmt = select(User).where(User.id == user_id)
    if for_update:
        stmt = stmt.with_for_update()
    result = await session.execute(stmt)
    return result.scalar_one_or_none()


async def get_users_by_ids(
    session: AsyncSession,
    user_ids: list[uuid.UUID],
) -> dict[uuid.UUID, User]:
    """Return users keyed by id (includes soft-deleted rows)."""
    if not user_ids:
        return {}
    result = await session.execute(select(User).where(User.id.in_(user_ids)))
    return {row.id: row for row in result.scalars().all()}


async def get_username_holder_id(
    session: AsyncSession,
    username: str,
    *,
    include_deleted: bool = False,
) -> uuid.UUID | None:
    """Return the user id holding ``username``, if any.

    When ``include_deleted`` is True, soft-deleted rows count (matches
    ``uq_users_username`` until reclaim ships — ADR-0018).
    """
    stmt = select(User.id).where(User.username == username).limit(1)
    if not include_deleted:
        stmt = stmt.where(User.deleted_at.is_(None))
    result = await session.execute(stmt)
    return result.scalar_one_or_none()


async def list_all_usernames(session: AsyncSession) -> list[str]:
    """Return every non-null username, including soft-deleted (bloom rebuild)."""
    result = await session.execute(
        select(User.username).where(User.username.is_not(None))
    )
    return [name for (name,) in result.all() if isinstance(name, str) and name]


async def suggest_usernames(
    session: AsyncSession,
    *,
    prefix: str,
    limit: int,
) -> list[User]:
    """Prefix-match live usernames (underscore escaped for LIKE)."""
    escaped = prefix.replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_')
    pattern = f'{escaped}%'
    result = await session.execute(
        select(User)
        .where(
            User.username.is_not(None),
            User.deleted_at.is_(None),
            User.username.like(pattern, escape='\\'),
        )
        .order_by(User.username.asc())
        .limit(limit)
    )
    return list(result.scalars().all())


async def update_user_profile(
    session: AsyncSession,
    user: User,
    *,
    username: str | None = None,
    display_name: str | None | object = ...,
    bio: str | None | object = ...,
    avatar_url: str | None | object = ...,
    website_url: str | None | object = ...,
    links: list[dict[str, str]] | object = ...,
    username_changed_at: datetime | None | object = ...,
) -> User:
    """Mutate profile fields on ``user`` and flush."""
    if username is not None:
        user.username = username
    if display_name is not ...:
        user.display_name = display_name  # type: ignore[assignment]
    if bio is not ...:
        user.bio = bio  # type: ignore[assignment]
    if avatar_url is not ...:
        user.avatar_url = avatar_url  # type: ignore[assignment]
    if website_url is not ...:
        user.website_url = website_url  # type: ignore[assignment]
    if links is not ...:
        user.links = links  # type: ignore[assignment]
    if username_changed_at is not ...:
        user.username_changed_at = username_changed_at  # type: ignore[assignment]
    await session.flush()
    return user


async def update_user_preferences(
    session: AsyncSession,
    user: User,
    preferences: PreferencesDict,
) -> User:
    """Replace the preferences JSON document and flush."""
    user.preferences = dict(preferences)
    await session.flush()
    return user


async def get_follow(
    session: AsyncSession,
    *,
    follower_user_id: uuid.UUID,
    following_user_id: uuid.UUID,
) -> Follow | None:
    """Return the follow edge if it exists."""
    result = await session.execute(
        select(Follow).where(
            Follow.follower_user_id == follower_user_id,
            Follow.following_user_id == following_user_id,
        )
    )
    return result.scalar_one_or_none()


async def insert_follow(
    session: AsyncSession,
    *,
    follower_user_id: uuid.UUID,
    following_user_id: uuid.UUID,
) -> Follow:
    """Insert a follow edge and flush."""
    row = Follow(
        follower_user_id=follower_user_id,
        following_user_id=following_user_id,
    )
    session.add(row)
    await session.flush()
    return row


async def delete_follow(
    session: AsyncSession,
    *,
    follower_user_id: uuid.UUID,
    following_user_id: uuid.UUID,
) -> None:
    """Delete a follow edge if present."""
    await session.execute(
        delete(Follow).where(
            Follow.follower_user_id == follower_user_id,
            Follow.following_user_id == following_user_id,
        )
    )
    await session.flush()


async def purge_follows_for_user(
    session: AsyncSession,
    user_id: uuid.UUID,
) -> None:
    """Delete every follow edge touching ``user_id`` (account close)."""
    await session.execute(
        delete(Follow).where(
            or_(
                Follow.follower_user_id == user_id,
                Follow.following_user_id == user_id,
            )
        )
    )
    await session.flush()


async def count_followers(session: AsyncSession, user_id: uuid.UUID) -> int:
    """Count live followers of ``user_id``."""
    result = await session.execute(
        select(func.count())
        .select_from(Follow)
        .join(User, User.id == Follow.follower_user_id)
        .where(
            Follow.following_user_id == user_id,
            User.deleted_at.is_(None),
            User.username.is_not(None),
        )
    )
    return int(result.scalar_one())


async def count_following(session: AsyncSession, user_id: uuid.UUID) -> int:
    """Count live accounts ``user_id`` follows."""
    result = await session.execute(
        select(func.count())
        .select_from(Follow)
        .join(User, User.id == Follow.following_user_id)
        .where(
            Follow.follower_user_id == user_id,
            User.deleted_at.is_(None),
            User.username.is_not(None),
        )
    )
    return int(result.scalar_one())


async def list_follow_people(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    followers: bool,
    after_id: uuid.UUID | None,
    limit: int,
) -> list[tuple[Follow, User]]:
    """Newest-first keyset window of live followers or following."""
    peer = User.id == (
        Follow.follower_user_id if followers else Follow.following_user_id
    )
    owner_col = Follow.following_user_id if followers else Follow.follower_user_id
    stmt = (
        select(Follow, User)
        .join(User, peer)
        .where(
            owner_col == user_id,
            User.deleted_at.is_(None),
            User.username.is_not(None),
        )
        .order_by(Follow.created_at.desc(), Follow.id.desc())
        .limit(limit)
    )
    if after_id is not None:
        cursor_created = (
            select(Follow.created_at).where(Follow.id == after_id).scalar_subquery()
        )
        cursor_id = select(Follow.id).where(Follow.id == after_id).scalar_subquery()
        stmt = stmt.where(
            tuple_(Follow.created_at, Follow.id) < tuple_(cursor_created, cursor_id)
        )
    result = await session.execute(stmt)
    return [(row[0], row[1]) for row in result.all()]
