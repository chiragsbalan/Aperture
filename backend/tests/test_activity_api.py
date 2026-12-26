"""Integration tests for the activity feed (P4.5)."""

from __future__ import annotations

import asyncio
import json
import uuid
from datetime import UTC, datetime, timedelta

import asyncpg
import pytest
from app.core.config import get_settings
from app.core.db import dispose_db, init_db, session_scope
from app.core.ids import new_uuid7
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
            assert movie is not None and movie.content_item_id is not None
            return {'movie': movie.content_item_id}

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
    username = f'a_{uuid.uuid4().hex[:10]}'
    res = api_client.post(
        '/api/v1/auth/register',
        json={
            'email': f'act-{uuid.uuid4().hex[:12]}@example.com',
            'username': username,
            'password': 'secure-pass-1',
        },
    )
    assert res.status_code == 201, res.text
    return res.json()['access_token'], username


def _auth(token: str) -> dict[str, str]:
    return {'Authorization': f'Bearer {token}'}


def _verbs(payload: dict) -> list[str]:
    return [item['verb'] for item in payload['items']]


@pytest.mark.integration
def test_diary_verb_upgrade_and_guest_profile_activity(
    api_client: TestClient,
    seeded_ids: dict[str, uuid.UUID],
) -> None:
    token, username = _register(api_client)
    movie_id = str(seeded_ids['movie'])
    created = api_client.post(
        '/api/v1/me/watch-entries',
        headers=_auth(token),
        json={'type': 'movie', 'id': movie_id, 'watched_at': '2026-03-01'},
    )
    assert created.status_code == 201, created.text
    entry_id = created.json()['id']

    guest = api_client.get(f'/api/v1/users/{username}/activity')
    assert guest.status_code == 200, guest.text
    assert 'watched' in _verbs(guest.json())
    watched = next(item for item in guest.json()['items'] if item['verb'] == 'watched')
    assert watched['content']['id'] == movie_id
    assert 'note' not in watched

    rated = api_client.patch(
        f'/api/v1/me/watch-entries/{entry_id}',
        headers=_auth(token),
        json={'rating': 4.5},
    )
    assert rated.status_code == 200, rated.text
    after_rate = api_client.get(f'/api/v1/users/{username}/activity')
    diary_cards = [
        item
        for item in after_rate.json()['items']
        if item['review_entry_id'] == entry_id
    ]
    assert len(diary_cards) == 1
    assert diary_cards[0]['verb'] == 'rated'

    reviewed = api_client.patch(
        f'/api/v1/me/watch-entries/{entry_id}',
        headers=_auth(token),
        json={'note': 'A quiet favorite.', 'contains_spoilers': True},
    )
    assert reviewed.status_code == 200, reviewed.text
    after_review = api_client.get(f'/api/v1/users/{username}/activity')
    review_cards = [
        item
        for item in after_review.json()['items']
        if item['review_entry_id'] == entry_id
    ]
    assert len(review_cards) == 1
    assert review_cards[0]['verb'] == 'reviewed'
    assert review_cards[0]['contains_spoilers'] is True
    assert 'note' not in review_cards[0]


@pytest.mark.integration
def test_private_list_excluded_and_follow_feed(
    api_client: TestClient,
    seeded_ids: dict[str, uuid.UUID],
) -> None:
    token_a, user_a = _register(api_client)
    token_b, user_b = _register(api_client)
    movie_id = str(seeded_ids['movie'])

    private = api_client.post(
        '/api/v1/me/lists',
        headers=_auth(token_a),
        json={'title': 'Hidden shelf', 'visibility': 'private'},
    )
    assert private.status_code == 201, private.text
    private_id = private.json()['id']
    added_private = api_client.post(
        f'/api/v1/lists/{private_id}/items',
        headers=_auth(token_a),
        json={'type': 'movie', 'id': movie_id},
    )
    assert added_private.status_code == 200, added_private.text

    public = api_client.post(
        '/api/v1/me/lists',
        headers=_auth(token_a),
        json={'title': 'Open shelf', 'visibility': 'public'},
    )
    assert public.status_code == 201, public.text
    public_id = public.json()['id']
    added_public = api_client.post(
        f'/api/v1/lists/{public_id}/items',
        headers=_auth(token_a),
        json={'type': 'movie', 'id': movie_id},
    )
    assert added_public.status_code == 200, added_public.text

    profile = api_client.get(f'/api/v1/users/{user_a}/activity')
    assert profile.status_code == 200, profile.text
    titles = [
        item['list']['title']
        for item in profile.json()['items']
        if item['verb'] == 'listed' and item['list'] is not None
    ]
    assert 'Open shelf' in titles
    assert 'Hidden shelf' not in titles

    follow = api_client.post(
        f'/api/v1/users/{user_a}/follow',
        headers=_auth(token_b),
    )
    assert follow.status_code == 204

    own_log = api_client.post(
        '/api/v1/me/watch-entries',
        headers=_auth(token_b),
        json={'type': 'movie', 'id': movie_id},
    )
    assert own_log.status_code == 201, own_log.text

    unauth = api_client.get('/api/v1/users/me/following/activity')
    assert unauth.status_code == 401

    feed = api_client.get(
        '/api/v1/users/me/following/activity',
        headers=_auth(token_b),
    )
    assert feed.status_code == 200, feed.text
    actors = {item['actor']['username'] for item in feed.json()['items']}
    assert user_a in actors
    assert user_b not in actors

    rated = api_client.post(
        '/api/v1/me/watch-entries',
        headers=_auth(token_a),
        json={
            'type': 'movie',
            'id': movie_id,
            'watched_at': '2026-03-02',
            'rating': 4,
        },
    )
    assert rated.status_code == 201, rated.text
    filtered = api_client.get(
        '/api/v1/users/me/following/activity',
        headers=_auth(token_b),
        params=[('limit', '8'), ('verb', 'rated'), ('verb', 'reviewed')],
    )
    assert filtered.status_code == 200, filtered.text
    filtered_verbs = set(_verbs(filtered.json()))
    assert filtered_verbs <= {'rated', 'reviewed'}
    assert 'rated' in filtered_verbs
    unknown = api_client.get(
        '/api/v1/users/me/following/activity',
        headers=_auth(token_b),
        params={'verb': 'nope'},
    )
    assert unknown.status_code == 422

    unfollow = api_client.delete(
        f'/api/v1/users/{user_a}/follow',
        headers=_auth(token_b),
    )
    assert unfollow.status_code == 204
    after = api_client.get(f'/api/v1/users/{user_b}/activity')
    assert 'followed' not in _verbs(after.json())


@pytest.mark.integration
def test_vote_comment_removed_when_review_demoted(
    api_client: TestClient,
    seeded_ids: dict[str, uuid.UUID],
) -> None:
    token_owner, owner = _register(api_client)
    token_fan, fan = _register(api_client)
    movie_id = str(seeded_ids['movie'])
    created = api_client.post(
        '/api/v1/me/watch-entries',
        headers=_auth(token_owner),
        json={
            'type': 'movie',
            'id': movie_id,
            'note': 'Worth a second watch.',
            'rating': 4,
        },
    )
    assert created.status_code == 201, created.text
    entry_id = created.json()['id']

    vote = api_client.put(
        f'/api/v1/me/watch-entries/{entry_id}/vote',
        headers=_auth(token_fan),
        json={'vote': 1},
    )
    assert vote.status_code == 200, vote.text
    comment = api_client.post(
        f'/api/v1/me/watch-entries/{entry_id}/comments',
        headers=_auth(token_fan),
        json={'body': 'Agreed.'},
    )
    assert comment.status_code == 201, comment.text

    fan_feed = api_client.get(f'/api/v1/users/{fan}/activity')
    assert 'liked' in _verbs(fan_feed.json())
    assert 'commented' in _verbs(fan_feed.json())

    demote = api_client.patch(
        f'/api/v1/me/watch-entries/{entry_id}',
        headers=_auth(token_owner),
        json={'note': None},
    )
    assert demote.status_code == 200, demote.text
    fan_after = api_client.get(f'/api/v1/users/{fan}/activity')
    assert 'liked' not in _verbs(fan_after.json())
    assert 'commented' not in _verbs(fan_after.json())
    owner_after = api_client.get(f'/api/v1/users/{owner}/activity')
    diary = [
        item
        for item in owner_after.json()['items']
        if item['review_entry_id'] == entry_id
    ]
    assert diary[0]['verb'] == 'rated'


def _database_dsn() -> str:
    return get_settings().database_url.replace(
        'postgresql+asyncpg://',
        'postgresql://',
        1,
    )


def _user_id(username: str) -> uuid.UUID:
    async def _load() -> uuid.UUID:
        conn = await asyncpg.connect(_database_dsn())
        try:
            row = await conn.fetchval(
                'SELECT id FROM users WHERE username = $1',
                username,
            )
            assert row is not None
            return row
        finally:
            await conn.close()

    return asyncio.run(_load())


def _insert_orphan_social_events(
    *,
    actor_user_id: uuid.UUID,
    count: int,
    verb: str = 'liked',
    object_type: str = 'review_vote',
    watch_entry_id: uuid.UUID | None = None,
    review_owner_user_id: uuid.UUID | None = None,
    base_occurred_at: datetime | None = None,
) -> list[uuid.UUID]:
    """Insert social activity rows that hydrate will drop (missing parent)."""

    async def _insert() -> list[uuid.UUID]:
        conn = await asyncpg.connect(_database_dsn())
        try:
            ids: list[uuid.UUID] = []
            start = base_occurred_at or datetime.now(UTC)
            for index in range(count):
                event_id = new_uuid7()
                object_id = new_uuid7()
                entry_id = watch_entry_id or new_uuid7()
                owner_id = review_owner_user_id or actor_user_id
                occurred = start - timedelta(seconds=index)
                payload = {
                    'watch_entry_id': str(entry_id),
                    'review_owner_user_id': str(owner_id),
                    'content_type': 'movie',
                    'content_id': str(new_uuid7()),
                }
                await conn.execute(
                    """
                    INSERT INTO activity_events (
                        id, actor_user_id, verb, object_type, object_id,
                        occurred_at, payload, created_at, updated_at
                    )
                    VALUES (
                        $1, $2, $3, $4, $5, $6, $7::jsonb, $6, $6
                    )
                    """,
                    event_id,
                    actor_user_id,
                    verb,
                    object_type,
                    object_id,
                    occurred,
                    json.dumps(payload),
                )
                ids.append(event_id)
            return ids
        finally:
            await conn.close()

    return asyncio.run(_insert())


def _soft_delete_username(username: str) -> None:
    async def _soft_delete() -> None:
        conn = await asyncpg.connect(_database_dsn())
        try:
            await conn.execute(
                """
                UPDATE users
                SET deleted_at = $1
                WHERE username = $2
                """,
                datetime.now(UTC),
                username,
            )
        finally:
            await conn.close()

    asyncio.run(_soft_delete())


@pytest.mark.integration
def test_commented_card_omits_body_text(
    api_client: TestClient,
    seeded_ids: dict[str, uuid.UUID],
) -> None:
    token_owner, _owner = _register(api_client)
    token_fan, fan = _register(api_client)
    movie_id = str(seeded_ids['movie'])
    created = api_client.post(
        '/api/v1/me/watch-entries',
        headers=_auth(token_owner),
        json={
            'type': 'movie',
            'id': movie_id,
            'note': 'A quiet favorite.',
            'rating': 5,
            'contains_spoilers': False,
        },
    )
    assert created.status_code == 201, created.text
    entry_id = created.json()['id']
    comment = api_client.post(
        f'/api/v1/me/watch-entries/{entry_id}/comments',
        headers=_auth(token_fan),
        json={'body': 'Secret guest-readable leak.'},
    )
    assert comment.status_code == 201, comment.text

    guest = api_client.get(f'/api/v1/users/{fan}/activity')
    assert guest.status_code == 200, guest.text
    commented = [item for item in guest.json()['items'] if item['verb'] == 'commented']
    assert len(commented) == 1
    card = commented[0]
    assert 'comment_excerpt' not in card
    assert 'note' not in card
    assert 'Secret guest-readable leak.' not in guest.text
    assert card['comment_id'] == comment.json()['id']
    assert card['comment_parent_id'] is None
    assert card['review_entry_id'] == entry_id


@pytest.mark.integration
def test_logging_removes_watchlisted_card(
    api_client: TestClient,
    seeded_ids: dict[str, uuid.UUID],
) -> None:
    token, username = _register(api_client)
    movie_id = str(seeded_ids['movie'])
    added = api_client.post(
        '/api/v1/me/watchlist/items',
        headers=_auth(token),
        json={'type': 'movie', 'id': movie_id},
    )
    assert added.status_code == 200, added.text
    before = api_client.get(f'/api/v1/users/{username}/activity')
    assert 'watchlisted' in _verbs(before.json())

    logged = api_client.post(
        '/api/v1/me/watch-entries',
        headers=_auth(token),
        json={'type': 'movie', 'id': movie_id, 'watched_at': '2026-03-10'},
    )
    assert logged.status_code == 201, logged.text
    after = api_client.get(f'/api/v1/users/{username}/activity')
    assert 'watchlisted' not in _verbs(after.json())
    assert 'watched' in _verbs(after.json())


@pytest.mark.integration
def test_soft_delete_actor_purges_activity(
    api_client: TestClient,
    seeded_ids: dict[str, uuid.UUID],
) -> None:
    token_actor, actor = _register(api_client)
    token_viewer, _viewer = _register(api_client)
    movie_id = str(seeded_ids['movie'])
    logged = api_client.post(
        '/api/v1/me/watch-entries',
        headers=_auth(token_actor),
        json={'type': 'movie', 'id': movie_id, 'rating': 4},
    )
    assert logged.status_code == 201, logged.text
    follow = api_client.post(
        f'/api/v1/users/{actor}/follow',
        headers=_auth(token_viewer),
    )
    assert follow.status_code == 204

    before = api_client.get(
        '/api/v1/users/me/following/activity',
        headers=_auth(token_viewer),
    )
    assert before.status_code == 200, before.text
    assert actor in {item['actor']['username'] for item in before.json()['items']}

    _soft_delete_username(actor)
    assert api_client.get(f'/api/v1/users/{actor}/activity').status_code == 404
    after = api_client.get(
        '/api/v1/users/me/following/activity',
        headers=_auth(token_viewer),
    )
    assert after.status_code == 200, after.text
    assert actor not in {item['actor']['username'] for item in after.json()['items']}
    assert after.json()['items'] == []


@pytest.mark.integration
def test_hydrate_top_up_fills_page_and_cursor(
    api_client: TestClient,
    seeded_ids: dict[str, uuid.UUID],
) -> None:
    token, username = _register(api_client)
    movie_id = str(seeded_ids['movie'])
    actor_id = _user_id(username)

    keep_ids: list[str] = []
    for day in range(1, 5):
        created = api_client.post(
            '/api/v1/me/watch-entries',
            headers=_auth(token),
            json={
                'type': 'movie',
                'id': movie_id,
                'watched_at': f'2026-04-{day:02d}',
                'rating': 3 + (day % 2),
            },
        )
        assert created.status_code == 201, created.text
        keep_ids.append(created.json()['id'])

    # Newest-first: orphans sit above keepers so the first raw window drops.
    _insert_orphan_social_events(
        actor_user_id=actor_id,
        count=4,
        base_occurred_at=datetime.now(UTC) + timedelta(hours=1),
    )

    page = api_client.get(
        f'/api/v1/users/{username}/activity',
        params={'limit': 2},
    )
    assert page.status_code == 200, page.text
    body = page.json()
    assert len(body['items']) == 2
    assert body['next_after_occurred_at'] is not None
    assert body['next_after_id'] is not None
    first_ids = {item['id'] for item in body['items']}
    assert all(
        item['verb'] in {'rated', 'watched', 'reviewed'} for item in body['items']
    )

    page2 = api_client.get(
        f'/api/v1/users/{username}/activity',
        params={
            'limit': 2,
            'after_occurred_at': body['next_after_occurred_at'],
            'after_id': body['next_after_id'],
        },
    )
    assert page2.status_code == 200, page2.text
    body2 = page2.json()
    second_ids = {item['id'] for item in body2['items']}
    assert first_ids.isdisjoint(second_ids)
    assert len(body2['items']) == 2


@pytest.mark.integration
def test_hydrate_budget_underfill_keeps_cursor(
    api_client: TestClient,
    seeded_ids: dict[str, uuid.UUID],
) -> None:
    token, username = _register(api_client)
    movie_id = str(seeded_ids['movie'])
    actor_id = _user_id(username)

    # One keeper older than a full raw budget of orphans (limit*3 = 6).
    created = api_client.post(
        '/api/v1/me/watch-entries',
        headers=_auth(token),
        json={
            'type': 'movie',
            'id': movie_id,
            'watched_at': '2026-01-01',
            'rating': 4,
        },
    )
    assert created.status_code == 201, created.text
    keeper_entry_id = created.json()['id']

    orphan_ids = _insert_orphan_social_events(
        actor_user_id=actor_id,
        count=6,
        base_occurred_at=datetime.now(UTC) + timedelta(hours=2),
    )

    page = api_client.get(
        f'/api/v1/users/{username}/activity',
        params={'limit': 2},
    )
    assert page.status_code == 200, page.text
    body = page.json()
    assert body['items'] == []
    assert body['next_after_occurred_at'] is not None
    assert body['next_after_id'] is not None
    assert body['next_after_id'] == str(orphan_ids[-1])

    page2 = api_client.get(
        f'/api/v1/users/{username}/activity',
        params={
            'limit': 2,
            'after_occurred_at': body['next_after_occurred_at'],
            'after_id': body['next_after_id'],
        },
    )
    assert page2.status_code == 200, page2.text
    body2 = page2.json()
    assert len(body2['items']) == 1
    assert body2['items'][0]['review_entry_id'] == keeper_entry_id
    assert body2['next_after_occurred_at'] is None
    assert body2['next_after_id'] is None


@pytest.mark.integration
def test_stale_social_cards_drop_without_parent_or_comment(
    api_client: TestClient,
    seeded_ids: dict[str, uuid.UUID],
) -> None:
    token_owner, owner = _register(api_client)
    token_fan, fan = _register(api_client)
    movie_id = str(seeded_ids['movie'])
    owner_id = _user_id(owner)
    fan_id = _user_id(fan)

    rated = api_client.post(
        '/api/v1/me/watch-entries',
        headers=_auth(token_owner),
        json={
            'type': 'movie',
            'id': movie_id,
            'note': None,
            'rating': 4,
        },
    )
    assert rated.status_code == 201, rated.text
    rated_entry_id = uuid.UUID(rated.json()['id'])

    reviewed = api_client.post(
        '/api/v1/me/watch-entries',
        headers=_auth(token_owner),
        json={
            'type': 'movie',
            'id': movie_id,
            'watched_at': '2026-05-01',
            'note': 'Still lands.',
            'rating': 5,
        },
    )
    assert reviewed.status_code == 201, reviewed.text
    review_entry_id = uuid.UUID(reviewed.json()['id'])

    # Liked a non-qualifying rated log: hydrate must drop.
    _insert_orphan_social_events(
        actor_user_id=fan_id,
        count=1,
        verb='liked',
        object_type='review_vote',
        watch_entry_id=rated_entry_id,
        review_owner_user_id=owner_id,
        base_occurred_at=datetime.now(UTC) + timedelta(minutes=5),
    )
    # Commented with missing comment row: hydrate must drop.
    _insert_orphan_social_events(
        actor_user_id=fan_id,
        count=1,
        verb='commented',
        object_type='review_comment',
        watch_entry_id=review_entry_id,
        review_owner_user_id=owner_id,
        base_occurred_at=datetime.now(UTC) + timedelta(minutes=4),
    )

    fan_feed = api_client.get(f'/api/v1/users/{fan}/activity')
    assert fan_feed.status_code == 200, fan_feed.text
    assert 'liked' not in _verbs(fan_feed.json())
    assert 'commented' not in _verbs(fan_feed.json())
