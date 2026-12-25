"""Unit tests for Upcoming date assembly rules."""

from __future__ import annotations

from dataclasses import replace
from datetime import date
from uuid import uuid4

from app.upcoming.calendar import (
    assemble_movie,
    assemble_tv,
    dated_rail_items,
    episode_code,
    dated_months,
    dated_year_span,
    items_for_month,
    merge_titles,
    nearest_dated_month,
    tv_is_ended,
)


def test_episode_code_formats_season_and_episode() -> None:
    assert episode_code(3, 1) == 'S3E1'
    assert episode_code(None, 1) is None


def test_movie_past_omitted_and_missing_is_tba() -> None:
    today = date(2026, 12, 25)
    past = assemble_movie(
        content_id=uuid4(),
        tmdb_id=None,
        title='Old',
        poster_url=None,
        release_date=date(2020, 1, 1),
        today=today,
    )
    tba = assemble_movie(
        content_id=uuid4(),
        tmdb_id=None,
        title='Untitled',
        poster_url=None,
        release_date=None,
        today=today,
    )
    assert past.omit is True
    assert tba.tba is True
    assert tba.omit is False


def test_tv_ended_without_next_air_is_omitted() -> None:
    today = date(2026, 12, 25)
    row = assemble_tv(
        content_id=uuid4(),
        tmdb_id=None,
        title='Ended Show',
        poster_url=None,
        next_air_date=None,
        status='Ended',
        season_number=None,
        episode_number=None,
        credit_date=None,
        today=today,
    )
    assert tv_is_ended('Canceled') is True
    assert row.omit is True
    assert row.tba is False


def test_tv_returning_without_next_air_is_tba() -> None:
    row = assemble_tv(
        content_id=uuid4(),
        tmdb_id=None,
        title='Returning Show',
        poster_url=None,
        next_air_date=None,
        status='Returning Series',
        season_number=None,
        episode_number=None,
        credit_date=None,
        today=date(2026, 12, 25),
    )
    assert row.tba is True
    assert row.omit is False


def test_merge_prefers_dated_row_and_rail_skips_tba() -> None:
    movie_id = uuid4()
    tba = assemble_movie(
        content_id=movie_id,
        tmdb_id=None,
        title='Dune',
        poster_url=None,
        release_date=None,
        today=date(2026, 12, 25),
    )
    dated = assemble_movie(
        content_id=movie_id,
        tmdb_id=None,
        title='Dune',
        poster_url=None,
        release_date=date(2026, 12, 31),
        today=date(2026, 12, 25),
    )
    merged = merge_titles([tba, dated])
    assert len(merged) == 1
    assert merged[0].air_date == date(2026, 12, 31)
    days, leftover = items_for_month(merged, year=2026, month=12)
    assert date(2026, 12, 31) in days
    assert leftover == []
    rail = dated_rail_items(merged, limit=8)
    assert len(rail) == 1


def test_merge_prefers_direct_title_track_over_person() -> None:
    movie_id = uuid4()
    person_id = uuid4()
    via_person = replace(
        assemble_movie(
            content_id=movie_id,
            tmdb_id=None,
            title='Dune',
            poster_url=None,
            release_date=date(2026, 12, 31),
            today=date(2026, 12, 25),
        ),
        via_person_id=person_id,
    )
    direct = assemble_movie(
        content_id=movie_id,
        tmdb_id=None,
        title='Dune',
        poster_url=None,
        release_date=date(2026, 12, 31),
        today=date(2026, 12, 25),
    )
    merged = merge_titles([via_person, direct])
    assert len(merged) == 1
    assert merged[0].via_person_id is None


def test_nearest_dated_month_skips_tba_and_picks_soonest() -> None:
    today = date(2026, 12, 25)
    tba = assemble_movie(
        content_id=uuid4(),
        tmdb_id=None,
        title='Untitled',
        poster_url=None,
        release_date=None,
        today=today,
    )
    later = assemble_movie(
        content_id=uuid4(),
        tmdb_id=None,
        title='Later',
        poster_url=None,
        release_date=date(2027, 5, 21),
        today=today,
    )
    sooner = assemble_movie(
        content_id=uuid4(),
        tmdb_id=None,
        title='Sooner',
        poster_url=None,
        release_date=date(2027, 1, 7),
        today=today,
    )
    assert nearest_dated_month([tba], today=today) is None
    assert nearest_dated_month([tba, later, sooner], today=today) == (2027, 1)


def test_dated_year_span_uses_oldest_and_latest_dated_titles() -> None:
    today = date(2026, 12, 25)
    tba = assemble_movie(
        content_id=uuid4(),
        tmdb_id=None,
        title='Untitled',
        poster_url=None,
        release_date=None,
        today=today,
    )
    later = assemble_movie(
        content_id=uuid4(),
        tmdb_id=None,
        title='Later',
        poster_url=None,
        release_date=date(2029, 5, 21),
        today=today,
    )
    sooner = assemble_movie(
        content_id=uuid4(),
        tmdb_id=None,
        title='Sooner',
        poster_url=None,
        release_date=date(2027, 1, 7),
        today=today,
    )
    assert dated_year_span([tba]) is None
    assert dated_year_span([tba, later, sooner]) == (2027, 2029)
    assert dated_months([tba]) == []
    assert dated_months([tba, later, sooner]) == [(2027, 1), (2029, 5)]
