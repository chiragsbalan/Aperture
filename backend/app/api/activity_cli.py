"""Idempotent activity history backfill (ADR-0022).

Usage (from ``backend/``)::

    uv run python -m app.api.activity_cli
    uv run python -m app.api.activity_cli --allow-non-local-db
"""

from __future__ import annotations

import argparse
import asyncio
import sys
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.db import dispose_db, init_db, session_scope
from app.core.db_ssl import is_local_database_url
from app.library.models import ReviewComment, ReviewVote, WatchEntry
from app.lists.models import List, ListItem
from app.users import activity as activity_events
from app.users.models import Follow, User


def _refuse_non_local_db(*, allow_non_local: bool) -> int | None:
    settings = get_settings()
    if allow_non_local or is_local_database_url(settings.database_url):
        return None
    print(
        'Refusing to run against non-local DATABASE_URL host. '
        'Use a loopback/Compose URL, or pass --allow-non-local-db explicitly.',
        file=sys.stderr,
    )
    return 2


async def backfill_activity(session: AsyncSession) -> dict[str, int]:
    """Upsert current public actions into ``activity_events``."""
    counts = {
        'watch_entries': 0,
        'watchlist': 0,
        'lists': 0,
        'list_items': 0,
        'follows': 0,
        'votes': 0,
        'comments': 0,
    }
    live_users = {
        row.id
        for row in (
            await session.execute(select(User).where(User.deleted_at.is_(None)))
        ).scalars()
    }

    entries = list((await session.execute(select(WatchEntry))).scalars())
    eligible_ids: set[uuid.UUID] = set()
    for entry in entries:
        if entry.owner_user_id not in live_users:
            continue
        await activity_events.emit_watch_entry(
            session,
            actor_user_id=entry.owner_user_id,
            entry_id=entry.id,
            content_type=entry.content_type,
            content_id=entry.content_id,
            watched_at=entry.watched_at.isoformat(),
            note=entry.note,
            rating=entry.rating,
            contains_spoilers=entry.contains_spoilers,
            occurred_at=entry.created_at,
        )
        counts['watch_entries'] += 1
        if activity_events.is_qualifying_review(
            note=entry.note,
            rating=entry.rating,
        ):
            eligible_ids.add(entry.id)

    watchlists = list(
        (await session.execute(select(List).where(List.kind == 'watchlist'))).scalars()
    )
    watchlist_by_id = {row.id: row for row in watchlists}
    if watchlist_by_id:
        items = list(
            (
                await session.execute(
                    select(ListItem).where(ListItem.list_id.in_(list(watchlist_by_id)))
                )
            ).scalars()
        )
        for item in items:
            list_row = watchlist_by_id[item.list_id]
            if list_row.owner_user_id not in live_users:
                continue
            await activity_events.upsert_event(
                session,
                actor_user_id=list_row.owner_user_id,
                verb=activity_events.VERB_WATCHLISTED,
                object_type=activity_events.OBJECT_LIST_ITEM,
                object_id=item.id,
                occurred_at=item.created_at,
                payload={
                    'list_id': str(list_row.id),
                    'list_kind': 'watchlist',
                    'list_title': list_row.title,
                    'content_type': item.content_type,
                    'content_id': str(item.content_id),
                },
            )
            counts['watchlist'] += 1

    public_lists = list(
        (
            await session.execute(
                select(List).where(
                    List.kind == 'custom',
                    List.visibility == 'public',
                )
            )
        ).scalars()
    )
    public_by_id = {row.id: row for row in public_lists}
    for list_row in public_lists:
        if list_row.owner_user_id not in live_users:
            continue
        await activity_events.upsert_event(
            session,
            actor_user_id=list_row.owner_user_id,
            verb=activity_events.VERB_LISTED,
            object_type=activity_events.OBJECT_CUSTOM_LIST,
            object_id=list_row.id,
            occurred_at=list_row.created_at,
            payload={
                'list_id': str(list_row.id),
                'list_title': list_row.title,
            },
        )
        counts['lists'] += 1
    if public_by_id:
        items = list(
            (
                await session.execute(
                    select(ListItem).where(ListItem.list_id.in_(list(public_by_id)))
                )
            ).scalars()
        )
        for item in items:
            list_row = public_by_id[item.list_id]
            if list_row.owner_user_id not in live_users:
                continue
            await activity_events.upsert_event(
                session,
                actor_user_id=list_row.owner_user_id,
                verb=activity_events.VERB_LISTED,
                object_type=activity_events.OBJECT_LIST_ITEM,
                object_id=item.id,
                occurred_at=item.created_at,
                payload={
                    'list_id': str(list_row.id),
                    'list_kind': 'custom',
                    'list_title': list_row.title,
                    'content_type': item.content_type,
                    'content_id': str(item.content_id),
                },
            )
            counts['list_items'] += 1

    follows = list((await session.execute(select(Follow))).scalars())
    for edge in follows:
        if (
            edge.follower_user_id not in live_users
            or edge.following_user_id not in live_users
        ):
            continue
        await activity_events.upsert_event(
            session,
            actor_user_id=edge.follower_user_id,
            verb=activity_events.VERB_FOLLOWED,
            object_type=activity_events.OBJECT_FOLLOW,
            object_id=edge.id,
            occurred_at=edge.created_at,
            payload={'following_user_id': str(edge.following_user_id)},
        )
        counts['follows'] += 1

    votes = list((await session.execute(select(ReviewVote))).scalars())
    entry_by_id = {entry.id: entry for entry in entries}
    for vote in votes:
        if vote.watch_entry_id not in eligible_ids:
            continue
        if vote.voter_user_id not in live_users:
            continue
        entry = entry_by_id[vote.watch_entry_id]
        await activity_events.upsert_event(
            session,
            actor_user_id=vote.voter_user_id,
            verb=(
                activity_events.VERB_LIKED
                if vote.vote == 1
                else activity_events.VERB_DISLIKED
            ),
            object_type=activity_events.OBJECT_REVIEW_VOTE,
            object_id=vote.id,
            occurred_at=vote.created_at,
            payload={
                'watch_entry_id': str(entry.id),
                'review_owner_user_id': str(entry.owner_user_id),
                'content_type': entry.content_type,
                'content_id': str(entry.content_id),
                'vote': vote.vote,
            },
        )
        counts['votes'] += 1

    comments = list((await session.execute(select(ReviewComment))).scalars())
    for comment in comments:
        if comment.watch_entry_id not in eligible_ids:
            continue
        if comment.author_user_id not in live_users:
            continue
        entry = entry_by_id[comment.watch_entry_id]
        await activity_events.upsert_event(
            session,
            actor_user_id=comment.author_user_id,
            verb=activity_events.VERB_COMMENTED,
            object_type=activity_events.OBJECT_REVIEW_COMMENT,
            object_id=comment.id,
            occurred_at=comment.created_at,
            payload={
                'watch_entry_id': str(entry.id),
                'review_owner_user_id': str(entry.owner_user_id),
                'content_type': entry.content_type,
                'content_id': str(entry.content_id),
                'contains_spoilers': entry.contains_spoilers,
            },
        )
        counts['comments'] += 1

    await session.commit()
    return counts


async def _run() -> int:
    init_db()
    try:
        async with session_scope() as session:
            counts = await backfill_activity(session)
    finally:
        await dispose_db()
    for key, value in counts.items():
        print(f'{key}: {value}')
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='Backfill activity_events')
    parser.add_argument(
        '--allow-non-local-db',
        action='store_true',
        help='Permit a non-loopback DATABASE_URL (explicit ops only).',
    )
    args = parser.parse_args(argv)
    refused = _refuse_non_local_db(allow_non_local=args.allow_non_local_db)
    if refused is not None:
        return refused
    return asyncio.run(_run())


if __name__ == '__main__':
    raise SystemExit(main())
