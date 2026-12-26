"""Hydrate Users activity events with titles, people, and list visibility."""

from __future__ import annotations

import uuid
from collections.abc import Awaitable, Callable
from datetime import datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.common.content_refs import to_public_content_type
from app.library import repository as library_repository
from app.lists import repository as lists_repository
from app.metadata import service as metadata_service
from app.users import activity as activity_events
from app.users import repository as users_repository
from app.users.activity import (
    OBJECT_CUSTOM_LIST,
    OBJECT_FOLLOW,
    OBJECT_LIST_ITEM,
    OBJECT_REVIEW_COMMENT,
    OBJECT_REVIEW_VOTE,
    OBJECT_WATCH_ENTRY,
)
from app.users.models import ActivityEvent, User
from app.users.schemas import (
    ActivityContent,
    ActivityEventItem,
    ActivityListRef,
    ActivityPageResponse,
    ActivityPerson,
)

# Locked hydrate top-up knobs (ADR-0022 / P4.5 review).
OVERFETCH_FACTOR = 3
MAX_ROUNDS = 3

FetchRawEvents = Callable[
    [datetime | None, uuid.UUID | None, int],
    Awaitable[list[ActivityEvent]],
]


def _payload_uuid(payload: dict[str, Any], key: str) -> uuid.UUID | None:
    raw = payload.get(key)
    if not isinstance(raw, str):
        return None
    try:
        return uuid.UUID(raw)
    except ValueError:
        return None


def _person(user: User | None) -> ActivityPerson | None:
    if user is None or user.deleted_at is not None or not user.username:
        return None
    return ActivityPerson(
        id=user.id,
        username=user.username,
        display_name=user.display_name,
        avatar_url=user.avatar_url,
    )


async def hydrate_activity_feed(
    session: AsyncSession,
    *,
    fetch_raw: FetchRawEvents,
    limit: int,
    after_occurred_at: datetime | None,
    after_id: uuid.UUID | None,
) -> ActivityPageResponse:
    """Fetch raw events and hydrate until the page is full or the budget ends.

    Cursor rules:
    - Never pass through a first-window next_* after top-up.
    - Full page: next_* is the raw event for the last returned card.
    - Underfill and raw exhausted: next_* is null.
    - Underfill after budget/rounds: next_* is last_scanned (not null).
    """
    raw_budget = limit * OVERFETCH_FACTOR
    cursor_at = after_occurred_at
    cursor_id = after_id
    keepers: list[ActivityEventItem] = []
    keeper_events: list[ActivityEvent] = []
    last_scanned: ActivityEvent | None = None
    raw_seen = 0
    rounds = 0
    raw_exhausted = False

    while len(keepers) < limit and rounds < MAX_ROUNDS and raw_seen < raw_budget:
        rounds += 1
        batch_limit = min(limit, raw_budget - raw_seen)
        if batch_limit <= 0:
            break
        raw = await fetch_raw(cursor_at, cursor_id, batch_limit)
        if not raw:
            raw_exhausted = True
            break

        raw_seen += len(raw)
        last_scanned = raw[-1]
        if len(raw) < batch_limit:
            raw_exhausted = True

        cards = await _hydrate_events(session, raw)
        for event, card in zip(raw, cards, strict=True):
            if card is None:
                continue
            keepers.append(card)
            keeper_events.append(event)
            if len(keepers) >= limit:
                break

        cursor_at = last_scanned.occurred_at
        cursor_id = last_scanned.id
        if len(keepers) >= limit or raw_exhausted:
            break

    items = keepers[:limit]
    if len(items) == limit:
        last_raw = keeper_events[limit - 1]
        next_at = last_raw.occurred_at
        next_id = last_raw.id
    elif raw_exhausted or last_scanned is None:
        next_at = None
        next_id = None
    else:
        # Budget or round cap stopped the scan with room left on the page.
        next_at = last_scanned.occurred_at
        next_id = last_scanned.id

    return ActivityPageResponse(
        items=items,
        next_after_occurred_at=next_at,
        next_after_id=next_id,
    )


async def _hydrate_events(
    session: AsyncSession,
    events: list[ActivityEvent],
) -> list[ActivityEventItem | None]:
    """Hydrate one raw window; parallel None slots mark dropped cards."""
    if not events:
        return []

    user_ids: set[uuid.UUID] = set()
    content_refs: list[tuple[str, uuid.UUID]] = []
    list_ids: set[uuid.UUID] = set()
    comment_ids: list[uuid.UUID] = []
    entry_ids: list[uuid.UUID] = []

    for event in events:
        user_ids.add(event.actor_user_id)
        payload = event.payload or {}
        following_id = _payload_uuid(payload, 'following_user_id')
        owner_id = _payload_uuid(payload, 'review_owner_user_id')
        if following_id is not None:
            user_ids.add(following_id)
        if owner_id is not None:
            user_ids.add(owner_id)
        content_id = _payload_uuid(payload, 'content_id')
        content_type = payload.get('content_type')
        if content_id is not None and isinstance(content_type, str):
            content_refs.append((content_type, content_id))
        list_id = _payload_uuid(payload, 'list_id')
        if list_id is not None:
            list_ids.add(list_id)
        if event.object_type == OBJECT_CUSTOM_LIST:
            list_ids.add(event.object_id)
        if event.object_type == OBJECT_REVIEW_COMMENT:
            comment_ids.append(event.object_id)
        entry_id = _payload_uuid(payload, 'watch_entry_id')
        if entry_id is not None:
            entry_ids.append(entry_id)
        if event.object_type == OBJECT_WATCH_ENTRY:
            entry_ids.append(event.object_id)

    users = await users_repository.get_users_by_ids(session, list(user_ids))
    summaries = await metadata_service.get_content_summaries(
        session,
        refs=content_refs,
    )
    summary_by_ref = {(row.content_type, row.id): row for row in summaries}
    lists = await lists_repository.get_lists_by_ids(session, list(list_ids))
    comments = await library_repository.get_comments_by_ids(session, comment_ids)
    entries = await library_repository.get_entries_by_ids(session, entry_ids)

    return [
        _hydrate_event(
            event,
            users=users,
            summary_by_ref=summary_by_ref,
            lists=lists,
            comments=comments,
            entries=entries,
        )
        for event in events
    ]


def _hydrate_event(
    event: ActivityEvent,
    *,
    users: dict[uuid.UUID, User],
    summary_by_ref: dict[tuple[str, uuid.UUID], Any],
    lists: dict[uuid.UUID, Any],
    comments: dict[uuid.UUID, Any],
    entries: dict[uuid.UUID, Any],
) -> ActivityEventItem | None:
    actor = _person(users.get(event.actor_user_id))
    if actor is None:
        return None
    payload = event.payload or {}
    content = None
    content_id = _payload_uuid(payload, 'content_id')
    content_type = payload.get('content_type')
    if content_id is not None and isinstance(content_type, str):
        summary = summary_by_ref.get((content_type, content_id))
        if summary is not None:
            content = ActivityContent(
                type=to_public_content_type(summary.content_type),
                id=summary.id,
                title=summary.title,
                year=summary.year,
                poster_url=summary.poster_url,
            )

    list_ref = None
    list_id = _payload_uuid(payload, 'list_id')
    if event.object_type == OBJECT_CUSTOM_LIST:
        list_id = event.object_id
    if list_id is not None:
        list_row = lists.get(list_id)
        if event.object_type in {OBJECT_CUSTOM_LIST, OBJECT_LIST_ITEM}:
            kind = payload.get('list_kind')
            if kind != 'watchlist':
                if list_row is None or list_row.visibility != 'public':
                    return None
                list_ref = ActivityListRef(id=list_row.id, title=list_row.title)
            elif list_row is not None:
                list_ref = ActivityListRef(id=list_row.id, title=list_row.title)

    target_user = None
    if event.object_type == OBJECT_FOLLOW:
        following_id = _payload_uuid(payload, 'following_user_id')
        target_user = _person(users.get(following_id) if following_id else None)
        if target_user is None:
            return None

    review_owner = None
    owner_id = _payload_uuid(payload, 'review_owner_user_id')
    if owner_id is not None:
        review_owner = _person(users.get(owner_id))
        if review_owner is None:
            return None

    rating = payload.get('rating')
    rating_value = float(rating) if isinstance(rating, (int, float)) else None
    watched_at = payload.get('watched_at')
    watched_value = watched_at if isinstance(watched_at, str) else None
    spoilers = bool(payload.get('contains_spoilers'))
    entry_id = _payload_uuid(payload, 'watch_entry_id')
    if event.object_type == OBJECT_WATCH_ENTRY:
        entry_id = event.object_id
        entry = entries.get(event.object_id)
        if entry is not None:
            spoilers = bool(entry.contains_spoilers)
            if entry.rating is not None:
                rating_value = float(entry.rating)
            watched_value = entry.watched_at.isoformat()

    comment_id = None
    comment_parent_id = None
    if event.object_type in {OBJECT_REVIEW_VOTE, OBJECT_REVIEW_COMMENT}:
        if entry_id is None:
            return None
        parent = entries.get(entry_id)
        if parent is None:
            return None
        if not activity_events.is_qualifying_review(
            note=parent.note,
            rating=parent.rating,
        ):
            return None
        spoilers = bool(parent.contains_spoilers)
        if event.object_type == OBJECT_REVIEW_COMMENT:
            comment = comments.get(event.object_id)
            if comment is None:
                return None
            comment_id = event.object_id
            comment_parent_id = comment.parent_id

    occurred_at = event.occurred_at
    if not isinstance(occurred_at, datetime):
        return None

    return ActivityEventItem(
        id=event.id,
        verb=event.verb,
        occurred_at=occurred_at,
        actor=actor,
        content=content,
        list=list_ref,
        target_user=target_user,
        review_owner=review_owner,
        rating=rating_value,
        watched_at=watched_value,
        contains_spoilers=spoilers,
        review_entry_id=entry_id,
        comment_id=comment_id,
        comment_parent_id=comment_parent_id,
    )
