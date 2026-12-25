"""Private upcoming track and calendar routes."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response, status

from app.auth.deps import CurrentIdentityDep
from app.core.deps import DbSessionDep, SettingsDep
from app.upcoming import service as upcoming_service
from app.upcoming.schemas import (
    TrackBody,
    TrackContainsResponse,
    TrackPublicType,
    UpcomingCalendarResponse,
    UpcomingRailResponse,
)

router = APIRouter(tags=['upcoming'])


def _map_error(exc: Exception) -> HTTPException | None:
    if isinstance(exc, upcoming_service.ProfileRequiredError):
        return HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail='Profile not found',
        )
    if isinstance(exc, upcoming_service.TargetNotFoundError):
        return HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail='Target not found',
        )
    if isinstance(exc, upcoming_service.TrackLimitError):
        return HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail='Track limit reached',
        )
    return None


@router.post(
    '/me/upcoming/tracks',
    status_code=status.HTTP_204_NO_CONTENT,
)
async def create_track(
    body: TrackBody,
    identity: CurrentIdentityDep,
    session: DbSessionDep,
) -> Response:
    """Track a movie, TV show, or person."""
    try:
        await upcoming_service.track_target(
            session,
            identity_id=identity.id,
            public_type=body.type,
            target_id=body.id,
        )
    except Exception as exc:
        mapped = _map_error(exc)
        if mapped is not None:
            raise mapped from exc
        raise
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete(
    '/me/upcoming/tracks',
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_track(
    identity: CurrentIdentityDep,
    session: DbSessionDep,
    type: Annotated[TrackPublicType, Query()],
    id: Annotated[uuid.UUID, Query()],
) -> Response:
    """Stop tracking a movie, TV show, or person."""
    try:
        await upcoming_service.untrack_target(
            session,
            identity_id=identity.id,
            public_type=type,
            target_id=id,
        )
    except Exception as exc:
        mapped = _map_error(exc)
        if mapped is not None:
            raise mapped from exc
        raise
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    '/me/upcoming/tracks/contains',
    response_model=TrackContainsResponse,
)
async def track_contains(
    identity: CurrentIdentityDep,
    session: DbSessionDep,
    type: Annotated[TrackPublicType, Query()],
    id: Annotated[uuid.UUID, Query()],
) -> TrackContainsResponse:
    """Return whether the caller tracks the entity."""
    try:
        tracked = await upcoming_service.contains_track(
            session,
            identity_id=identity.id,
            public_type=type,
            target_id=id,
        )
    except Exception as exc:
        mapped = _map_error(exc)
        if mapped is not None:
            raise mapped from exc
        raise
    return TrackContainsResponse(tracked=tracked)


@router.get(
    '/me/upcoming/calendar',
    response_model=UpcomingCalendarResponse,
)
async def upcoming_calendar(
    identity: CurrentIdentityDep,
    session: DbSessionDep,
    settings: SettingsDep,
    year: Annotated[int, Query(ge=1900, le=2100)],
    month: Annotated[int, Query(ge=1, le=12)],
) -> UpcomingCalendarResponse:
    """Return the signed-in month grid and Date TBA titles."""
    try:
        return await upcoming_service.get_calendar(
            session,
            identity_id=identity.id,
            year=year,
            month=month,
            settings=settings,
        )
    except Exception as exc:
        mapped = _map_error(exc)
        if mapped is not None:
            raise mapped from exc
        raise


@router.get(
    '/me/upcoming/rail',
    response_model=UpcomingRailResponse,
)
async def upcoming_rail(
    identity: CurrentIdentityDep,
    session: DbSessionDep,
    settings: SettingsDep,
    limit: Annotated[int, Query(ge=1, le=24)] = 12,
) -> UpcomingRailResponse:
    """Return dated upcoming titles for the home rail."""
    try:
        return await upcoming_service.get_rail(
            session,
            identity_id=identity.id,
            limit=limit,
            settings=settings,
        )
    except Exception as exc:
        mapped = _map_error(exc)
        if mapped is not None:
            raise mapped from exc
        raise
