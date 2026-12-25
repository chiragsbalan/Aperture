"""Alembic environment (async / asyncpg).

Uses the official Alembic async recipe: ``async_engine_from_config`` +
``connection.run_sync``. Database URL comes from ``DATABASE_URL`` (same as
the app), not a hardcoded ``alembic.ini`` value.
"""

from __future__ import annotations

import asyncio
from logging.config import fileConfig

from alembic import context

# Import models here so ``Base.metadata`` is complete for autogenerate.
from app.auth import models as _auth_models  # noqa: F401
from app.core.base import Base
from app.core.config import get_settings
from app.core.db_ssl import asyncpg_connect_args
from app.library import models as _library_models  # noqa: F401
from app.lists import models as _lists_models  # noqa: F401
from app.metadata import models as _metadata_models  # noqa: F401
from app.upcoming import models as _upcoming_models  # noqa: F401
from app.users import models as _users_models  # noqa: F401
from sqlalchemy import pool
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import async_engine_from_config

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def get_database_url() -> str:
    """Resolve the async SQLAlchemy URL from application settings."""
    return get_settings().database_url


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode (SQL script generation)."""
    url = get_database_url()
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={'paramstyle': 'named'},
    )

    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    """Configure Alembic context and run migrations on a sync connection."""
    context.configure(connection=connection, target_metadata=target_metadata)

    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    """Create an async engine and bridge Alembic via ``run_sync``."""
    configuration = config.get_section(config.config_ini_section, {})
    database_url = get_database_url()
    configuration['sqlalchemy.url'] = database_url

    connectable = async_engine_from_config(
        configuration,
        prefix='sqlalchemy.',
        poolclass=pool.NullPool,
        connect_args=asyncpg_connect_args(database_url),
    )

    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)

    await connectable.dispose()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode."""
    asyncio.run(run_async_migrations())


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
