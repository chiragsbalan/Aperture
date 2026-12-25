"""Users-owned activity event writes and raw reads (ADR-0022)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import delete, literal, select, tuple_
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.ids import new_uuid7
from app.users.models import ActivityEvent, Follow, User

OBJECT_WATCH_ENTRY = 'watch_entry'
OBJECT_LIST_ITEM = 'list_item'
OBJECT_CUSTOM_LIST = 'custom_list'
OBJECT_FOLLOW = 'follow'
OBJECT_REVIEW_VOTE = 'review_vote'
OBJECT_REVIEW_COMMENT = 'review_comment'

VERB_WATCHED = 'watched'
VERB_RATED = 'rated'
VERB_REVIEWED = 'reviewed'
VERB_WATCHLISTED = 'watchlisted'
VERB_LISTED = 'listed'
VERB_FOLLOWED = 'followed'
VERB_LIKED = 'liked'
VERB_DISLIKED = 'disliked'
VERB_COMMENTED = 'commented'

ACTIVITY_VERBS = frozenset(
    {
        VERB_WATCHED,
        VERB_RATED,
        VERB_REVIEWED,
        VERB_WATCHLISTED,
        VERB_LISTED,
        VERB_FOLLOWED,
        VERB_LIKED,
        VERB_DISLIKED,
        VERB_COMMENTED,
    }
)

_WATCH_VERB_RANK = {
    VERB_WATCHED: 0,
    VERB_RATED: 1,
    VERB_REVIEWED: 2,
}


def watch_verb(*, note: str | None, rating: object | None) -> str:
    """Map a diary log to watched / rated / reviewed."""
    has_note = note is not None and note.strip() != ''
    has_rating = rating is not None
    if has_note and has_rating:
        return VERB_REVIEWED
    if has_rating:
        return VERB_RATED
    return VERB_WATCHED


def is_qualifying_review(*, note: str | None, rating: object | None) -> bool:
    """True when the log is a public review (note and rating)."""
    return watch_verb(note=note, rating=rating) == VERB_REVIEWED


def utcnow() -> datetime:
    """Timezone-aware UTC now for live event timestamps."""
    return datetime.now(UTC)


async def upsert_event(
    session: AsyncSession,
    *,
    actor_user_id: uuid.UUID,
    verb: str,
    object_type: str,
    object_id: uuid.UUID,
    occurred_at: datetime,
    payload: dict[str, Any],
    bump_occurred_at: bool = False,
) -> None:
    """Insert or rewrite the card for one source row."""
    now = utcnow()
    stmt = insert(ActivityEvent).values(
        id=new_uuid7(),
        actor_user_id=actor_user_id,
        verb=verb,
        object_type=object_type,
        object_id=object_id,
        occurred_at=occurred_at,
        payload=payload,
        created_at=now,
        updated_at=now,
    )
    update_values: dict[str, Any] = {
        'actor_user_id': actor_user_id,
        'verb': verb,
        'payload': payload,
        'updated_at': now,
    }
    if bump_occurred_at:
        update_values['occurred_at'] = occurred_at
    stmt = stmt.on_conflict_do_update(
        constraint='uq_activity_events_object',
        set_=update_values,
    )
    await session.execute(stmt)
    await session.flush()


async def delete_event(
    session: AsyncSession,
    *,
    object_type: str,
    object_id: uuid.UUID,
) -> None:
    """Remove the card for one source row, if present."""
    await session.execute(
        delete(ActivityEvent).where(
            ActivityEvent.object_type == object_type,
            ActivityEvent.object_id == object_id,
        )
    )
    await session.flush()


async def delete_events(
    session: AsyncSession,
    *,
    object_type: str,
    object_ids: list[uuid.UUID],
) -> None:
    """Remove cards for many source rows of one type."""
    if not object_ids:
        return
    await session.execute(
        delete(ActivityEvent).where(
            ActivityEvent.object_type == object_type,
            ActivityEvent.object_id.in_(object_ids),
        )
    )
    await session.flush()


async def delete_social_events_for_entry(
    session: AsyncSession,
    *,
    watch_entry_id: uuid.UUID,
) -> None:
    """Drop like, dislike, and comment cards for one diary log."""
    await session.execute(
        delete(ActivityEvent).where(
            ActivityEvent.object_type.in_((OBJECT_REVIEW_VOTE, OBJECT_REVIEW_COMMENT)),
            ActivityEvent.payload['watch_entry_id'].astext == str(watch_entry_id),
        )
    )
    await session.flush()


async def delete_listed_events_for_list(
    session: AsyncSession,
    *,
    list_id: uuid.UUID,
) -> None:
    """Drop the list-created card and every listed item card."""
    await delete_event(
        session,
        object_type=OBJECT_CUSTOM_LIST,
        object_id=list_id,
    )
    await session.execute(
        delete(ActivityEvent).where(
            ActivityEvent.object_type == OBJECT_LIST_ITEM,
            ActivityEvent.payload['list_id'].astext == str(list_id),
        )
    )
    await session.flush()


async def rewrite_list_title(
    session: AsyncSession,
    *,
    list_id: uuid.UUID,
    list_title: str,
) -> None:
    """Update stored list titles after a rename."""
    result = await session.execute(
        select(ActivityEvent).where(
            ActivityEvent.verb == VERB_LISTED,
            ActivityEvent.payload['list_id'].astext == str(list_id),
        )
    )
    now = utcnow()
    for event in result.scalars().all():
        payload = dict(event.payload)
        payload['list_title'] = list_title
        event.payload = payload
        event.updated_at = now
    list_event = await session.execute(
        select(ActivityEvent).where(
            ActivityEvent.object_type == OBJECT_CUSTOM_LIST,
            ActivityEvent.object_id == list_id,
        )
    )
    row = list_event.scalar_one_or_none()
    if row is not None:
        payload = dict(row.payload)
        payload['list_title'] = list_title
        row.payload = payload
        row.updated_at = now
    await session.flush()


async def emit_watch_entry(
    session: AsyncSession,
    *,
    actor_user_id: uuid.UUID,
    entry_id: uuid.UUID,
    content_type: str,
    content_id: uuid.UUID,
    watched_at: str,
    note: str | None,
    rating: Decimal | float | int | None,
    contains_spoilers: bool,
    occurred_at: datetime | None = None,
    previous_verb: str | None = None,
) -> None:
    """Write or rewrite the diary card for one watch log."""
    verb = watch_verb(note=note, rating=rating)
    bump = False
    if previous_verb is not None:
        bump = _WATCH_VERB_RANK.get(verb, 0) > _WATCH_VERB_RANK.get(
            previous_verb,
            0,
        )
    when = occurred_at or utcnow()
    rating_value: float | None
    if rating is None:
        rating_value = None
    else:
        rating_value = float(rating)
    await upsert_event(
        session,
        actor_user_id=actor_user_id,
        verb=verb,
        object_type=OBJECT_WATCH_ENTRY,
        object_id=entry_id,
        occurred_at=when,
        bump_occurred_at=bump,
        payload={
            'content_type': content_type,
            'content_id': str(content_id),
            'watched_at': watched_at,
            'rating': rating_value,
            'contains_spoilers': contains_spoilers,
        },
    )


async def get_event(
    session: AsyncSession,
    *,
    object_type: str,
    object_id: uuid.UUID,
) -> ActivityEvent | None:
    """Return the card for one source row, if present."""
    result = await session.execute(
        select(ActivityEvent).where(
            ActivityEvent.object_type == object_type,
            ActivityEvent.object_id == object_id,
        )
    )
    return result.scalar_one_or_none()


def parse_activity_verbs(verbs: list[str] | None) -> tuple[str, ...] | None:
    """Return unique known verbs, or None when the caller wants every verb."""
    if not verbs:
        return None
    parsed: list[str] = []
    seen: set[str] = set()
    for raw in verbs:
        value = raw.strip()
        if value not in ACTIVITY_VERBS:
            raise ValueError(value)
        if value not in seen:
            seen.add(value)
            parsed.append(value)
    return tuple(parsed)


def _apply_cursor(
    stmt: Any,
    *,
    after_occurred_at: datetime | None,
    after_id: uuid.UUID | None,
) -> Any:
    if after_occurred_at is None or after_id is None:
        return stmt
    return stmt.where(
        tuple_(ActivityEvent.occurred_at, ActivityEvent.id)
        < tuple_(literal(after_occurred_at), literal(after_id))
    )


def _apply_verbs(stmt: Any, verbs: tuple[str, ...] | None) -> Any:
    if not verbs:
        return stmt
    return stmt.where(ActivityEvent.verb.in_(verbs))


async def list_actor_events(
    session: AsyncSession,
    *,
    actor_user_id: uuid.UUID,
    limit: int,
    after_occurred_at: datetime | None = None,
    after_id: uuid.UUID | None = None,
    verbs: tuple[str, ...] | None = None,
) -> list[ActivityEvent]:
    """Newest-first public events for one live actor."""
    stmt = (
        select(ActivityEvent)
        .join(User, User.id == ActivityEvent.actor_user_id)
        .where(
            ActivityEvent.actor_user_id == actor_user_id,
            User.deleted_at.is_(None),
        )
        .order_by(ActivityEvent.occurred_at.desc(), ActivityEvent.id.desc())
        .limit(limit)
    )
    stmt = _apply_cursor(
        stmt,
        after_occurred_at=after_occurred_at,
        after_id=after_id,
    )
    stmt = _apply_verbs(stmt, verbs)
    result = await session.execute(stmt)
    return list(result.scalars().all())


async def list_following_events(
    session: AsyncSession,
    *,
    viewer_user_id: uuid.UUID,
    limit: int,
    after_occurred_at: datetime | None = None,
    after_id: uuid.UUID | None = None,
    verbs: tuple[str, ...] | None = None,
) -> list[ActivityEvent]:
    """Newest-first events from people the viewer follows, excluding self."""
    stmt = (
        select(ActivityEvent)
        .join(
            Follow,
            Follow.following_user_id == ActivityEvent.actor_user_id,
        )
        .join(User, User.id == ActivityEvent.actor_user_id)
        .where(
            Follow.follower_user_id == viewer_user_id,
            ActivityEvent.actor_user_id != viewer_user_id,
            User.deleted_at.is_(None),
        )
        .order_by(ActivityEvent.occurred_at.desc(), ActivityEvent.id.desc())
        .limit(limit)
    )
    stmt = _apply_cursor(
        stmt,
        after_occurred_at=after_occurred_at,
        after_id=after_id,
    )
    stmt = _apply_verbs(stmt, verbs)
    result = await session.execute(stmt)
    return list(result.scalars().all())
