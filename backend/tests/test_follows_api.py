"""Integration tests for the follows graph (P4.4)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

import pytest
from app.main import app
from fastapi.testclient import TestClient


@pytest.fixture
def api_client() -> TestClient:
    with TestClient(app) as client:
        yield client


def _unique_email() -> str:
    return f'follow-{uuid.uuid4().hex[:12]}@example.com'


def _unique_username() -> str:
    return f'f_{uuid.uuid4().hex[:10]}'


def _register(api_client: TestClient) -> tuple[str, str]:
    username = _unique_username()
    res = api_client.post(
        '/api/v1/auth/register',
        json={
            'email': _unique_email(),
            'username': username,
            'password': 'secure-pass-1',
        },
    )
    assert res.status_code == 201, res.text
    return res.json()['access_token'], username


def _auth(token: str) -> dict[str, str]:
    return {'Authorization': f'Bearer {token}'}


@pytest.mark.integration
def test_follow_unfollow_counts_and_lists(api_client: TestClient) -> None:
    token_a, user_a = _register(api_client)
    token_b, user_b = _register(api_client)

    unauth = api_client.post(f'/api/v1/users/{user_b}/follow')
    assert unauth.status_code == 401

    self_follow = api_client.post(
        f'/api/v1/users/{user_a}/follow',
        headers=_auth(token_a),
    )
    assert self_follow.status_code == 422

    missing = api_client.post(
        '/api/v1/users/nobody_here_zz/follow',
        headers=_auth(token_a),
    )
    assert missing.status_code == 404

    followed = api_client.post(
        f'/api/v1/users/{user_b}/follow',
        headers=_auth(token_a),
    )
    assert followed.status_code == 204, followed.text

    again = api_client.post(
        f'/api/v1/users/{user_b}/follow',
        headers=_auth(token_a),
    )
    assert again.status_code == 204

    profile_b = api_client.get(
        f'/api/v1/users/{user_b}',
        headers=_auth(token_a),
    )
    assert profile_b.status_code == 200, profile_b.text
    body_b = profile_b.json()
    assert body_b['is_following'] is True
    assert body_b['counts']['followers'] == 1
    assert body_b['counts']['following'] == 0

    profile_a = api_client.get(f'/api/v1/users/{user_a}')
    assert profile_a.json()['counts']['following'] == 1
    assert profile_a.json()['is_following'] is None

    followers = api_client.get(f'/api/v1/users/{user_b}/followers')
    assert followers.status_code == 200, followers.text
    follower_items = followers.json()['items']
    assert followers.json()['total'] == 1
    assert follower_items[0]['username'] == user_a

    following = api_client.get(f'/api/v1/users/{user_a}/following')
    assert following.status_code == 200, following.text
    assert following.json()['items'][0]['username'] == user_b

    unfollowed = api_client.delete(
        f'/api/v1/users/{user_b}/follow',
        headers=_auth(token_a),
    )
    assert unfollowed.status_code == 204
    again_unfollow = api_client.delete(
        f'/api/v1/users/{user_b}/follow',
        headers=_auth(token_a),
    )
    assert again_unfollow.status_code == 204

    after = api_client.get(
        f'/api/v1/users/{user_b}',
        headers=_auth(token_a),
    )
    assert after.json()['is_following'] is False
    assert after.json()['counts']['followers'] == 0


@pytest.mark.integration
def test_follow_lists_omit_soft_deleted_and_purge(
    api_client: TestClient,
) -> None:
    token_a, user_a = _register(api_client)
    _token_b, user_b = _register(api_client)
    follow = api_client.post(
        f'/api/v1/users/{user_b}/follow',
        headers=_auth(token_a),
    )
    assert follow.status_code == 204

    import asyncio

    import asyncpg
    from app.core.config import get_settings

    async def _soft_delete(username: str) -> None:
        dsn = get_settings().database_url.replace(
            'postgresql+asyncpg://',
            'postgresql://',
            1,
        )
        conn = await asyncpg.connect(dsn)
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
            remaining = await conn.fetchval(
                """
                SELECT count(*)
                FROM follows f
                JOIN users u ON u.id = f.following_user_id
                WHERE u.username = $1
                """,
                username,
            )
            assert remaining == 0
        finally:
            await conn.close()

    asyncio.run(_soft_delete(user_b))

    assert api_client.get(f'/api/v1/users/{user_b}').status_code == 404
    assert api_client.get(f'/api/v1/users/{user_b}/followers').status_code == 404
    profile_a = api_client.get(f'/api/v1/users/{user_a}')
    assert profile_a.json()['counts']['following'] == 0
    following = api_client.get(f'/api/v1/users/{user_a}/following')
    assert following.json()['total'] == 0
    assert following.json()['items'] == []


@pytest.mark.integration
def test_follow_people_keyset_newest_first(api_client: TestClient) -> None:
    _token_owner, owner = _register(api_client)
    followers: list[tuple[str, str]] = [_register(api_client) for _ in range(3)]
    for token, _username in followers:
        res = api_client.post(
            f'/api/v1/users/{owner}/follow',
            headers=_auth(token),
        )
        assert res.status_code == 204

    first = api_client.get(
        f'/api/v1/users/{owner}/followers',
        params={'limit': 2},
    )
    assert first.status_code == 200, first.text
    body = first.json()
    assert body['total'] == 3
    assert len(body['items']) == 2
    cursor = body.get('next_after_id')
    assert cursor == body['items'][-1]['id']
    second = api_client.get(
        f'/api/v1/users/{owner}/followers',
        params={'limit': 2, 'after_id': cursor},
    )
    assert second.status_code == 200, second.text
    page2 = second.json()
    assert len(page2['items']) == 1
    seen = {item['username'] for item in body['items'] + page2['items']}
    assert seen == {username for _token, username in followers}
