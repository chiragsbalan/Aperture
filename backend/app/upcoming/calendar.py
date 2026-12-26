"""Pure date rules for Upcoming calendar and rail assembly."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import Literal
from uuid import UUID

ENDED_TV_STATUSES = frozenset(
    {
        'ended',
        'canceled',
        'cancelled',
    }
)

TitleKind = Literal['movie', 'tv']


def utc_today() -> date:
    """Return the current UTC calendar date."""
    return datetime.now(UTC).date()


def episode_code(
    season_number: int | None,
    episode_number: int | None,
) -> str | None:
    """Format ``S3E1`` when both numbers are present."""
    if season_number is None or episode_number is None:
        return None
    if season_number < 0 or episode_number < 0:
        return None
    return f'S{season_number}E{episode_number}'


def tv_is_ended(status: str | None) -> bool:
    """True when a TV status means the show will not return."""
    if status is None:
        return False
    return status.strip().lower() in ENDED_TV_STATUSES


@dataclass(frozen=True, slots=True)
class AssembledTitle:
    """One title after date rules, before month filtering."""

    type: TitleKind
    id: UUID | None
    tmdb_id: int | None
    title: str
    poster_url: str | None
    air_date: date | None
    episode: str | None
    tba: bool
    omit: bool
    via_person_id: UUID | None = None
    via_person_name: str | None = None
    via_person_job: str | None = None
    via_person_department: str | None = None
    via_person_credit_kind: str | None = None

    @property
    def merge_key(self) -> str:
        """Stable display key: warm UUID, else kind + TMDb id."""
        if self.id is not None:
            return f'{self.type}:{self.id}'
        return f'{self.type}:tmdb:{self.tmdb_id}'


def assemble_movie(
    *,
    content_id: UUID | None,
    tmdb_id: int | None,
    title: str,
    poster_url: str | None,
    release_date: date | None,
    today: date,
) -> AssembledTitle:
    """Apply movie date rules: past omit, missing date TBA."""
    if release_date is None:
        return AssembledTitle(
            type='movie',
            id=content_id,
            tmdb_id=tmdb_id,
            title=title,
            poster_url=poster_url,
            air_date=None,
            episode=None,
            tba=True,
            omit=False,
        )
    if release_date < today:
        return AssembledTitle(
            type='movie',
            id=content_id,
            tmdb_id=tmdb_id,
            title=title,
            poster_url=poster_url,
            air_date=release_date,
            episode=None,
            tba=False,
            omit=True,
        )
    return AssembledTitle(
        type='movie',
        id=content_id,
        tmdb_id=tmdb_id,
        title=title,
        poster_url=poster_url,
        air_date=release_date,
        episode=None,
        tba=False,
        omit=False,
    )


def assemble_tv(
    *,
    content_id: UUID | None,
    tmdb_id: int | None,
    title: str,
    poster_url: str | None,
    next_air_date: date | None,
    status: str | None,
    season_number: int | None,
    episode_number: int | None,
    credit_date: date | None,
    today: date,
) -> AssembledTitle:
    """Apply TV next-episode rules from the lean stub."""
    episode = episode_code(season_number, episode_number)
    if next_air_date is not None:
        if next_air_date < today:
            return AssembledTitle(
                type='tv',
                id=content_id,
                tmdb_id=tmdb_id,
                title=title,
                poster_url=poster_url,
                air_date=next_air_date,
                episode=episode,
                tba=False,
                omit=True,
            )
        return AssembledTitle(
            type='tv',
            id=content_id,
            tmdb_id=tmdb_id,
            title=title,
            poster_url=poster_url,
            air_date=next_air_date,
            episode=episode,
            tba=False,
            omit=False,
        )
    if tv_is_ended(status):
        return AssembledTitle(
            type='tv',
            id=content_id,
            tmdb_id=tmdb_id,
            title=title,
            poster_url=poster_url,
            air_date=None,
            episode=None,
            tba=False,
            omit=True,
        )
    if content_id is None and credit_date is not None and credit_date < today:
        return AssembledTitle(
            type='tv',
            id=content_id,
            tmdb_id=tmdb_id,
            title=title,
            poster_url=poster_url,
            air_date=credit_date,
            episode=None,
            tba=False,
            omit=True,
        )
    return AssembledTitle(
        type='tv',
        id=content_id,
        tmdb_id=tmdb_id,
        title=title,
        poster_url=poster_url,
        air_date=None,
        episode=None,
        tba=True,
        omit=False,
    )


def merge_titles(items: list[AssembledTitle]) -> list[AssembledTitle]:
    """Keep one row per title.

    A direct title track wins over a person expansion. Otherwise prefer a
    dated row over TBA.
    """
    merged: dict[str, AssembledTitle] = {}
    for item in items:
        if item.omit:
            continue
        current = merged.get(item.merge_key)
        if current is None:
            merged[item.merge_key] = item
            continue
        current_direct = current.via_person_id is None
        item_direct = item.via_person_id is None
        if current_direct != item_direct:
            merged[item.merge_key] = current if current_direct else item
            continue
        if current.tba and not item.tba:
            merged[item.merge_key] = item
    return list(merged.values())


def items_for_month(
    items: list[AssembledTitle],
    *,
    year: int,
    month: int,
) -> tuple[dict[date, list[AssembledTitle]], list[AssembledTitle]]:
    """Split merged titles into month days and the TBA list."""
    days: dict[date, list[AssembledTitle]] = {}
    tba: list[AssembledTitle] = []
    for item in items:
        if item.tba or item.air_date is None:
            tba.append(item)
            continue
        if item.air_date.year == year and item.air_date.month == month:
            days.setdefault(item.air_date, []).append(item)
    for day_items in days.values():
        day_items.sort(key=lambda row: (row.title.lower(), row.merge_key))
    tba.sort(key=lambda row: (row.title.lower(), row.merge_key))
    return days, tba


def dated_rail_items(
    items: list[AssembledTitle],
    *,
    limit: int,
) -> list[AssembledTitle]:
    """Return dated titles ascending by date for the home rail."""
    dated = [item for item in items if not item.tba and item.air_date is not None]
    dated.sort(
        key=lambda row: (row.air_date or date.max, row.title.lower(), row.merge_key)
    )
    return dated[:limit]


def nearest_dated_month(
    items: list[AssembledTitle],
    *,
    today: date,
) -> tuple[int, int] | None:
    """Return the year and month of the soonest dated title on or after today."""
    dated = [
        item.air_date
        for item in items
        if not item.tba and item.air_date is not None and item.air_date >= today
    ]
    if not dated:
        return None
    first = min(dated)
    return first.year, first.month


def dated_year_span(
    items: list[AssembledTitle],
) -> tuple[int, int] | None:
    """Return the oldest and latest years among dated upcoming titles."""
    years = [
        item.air_date.year
        for item in items
        if not item.tba and item.air_date is not None
    ]
    if not years:
        return None
    return min(years), max(years)


def dated_months(
    items: list[AssembledTitle],
) -> list[tuple[int, int]]:
    """Return year-month pairs that have at least one dated title."""
    found = {
        (item.air_date.year, item.air_date.month)
        for item in items
        if not item.tba and item.air_date is not None
    }
    return sorted(found)
