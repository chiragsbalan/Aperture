"""Directed follows graph (P4.4).

Revision ID: c1d2e3f4a5b6
Revises: b0c1d2e3f4a5
Create Date: 2026-12-24 22:50:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = 'c1d2e3f4a5b6'
down_revision: str | Sequence[str] | None = 'b0c1d2e3f4a5'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_PURGE_FN = """
CREATE OR REPLACE FUNCTION follows_purge_on_user_soft_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN
        DELETE FROM follows
        WHERE follower_user_id = NEW.id
           OR following_user_id = NEW.id;
    END IF;
    RETURN NEW;
END;
$$;
"""

_PURGE_TRIGGER = """
CREATE TRIGGER trg_follows_purge_on_user_soft_delete
AFTER UPDATE OF deleted_at ON users
FOR EACH ROW
EXECUTE FUNCTION follows_purge_on_user_soft_delete();
"""


def upgrade() -> None:
    op.create_table(
        'follows',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('follower_user_id', sa.Uuid(), nullable=False),
        sa.Column('following_user_id', sa.Uuid(), nullable=False),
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
            'follower_user_id <> following_user_id',
            name=op.f('ck_follows_no_self_follow'),
        ),
        sa.ForeignKeyConstraint(
            ['follower_user_id'],
            ['users.id'],
            name=op.f('fk_follows_follower_user_id_users'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['following_user_id'],
            ['users.id'],
            name=op.f('fk_follows_following_user_id_users'),
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_follows')),
        sa.UniqueConstraint(
            'follower_user_id',
            'following_user_id',
            name='uq_follows_follower_following',
        ),
    )
    op.execute(
        """
        CREATE INDEX ix_follows_following_created
        ON follows (following_user_id, created_at DESC, id DESC)
        """
    )
    op.execute(
        """
        CREATE INDEX ix_follows_follower_created
        ON follows (follower_user_id, created_at DESC, id DESC)
        """
    )
    op.execute(_PURGE_FN)
    op.execute(_PURGE_TRIGGER)


def downgrade() -> None:
    op.execute('DROP TRIGGER IF EXISTS trg_follows_purge_on_user_soft_delete ON users')
    op.execute('DROP FUNCTION IF EXISTS follows_purge_on_user_soft_delete()')
    op.execute('DROP INDEX IF EXISTS ix_follows_follower_created')
    op.execute('DROP INDEX IF EXISTS ix_follows_following_created')
    op.drop_table('follows')
