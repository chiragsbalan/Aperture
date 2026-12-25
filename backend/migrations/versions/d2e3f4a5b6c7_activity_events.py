"""Public activity events (P4.5).

Revision ID: d2e3f4a5b6c7
Revises: c1d2e3f4a5b6
Create Date: 2026-12-25 01:40:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = 'd2e3f4a5b6c7'
down_revision: str | Sequence[str] | None = 'c1d2e3f4a5b6'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_PURGE_FN = """
CREATE OR REPLACE FUNCTION activity_purge_on_user_soft_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN
        DELETE FROM activity_events
        WHERE actor_user_id = NEW.id
           OR payload->>'following_user_id' = NEW.id::text
           OR payload->>'review_owner_user_id' = NEW.id::text;
    END IF;
    RETURN NEW;
END;
$$;
"""

_PURGE_TRIGGER = """
CREATE TRIGGER trg_activity_purge_on_user_soft_delete
AFTER UPDATE OF deleted_at ON users
FOR EACH ROW
EXECUTE FUNCTION activity_purge_on_user_soft_delete();
"""


def upgrade() -> None:
    op.create_table(
        'activity_events',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('actor_user_id', sa.Uuid(), nullable=False),
        sa.Column('verb', sa.String(length=32), nullable=False),
        sa.Column('object_type', sa.String(length=32), nullable=False),
        sa.Column('object_id', sa.Uuid(), nullable=False),
        sa.Column('occurred_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            'payload',
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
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
            'verb IN ('
            "'watched', 'rated', 'reviewed', 'watchlisted', 'listed', "
            "'followed', 'liked', 'disliked', 'commented'"
            ')',
            name=op.f('ck_activity_events_verb'),
        ),
        sa.CheckConstraint(
            'object_type IN ('
            "'watch_entry', 'list_item', 'custom_list', 'follow', "
            "'review_vote', 'review_comment'"
            ')',
            name=op.f('ck_activity_events_object_type'),
        ),
        sa.ForeignKeyConstraint(
            ['actor_user_id'],
            ['users.id'],
            name=op.f('fk_activity_events_actor_user_id_users'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_activity_events')),
        sa.UniqueConstraint(
            'object_type',
            'object_id',
            name='uq_activity_events_object',
        ),
    )
    op.execute(
        """
        CREATE INDEX ix_activity_events_actor_occurred
        ON activity_events (actor_user_id, occurred_at DESC, id DESC)
        """
    )
    op.execute(
        """
        CREATE INDEX ix_activity_events_occurred
        ON activity_events (occurred_at DESC, id DESC)
        """
    )
    op.execute(_PURGE_FN)
    op.execute(_PURGE_TRIGGER)


def downgrade() -> None:
    op.execute('DROP TRIGGER IF EXISTS trg_activity_purge_on_user_soft_delete ON users')
    op.execute('DROP FUNCTION IF EXISTS activity_purge_on_user_soft_delete()')
    op.execute('DROP INDEX IF EXISTS ix_activity_events_occurred')
    op.execute('DROP INDEX IF EXISTS ix_activity_events_actor_occurred')
    op.drop_table('activity_events')
