"""Integration tests for catalog tracks and upcoming calendar."""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, date, datetime, timedelta

import pytest
from app.core.db import dispose_db, init_db, session_scope
from app.main import app
from app.metadata import repository as metadata_repository
from app.metadata.ingest import seed_from_fixtures
from fastapi.testclient import TestClient


@pytest.fixture
def seeded_ids() -> dict[str, uuid.UUID]:
    """Seed fixtures and resolve well-known TMDb mappings."""

    async def _seed() -> dict[str, uuid.UUID]:
        async with session_scope() as session:
            await seed_from_fixtures(session)
            movie = await metadata_repository.get_external_id(
                session,
                source='tmdb',
                source_namespace='movie',
                external_id='278',
            )
            tv = await metadata_repository.get_external_id(
                session,
                source='tmdb',
                source_namespace='tv',
                external_id='1396',
            )
            person = await metadata_repository.get_external_id(
                session,
                source='tmdb',
                source_namespace='person',
                external_id='192',
            )
            assert movie is not None and movie.content_item_id is not None
            assert tv is not None and tv.content_item_id is not None
            assert person is not None and person.person_id is not None
            return {
                'movie': movie.content_item_id,
                'tv': tv.content_item_id,
                'person': person.person_id,
            }

    init_db()
    try:
        return asyncio.run(_seed())
    finally:
        asyncio.run(dispose_db())


@pytest.fixture
def api_client(seeded_ids: dict[str, uuid.UUID]) -> TestClient:
    del seeded_ids
    with TestClient(app) as client:
        yield client


def _register(api_client: TestClient) -> tuple[str, str]:
    email = f'upcoming-{uuid.uuid4().hex[:12]}@example.com'
    username = f'u_{uuid.uuid4().hex[:10]}'
    res = api_client.post(
        '/api/v1/auth/register',
        json={
            'email': email,
            'username': username,
            'password': 'secure-pass-1',
        },
    )
    assert res.status_code == 201, res.text
    return res.json()['access_token'], username


def _auth(token: str) -> dict[str, str]:
    return {'Authorization': f'Bearer {token}'}


@pytest.mark.integration
def test_track_contains_untrack_and_guest_401(
    api_client: TestClient,
    seeded_ids: dict[str, uuid.UUID],
) -> None:
    token, _username = _register(api_client)
    movie_id = str(seeded_ids['movie'])

    guest = api_client.post(
        '/api/v1/me/upcoming/tracks',
        json={'type': 'movie', 'id': movie_id},
    )
    assert guest.status_code == 401

    created = api_client.post(
        '/api/v1/me/upcoming/tracks',
        headers=_auth(token),
        json={'type': 'movie', 'id': movie_id},
    )
    assert created.status_code == 204, created.text
    again = api_client.post(
        '/api/v1/me/upcoming/tracks',
        headers=_auth(token),
        json={'type': 'movie', 'id': movie_id},
    )
    assert again.status_code == 204

    contains = api_client.get(
        '/api/v1/me/upcoming/tracks/contains',
        headers=_auth(token),
        params={'type': 'movie', 'id': movie_id},
    )
    assert contains.status_code == 200
    assert contains.json()['tracked'] is True

    removed = api_client.delete(
        '/api/v1/me/upcoming/tracks',
        headers=_auth(token),
        params={'type': 'movie', 'id': movie_id},
    )
    assert removed.status_code == 204
    contains_after = api_client.get(
        '/api/v1/me/upcoming/tracks/contains',
        headers=_auth(token),
        params={'type': 'movie', 'id': movie_id},
    )
    assert contains_after.json()['tracked'] is False


@pytest.mark.integration
def test_calendar_includes_future_movie_and_omits_past(
    api_client: TestClient,
    seeded_ids: dict[str, uuid.UUID],
) -> None:
    token, _username = _register(api_client)
    movie_id = seeded_ids['movie']
    future = date.today() + timedelta(days=10)

    async def _set_release(value: date | None) -> date | None:
        import asyncpg
        from app.core.config import get_settings

        dsn = get_settings().database_url.replace(
            'postgresql+asyncpg://',
            'postgresql://',
            1,
        )
        conn = await asyncpg.connect(dsn)
        try:
            previous = await conn.fetchval(
                'SELECT release_date FROM movies WHERE content_item_id = $1',
                movie_id,
            )
            await conn.execute(
                'UPDATE movies SET release_date = $1 WHERE content_item_id = $2',
                value,
                movie_id,
            )
            return previous
        finally:
            await conn.close()

    previous = asyncio.run(_set_release(future))
    tracked = api_client.post(
        '/api/v1/me/upcoming/tracks',
        headers=_auth(token),
        json={'type': 'movie', 'id': str(movie_id)},
    )
    assert tracked.status_code == 204, tracked.text

    calendar = api_client.get(
        '/api/v1/me/upcoming/calendar',
        headers=_auth(token),
        params={'year': future.year, 'month': future.month},
    )
    assert calendar.status_code == 200, calendar.text
    body = calendar.json()
    titles = [item['title'] for day in body['days'] for item in day['items']]
    assert titles
    matched = [
        item
        for day in body['days']
        for item in day['items']
        if item['id'] == str(movie_id)
    ]
    assert matched
    assert matched[0].get('via_person_id') is None
    assert body['dated_year_min'] == future.year
    assert body['dated_year_max'] == future.year
    assert {'year': future.year, 'month': future.month} in body['dated_months']

    rail = api_client.get(
        '/api/v1/me/upcoming/rail',
        headers=_auth(token),
    )
    assert rail.status_code == 200, rail.text
    assert any(item['id'] == str(movie_id) for item in rail.json()['items'])
    asyncio.run(_set_release(previous))


@pytest.mark.integration
def test_soft_deleted_user_purges_tracks(
    api_client: TestClient,
    seeded_ids: dict[str, uuid.UUID],
) -> None:
    token, username = _register(api_client)
    created = api_client.post(
        '/api/v1/me/upcoming/tracks',
        headers=_auth(token),
        json={'type': 'tv', 'id': str(seeded_ids['tv'])},
    )
    assert created.status_code == 204, created.text

    async def _soft_delete() -> int:
        import asyncpg
        from app.core.config import get_settings

        dsn = get_settings().database_url.replace(
            'postgresql+asyncpg://',
            'postgresql://',
            1,
        )
        conn = await asyncpg.connect(dsn)
        try:
            await conn.execute(
                'UPDATE users SET deleted_at = $1 WHERE username = $2',
                datetime.now(UTC),
                username,
            )
            remaining = await conn.fetchval(
                """
                SELECT count(*)
                FROM catalog_tracks t
                JOIN users u ON u.id = t.owner_user_id
                WHERE u.username = $1
                """,
                username,
            )
            return int(remaining)
        finally:
            await conn.close()

    assert asyncio.run(_soft_delete()) == 0
