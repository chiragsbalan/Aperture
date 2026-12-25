"""Users HTTP routes under ``/api/v1/users`` (API layer; AuthZ via Auth deps)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Request, Response, status

from app.api.activity import hydrate_activity_feed
from app.auth.deps import CurrentIdentityDep, OptionalIdentityDep
from app.core import r2 as r2_store
from app.core.cache import get_cache
from app.core.deps import DbSessionDep, SettingsDep
from app.core.trusted_client import require_bff_secret, resolve_client_ip
from app.library import service as library_service
from app.library.schemas import (
    RatingFilter,
    ReviewSort,
    ReviewsPageResponse,
    SpoilerFilter,
    WatchEntriesPageResponse,
)
from app.lists import service as lists_service
from app.lists.schemas import (
    ProfileListsPageResponse,
    SystemListResponse,
)
from app.users import activity as activity_events
from app.users import avatars as avatars_service
from app.users import service as users_service
from app.users.models import ActivityEvent
from app.users.rate_limit import (
    enforce_avatar_write_rate_limit,
    enforce_follow_write_rate_limit,
    enforce_username_availability_rate_limit,
    enforce_users_public_rate_limit,
    enforce_users_suggest_rate_limit,
)
from app.users.schemas import (
    ActivityPageResponse,
    AvatarConfirmRequest,
    AvatarUploadUrlRequest,
    AvatarUploadUrlResponse,
    FollowPeoplePageResponse,
    FollowPersonItem,
    PreferencesPatchRequest,
    PreferencesResponse,
    ProfileCounts,
    ProfilePatchRequest,
    ProfileResponse,
    PublicProfileResponse,
    UsernameAvailabilityResponse,
    UserSuggestItem,
    UserSuggestResponse,
    normalize_links,
)
from app.users.username_availability import check_username_availability

router = APIRouter(prefix='/users', tags=['users'])


def _profile_response(profile: users_service.OwnedProfile) -> ProfileResponse:
    prefs = profile.preferences
    return ProfileResponse(
        id=profile.id,
        username=profile.username,
        display_name=profile.display_name,
        bio=profile.bio,
        avatar_url=profile.avatar_url,
        website_url=profile.website_url,
        links=normalize_links(profile.links),
        preferences=PreferencesResponse(
            theme=prefs['theme'],  # validated in normalize_preferences
            spoilers=prefs['spoilers'],
            language=prefs['language'],
        ),
        username_changed_at=profile.username_changed_at,
        username_rename_available_at=profile.username_rename_available_at,
    )


async def _build_public_profile_response(
    session: DbSessionDep,
    *,
    profile: users_service.PublicProfile,
    viewer_identity_id: uuid.UUID | None,
) -> PublicProfileResponse:
    """Assemble public shell + counters in the API layer (not Users domain)."""
    is_owner = (
        viewer_identity_id is not None and viewer_identity_id == profile.identity_id
    )
    movies = await library_service.count_logged_titles_by_type(
        session,
        owner_user_id=profile.id,
        content_type='movie',
    )
    shows = await library_service.count_logged_titles_by_type(
        session,
        owner_user_id=profile.id,
        content_type='tv_show',
    )
    followers, following = await users_service.follow_counts(
        session,
        user_id=profile.id,
    )
    is_following: bool | None = None
    if viewer_identity_id is not None and not is_owner:
        is_following = await users_service.is_following(
            session,
            viewer_identity_id=viewer_identity_id,
            target_user_id=profile.id,
        )
    return PublicProfileResponse(
        username=profile.username,
        display_name=profile.display_name,
        bio=profile.bio,
        avatar_url=profile.avatar_url,
        website_url=profile.website_url,
        links=normalize_links(profile.links),
        is_owner=is_owner,
        is_following=is_following,
        counts=ProfileCounts(
            movies=movies,
            shows=shows,
            followers=followers,
            following=following,
        ),
    )


@router.get(
    '/username-availability',
    response_model=UsernameAvailabilityResponse,
)
async def username_availability(
    request: Request,
    session: DbSessionDep,
    settings: SettingsDep,
    identity: OptionalIdentityDep,
    username: Annotated[str, Query(min_length=1, max_length=64)],
) -> UsernameAvailabilityResponse:
    """BFF-attested live username check (ADR-0018). Soft-deleted = taken."""
    require_bff_secret(request, settings)
    client_ip = resolve_client_ip(request, settings)
    await enforce_username_availability_rate_limit(
        get_cache(),
        settings=settings,
        client_ip=client_ip,
    )

    caller_user_id = None
    caller_username = None
    if identity is not None:
        profile = await users_service.get_profile_for_identity(
            session,
            identity_id=identity.id,
        )
        if profile is not None:
            caller_user_id = profile.id
            caller_username = profile.username

    status_value = await check_username_availability(
        session,
        username=username,
        bloom_enabled=settings.username_bloom_enabled,
        caller_user_id=caller_user_id,
        caller_username=caller_username,
    )
    return UsernameAvailabilityResponse(status=status_value)


def _activity_cursor(
    after_occurred_at: datetime | None,
    after_id: uuid.UUID | None,
) -> tuple[datetime | None, uuid.UUID | None]:
    if (after_occurred_at is None) != (after_id is None):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail='after_occurred_at and after_id must be sent together',
        )
    return after_occurred_at, after_id


def _activity_verbs(verb: list[str] | None) -> tuple[str, ...] | None:
    try:
        return activity_events.parse_activity_verbs(verb)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail='Unknown activity verb',
        ) from exc


@router.get('/me/following/activity', response_model=ActivityPageResponse)
async def list_my_following_activity(
    request: Request,
    identity: CurrentIdentityDep,
    session: DbSessionDep,
    settings: SettingsDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 24,
    after_occurred_at: datetime | None = None,
    after_id: uuid.UUID | None = None,
    verb: Annotated[list[str] | None, Query()] = None,
) -> ActivityPageResponse:
    """Signed-in feed of people the caller follows. Excludes the caller."""
    await enforce_users_public_rate_limit(
        get_cache(),
        settings=settings,
        client_ip=resolve_client_ip(request, settings),
    )
    cursor_at, cursor_id = _activity_cursor(after_occurred_at, after_id)
    verbs = _activity_verbs(verb)

    async def fetch_raw(
        after_at: datetime | None,
        after_event_id: uuid.UUID | None,
        batch_limit: int,
    ) -> list[ActivityEvent]:
        try:
            return await users_service.list_following_activity_events(
                session,
                viewer_identity_id=identity.id,
                limit=batch_limit,
                after_occurred_at=after_at,
                after_id=after_event_id,
                verbs=verbs,
            )
        except users_service.ProfileNotFoundError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail='Profile not found',
            ) from exc

    return await hydrate_activity_feed(
        session,
        fetch_raw=fetch_raw,
        limit=limit,
        after_occurred_at=cursor_at,
        after_id=cursor_id,
    )


@router.get('/me', response_model=ProfileResponse)
async def get_me_profile(
    identity: CurrentIdentityDep,
    session: DbSessionDep,
) -> ProfileResponse:
    """Return the authenticated user's full profile + preferences."""
    try:
        profile = await users_service.get_owned_profile(
            session,
            identity_id=identity.id,
        )
    except users_service.ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail='Profile not found',
        ) from exc
    return _profile_response(profile)


@router.post('/me/avatar/upload-url', response_model=AvatarUploadUrlResponse)
async def create_avatar_upload_url(
    body: AvatarUploadUrlRequest,
    identity: CurrentIdentityDep,
    session: DbSessionDep,
    settings: SettingsDep,
) -> AvatarUploadUrlResponse:
    """Mint a short-lived R2 presigned PUT URL for the caller's avatar."""
    await enforce_avatar_write_rate_limit(
        get_cache(),
        settings=settings,
        identity_id=identity.id,
    )
    try:
        owned = await users_service.get_owned_profile(
            session,
            identity_id=identity.id,
        )
        slot = avatars_service.create_upload_slot(
            settings,
            user_id=owned.id,
            content_type=body.content_type,
            byte_size=body.byte_size,
        )
    except users_service.ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail='Profile not found',
        ) from exc
    except avatars_service.AvatarStorageUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail='Avatar storage is not configured',
        ) from exc
    except avatars_service.AvatarValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    return AvatarUploadUrlResponse(
        upload_url=slot.upload_url,
        public_url=slot.public_url,
        key=slot.key,
        expires_in=slot.expires_in,
        max_bytes=slot.max_bytes,
        content_type=slot.content_type,
        cache_control=slot.cache_control,
    )


@router.post('/me/avatar/confirm', response_model=ProfileResponse)
async def confirm_avatar_upload(
    body: AvatarConfirmRequest,
    identity: CurrentIdentityDep,
    session: DbSessionDep,
    settings: SettingsDep,
) -> ProfileResponse:
    """After a successful R2 PUT, attach the object as the profile avatar."""
    await enforce_avatar_write_rate_limit(
        get_cache(),
        settings=settings,
        identity_id=identity.id,
    )
    try:
        profile = await avatars_service.confirm_avatar_upload(
            session,
            settings,
            identity_id=identity.id,
            key=body.key.strip(),
        )
    except users_service.ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail='Profile not found',
        ) from exc
    except avatars_service.AvatarStorageUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail='Avatar storage is not configured',
        ) from exc
    except avatars_service.AvatarStorageError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail='Avatar storage temporarily unavailable',
        ) from exc
    except avatars_service.AvatarObjectMissingError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail='Uploaded object not found — retry upload',
        ) from exc
    except avatars_service.AvatarValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    return _profile_response(profile)


@router.delete('/me/avatar', response_model=ProfileResponse)
async def delete_avatar(
    identity: CurrentIdentityDep,
    session: DbSessionDep,
    settings: SettingsDep,
) -> ProfileResponse:
    """Remove the profile avatar (DB + R2 object when first-party)."""
    await enforce_avatar_write_rate_limit(
        get_cache(),
        settings=settings,
        identity_id=identity.id,
    )
    try:
        profile = await avatars_service.delete_avatar(
            session,
            settings,
            identity_id=identity.id,
        )
    except users_service.ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail='Profile not found',
        ) from exc
    return _profile_response(profile)


@router.patch('/me', response_model=ProfileResponse)
async def patch_me_profile(
    body: ProfilePatchRequest,
    identity: CurrentIdentityDep,
    session: DbSessionDep,
    settings: SettingsDep,
) -> ProfileResponse:
    """Update username, display name, and/or bio for the current user."""
    data = body.model_dump(exclude_unset=True)
    if not data:
        return await get_me_profile(identity, session)

    username = data.get('username')
    display_name = data['display_name'] if 'display_name' in data else ...
    bio = data['bio'] if 'bio' in data else ...
    avatar_url = data['avatar_url'] if 'avatar_url' in data else ...
    # When R2 is configured, PATCH may only clear avatar_url. Setting a URL must
    # go through /me/avatar/* (HeadObject + ownership checks) to avoid IDOR.
    if (
        'avatar_url' in data
        and r2_store.r2_configured(settings)
        and avatar_url is not None
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail='Use avatar upload endpoints to set a profile photo',
        )
    website_url = data['website_url'] if 'website_url' in data else ...
    links_raw = data.get('links', ...)
    links: list[dict[str, str]] | object = ...
    if links_raw is not ...:
        links = [{'label': item['label'], 'url': item['url']} for item in links_raw]
    prefs = data.get('preferences')
    update_preferences = prefs is not None
    theme = prefs.get('theme') if isinstance(prefs, dict) else None
    spoilers = prefs.get('spoilers') if isinstance(prefs, dict) else None
    language = prefs.get('language') if isinstance(prefs, dict) else None

    try:
        profile = await users_service.update_owned_profile(
            session,
            identity_id=identity.id,
            username=username,
            display_name=display_name,
            bio=bio,
            avatar_url=avatar_url,
            website_url=website_url,
            links=links,
            update_preferences=update_preferences,
            theme=theme,
            spoilers=spoilers,
            language=language,
        )
    except users_service.ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail='Profile not found',
        ) from exc
    except users_service.UsernameInvalidError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail='Invalid username',
        ) from exc
    except users_service.UsernameConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail='Username already taken',
        ) from exc
    except users_service.UsernameRenameCooldownError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={
                'message': 'Username can only be changed once every 30 days',
                'username_rename_available_at': exc.available_at.isoformat(),
            },
        ) from exc
    return _profile_response(profile)


@router.get('/me/preferences', response_model=PreferencesResponse)
async def get_me_preferences(
    identity: CurrentIdentityDep,
    session: DbSessionDep,
) -> PreferencesResponse:
    """Return preferences for the authenticated user."""
    profile = await get_me_profile(identity, session)
    return profile.preferences


@router.patch('/me/preferences', response_model=PreferencesResponse)
async def patch_me_preferences(
    body: PreferencesPatchRequest,
    identity: CurrentIdentityDep,
    session: DbSessionDep,
) -> PreferencesResponse:
    """Merge preference updates for the authenticated user."""
    data = body.model_dump(exclude_unset=True)
    if not data:
        return await get_me_preferences(identity, session)
    try:
        profile = await users_service.update_owned_preferences(
            session,
            identity_id=identity.id,
            theme=data.get('theme'),
            spoilers=data.get('spoilers'),
            language=data.get('language'),
        )
    except users_service.ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail='Profile not found',
        ) from exc
    return _profile_response(profile).preferences


@router.get('/suggest', response_model=UserSuggestResponse)
async def suggest_users(
    request: Request,
    session: DbSessionDep,
    settings: SettingsDep,
    identity: CurrentIdentityDep,
    response: Response,
    q: Annotated[str, Query(min_length=2, max_length=32)],
    limit: Annotated[int, Query(ge=1, le=8)] = 8,
) -> UserSuggestResponse:
    """Prefix-search live usernames for @mention autocomplete."""
    del request
    await enforce_users_suggest_rate_limit(
        get_cache(),
        settings=settings,
        identity_id=identity.id,
    )
    response.headers['Cache-Control'] = 'private, no-store'
    users = await users_service.suggest_users(session, query=q, limit=limit)
    return UserSuggestResponse(
        items=[
            UserSuggestItem(
                username=user.username or '',
                display_name=user.display_name,
                avatar_url=user.avatar_url,
            )
            for user in users
            if user.username
        ]
    )


@router.get(
    '/{username}/lists',
    response_model=ProfileListsPageResponse,
)
async def list_public_profile_lists(
    request: Request,
    username: str,
    session: DbSessionDep,
    settings: SettingsDep,
    identity: OptionalIdentityDep,
) -> ProfileListsPageResponse:
    """Return Lists-tab custom lists (AuthZ filtered).

    Owners see every custom list; everyone else sees public customs only.
    Watchlist is ``GET /users/{username}/watchlist``, not this index.
    """
    await enforce_users_public_rate_limit(
        get_cache(),
        settings=settings,
        client_ip=resolve_client_ip(request, settings),
    )
    try:
        profile = await users_service.get_public_profile(
            session,
            username=username,
        )
        lists = await lists_service.list_profile_lists(
            session,
            owner_user_id=profile.id,
            viewer_identity_id=identity.id if identity is not None else None,
        )
        return ProfileListsPageResponse(lists=lists)
    except users_service.ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail='Profile not found',
        ) from exc


@router.get(
    '/{username}/watchlist',
    response_model=SystemListResponse,
)
async def get_public_watchlist(
    request: Request,
    username: str,
    session: DbSessionDep,
    settings: SettingsDep,
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=100)] = 24,
) -> SystemListResponse:
    """Return a member's always-public watchlist (empty OK; no lazy-create)."""
    await enforce_users_public_rate_limit(
        get_cache(),
        settings=settings,
        client_ip=resolve_client_ip(request, settings),
    )
    try:
        profile = await users_service.get_public_profile(
            session,
            username=username,
        )
        return await lists_service.get_public_watchlist_page(
            session,
            owner_user_id=profile.id,
            page=page,
            limit=limit,
        )
    except users_service.ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail='Profile not found',
        ) from exc


@router.get(
    '/{username}/reviews',
    response_model=ReviewsPageResponse,
)
async def list_public_reviews(
    request: Request,
    username: str,
    session: DbSessionDep,
    settings: SettingsDep,
    identity: OptionalIdentityDep,
    response: Response,
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=100)] = 24,
    sort: Annotated[ReviewSort, Query()] = 'recent',
    spoiler_filter: Annotated[SpoilerFilter | None, Query()] = None,
    rating_filter: Annotated[RatingFilter, Query()] = 'any',
    include_note_ids: Annotated[list[uuid.UUID] | None, Query()] = None,
) -> ReviewsPageResponse:
    """Return a member's qualifying public reviews (soft-deleted → 404)."""
    await enforce_users_public_rate_limit(
        get_cache(),
        settings=settings,
        client_ip=resolve_client_ip(request, settings),
    )
    response.headers['Cache-Control'] = 'private, no-store'
    try:
        profile = await users_service.get_public_profile(
            session,
            username=username,
        )
        return await library_service.list_user_reviews(
            session,
            owner_user_id=profile.id,
            identity_id=identity.id if identity is not None else None,
            page=page,
            limit=limit,
            sort=sort,
            spoiler_filter=spoiler_filter,
            rating_filter=rating_filter,
            include_note_ids=include_note_ids,
        )
    except users_service.ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail='Profile not found',
        ) from exc


@router.get(
    '/{username}/watch-entries',
    response_model=WatchEntriesPageResponse,
)
async def list_public_watch_entries(
    request: Request,
    username: str,
    session: DbSessionDep,
    settings: SettingsDep,
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=100)] = 24,
    year: Annotated[int | None, Query(ge=1900, le=2100)] = None,
    month: Annotated[int | None, Query(ge=1, le=12)] = None,
) -> WatchEntriesPageResponse:
    """Return a member's public diary (always public; newest first)."""
    await enforce_users_public_rate_limit(
        get_cache(),
        settings=settings,
        client_ip=resolve_client_ip(request, settings),
    )
    try:
        profile = await users_service.get_public_profile(
            session,
            username=username,
        )
        return await library_service.list_entries_for_owner(
            session,
            owner_user_id=profile.id,
            page=page,
            limit=limit,
            year=year,
            month=month,
        )
    except users_service.ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail='Profile not found',
        ) from exc
    except library_service.UnsupportedWatchContentError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc) or 'Invalid diary filters',
        ) from exc


def _follow_people_response(
    page: users_service.FollowPeoplePage,
) -> FollowPeoplePageResponse:
    return FollowPeoplePageResponse(
        items=[
            FollowPersonItem(
                id=item.id,
                username=item.username,
                display_name=item.display_name,
                avatar_url=item.avatar_url,
            )
            for item in page.items
        ],
        total=page.total,
        next_after_id=page.next_after_id,
    )


@router.post(
    '/{username}/follow',
    status_code=status.HTTP_204_NO_CONTENT,
)
async def follow_profile(
    username: str,
    identity: CurrentIdentityDep,
    session: DbSessionDep,
    settings: SettingsDep,
) -> Response:
    """Follow a live profile. Idempotent when already following."""
    await enforce_follow_write_rate_limit(
        get_cache(),
        settings=settings,
        identity_id=identity.id,
    )
    try:
        await users_service.follow_user(
            session,
            follower_identity_id=identity.id,
            target_username=username,
        )
    except users_service.ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail='Profile not found',
        ) from exc
    except users_service.SelfFollowError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail='You cannot follow yourself',
        ) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete(
    '/{username}/follow',
    status_code=status.HTTP_204_NO_CONTENT,
)
async def unfollow_profile(
    username: str,
    identity: CurrentIdentityDep,
    session: DbSessionDep,
    settings: SettingsDep,
) -> Response:
    """Unfollow a live profile. Idempotent when not following."""
    await enforce_follow_write_rate_limit(
        get_cache(),
        settings=settings,
        identity_id=identity.id,
    )
    try:
        await users_service.unfollow_user(
            session,
            follower_identity_id=identity.id,
            target_username=username,
        )
    except users_service.ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail='Profile not found',
        ) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    '/{username}/followers',
    response_model=FollowPeoplePageResponse,
)
async def list_profile_followers(
    request: Request,
    username: str,
    session: DbSessionDep,
    settings: SettingsDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 24,
    after_id: uuid.UUID | None = None,
) -> FollowPeoplePageResponse:
    """Public followers list for a live profile."""
    await enforce_users_public_rate_limit(
        get_cache(),
        settings=settings,
        client_ip=resolve_client_ip(request, settings),
    )
    try:
        page = await users_service.list_follow_people(
            session,
            username=username,
            followers=True,
            after_id=after_id,
            limit=limit,
        )
    except users_service.ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail='Profile not found',
        ) from exc
    return _follow_people_response(page)


@router.get(
    '/{username}/following',
    response_model=FollowPeoplePageResponse,
)
async def list_profile_following(
    request: Request,
    username: str,
    session: DbSessionDep,
    settings: SettingsDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 24,
    after_id: uuid.UUID | None = None,
) -> FollowPeoplePageResponse:
    """Public following list for a live profile."""
    await enforce_users_public_rate_limit(
        get_cache(),
        settings=settings,
        client_ip=resolve_client_ip(request, settings),
    )
    try:
        page = await users_service.list_follow_people(
            session,
            username=username,
            followers=False,
            after_id=after_id,
            limit=limit,
        )
    except users_service.ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail='Profile not found',
        ) from exc
    return _follow_people_response(page)


@router.get(
    '/{username}/activity',
    response_model=ActivityPageResponse,
)
async def list_profile_activity(
    request: Request,
    username: str,
    session: DbSessionDep,
    settings: SettingsDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 24,
    after_occurred_at: datetime | None = None,
    after_id: uuid.UUID | None = None,
    verb: Annotated[list[str] | None, Query()] = None,
) -> ActivityPageResponse:
    """Public activity timeline for a live profile."""
    await enforce_users_public_rate_limit(
        get_cache(),
        settings=settings,
        client_ip=resolve_client_ip(request, settings),
    )
    cursor_at, cursor_id = _activity_cursor(after_occurred_at, after_id)
    verbs = _activity_verbs(verb)

    async def fetch_raw(
        after_at: datetime | None,
        after_event_id: uuid.UUID | None,
        batch_limit: int,
    ) -> list[ActivityEvent]:
        try:
            return await users_service.list_profile_activity_events(
                session,
                username=username,
                limit=batch_limit,
                after_occurred_at=after_at,
                after_id=after_event_id,
                verbs=verbs,
            )
        except users_service.ProfileNotFoundError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail='Profile not found',
            ) from exc

    return await hydrate_activity_feed(
        session,
        fetch_raw=fetch_raw,
        limit=limit,
        after_occurred_at=cursor_at,
        after_id=cursor_id,
    )


@router.get('/{username}', response_model=PublicProfileResponse)
async def get_public_profile(
    request: Request,
    username: str,
    session: DbSessionDep,
    settings: SettingsDep,
    identity: OptionalIdentityDep,
) -> PublicProfileResponse:
    """Return a public profile shell with counters (profiles are always public)."""
    await enforce_users_public_rate_limit(
        get_cache(),
        settings=settings,
        client_ip=resolve_client_ip(request, settings),
    )
    try:
        profile = await users_service.get_public_profile(
            session,
            username=username,
        )
    except users_service.ProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail='Profile not found',
        ) from exc
    return await _build_public_profile_response(
        session,
        profile=profile,
        viewer_identity_id=identity.id if identity is not None else None,
    )
