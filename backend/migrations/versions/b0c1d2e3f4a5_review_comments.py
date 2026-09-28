"""Review comments, mentions, and comment_count (ADR-0020).

Revision ID: b0c1d2e3f4a5
Revises: a9b0c1d2e3f4
Create Date: 2026-09-15 10:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = 'b0c1d2e3f4a5'
down_revision: str | Sequence[str] | None = 'a9b0c1d2e3f4'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_REJECT_NESTED_FN = """
CREATE OR REPLACE FUNCTION review_comments_reject_nested_parent()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.parent_id IS NOT NULL THEN
        IF EXISTS (
            SELECT 1
            FROM review_comments
            WHERE id = NEW.parent_id
              AND parent_id IS NOT NULL
        ) THEN
            RAISE EXCEPTION 'nested review comment parent is not allowed'
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
"""

_REJECT_NESTED_TRIGGER = """
CREATE TRIGGER review_comments_reject_nested_parent
BEFORE INSERT OR UPDATE OF parent_id ON review_comments
FOR EACH ROW
EXECUTE FUNCTION review_comments_reject_nested_parent();
"""


def upgrade() -> None:
    """Add comment_count, review_comments, mentions, and depth trigger."""
    op.add_column(
        'watch_entries',
        sa.Column(
            'comment_count',
            sa.Integer(),
            server_default='0',
            nullable=False,
        ),
    )
    op.create_check_constraint(
        'comment_count_nonneg',
        'watch_entries',
        'comment_count >= 0',
    )

    op.create_table(
        'review_comments',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('watch_entry_id', sa.Uuid(), nullable=False),
        sa.Column('author_user_id', sa.Uuid(), nullable=False),
        sa.Column('parent_id', sa.Uuid(), nullable=True),
        sa.Column('reply_to_user_id', sa.Uuid(), nullable=True),
        sa.Column('body', sa.String(length=500), nullable=False),
        sa.Column(
            'reply_count',
            sa.Integer(),
            server_default='0',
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
        sa.CheckConstraint("btrim(body) <> ''", name='body_nonempty'),
        sa.CheckConstraint('reply_count >= 0', name='reply_count_nonneg'),
        sa.CheckConstraint(
            'parent_id IS NULL OR parent_id <> id',
            name='parent_not_self',
        ),
        sa.ForeignKeyConstraint(
            ['watch_entry_id'],
            ['watch_entries.id'],
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['author_user_id'],
            ['users.id'],
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['reply_to_user_id'],
            ['users.id'],
            ondelete='SET NULL',
        ),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint(
            'id',
            'watch_entry_id',
            name='uq_review_comments_id_watch_entry',
        ),
        sa.ForeignKeyConstraint(
            ['parent_id', 'watch_entry_id'],
            ['review_comments.id', 'review_comments.watch_entry_id'],
            ondelete='CASCADE',
            name='fk_review_comments_parent_entry',
        ),
    )
    op.create_index(
        'ix_review_comments_entry_created_top_level',
        'review_comments',
        ['watch_entry_id', 'created_at', 'id'],
        postgresql_where=sa.text('parent_id IS NULL'),
    )
    op.create_index(
        'ix_review_comments_parent_created_at',
        'review_comments',
        ['parent_id', 'created_at', 'id'],
    )
    op.create_index(
        'ix_review_comments_author_user_id',
        'review_comments',
        ['author_user_id'],
    )

    op.create_table(
        'review_comment_mentions',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('comment_id', sa.Uuid(), nullable=False),
        sa.Column('user_id', sa.Uuid(), nullable=False),
        sa.Column('username_at_write', sa.String(length=32), nullable=False),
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
        sa.ForeignKeyConstraint(
            ['comment_id'],
            ['review_comments.id'],
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['user_id'],
            ['users.id'],
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint(
            'comment_id',
            'user_id',
            name='uq_review_comment_mentions_comment_id_user_id',
        ),
    )
    op.create_index(
        'ix_review_comment_mentions_user_id',
        'review_comment_mentions',
        ['user_id'],
    )

    op.execute(sa.text(_REJECT_NESTED_FN))
    op.execute(sa.text(_REJECT_NESTED_TRIGGER))


def downgrade() -> None:
    """Drop comments, mentions, trigger, and comment_count."""
    op.execute(
        sa.text(
            'DROP TRIGGER IF EXISTS review_comments_reject_nested_parent '
            'ON review_comments'
        )
    )
    op.execute(
        sa.text('DROP FUNCTION IF EXISTS review_comments_reject_nested_parent()')
    )
    op.drop_index(
        'ix_review_comment_mentions_user_id',
        table_name='review_comment_mentions',
    )
    op.drop_table('review_comment_mentions')
    op.drop_index(
        'ix_review_comments_author_user_id',
        table_name='review_comments',
    )
    op.drop_index(
        'ix_review_comments_parent_created_at',
        table_name='review_comments',
    )
    op.drop_index(
        'ix_review_comments_entry_created_top_level',
        table_name='review_comments',
    )
    op.drop_table('review_comments')
    op.drop_constraint(
        'comment_count_nonneg',
        'watch_entries',
        type_='check',
    )
    op.drop_column('watch_entries', 'comment_count')
