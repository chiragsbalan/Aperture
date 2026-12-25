"""Catalog tracks and TV next-air stub columns.

Revision ID: e3f4a5b6c7d8
Revises: d2e3f4a5b6c7
Create Date: 2026-12-25 22:20:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = 'e3f4a5b6c7d8'
down_revision: str | Sequence[str] | None = 'd2e3f4a5b6c7'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_PURGE_FN = """
CREATE OR REPLACE FUNCTION catalog_tracks_purge_on_user_soft_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN
        DELETE FROM catalog_tracks
        WHERE owner_user_id = NEW.id;
    END IF;
    RETURN NEW;
END;
$$;
"""

_PURGE_TRIGGER = """
CREATE TRIGGER trg_catalog_tracks_purge_on_user_soft_delete
AFTER UPDATE OF deleted_at ON users
FOR EACH ROW
EXECUTE FUNCTION catalog_tracks_purge_on_user_soft_delete();
"""


def upgrade() -> None:
    op.add_column(
        'tv_shows',
        sa.Column('next_air_date', sa.Date(), nullable=True),
    )
    op.add_column(
        'tv_shows',
        sa.Column('next_season_number', sa.Integer(), nullable=True),
    )
    op.add_column(
        'tv_shows',
        sa.Column('next_episode_number', sa.Integer(), nullable=True),
    )
    op.create_table(
        'catalog_tracks',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('owner_user_id', sa.Uuid(), nullable=False),
        sa.Column('target_kind', sa.String(length=32), nullable=False),
        sa.Column('content_id', sa.Uuid(), nullable=True),
        sa.Column('person_id', sa.Uuid(), nullable=True),
        sa.Column(
            'created_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.Column(
            'updated_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.CheckConstraint(
            "target_kind IN ('movie', 'tv_show', 'person')",
            name=op.f('ck_catalog_tracks_target_kind'),
        ),
        sa.CheckConstraint(
            '('
            "target_kind IN ('movie', 'tv_show') "
            'AND content_id IS NOT NULL AND person_id IS NULL'
            ') OR ('
            "target_kind = 'person' "
            'AND person_id IS NOT NULL AND content_id IS NULL'
            ')',
            name=op.f('ck_catalog_tracks_target_match'),
        ),
        sa.ForeignKeyConstraint(
            ['owner_user_id'],
            ['users.id'],
            name=op.f('fk_catalog_tracks_owner_user_id_users'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_catalog_tracks')),
    )
    op.execute(
        """
        CREATE UNIQUE INDEX uq_catalog_tracks_owner_content
        ON catalog_tracks (owner_user_id, target_kind, content_id)
        WHERE content_id IS NOT NULL
        """
    )
    op.execute(
        """
        CREATE UNIQUE INDEX uq_catalog_tracks_owner_person
        ON catalog_tracks (owner_user_id, person_id)
        WHERE person_id IS NOT NULL
        """
    )
    op.execute(
        """
        CREATE INDEX ix_catalog_tracks_owner_created
        ON catalog_tracks (owner_user_id, created_at DESC, id DESC)
        """
    )
    op.execute(_PURGE_FN)
    op.execute(_PURGE_TRIGGER)


def downgrade() -> None:
    op.execute(
        'DROP TRIGGER IF EXISTS trg_catalog_tracks_purge_on_user_soft_delete ON users'
    )
    op.execute('DROP FUNCTION IF EXISTS catalog_tracks_purge_on_user_soft_delete()')
    op.execute('DROP INDEX IF EXISTS ix_catalog_tracks_owner_created')
    op.execute('DROP INDEX IF EXISTS uq_catalog_tracks_owner_person')
    op.execute('DROP INDEX IF EXISTS uq_catalog_tracks_owner_content')
    op.drop_table('catalog_tracks')
    op.drop_column('tv_shows', 'next_episode_number')
    op.drop_column('tv_shows', 'next_season_number')
    op.drop_column('tv_shows', 'next_air_date')
