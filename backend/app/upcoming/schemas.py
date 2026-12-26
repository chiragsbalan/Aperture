"""Upcoming API request and response models."""

from __future__ import annotations

import uuid
from datetime import date as Date
from typing import Literal

from pydantic import BaseModel, Field

TrackPublicType = Literal['movie', 'tv', 'person']


class TrackBody(BaseModel):
    """Track or untrack one movie, TV show, or person."""

    type: TrackPublicType
    id: uuid.UUID


class TrackContainsResponse(BaseModel):
    """Per-entity track membership."""

    tracked: bool


class UpcomingItem(BaseModel):
    """One calendar or rail title."""

    type: Literal['movie', 'tv']
    id: uuid.UUID | None = None
    tmdb_id: int | None = None
    title: str
    poster_url: str | None = None
    date: Date | None = None
    episode: str | None = None
    via_person_id: uuid.UUID | None = None
    via_person_name: str | None = None
    via_person_job: str | None = None
    via_person_department: str | None = None
    via_person_credit_kind: str | None = None


class UpcomingPerson(BaseModel):
    """One tracked person and their upcoming titles."""

    id: uuid.UUID
    name: str
    profile_url: str | None = None
    items: list[UpcomingItem] = Field(default_factory=list)


class UpcomingDay(BaseModel):
    """Dated titles that fall on one calendar day."""

    date: Date
    items: list[UpcomingItem] = Field(default_factory=list)


class UpcomingDatedMonth(BaseModel):
    """One year and month that contain at least one dated title."""

    year: int
    month: int


class UpcomingCalendarResponse(BaseModel):
    """Month grid payload plus Date TBA titles."""

    year: int
    month: int
    today: Date
    days: list[UpcomingDay] = Field(default_factory=list)
    tba: list[UpcomingItem] = Field(default_factory=list)
    people: list[UpcomingPerson] = Field(default_factory=list)
    nearest_dated_year: int | None = None
    nearest_dated_month: int | None = None
    dated_year_min: int | None = None
    dated_year_max: int | None = None
    dated_months: list[UpcomingDatedMonth] = Field(default_factory=list)
    joined_year: int
    degraded: bool = False


class UpcomingRailResponse(BaseModel):
    """Dated upcoming titles for the signed-in home rail."""

    items: list[UpcomingItem] = Field(default_factory=list)
    degraded: bool = False
