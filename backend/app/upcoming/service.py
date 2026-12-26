"""Track writes and derived upcoming calendar assembly."""

from __future__ import annotations

import logging
import uuid
from dataclasses import replace
from datetime import UTC, date, datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.content_refs import to_db_content_type, to_public_content_type
from app.core.cache import CacheBackendError, get_cache
from app.core.config import Settings
from app.metadata import repository as metadata_repository
from app.metadata import service as metadata_service
from app.metadata.images import InvalidImagePathError, tmdb_image_url
from app.upcoming import repository as upcoming_repository
from app.upcoming.cache_keys import (
    upcoming_calendar_key,
    upcoming_generation_key,
    upcoming_rail_key,
)
from app.upcoming.calendar import (
    AssembledTitle,
    assemble_movie,
    assemble_tv,
    dated_months,
    dated_rail_items,
    dated_year_span,
    items_for_month,
    merge_titles,
    nearest_dated_month,
    tv_is_ended,
    utc_today,
)
from app.upcoming.schemas import (
    TrackPublicType,
    UpcomingCalendarResponse,
    UpcomingDatedMonth,
    UpcomingDay,
    UpcomingItem,
    UpcomingPerson,
    UpcomingRailResponse,
)
from app.users import repository as users_repository
from app.users import service as users_service

logger = logging.getLogger(__name__)

MAX_TRACKS = 200
MAX_PERSON_EXPAND = 20
MAX_TITLES_PER_PERSON = 40
MAX_TV_STUB_REFRESH = 3
CALENDAR_TTL_SECONDS = 15 * 60
DEGRADED_TTL_SECONDS = 60
DEFAULT_RAIL_LIMIT = 12
MAX_RAIL_LIMIT = 24


class ProfileRequiredError(Exception):
    """Authenticated identity has no Users profile."""


class TargetNotFoundError(Exception):
    """Track target does not exist."""


class TrackLimitError(Exception):
    """Owner already has the maximum number of tracks."""


def _parse_credit_date(value: str | None) -> date | None:
    if value is None or not value.strip():
        return None
    try:
        return date.fromisoformat(value.strip()[:10])
    except ValueError:
        return None


async def _owner_user_id(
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


def _joined_year(created_at: datetime) -> int:
    """Return the UTC year the profile was created."""
    if created_at.tzinfo is None:
        return created_at.year
    return created_at.astimezone(UTC).year


def _db_kind(public_type: TrackPublicType) -> str:
    if public_type == 'person':
        return 'person'
    return to_db_content_type(public_type)


async def _bump_generation(user_id: uuid.UUID) -> None:
    cache = get_cache()
    try:
        current = await cache.get(upcoming_generation_key(user_id))
        nxt = str(int(current) + 1) if current and current.isdigit() else '1'
        await cache.set(
            upcoming_generation_key(user_id),
            nxt,
            ttl_seconds=7 * 24 * 60 * 60,
        )
    except (CacheBackendError, ValueError):
        logger.info('upcoming cache generation bump skipped for %s', user_id)


async def _generation(user_id: uuid.UUID) -> str:
    try:
        current = await get_cache().get(upcoming_generation_key(user_id))
    except CacheBackendError:
        return '0'
    return current if current else '0'


async def track_target(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    public_type: TrackPublicType,
    target_id: uuid.UUID,
) -> None:
    """Idempotently track a movie, TV show, or person."""
    owner_id = await _owner_user_id(session, identity_id=identity_id)
    kind = _db_kind(public_type)
    if kind == 'person':
        if not await metadata_service.person_exists(session, person_id=target_id):
            raise TargetNotFoundError('person not found')
        existing = await upcoming_repository.get_person_track(
            session,
            owner_user_id=owner_id,
            person_id=target_id,
        )
    else:
        if not await metadata_service.content_exists(
            session,
            content_type=kind,
            content_id=target_id,
        ):
            raise TargetNotFoundError('content not found')
        existing = await upcoming_repository.get_title_track(
            session,
            owner_user_id=owner_id,
            target_kind=kind,
            content_id=target_id,
        )
    if existing is not None:
        return
    # Serialize count + insert under the owner row so concurrent tracks
    # cannot both pass the soft cap.
    locked = await users_repository.get_user_by_id(
        session,
        owner_id,
        for_update=True,
    )
    if locked is None:
        raise ProfileRequiredError('profile not found')
    if (
        await upcoming_repository.count_tracks(session, owner_user_id=owner_id)
        >= MAX_TRACKS
    ):
        raise TrackLimitError('track limit reached')
    try:
        await upcoming_repository.add_track(
            session,
            owner_user_id=owner_id,
            target_kind=kind,
            content_id=None if kind == 'person' else target_id,
            person_id=target_id if kind == 'person' else None,
        )
        await session.commit()
    except IntegrityError:
        await session.rollback()
        return
    await _bump_generation(owner_id)


async def untrack_target(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    public_type: TrackPublicType,
    target_id: uuid.UUID,
) -> None:
    """Idempotently remove a track."""
    owner_id = await _owner_user_id(session, identity_id=identity_id)
    kind = _db_kind(public_type)
    if kind == 'person':
        await upcoming_repository.delete_person_track(
            session,
            owner_user_id=owner_id,
            person_id=target_id,
        )
    else:
        await upcoming_repository.delete_title_track(
            session,
            owner_user_id=owner_id,
            target_kind=kind,
            content_id=target_id,
        )
    await session.commit()
    await _bump_generation(owner_id)


async def contains_track(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    public_type: TrackPublicType,
    target_id: uuid.UUID,
) -> bool:
    """Return whether the owner currently tracks the entity."""
    owner_id = await _owner_user_id(session, identity_id=identity_id)
    kind = _db_kind(public_type)
    if kind == 'person':
        row = await upcoming_repository.get_person_track(
            session,
            owner_user_id=owner_id,
            person_id=target_id,
        )
    else:
        row = await upcoming_repository.get_title_track(
            session,
            owner_user_id=owner_id,
            target_kind=kind,
            content_id=target_id,
        )
    return row is not None


def _item_from_assembled(row: AssembledTitle) -> UpcomingItem:
    return UpcomingItem(
        type=row.type,
        id=row.id,
        tmdb_id=row.tmdb_id,
        title=row.title,
        poster_url=row.poster_url,
        date=row.air_date,
        episode=row.episode,
        via_person_id=row.via_person_id,
        via_person_name=row.via_person_name,
        via_person_job=row.via_person_job,
        via_person_department=row.via_person_department,
        via_person_credit_kind=row.via_person_credit_kind,
    )


def _profile_url(path: str | None) -> str | None:
    try:
        return tmdb_image_url(path, size='w185')
    except InvalidImagePathError:
        return None


async def _refresh_stale_tracked_tv(
    session: AsyncSession,
    *,
    tv_ids: list[uuid.UUID],
    snapshots: dict[uuid.UUID, metadata_service.UpcomingTitleSnapshot],
    today: date,
    settings: Settings | None,
) -> None:
    """Refresh up to three tracked TV stubs with missing or stale next-air."""
    if settings is None or not tv_ids:
        return
    refreshed = 0
    for content_id in tv_ids:
        if refreshed >= MAX_TV_STUB_REFRESH:
            break
        snap = snapshots.get(content_id)
        if snap is not None and tv_is_ended(snap.tv_status):
            continue
        needs = (
            snap is None
            or snap.tv_next_air_date is None
            or (snap.tv_next_air_date < today)
        )
        if not needs:
            continue
        ok = await metadata_service.refresh_tv_next_air_stub(
            session,
            content_id=content_id,
            settings=settings,
        )
        if not ok:
            logger.info('upcoming TV stub refresh skipped for %s', content_id)
            continue
        refreshed += 1


async def _assemble_for_owner(
    session: AsyncSession,
    *,
    owner_id: uuid.UUID,
    settings: Settings | None,
) -> tuple[list[AssembledTitle], list[UpcomingPerson], bool]:
    today = utc_today()
    tracks = await upcoming_repository.list_tracks(session, owner_user_id=owner_id)
    title_refs: list[tuple[str, uuid.UUID]] = []
    person_ids: list[uuid.UUID] = []
    for track in tracks:
        if track.target_kind in ('movie', 'tv_show') and track.content_id is not None:
            title_refs.append((track.target_kind, track.content_id))
        elif track.target_kind == 'person' and track.person_id is not None:
            if len(person_ids) < MAX_PERSON_EXPAND:
                person_ids.append(track.person_id)

    degraded = False
    person_cards: list[
        tuple[
            uuid.UUID,
            str,
            uuid.UUID | None,
            int | None,
            str,
            str | None,
            date | None,
            str | None,
            str | None,
            str | None,
        ]
    ] = []
    tmdb_refs: list[tuple[str, int]] = []
    for person_id in person_ids:
        cards, person_degraded = await metadata_service.get_person_upcoming_credits(
            session,
            person_id=person_id,
        )
        degraded = degraded or person_degraded
        kept = 0
        for card in cards:
            credit_date = _parse_credit_date(card.release_date)
            if credit_date is not None and credit_date < today:
                continue
            kind = 'tv' if card.type == 'tv' else 'movie'
            person_cards.append(
                (
                    person_id,
                    kind,
                    card.content_id,
                    card.tmdb_id,
                    card.title,
                    card.poster_url,
                    credit_date,
                    card.job,
                    card.department,
                    card.credit_kind,
                )
            )
            if card.content_id is None and card.tmdb_id is not None:
                tmdb_refs.append((kind, card.tmdb_id))
            kept += 1
            if kept >= MAX_TITLES_PER_PERSON:
                break

    mapped = await metadata_service.map_tmdb_ids_to_content(session, refs=tmdb_refs)
    resolved_person: list[
        tuple[
            uuid.UUID,
            str,
            uuid.UUID | None,
            int | None,
            str,
            str | None,
            date | None,
            str | None,
            str | None,
            str | None,
        ]
    ] = []
    for (
        person_id,
        kind,
        content_id,
        tmdb_id,
        title,
        poster_url,
        credit_date,
        job,
        department,
        credit_kind,
    ) in person_cards:
        warm_id = content_id
        if warm_id is None and tmdb_id is not None:
            warm_id = mapped.get((kind, tmdb_id))
        resolved_person.append(
            (
                person_id,
                kind,
                warm_id,
                tmdb_id,
                title,
                poster_url,
                credit_date,
                job,
                department,
                credit_kind,
            )
        )
        if warm_id is not None:
            db_type = 'tv_show' if kind == 'tv' else 'movie'
            title_refs.append((db_type, warm_id))

    unique_refs = list(dict.fromkeys(title_refs))
    snapshots_list = await metadata_service.get_upcoming_title_snapshots(
        session,
        refs=unique_refs,
    )
    snapshots = {row.id: row for row in snapshots_list}
    tv_ids = [content_id for kind, content_id in unique_refs if kind == 'tv_show']
    await _refresh_stale_tracked_tv(
        session,
        tv_ids=tv_ids,
        snapshots=snapshots,
        today=today,
        settings=settings,
    )
    if tv_ids:
        snapshots_list = await metadata_service.get_upcoming_title_snapshots(
            session,
            refs=unique_refs,
        )
        snapshots = {row.id: row for row in snapshots_list}

    assembled: list[AssembledTitle] = []
    tracked_title_ids = {
        track.content_id for track in tracks if track.content_id is not None
    }
    for track in tracks:
        if track.content_id is None:
            continue
        snap = snapshots.get(track.content_id)
        if snap is None:
            continue
        public = to_public_content_type(snap.content_type)
        if public == 'movie':
            assembled.append(
                assemble_movie(
                    content_id=snap.id,
                    tmdb_id=None,
                    title=snap.title,
                    poster_url=snap.poster_url,
                    release_date=snap.movie_release_date,
                    today=today,
                )
            )
        else:
            assembled.append(
                assemble_tv(
                    content_id=snap.id,
                    tmdb_id=None,
                    title=snap.title,
                    poster_url=snap.poster_url,
                    next_air_date=snap.tv_next_air_date,
                    status=snap.tv_status,
                    season_number=snap.tv_next_season_number,
                    episode_number=snap.tv_next_episode_number,
                    credit_date=None,
                    today=today,
                )
            )

    people_rows = await metadata_repository.get_people_by_ids(
        session,
        person_ids,
    )
    people_by_id = {row.id: row for row in people_rows}
    person_titles: dict[uuid.UUID, list[AssembledTitle]] = {
        person_id: [] for person_id in person_ids
    }

    for (
        person_id,
        kind,
        content_id,
        tmdb_id,
        title,
        poster_url,
        credit_date,
        job,
        department,
        credit_kind,
    ) in resolved_person:
        snap = snapshots.get(content_id) if content_id is not None else None
        person = people_by_id.get(person_id)
        person_name = person.name if person is not None else None
        if kind == 'movie':
            row = replace(
                assemble_movie(
                    content_id=content_id,
                    tmdb_id=tmdb_id,
                    title=snap.title if snap is not None else title,
                    poster_url=(snap.poster_url if snap is not None else poster_url),
                    release_date=(
                        snap.movie_release_date if snap is not None else credit_date
                    ),
                    today=today,
                ),
                via_person_id=person_id,
                via_person_name=person_name,
                via_person_job=job,
                via_person_department=department,
                via_person_credit_kind=credit_kind,
            )
        else:
            row = replace(
                assemble_tv(
                    content_id=content_id,
                    tmdb_id=tmdb_id,
                    title=snap.title if snap is not None else title,
                    poster_url=(snap.poster_url if snap is not None else poster_url),
                    next_air_date=(snap.tv_next_air_date if snap is not None else None),
                    status=snap.tv_status if snap is not None else None,
                    season_number=(
                        snap.tv_next_season_number if snap is not None else None
                    ),
                    episode_number=(
                        snap.tv_next_episode_number if snap is not None else None
                    ),
                    credit_date=credit_date,
                    today=today,
                ),
                via_person_id=person_id,
                via_person_name=person_name,
                via_person_job=job,
                via_person_department=department,
                via_person_credit_kind=credit_kind,
            )
        if not row.omit:
            person_titles[person_id].append(row)
        if content_id is not None and content_id in tracked_title_ids:
            continue
        assembled.append(row)

    people: list[UpcomingPerson] = []
    for person_id in person_ids:
        person = people_by_id.get(person_id)
        if person is None:
            continue
        titles = merge_titles(person_titles[person_id])
        if not titles:
            continue
        titles.sort(
            key=lambda item: (
                item.air_date is None,
                item.air_date or date.max,
                item.title.lower(),
                item.merge_key,
            )
        )
        people.append(
            UpcomingPerson(
                id=person.id,
                name=person.name,
                profile_url=_profile_url(person.profile_path),
                items=[_item_from_assembled(item) for item in titles],
            )
        )
    people.sort(key=lambda row: row.name.lower())
    return merge_titles(assembled), people, degraded


async def get_calendar(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    year: int,
    month: int,
    settings: Settings | None,
) -> UpcomingCalendarResponse:
    """Assemble the signed-in month calendar."""
    owner_id = await _owner_user_id(session, identity_id=identity_id)
    generation = await _generation(owner_id)
    cache_key = upcoming_calendar_key(
        owner_id,
        generation=generation,
        year=year,
        month=month,
    )
    try:
        cached = await get_cache().get(cache_key)
    except CacheBackendError:
        cached = None
    if cached:
        return UpcomingCalendarResponse.model_validate_json(cached)

    owner = await users_repository.get_user_by_id(session, owner_id)
    joined_year = (
        _joined_year(owner.created_at) if owner is not None else utc_today().year
    )
    items, people, degraded = await _assemble_for_owner(
        session,
        owner_id=owner_id,
        settings=settings,
    )
    days_map, tba = items_for_month(items, year=year, month=month)
    tba = [item for item in tba if item.via_person_id is None]
    nearest = nearest_dated_month(items, today=utc_today())
    year_span = dated_year_span(items)
    payload = UpcomingCalendarResponse(
        year=year,
        month=month,
        today=utc_today(),
        days=[
            UpcomingDay(
                date=day,
                items=[_item_from_assembled(item) for item in days_map[day]],
            )
            for day in sorted(days_map)
        ],
        tba=[_item_from_assembled(item) for item in tba],
        people=people,
        nearest_dated_year=nearest[0] if nearest is not None else None,
        nearest_dated_month=nearest[1] if nearest is not None else None,
        dated_year_min=year_span[0] if year_span is not None else None,
        dated_year_max=year_span[1] if year_span is not None else None,
        dated_months=[
            UpcomingDatedMonth(year=dated_year, month=dated_month)
            for dated_year, dated_month in dated_months(items)
        ],
        joined_year=joined_year,
        degraded=degraded,
    )
    ttl = DEGRADED_TTL_SECONDS if degraded else CALENDAR_TTL_SECONDS
    try:
        await get_cache().set(cache_key, payload.model_dump_json(), ttl_seconds=ttl)
    except CacheBackendError:
        logger.info('upcoming calendar cache write skipped')
    return payload


async def get_rail(
    session: AsyncSession,
    *,
    identity_id: uuid.UUID,
    limit: int,
    settings: Settings | None,
) -> UpcomingRailResponse:
    """Assemble dated upcoming titles for the home rail."""
    owner_id = await _owner_user_id(session, identity_id=identity_id)
    capped = max(1, min(limit, MAX_RAIL_LIMIT))
    generation = await _generation(owner_id)
    cache_key = upcoming_rail_key(owner_id, generation=generation, limit=capped)
    try:
        cached = await get_cache().get(cache_key)
    except CacheBackendError:
        cached = None
    if cached:
        return UpcomingRailResponse.model_validate_json(cached)

    items, _people, degraded = await _assemble_for_owner(
        session,
        owner_id=owner_id,
        settings=settings,
    )
    payload = UpcomingRailResponse(
        items=[
            _item_from_assembled(item) for item in dated_rail_items(items, limit=capped)
        ],
        degraded=degraded,
    )
    ttl = DEGRADED_TTL_SECONDS if degraded else CALENDAR_TTL_SECONDS
    try:
        await get_cache().set(cache_key, payload.model_dump_json(), ttl_seconds=ttl)
    except CacheBackendError:
        logger.info('upcoming rail cache write skipped')
    return payload
