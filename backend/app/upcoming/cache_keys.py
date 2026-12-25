"""Redis keys for derived upcoming calendar and rail payloads."""

from __future__ import annotations

import uuid


def upcoming_generation_key(user_id: uuid.UUID) -> str:
    """Cache generation bumped on every track write."""
    return f'upcoming:gen:{user_id}'


def upcoming_calendar_key(
    user_id: uuid.UUID,
    *,
    generation: str,
    year: int,
    month: int,
) -> str:
    """Derived month calendar for one user."""
    return f'upcoming:cal:v4:{user_id}:{generation}:{year:04d}-{month:02d}'


def upcoming_rail_key(
    user_id: uuid.UUID,
    *,
    generation: str,
    limit: int,
) -> str:
    """Derived home-rail payload for one user."""
    return f'upcoming:rail:v2:{user_id}:{generation}:{limit}'
