"""ORM model for private catalog tracks."""

from __future__ import annotations

import uuid

from sqlalchemy import CheckConstraint, ForeignKey, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.core.base import Base
from app.core.mixins import TimestampMixin, UuidPrimaryKeyMixin


class CatalogTrack(UuidPrimaryKeyMixin, TimestampMixin, Base):
    """One signed-in user's track of a movie, TV show, or person."""

    __tablename__ = 'catalog_tracks'

    owner_user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(),
        ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False,
    )
    target_kind: Mapped[str] = mapped_column(String(32), nullable=False)
    content_id: Mapped[uuid.UUID | None] = mapped_column(Uuid(), nullable=True)
    person_id: Mapped[uuid.UUID | None] = mapped_column(Uuid(), nullable=True)

    __table_args__ = (
        CheckConstraint(
            "target_kind IN ('movie', 'tv_show', 'person')",
            name='target_kind',
        ),
        CheckConstraint(
            '('
            "target_kind IN ('movie', 'tv_show') "
            'AND content_id IS NOT NULL AND person_id IS NULL'
            ') OR ('
            "target_kind = 'person' "
            'AND person_id IS NOT NULL AND content_id IS NULL'
            ')',
            name='target_match',
        ),
    )
