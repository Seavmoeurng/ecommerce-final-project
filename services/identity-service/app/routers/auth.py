import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.events import event_publisher
from app.core.exceptions import ProblemException
from app.core.oauth import (
    OAuthUserProfile,
    resolve_facebook_profile,
    resolve_google_profile,
)
from app.core.redis_client import (
    consume_refresh_token,
    revoke_refresh_token,
    store_refresh_token,
)
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_refresh_token,
    hash_password,
    verify_password,
)
from app.db.session import get_db
from app.models.user import AuthProvider, User, UserRole
from app.schemas.auth import (
    AuthResponse,
    FacebookOAuthRequest,
    GoogleOAuthRequest,
    LoginRequest,
    LogoutRequest,
    MessageResponse,
    RefreshRequest,
    RegisterRequest,
)
from app.schemas.user import UserResponse

router = APIRouter(prefix="/api/v1/auth", tags=["Authentication"])


async def _issue_tokens(user: User) -> AuthResponse:
    settings = get_settings()
    access_token = create_access_token(user.id, user.email, user.role.value)
    refresh_token, jti, ttl_seconds = create_refresh_token(
        user.id, user.email, user.role.value
    )
    await store_refresh_token(jti=jti, user_id=str(user.id), ttl_seconds=ttl_seconds)
    return AuthResponse(
        user=UserResponse.model_validate(user),
        access_token=access_token,
        refresh_token=refresh_token,
        expires_in=settings.access_ttl_seconds,
    )


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
)
async def register(
    payload: RegisterRequest,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    normalized_email = payload.email.strip().lower()
    existing = await db.execute(select(User).where(User.email == normalized_email))
    if existing.scalar_one_or_none() is not None:
        raise ProblemException(
            status_code=status.HTTP_409_CONFLICT,
            title="Conflict",
            detail="An account with this email address already exists.",
        )

    user = User(
        email=normalized_email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        role=UserRole(payload.role),
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)

    await event_publisher.publish_user_registered(
        user_id=str(user.id),
        email=user.email,
        full_name=user.full_name,
        role=user.role.value,
    )

    return await _issue_tokens(user)


@router.post("/login", response_model=AuthResponse, status_code=status.HTTP_200_OK)
async def login(
    payload: LoginRequest,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    normalized_email = payload.email.strip().lower()
    result = await db.execute(select(User).where(User.email == normalized_email))
    user = result.scalar_one_or_none()

    if user is None:
        raise ProblemException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            title="Unauthorized",
            detail="Invalid email or password.",
        )

    if not user.password_hash:
        provider_label = user.auth_provider.value.capitalize()
        raise ProblemException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            title="Unauthorized",
            detail=f"This account uses {provider_label} sign-in. Please continue with {provider_label}.",
        )

    if not verify_password(payload.password, user.password_hash):
        raise ProblemException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            title="Unauthorized",
            detail="Invalid email or password.",
        )

    return await _issue_tokens(user)


async def _authenticate_oauth_user(
    db: AsyncSession,
    profile: OAuthUserProfile,
) -> AuthResponse:
    # 1. Existing user with matching (auth_provider, provider_user_id)
    result = await db.execute(
        select(User).where(
            User.auth_provider == profile.provider,
            User.provider_user_id == profile.provider_user_id,
        )
    )
    user = result.scalar_one_or_none()

    if user is not None:
        changed = False
        if not user.avatar_url and profile.avatar_url:
            user.avatar_url = profile.avatar_url
            changed = True
        if profile.email_verified and not user.email_verified:
            user.email_verified = True
            changed = True
        if changed:
            await db.commit()
            await db.refresh(user)
        return await _issue_tokens(user)

    # 2. Existing user with matching verified email -> link OAuth provider
    normalized_email = profile.email.strip().lower()
    email_result = await db.execute(select(User).where(User.email == normalized_email))
    existing_user = email_result.scalar_one_or_none()

    if existing_user is not None:
        if not profile.email_verified:
            raise ProblemException(
                status_code=status.HTTP_400_BAD_REQUEST,
                title="Unverified Email",
                detail="Cannot link an OAuth account whose email address is not verified.",
            )
        existing_user.auth_provider = profile.provider
        existing_user.provider_user_id = profile.provider_user_id
        existing_user.email_verified = True
        if not existing_user.avatar_url and profile.avatar_url:
            existing_user.avatar_url = profile.avatar_url
        await db.commit()
        await db.refresh(existing_user)
        return await _issue_tokens(existing_user)

    # 3. Create new OAuth-only STUDENT account and publish UserRegistered
    new_user = User(
        email=normalized_email,
        password_hash=None,
        full_name=profile.full_name.strip()[:255] or normalized_email.split("@", 1)[0],
        role=UserRole.STUDENT,
        auth_provider=profile.provider,
        provider_user_id=profile.provider_user_id,
        email_verified=True,
        avatar_url=profile.avatar_url,
    )
    db.add(new_user)
    await db.commit()
    await db.refresh(new_user)

    await event_publisher.publish_user_registered(
        user_id=str(new_user.id),
        email=new_user.email,
        full_name=new_user.full_name,
        role=new_user.role.value,
    )

    return await _issue_tokens(new_user)


@router.post(
    "/oauth/google",
    response_model=AuthResponse,
    status_code=status.HTTP_200_OK,
)
async def oauth_google(
    payload: GoogleOAuthRequest,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    profile = await resolve_google_profile(
        code=payload.code,
        redirect_uri=payload.redirect_uri,
        id_token=payload.id_token,
    )
    return await _authenticate_oauth_user(db, profile)


@router.post(
    "/oauth/facebook",
    response_model=AuthResponse,
    status_code=status.HTTP_200_OK,
)
async def oauth_facebook(
    payload: FacebookOAuthRequest,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    profile = await resolve_facebook_profile(
        code=payload.code,
        redirect_uri=payload.redirect_uri,
        access_token=payload.access_token,
    )
    return await _authenticate_oauth_user(db, profile)


@router.post("/refresh", response_model=AuthResponse, status_code=status.HTTP_200_OK)
async def refresh(
    payload: RefreshRequest,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    claims = decode_refresh_token(payload.refresh_token)
    jti = str(claims["jti"])
    sub = str(claims["sub"])

    stored_user_id = await consume_refresh_token(jti)
    if stored_user_id is None or stored_user_id != sub:
        raise ProblemException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            title="Unauthorized",
            detail="Refresh token is invalid, expired, or has been revoked.",
        )

    try:
        user_id = uuid.UUID(sub)
    except ValueError as exc:
        raise ProblemException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            title="Unauthorized",
            detail="Invalid user identifier in refresh token.",
        ) from exc

    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if user is None:
        raise ProblemException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            title="Unauthorized",
            detail="User associated with refresh token no longer exists.",
        )

    return await _issue_tokens(user)


@router.post("/logout", response_model=MessageResponse, status_code=status.HTTP_200_OK)
async def logout(payload: LogoutRequest) -> MessageResponse:
    claims = decode_refresh_token(payload.refresh_token)
    jti = str(claims["jti"])
    await revoke_refresh_token(jti)
    return MessageResponse(message="Logged out successfully.")
