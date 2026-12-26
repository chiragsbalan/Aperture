"""Pytest fixtures and env defaults for the backend suite."""

from __future__ import annotations

import os
from collections.abc import Iterator
from pathlib import Path

# Must run before importing the FastAPI app (settings require DATABASE_URL).
# GitHub CI uses a throwaway service DB named ``aperture``. CT 108 keeps the
# long-lived seed in ``aperture``, so local tests use ``aperture_test``.
_CT108_BRANCH_ENV = Path('/usr/local/sbin/aperture-branch-env.py')
if os.environ.get('GITHUB_ACTIONS') != 'true' and _CT108_BRANCH_ENV.exists():
    os.environ['DATABASE_URL'] = (
        'postgresql+asyncpg://aperture:aperture@localhost:5432/aperture_test'
    )
    os.environ['REDIS_URL'] = 'redis://127.0.0.1:6379/15'
else:
    os.environ.setdefault(
        'DATABASE_URL',
        'postgresql+asyncpg://aperture:aperture@localhost:5432/aperture',
    )
os.environ.setdefault(
    'JWT_SECRET',
    'test-jwt-secret-not-for-production-use-32b',
)
# Match docker-compose local default so trusted-IP tests can opt in via headers.
os.environ.setdefault('AUTH_BFF_SHARED_SECRET', 'test-bff-shared-secret')

import pytest  # noqa: E402
from app.main import app  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402


@pytest.fixture(autouse=True)
def _clear_settings_cache() -> Iterator[None]:
    """Ensure settings re-read env between tests when needed."""
    from app.auth.service import reset_refresh_grace_l1
    from app.core.cache import reset_cache
    from app.core.config import get_settings
    from app.library.rate_limit import (
        reset_library_comment_rate_limit_fallback,
        reset_library_contains_rate_limit_fallback,
        reset_library_vote_rate_limit_fallback,
    )
    from app.lists.rate_limit import reset_lists_rate_limit_fallback
    from app.metadata import api as metadata_api
    from app.metadata import resolve as metadata_resolve
    from app.metadata import service as metadata_service
    from app.metadata.rate_limit import reset_metadata_rate_limit_fallback
    from app.metadata.stub_refresh import reset_stub_refresh_flights
    from app.metadata.tmdb.client import reset_shared_tmdb_client
    from app.metadata.tv_season_hydrate import reset_tv_season_hydrate_flights
    from app.search.rate_limit import reset_search_rate_limit_fallback
    from app.users.bloom import reset_username_bloom
    from app.users.rate_limit import (
        reset_follow_rate_limit_fallback,
        reset_username_availability_rate_limit_fallback,
        reset_users_public_rate_limit_fallback,
        reset_users_suggest_rate_limit_fallback,
    )

    get_settings.cache_clear()
    reset_cache()
    reset_username_bloom()
    metadata_resolve._resolve_flights.clear()
    metadata_service.reset_enrichment_flights()
    reset_stub_refresh_flights()
    metadata_api.reset_detail_flights()
    reset_shared_tmdb_client()
    reset_tv_season_hydrate_flights()
    reset_refresh_grace_l1()
    reset_search_rate_limit_fallback()
    reset_lists_rate_limit_fallback()
    reset_library_contains_rate_limit_fallback()
    reset_library_vote_rate_limit_fallback()
    reset_library_comment_rate_limit_fallback()
    reset_metadata_rate_limit_fallback()
    reset_users_public_rate_limit_fallback()
    reset_username_availability_rate_limit_fallback()
    reset_users_suggest_rate_limit_fallback()
    reset_follow_rate_limit_fallback()
    yield
    get_settings.cache_clear()
    reset_cache()
    reset_username_bloom()
    metadata_resolve._resolve_flights.clear()
    metadata_service.reset_enrichment_flights()
    reset_stub_refresh_flights()
    metadata_api.reset_detail_flights()
    reset_shared_tmdb_client()
    reset_tv_season_hydrate_flights()
    reset_refresh_grace_l1()
    reset_search_rate_limit_fallback()
    reset_lists_rate_limit_fallback()
    reset_library_contains_rate_limit_fallback()
    reset_library_vote_rate_limit_fallback()
    reset_library_comment_rate_limit_fallback()
    reset_metadata_rate_limit_fallback()
    reset_users_public_rate_limit_fallback()
    reset_username_availability_rate_limit_fallback()
    reset_users_suggest_rate_limit_fallback()
    reset_follow_rate_limit_fallback()


@pytest.fixture(scope='session', autouse=True)
def _upgrade_integration_schema(request: pytest.FixtureRequest) -> None:
    """Apply Alembic head before integration tests.

    GitHub CI starts from empty Postgres. ``test_activity_api`` sorts before
    ``test_alembic_migrate``, so the suite cannot rely on a later migrate.
    """
    if not any(
        item.get_closest_marker('integration') is not None
        for item in request.session.items
    ):
        return

    from alembic import command
    from alembic.config import Config
    from app.core.config import get_settings

    database_url = get_settings().database_url
    host = database_url.split('@')[-1]
    if not (
        host.startswith('localhost:')
        or host.startswith('127.0.0.1:')
        or host.startswith('db:')
    ):
        raise RuntimeError('Refusing to migrate a non-local DATABASE_URL during tests')
    db_name = database_url.rsplit('/', 1)[-1].split('?', 1)[0]
    if (
        os.environ.get('GITHUB_ACTIONS') != 'true'
        and _CT108_BRANCH_ENV.exists()
        and db_name != 'aperture_test'
    ):
        raise RuntimeError(
            'Local integration tests must use the aperture_test database'
        )

    backend_dir = Path(__file__).resolve().parents[1]
    command.upgrade(Config(str(backend_dir / 'alembic.ini')), 'head')


@pytest.fixture
def client() -> Iterator[TestClient]:
    """HTTP client that runs app lifespan (engine init/dispose)."""
    with TestClient(app) as test_client:
        yield test_client
