"""Persistence for private catalog tracks."""

from __future__ import annotations

import uuid

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.upcoming.models import CatalogTrack


async def count_tracks(session: AsyncSession, *, owner_user_id: uuid.UUID) -> int:
    """Return how many tracks the owner currently has."""
    result = await session.execute(
        select(func.count())
        .select_from(CatalogTrack)
        .where(CatalogTrack.owner_user_id == owner_user_id)
    )
    return int(result.scalar_one())


async def list_tracks(
    session: AsyncSession,
    *,
    owner_user_id: uuid.UUID,
) -> list[CatalogTrack]:
    """Return owner tracks newest first."""
    result = await session.execute(
        select(CatalogTrack)
        .where(CatalogTrack.owner_user_id == owner_user_id)
        .order_by(CatalogTrack.created_at.desc(), CatalogTrack.id.desc())
    )
    return list(result.scalars().all())


async def get_title_track(
    session: AsyncSession,
    *,
    owner_user_id: uuid.UUID,
    target_kind: str,
    content_id: uuid.UUID,
) -> CatalogTrack | None:
    """Return the owner's track for a movie or TV show."""
    result = await session.execute(
        select(CatalogTrack).where(
            CatalogTrack.owner_user_id == owner_user_id,
            CatalogTrack.target_kind == target_kind,
            CatalogTrack.content_id == content_id,
        )
    )
    return result.scalar_one_or_none()


async def get_person_track(
    session: AsyncSession,
    *,
    owner_user_id: uuid.UUID,
    person_id: uuid.UUID,
) -> CatalogTrack | None:
    """Return the owner's track for a person."""
    result = await session.execute(
        select(CatalogTrack).where(
            CatalogTrack.owner_user_id == owner_user_id,
            CatalogTrack.target_kind == 'person',
            CatalogTrack.person_id == person_id,
        )
    )
    return result.scalar_one_or_none()


async def add_track(
    session: AsyncSession,
    *,
    owner_user_id: uuid.UUID,
    target_kind: str,
    content_id: uuid.UUID | None,
    person_id: uuid.UUID | None,
) -> CatalogTrack:
    """Insert a track row. Caller handles uniqueness."""
    row = CatalogTrack(
        owner_user_id=owner_user_id,
        target_kind=target_kind,
        content_id=content_id,
        person_id=person_id,
    )
    session.add(row)
    await session.flush()
    return row


async def delete_title_track(
    session: AsyncSession,
    *,
    owner_user_id: uuid.UUID,
    target_kind: str,
    content_id: uuid.UUID,
) -> None:
    """Delete a title track if present."""
    await session.execute(
        delete(CatalogTrack).where(
            CatalogTrack.owner_user_id == owner_user_id,
            CatalogTrack.target_kind == target_kind,
            CatalogTrack.content_id == content_id,
        )
    )


async def delete_person_track(
    session: AsyncSession,
    *,
    owner_user_id: uuid.UUID,
    person_id: uuid.UUID,
) -> None:
    """Delete a person track if present."""
    await session.execute(
        delete(CatalogTrack).where(
            CatalogTrack.owner_user_id == owner_user_id,
            CatalogTrack.target_kind == 'person',
            CatalogTrack.person_id == person_id,
        )
    )
