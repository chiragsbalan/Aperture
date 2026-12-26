"""Cache key helpers for metadata detail payloads (P2.4)."""

from __future__ import annotations

import uuid


def movie_detail_key(content_id: uuid.UUID) -> str:
    # v4: similar list cap is 30 (activity Similar tab).
    return f'meta:movie:v4:{content_id}'


def tv_detail_key(content_id: uuid.UUID) -> str:
    # v6: similar list cap is 30 (activity Similar tab).
    return f'meta:tv:v6:{content_id}'


def movie_enrichment_key(content_id: uuid.UUID) -> str:
    """Volatile title chrome (providers / similar / meta tabs / TMDB votes)."""
    # v3: similar list cap is 30 (activity Similar tab).
    return f'meta:movie:enrich:v3:{content_id}'


def tv_enrichment_key(content_id: uuid.UUID) -> str:
    """Volatile title chrome (providers / similar / meta tabs / TMDB votes)."""
    # v3: similar list cap is 30 (activity Similar tab).
    return f'meta:tv:enrich:v3:{content_id}'


def person_detail_key(person_id: uuid.UUID) -> str:
    # v7: known_for ranks principal roles before guest appearances.
    return f'meta:person:v7:{person_id}'


def person_enrichment_key(person_id: uuid.UUID) -> str:
    """Volatile person chrome (filmography / socials / also_known_as)."""
    # v9: credit_titles rank every role on the title by generic strength.
    return f'meta:person:enrich:v9:{person_id}'


def person_enrich_lock_key(person_id: uuid.UUID) -> str:
    """Distributed singleflight lock for live person enrich."""
    return f'meta:person:enrich:lock:{person_id}'


def landing_top_posters_key(*, count: int) -> str:
    """Shared cache key for the anonymous landing poster mosaic."""
    return f'meta:landing:top-posters:{count}'


def top_movies_key(*, count: int) -> str:
    """Shared cache key for the signed-in home top-movies set."""
    return f'meta:top-movies:{count}'


def top_tv_shows_key(*, count: int) -> str:
    """Shared cache key for the signed-in home top-TV set."""
    return f'meta:top-tv-shows:{count}'


def now_in_theatres_key(*, count: int) -> str:
    """Shared cache key for the home now-in-theatres rail pool."""
    return f'meta:now-in-theatres:{count}'
