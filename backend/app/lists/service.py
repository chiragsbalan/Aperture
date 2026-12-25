"""Lists domain service: system lists, custom lists, AuthZ, content validation."""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.content_refs import (
    UnsupportedContentTypeError,
    to_db_content_type,
    to_public_content_type,
)
from app.core.cache import CacheBackend, CacheBackendError
from app.lists import repository as lists_repository
from app.lists.cache_keys import system_list_key
from app.lists.models import List, ListItem
from app.lists.schemas import (
    ContentSummary,
    CustomListDetailResponse,
    CustomListItemsResponse,
    CustomListSummary,
    ListItemResponse,
    ProfileListIndexEntry,
    SystemListResponse,
    TitleListOwner,
    TitlePublicListItem,
    TitlePublicListsPageResponse,
)
from app.metadata import service as metadata_service
from app.users import activity as activity_events
from app.users import service as users_service

logger = logging.getLogger(__name__)

MAX_ITEMS_PER_LIST = 500
MAX_CUSTOM_LISTS = 50
SYSTEM_KINDS = frozenset({'watchlist', 'favorites'})
VISIBILITIES = frozenset({'private', 'public'})
CUSTOM_VISIBILITIES = VISIBILITIES
PUBLIC_INDEX_VISIBILITIES = frozenset({'public'})


class ProfileRequiredError(Exception):
    """Authenticated identity has no Users profile."""


class ContentNotFoundError(Exception):
    """Referenced Aperture content id does not exist."""


class UnsupportedListContentError(Exception):
    """Content type is not allowed on lists (e.g. person)."""


class ListCapacityError(Exception):
    """List item cap exceeded."""


class CustomListCapacityError(Exception):
    """Per-user custom list cap exceeded."""


class ListNotFoundError(Exception):
    """List missing, not custom, or not visible to the caller."""


@dataclass(frozen=True, slots=True)
class ParsedRef:
    """Normalized content pointer for persistence."""

    db_type: str
    content_id: uuid.UUID
    public_type: str


async def _require_owner_user_id(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
) -> uuid.UUID:
    profile = await users_service.get_profile_for_identity(
        session,
        identity_id=identity_id,
    )
    if profile is None:
        raise ProfileRequiredError('profile not found')
    return profile.id


async def _emit_public_list_cards(
    session: AsyncSession,
    *,
    list_row: List,
) -> None:
    """Emit listed cards for a public custom list and its current items."""
    await activity_events.upsert_event(
        session,
        actor_user_id=list_row.owner_user_id,
        verb=activity_events.VERB_LISTED,
        object_type=activity_events.OBJECT_CUSTOM_LIST,
        object_id=list_row.id,
        occurred_at=list_row.created_at or activity_events.utcnow(),
        payload={
            'list_id': str(list_row.id),
            'list_title': list_row.title,
        },
    )
    items = await lists_repository.list_all_items(session, list_id=list_row.id)
    for item in items:
        await activity_events.upsert_event(
            session,
            actor_user_id=list_row.owner_user_id,
            verb=activity_events.VERB_LISTED,
            object_type=activity_events.OBJECT_LIST_ITEM,
            object_id=item.id,
            occurred_at=item.created_at or activity_events.utcnow(),
            payload={
                'list_id': str(list_row.id),
                'list_kind': 'custom',
                'list_title': list_row.title,
                'content_type': item.content_type,
                'content_id': str(item.content_id),
            },
        )


def _parse_ref(*, content_type: str, content_id: uuid.UUID) -> ParsedRef:
    try:
        db_type = to_db_content_type(content_type)
    except UnsupportedContentTypeError as exc:
        raise UnsupportedListContentError(str(exc)) from exc
    return ParsedRef(
        db_type=db_type,
        content_id=content_id,
        public_type=to_public_content_type(db_type),
    )


async def _validate_content_exists(
    session: AsyncSession,
    *,
    ref: ParsedRef,
) -> None:
    exists = await metadata_service.content_exists(
        session,
        content_type=ref.db_type,
        content_id=ref.content_id,
    )
    if not exists:
        raise ContentNotFoundError('content not found')


async def _invalidate_system_list_cache(
    cache: CacheBackend | None,
    *,
    user_id: uuid.UUID,
    kind: str,
) -> None:
    if cache is None:
        return
    key = system_list_key(user_id=user_id, kind=kind)
    try:
        await cache.delete(key)
    except CacheBackendError:
        logger.warning('failed to invalidate list cache key %s', key)


async def get_or_create_system_list(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    kind: str,
) -> List:
    """Lazy-create a system list for the authenticated user."""
    if kind not in SYSTEM_KINDS:
        raise ValueError(f'not a system list kind: {kind}')
    owner_user_id = await _require_owner_user_id(
        session,
        identity_id=identity_id,
    )
    existing = await lists_repository.get_system_list(
        session,
        owner_user_id=owner_user_id,
        kind=kind,
    )
    if existing is not None:
        return existing

    list_row = List(
        owner_user_id=owner_user_id,
        kind=kind,
        title=lists_repository.SYSTEM_TITLES[kind],
        description=None,
        # DB invariants (e1f2a3b4c5d6): watchlist always public, favorites private.
        visibility='public' if kind == 'watchlist' else 'private',
    )
    try:
        async with session.begin_nested():
            session.add(list_row)
            await session.flush()
        return list_row
    except IntegrityError:
        created = await lists_repository.get_system_list(
            session,
            owner_user_id=owner_user_id,
            kind=kind,
        )
        if created is None:
            raise
        return created


def _item_response(
    item: ListItem,
    summary: metadata_service.ContentSummaryDTO,
) -> ListItemResponse:
    return ListItemResponse(
        item_id=item.id,
        position=item.position,
        added_at=item.created_at,
        content=ContentSummary(
            type=to_public_content_type(summary.content_type),
            id=summary.id,
            title=summary.title,
            year=summary.year,
            poster_url=summary.poster_url,
        ),
    )


async def _items_with_summaries(
    session: AsyncSession,
    items: list[ListItem],
) -> list[ListItemResponse]:
    refs = [(item.content_type, item.content_id) for item in items]
    summaries = await metadata_service.get_content_summaries(session, refs=refs)
    summary_by_key = {(row.content_type, row.id): row for row in summaries}
    response_items: list[ListItemResponse] = []
    for item in items:
        summary = summary_by_key.get((item.content_type, item.content_id))
        if summary is None:
            response_items.append(
                ListItemResponse(
                    item_id=item.id,
                    position=item.position,
                    added_at=item.created_at,
                    content=ContentSummary(
                        type=to_public_content_type(item.content_type),
                        id=item.content_id,
                        title='Unavailable title',
                        year=None,
                        poster_url=None,
                    ),
                )
            )
            continue
        response_items.append(_item_response(item, summary))
    return response_items


async def get_system_list_page(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    kind: str,
    page: int,
    limit: int,
) -> SystemListResponse:
    """Return a paginated system list with Metadata summaries."""
    list_row = await get_or_create_system_list(
        session,
        identity_id=identity_id,
        kind=kind,
    )
    await session.commit()
    total = await lists_repository.count_items(session, list_id=list_row.id)
    offset = (page - 1) * limit
    items = await lists_repository.list_items_page(
        session,
        list_id=list_row.id,
        offset=offset,
        limit=limit,
    )
    response_items = await _items_with_summaries(session, items)
    return SystemListResponse(
        kind=kind,  # type: ignore[arg-type]
        title=list_row.title,
        visibility=list_row.visibility,  # type: ignore[arg-type]
        page=page,
        limit=limit,
        total=total,
        items=response_items,
    )


async def get_public_watchlist_page(
    session: AsyncSession,
    *,
    owner_user_id: uuid.UUID,
    page: int,
    limit: int,
) -> SystemListResponse:
    """Return a member's always-public watchlist (read-only; no lazy-create)."""
    list_row = await lists_repository.get_system_list(
        session,
        owner_user_id=owner_user_id,
        kind='watchlist',
    )
    if list_row is None:
        return SystemListResponse(
            kind='watchlist',
            title=lists_repository.SYSTEM_TITLES['watchlist'],
            visibility='public',
            page=page,
            limit=limit,
            total=0,
            items=[],
        )
    total = await lists_repository.count_items(session, list_id=list_row.id)
    offset = (page - 1) * limit
    items = await lists_repository.list_items_page(
        session,
        list_id=list_row.id,
        offset=offset,
        limit=limit,
    )
    response_items = await _items_with_summaries(session, items)
    return SystemListResponse(
        kind='watchlist',
        title=list_row.title,
        visibility='public',
        page=page,
        limit=limit,
        total=total,
        items=response_items,
    )


async def list_profile_lists(
    session: AsyncSession,
    *,
    owner_user_id: uuid.UUID,
    viewer_identity_id: uuid.UUID | None,
) -> list[ProfileListIndexEntry]:
    """Build the public Lists tab: AuthZ-filtered custom lists only.

    Watchlist is a separate always-public profile tab
    (``GET /users/{username}/watchlist``). Owners see every custom list;
    everyone else sees ``public`` customs only.
    """
    viewer_user_id = await _viewer_user_id(
        session,
        identity_id=viewer_identity_id,
    )
    is_owner = viewer_user_id is not None and viewer_user_id == owner_user_id

    custom_visibilities: frozenset[str] | None = (
        None if is_owner else PUBLIC_INDEX_VISIBILITIES
    )

    custom_rows = await lists_repository.list_custom_lists(
        session,
        owner_user_id=owner_user_id,
        visibilities=custom_visibilities,
    )
    return [
        ProfileListIndexEntry(
            kind='custom',
            id=list_row.id,
            title=list_row.title,
            description=list_row.description,
            visibility=list_row.visibility,  # type: ignore[arg-type]
            item_count=count,
            created_at=list_row.created_at,
            updated_at=list_row.updated_at,
        )
        for list_row, count in custom_rows
    ]


async def add_system_list_item(
    session: AsyncSession,
    *,
    cache: CacheBackend | None,
    identity_id: uuid.UUID,
    kind: str,
    content_type: str,
    content_id: uuid.UUID,
) -> ListItemResponse:
    """Add a title to a system list (idempotent if already present)."""
    ref = _parse_ref(content_type=content_type, content_id=content_id)
    await _validate_content_exists(session, ref=ref)
    list_row = await get_or_create_system_list(
        session,
        identity_id=identity_id,
        kind=kind,
    )
    locked = await lists_repository.lock_list(session, list_id=list_row.id)
    if locked is None:
        raise ProfileRequiredError('profile not found')

    existing = await lists_repository.get_item_by_content(
        session,
        list_id=locked.id,
        content_type=ref.db_type,
        content_id=ref.content_id,
    )
    if existing is not None:
        summaries = await metadata_service.get_content_summaries(
            session,
            refs=[(ref.db_type, ref.content_id)],
        )
        if not summaries:
            raise ContentNotFoundError('content not found')
        return _item_response(existing, summaries[0])

    count = await lists_repository.count_items(session, list_id=locked.id)
    if count >= MAX_ITEMS_PER_LIST:
        raise ListCapacityError('list item limit reached')

    position = await lists_repository.next_position(
        session,
        list_id=locked.id,
    )
    try:
        async with session.begin_nested():
            item = await lists_repository.insert_item(
                session,
                list_id=locked.id,
                content_type=ref.db_type,
                content_id=ref.content_id,
                position=position,
            )
    except IntegrityError:
        existing = await lists_repository.get_item_by_content(
            session,
            list_id=locked.id,
            content_type=ref.db_type,
            content_id=ref.content_id,
        )
        if existing is None:
            raise
        item = existing

    if kind == 'watchlist':
        await activity_events.upsert_event(
            session,
            actor_user_id=locked.owner_user_id,
            verb=activity_events.VERB_WATCHLISTED,
            object_type=activity_events.OBJECT_LIST_ITEM,
            object_id=item.id,
            occurred_at=activity_events.utcnow(),
            payload={
                'list_id': str(locked.id),
                'list_kind': 'watchlist',
                'list_title': locked.title,
                'content_type': item.content_type,
                'content_id': str(item.content_id),
            },
        )

    await session.commit()
    await _invalidate_system_list_cache(
        cache,
        user_id=locked.owner_user_id,
        kind=kind,
    )
    summaries = await metadata_service.get_content_summaries(
        session,
        refs=[(ref.db_type, ref.content_id)],
    )
    if not summaries:
        raise ContentNotFoundError('content not found')
    return _item_response(item, summaries[0])


async def remove_system_list_item(
    session: AsyncSession,
    *,
    cache: CacheBackend | None,
    identity_id: uuid.UUID,
    kind: str,
    content_type: str,
    content_id: uuid.UUID,
    commit: bool = True,
) -> uuid.UUID:
    """Remove a title from a system list (idempotent if absent).

    Does not lazy-create an empty system list when none exists. When
    ``commit`` is False, only flush so the caller can compose a larger
    transaction (e.g. diary create + watchlist remove). Cache invalidation
    runs only after a successful commit from this function. Returns the
    owner user id so callers can invalidate after an external commit.
    """
    if kind not in SYSTEM_KINDS:
        raise ValueError(f'not a system list kind: {kind}')
    ref = _parse_ref(content_type=content_type, content_id=content_id)
    owner_user_id = await _require_owner_user_id(
        session,
        identity_id=identity_id,
    )
    list_row = await lists_repository.get_system_list(
        session,
        owner_user_id=owner_user_id,
        kind=kind,
    )
    if list_row is None:
        return owner_user_id

    locked = await lists_repository.lock_list(session, list_id=list_row.id)
    if locked is None:
        return owner_user_id

    existing = await lists_repository.get_item_by_content(
        session,
        list_id=locked.id,
        content_type=ref.db_type,
        content_id=ref.content_id,
    )
    if existing is not None and kind == 'watchlist':
        await activity_events.delete_event(
            session,
            object_type=activity_events.OBJECT_LIST_ITEM,
            object_id=existing.id,
        )
    await lists_repository.delete_item_by_content(
        session,
        list_id=locked.id,
        content_type=ref.db_type,
        content_id=ref.content_id,
    )
    if not commit:
        await session.flush()
        return owner_user_id
    await session.commit()
    await _invalidate_system_list_cache(
        cache,
        user_id=owner_user_id,
        kind=kind,
    )
    return owner_user_id


async def invalidate_system_list_cache_for_user(
    cache: CacheBackend | None,
    *,
    user_id: uuid.UUID,
    kind: str,
) -> None:
    """Invalidate system list cache for a known owner user id."""
    await _invalidate_system_list_cache(cache, user_id=user_id, kind=kind)


async def system_list_contains(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    kind: str,
    refs: list[tuple[str, uuid.UUID]],
) -> dict[str, bool]:
    """Batch membership check. Keys are ``{public_type}:{id}``."""
    list_row = await get_or_create_system_list(
        session,
        identity_id=identity_id,
        kind=kind,
    )
    await session.commit()
    parsed: list[tuple[str, str, uuid.UUID]] = []
    for content_type, content_id in refs:
        try:
            ref = _parse_ref(content_type=content_type, content_id=content_id)
        except UnsupportedListContentError:
            continue
        parsed.append((ref.public_type, ref.db_type, ref.content_id))

    present = await lists_repository.membership_for_refs(
        session,
        list_id=list_row.id,
        refs=[(db_type, content_id) for _, db_type, content_id in parsed],
    )
    membership: dict[str, bool] = {}
    for public_type, db_type, content_id in parsed:
        key = f'{public_type}:{content_id}'
        membership[key] = (db_type, content_id) in present
    return membership


def _summary_from_row(list_row: List, item_count: int) -> CustomListSummary:
    return CustomListSummary(
        id=list_row.id,
        title=list_row.title,
        description=list_row.description,
        visibility=list_row.visibility,  # type: ignore[arg-type]
        item_count=item_count,
        created_at=list_row.created_at,
        updated_at=list_row.updated_at,
    )


def _detail_from_row(
    list_row: List,
    item_count: int,
    *,
    is_owner: bool,
) -> CustomListDetailResponse:
    return CustomListDetailResponse(
        id=list_row.id,
        title=list_row.title,
        description=list_row.description,
        visibility=list_row.visibility,  # type: ignore[arg-type]
        owner_user_id=list_row.owner_user_id if is_owner else None,
        is_owner=is_owner,
        item_count=item_count,
        created_at=list_row.created_at,
        updated_at=list_row.updated_at,
    )


async def _viewer_user_id(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID | None,
) -> uuid.UUID | None:
    if identity_id is None:
        return None
    profile = await users_service.get_profile_for_identity(
        session,
        identity_id=identity_id,
    )
    if profile is None:
        return None
    return profile.id


async def require_custom_list_mutable(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    list_id: uuid.UUID,
) -> List:
    """Return a locked custom list owned by the caller, else ListNotFoundError.

    System kinds and missing/non-owned lists all surface as not found (404).
    """
    owner_user_id = await _require_owner_user_id(
        session,
        identity_id=identity_id,
    )
    locked = await lists_repository.lock_list(session, list_id=list_id)
    if locked is None or locked.kind != 'custom':
        raise ListNotFoundError('list not found')
    if locked.owner_user_id != owner_user_id:
        raise ListNotFoundError('list not found')
    return locked


async def _resolve_readable_custom_list(
    session: AsyncSession,
    *,
    list_id: uuid.UUID,
    identity_id: uuid.UUID | None,
) -> List:
    """Resolve a custom list for read access under visibility rules.

    Soft-deleted owners are treated as missing (404) for all by-id reads.
    ``public`` is readable by anyone with the id; ``private`` is owner-only.
    """
    list_row = await lists_repository.get_list_by_id(
        session,
        list_id=list_id,
        require_active_owner=True,
    )
    if list_row is None or list_row.kind != 'custom':
        raise ListNotFoundError('list not found')

    if list_row.visibility == 'public':
        return list_row

    # private
    if identity_id is None:
        raise ListNotFoundError('list not found')
    owner_user_id = await _require_owner_user_id(
        session,
        identity_id=identity_id,
    )
    if list_row.owner_user_id != owner_user_id:
        raise ListNotFoundError('list not found')
    return list_row


async def list_my_custom_lists(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
) -> list[CustomListSummary]:
    """Return the caller's custom lists with item counts."""
    owner_user_id = await _require_owner_user_id(
        session,
        identity_id=identity_id,
    )
    rows = await lists_repository.list_custom_lists(
        session,
        owner_user_id=owner_user_id,
    )
    return [_summary_from_row(list_row, count) for list_row, count in rows]


async def create_custom_list(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    title: str,
    description: str | None,
    visibility: str,
) -> CustomListDetailResponse:
    """Create a custom list for the authenticated user."""
    if visibility not in VISIBILITIES:
        raise UnsupportedListContentError('invalid visibility')
    cleaned_title = title.strip()
    if not cleaned_title:
        raise UnsupportedListContentError('title required')
    cleaned_description = description.strip() if description else None
    if cleaned_description == '':
        cleaned_description = None

    owner_user_id = await _require_owner_user_id(
        session,
        identity_id=identity_id,
    )
    locked_rows = await lists_repository.lock_custom_lists_for_owner(
        session,
        owner_user_id=owner_user_id,
    )
    if len(locked_rows) >= MAX_CUSTOM_LISTS:
        raise CustomListCapacityError('custom list limit reached')

    list_row = await lists_repository.insert_custom_list(
        session,
        owner_user_id=owner_user_id,
        title=cleaned_title,
        description=cleaned_description,
        visibility=visibility,
    )
    if visibility == 'public':
        await activity_events.upsert_event(
            session,
            actor_user_id=owner_user_id,
            verb=activity_events.VERB_LISTED,
            object_type=activity_events.OBJECT_CUSTOM_LIST,
            object_id=list_row.id,
            occurred_at=activity_events.utcnow(),
            payload={
                'list_id': str(list_row.id),
                'list_title': list_row.title,
            },
        )
    await session.commit()
    return _detail_from_row(list_row, 0, is_owner=True)


async def get_custom_list(
    session: AsyncSession,
    *,
    list_id: uuid.UUID,
    identity_id: uuid.UUID | None,
) -> CustomListDetailResponse:
    """Return custom list metadata when visible to the caller."""
    list_row = await _resolve_readable_custom_list(
        session,
        list_id=list_id,
        identity_id=identity_id,
    )
    viewer_user_id = await _viewer_user_id(session, identity_id=identity_id)
    is_owner = viewer_user_id is not None and viewer_user_id == list_row.owner_user_id
    item_count = await lists_repository.count_items(session, list_id=list_row.id)
    return _detail_from_row(list_row, item_count, is_owner=is_owner)


async def patch_custom_list(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    list_id: uuid.UUID,
    title: str | None,
    description: str | None,
    visibility: str | None,
    description_set: bool,
) -> CustomListDetailResponse:
    """Update custom list metadata (owner only)."""
    locked = await require_custom_list_mutable(
        session,
        identity_id=identity_id,
        list_id=list_id,
    )
    previous_visibility = locked.visibility
    previous_title = locked.title
    if title is not None:
        cleaned = title.strip()
        if not cleaned:
            raise UnsupportedListContentError('title required')
        locked.title = cleaned
    if description_set:
        if description is None:
            locked.description = None
        else:
            cleaned_desc = description.strip()
            locked.description = cleaned_desc or None
    if visibility is not None:
        if visibility not in VISIBILITIES:
            raise UnsupportedListContentError('invalid visibility')
        locked.visibility = visibility
    if locked.title != previous_title and locked.visibility == 'public':
        await activity_events.rewrite_list_title(
            session,
            list_id=locked.id,
            list_title=locked.title,
        )
    if previous_visibility == 'public' and locked.visibility != 'public':
        await activity_events.delete_listed_events_for_list(
            session,
            list_id=locked.id,
        )
    elif previous_visibility != 'public' and locked.visibility == 'public':
        await _emit_public_list_cards(session, list_row=locked)
    await session.commit()
    await session.refresh(locked)
    item_count = await lists_repository.count_items(session, list_id=locked.id)
    return _detail_from_row(locked, item_count, is_owner=True)


async def delete_custom_list(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    list_id: uuid.UUID,
) -> None:
    """Hard-delete a custom list (cascades items)."""
    locked = await require_custom_list_mutable(
        session,
        identity_id=identity_id,
        list_id=list_id,
    )
    await activity_events.delete_listed_events_for_list(
        session,
        list_id=locked.id,
    )
    await lists_repository.delete_list(session, list_id=locked.id)
    await session.commit()


async def get_custom_list_items(
    session: AsyncSession,
    *,
    list_id: uuid.UUID,
    identity_id: uuid.UUID | None,
    page: int,
    limit: int,
) -> CustomListItemsResponse:
    """Return paginated items for a readable custom list."""
    list_row = await _resolve_readable_custom_list(
        session,
        list_id=list_id,
        identity_id=identity_id,
    )
    total = await lists_repository.count_items(session, list_id=list_row.id)
    offset = (page - 1) * limit
    items = await lists_repository.list_items_page(
        session,
        list_id=list_row.id,
        offset=offset,
        limit=limit,
    )
    response_items = await _items_with_summaries(session, items)
    return CustomListItemsResponse(
        list_id=list_row.id,
        page=page,
        limit=limit,
        total=total,
        items=response_items,
    )


async def add_custom_list_item(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    list_id: uuid.UUID,
    content_type: str,
    content_id: uuid.UUID,
) -> ListItemResponse:
    """Add a title to a custom list (idempotent if already present)."""
    ref = _parse_ref(content_type=content_type, content_id=content_id)
    await _validate_content_exists(session, ref=ref)
    locked = await require_custom_list_mutable(
        session,
        identity_id=identity_id,
        list_id=list_id,
    )

    existing = await lists_repository.get_item_by_content(
        session,
        list_id=locked.id,
        content_type=ref.db_type,
        content_id=ref.content_id,
    )
    if existing is not None:
        summaries = await metadata_service.get_content_summaries(
            session,
            refs=[(ref.db_type, ref.content_id)],
        )
        if not summaries:
            raise ContentNotFoundError('content not found')
        return _item_response(existing, summaries[0])

    count = await lists_repository.count_items(session, list_id=locked.id)
    if count >= MAX_ITEMS_PER_LIST:
        raise ListCapacityError('list item limit reached')

    position = await lists_repository.next_position(session, list_id=locked.id)
    try:
        async with session.begin_nested():
            item = await lists_repository.insert_item(
                session,
                list_id=locked.id,
                content_type=ref.db_type,
                content_id=ref.content_id,
                position=position,
            )
    except IntegrityError:
        existing = await lists_repository.get_item_by_content(
            session,
            list_id=locked.id,
            content_type=ref.db_type,
            content_id=ref.content_id,
        )
        if existing is None:
            raise
        item = existing

    if locked.visibility == 'public':
        await activity_events.upsert_event(
            session,
            actor_user_id=locked.owner_user_id,
            verb=activity_events.VERB_LISTED,
            object_type=activity_events.OBJECT_LIST_ITEM,
            object_id=item.id,
            occurred_at=activity_events.utcnow(),
            payload={
                'list_id': str(locked.id),
                'list_kind': 'custom',
                'list_title': locked.title,
                'content_type': item.content_type,
                'content_id': str(item.content_id),
            },
        )

    await session.commit()
    summaries = await metadata_service.get_content_summaries(
        session,
        refs=[(ref.db_type, ref.content_id)],
    )
    if not summaries:
        raise ContentNotFoundError('content not found')
    return _item_response(item, summaries[0])


async def remove_custom_list_item(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    list_id: uuid.UUID,
    item_id: uuid.UUID,
) -> None:
    """Remove an item and compact positions to ``0..n-1``."""
    locked = await require_custom_list_mutable(
        session,
        identity_id=identity_id,
        list_id=list_id,
    )
    await activity_events.delete_event(
        session,
        object_type=activity_events.OBJECT_LIST_ITEM,
        object_id=item_id,
    )
    deleted = await lists_repository.delete_item_by_id(
        session,
        list_id=locked.id,
        item_id=item_id,
    )
    if deleted:
        remaining = await lists_repository.list_all_item_ids(
            session,
            list_id=locked.id,
        )
        await lists_repository.renumber_positions(
            session,
            list_id=locked.id,
            ordered_item_ids=remaining,
        )
    await session.commit()


async def custom_list_contains(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    list_id: uuid.UUID,
    refs: list[tuple[str, uuid.UUID]],
) -> dict[str, bool]:
    """Batch membership for one custom list (owner only)."""
    await require_custom_list_mutable(
        session,
        identity_id=identity_id,
        list_id=list_id,
    )
    parsed: list[tuple[str, str, uuid.UUID]] = []
    for content_type, content_id in refs:
        try:
            ref = _parse_ref(content_type=content_type, content_id=content_id)
        except UnsupportedListContentError:
            continue
        parsed.append((ref.public_type, ref.db_type, ref.content_id))

    present = await lists_repository.membership_for_refs(
        session,
        list_id=list_id,
        refs=[(db_type, content_id) for _, db_type, content_id in parsed],
    )
    membership: dict[str, bool] = {}
    for public_type, db_type, content_id in parsed:
        key = f'{public_type}:{content_id}'
        membership[key] = (db_type, content_id) in present
    return membership


async def custom_lists_membership_for_content(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    content_type: str,
    content_id: uuid.UUID,
) -> tuple[dict[str, bool], dict[str, uuid.UUID]]:
    """Return membership and item ids for all of the owner's custom lists."""
    ref = _parse_ref(content_type=content_type, content_id=content_id)
    owner_user_id = await _require_owner_user_id(
        session,
        identity_id=identity_id,
    )
    (
        membership_raw,
        item_ids_raw,
    ) = await lists_repository.custom_list_membership_for_content(
        session,
        owner_user_id=owner_user_id,
        content_type=ref.db_type,
        content_id=ref.content_id,
    )
    membership = {str(list_id): present for list_id, present in membership_raw.items()}
    item_ids = {str(list_id): item_id for list_id, item_id in item_ids_raw.items()}
    return membership, item_ids


async def list_public_lists_for_title(
    session: AsyncSession,
    *,
    content_type: str,
    content_id: uuid.UUID,
    page: int,
    limit: int,
) -> TitlePublicListsPageResponse:
    """Public custom lists that contain a catalog title (private never shown)."""
    ref = _parse_ref(content_type=content_type, content_id=content_id)
    await _validate_content_exists(session, ref=ref)
    total = await lists_repository.count_public_lists_for_title(
        session,
        content_type=ref.db_type,
        content_id=ref.content_id,
    )
    offset = (page - 1) * limit
    rows = await lists_repository.list_public_lists_for_title_page(
        session,
        content_type=ref.db_type,
        content_id=ref.content_id,
        offset=offset,
        limit=limit,
    )
    items = [
        TitlePublicListItem(
            id=list_row.id,
            title=list_row.title,
            visibility='public',
            updated_at=list_row.updated_at,
            owner=TitleListOwner(
                username=owner.username or '',
                display_name=owner.display_name,
                avatar_url=owner.avatar_url,
            ),
        )
        for list_row, owner in rows
    ]
    return TitlePublicListsPageResponse(
        page=page,
        limit=limit,
        total=total,
        items=items,
    )
