from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import httpx
from fastapi import status

from app.core.config import get_settings
from app.core.exceptions import ProblemException
from app.models.user import AuthProvider

GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo"
GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"

FACEBOOK_GRAPH_BASE = "https://graph.facebook.com/v19.0"
FACEBOOK_TOKEN_URL = f"{FACEBOOK_GRAPH_BASE}/oauth/access_token"
FACEBOOK_DEBUG_TOKEN_URL = f"{FACEBOOK_GRAPH_BASE}/debug_token"
FACEBOOK_ME_URL = f"{FACEBOOK_GRAPH_BASE}/me"

HTTP_TIMEOUT = httpx.Timeout(10.0, connect=5.0)


@dataclass(slots=True)
class OAuthUserProfile:
    provider: AuthProvider
    provider_user_id: str
    email: str
    full_name: str
    avatar_url: str | None
    email_verified: bool


def _parse_bool(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() in {"true", "1", "yes"}
    return bool(value)


def _normalize_avatar(url: Any) -> str | None:
    if not isinstance(url, str):
        return None
    cleaned = url.strip()
    if not cleaned or len(cleaned) > 1024:
        return None
    return cleaned


async def _verify_google_id_token(
    client: httpx.AsyncClient,
    id_token: str,
    expected_client_id: str,
) -> dict[str, Any]:
    try:
        resp = await client.get(GOOGLE_TOKENINFO_URL, params={"id_token": id_token})
    except httpx.HTTPError as exc:
        raise ProblemException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            title="Bad Gateway",
            detail=f"Failed to reach Google token verification endpoint: {exc}",
        ) from exc

    if resp.status_code != 200:
        raise ProblemException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            title="Unauthorized",
            detail="Invalid or expired Google ID token.",
        )

    data = resp.json()
    issuer = str(data.get("iss", ""))
    if issuer and issuer not in {"accounts.google.com", "https://accounts.google.com"}:
        raise ProblemException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            title="Unauthorized",
            detail="Google ID token has an invalid issuer.",
        )

    if expected_client_id and data.get("aud") != expected_client_id:
        raise ProblemException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            title="Unauthorized",
            detail="Google ID token audience does not match this application.",
        )

    return data


async def resolve_google_profile(
    *,
    code: str | None = None,
    redirect_uri: str | None = None,
    id_token: str | None = None,
) -> OAuthUserProfile:
    settings = get_settings()

    async with httpx.AsyncClient(timeout=HTTP_TIMEOUT) as client:
        claims: dict[str, Any] = {}
        access_token: str | None = None

        if id_token:
            claims = await _verify_google_id_token(
                client, id_token.strip(), settings.google_client_id.strip()
            )
        else:
            if not settings.google_client_id or not settings.google_client_secret:
                raise ProblemException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    title="OAuth Not Configured",
                    detail=(
                        "Google OAuth2 is not configured on the server. "
                        "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env."
                    ),
                )

            try:
                token_resp = await client.post(
                    GOOGLE_TOKEN_URL,
                    data={
                        "code": (code or "").strip(),
                        "client_id": settings.google_client_id.strip(),
                        "client_secret": settings.google_client_secret.strip(),
                        "redirect_uri": (redirect_uri or "").strip(),
                        "grant_type": "authorization_code",
                    },
                    headers={"Accept": "application/json"},
                )
            except httpx.HTTPError as exc:
                raise ProblemException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    title="Bad Gateway",
                    detail=f"Failed to exchange authorization code with Google: {exc}",
                ) from exc

            if token_resp.status_code != 200:
                err_detail = "Google authorization code exchange failed."
                try:
                    err_body = token_resp.json()
                    if err_body.get("error_description"):
                        err_detail = str(err_body["error_description"])
                    elif err_body.get("error"):
                        err_detail = f"Google OAuth error: {err_body['error']}"
                except ValueError:
                    pass
                raise ProblemException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    title="Unauthorized",
                    detail=err_detail,
                )

            token_data = token_resp.json()
            access_token = token_data.get("access_token")
            returned_id_token = token_data.get("id_token")

            if returned_id_token:
                claims = await _verify_google_id_token(
                    client, returned_id_token, settings.google_client_id.strip()
                )

            if access_token and (not claims.get("sub") or not claims.get("name")):
                try:
                    userinfo_resp = await client.get(
                        GOOGLE_USERINFO_URL,
                        headers={"Authorization": f"Bearer {access_token}"},
                    )
                    if userinfo_resp.status_code == 200:
                        userinfo = userinfo_resp.json()
                        for key in ("sub", "email", "email_verified", "name", "picture"):
                            if not claims.get(key) and userinfo.get(key) is not None:
                                claims[key] = userinfo[key]
                except httpx.HTTPError:
                    pass

    sub = str(claims.get("sub") or "").strip()
    email = str(claims.get("email") or "").strip().lower()
    email_verified = _parse_bool(claims.get("email_verified", False))
    name = str(claims.get("name") or "").strip()
    picture = _normalize_avatar(claims.get("picture"))

    if not sub or not email:
        raise ProblemException(
            status_code=status.HTTP_400_BAD_REQUEST,
            title="Bad Request",
            detail="Google account response did not include a valid user ID and email address.",
        )

    if not email_verified:
        raise ProblemException(
            status_code=status.HTTP_400_BAD_REQUEST,
            title="Unverified Email",
            detail="Your Google account email address must be verified before signing in.",
        )

    return OAuthUserProfile(
        provider=AuthProvider.GOOGLE,
        provider_user_id=sub,
        email=email,
        full_name=name or email.split("@", 1)[0],
        avatar_url=picture,
        email_verified=True,
    )


async def resolve_facebook_profile(
    *,
    code: str | None = None,
    redirect_uri: str | None = None,
    access_token: str | None = None,
) -> OAuthUserProfile:
    settings = get_settings()

    async with httpx.AsyncClient(timeout=HTTP_TIMEOUT) as client:
        resolved_token = (access_token or "").strip()

        if resolved_token:
            if settings.facebook_app_id and settings.facebook_app_secret:
                app_token = (
                    f"{settings.facebook_app_id.strip()}|{settings.facebook_app_secret.strip()}"
                )
                try:
                    debug_resp = await client.get(
                        FACEBOOK_DEBUG_TOKEN_URL,
                        params={
                            "input_token": resolved_token,
                            "access_token": app_token,
                        },
                    )
                except httpx.HTTPError as exc:
                    raise ProblemException(
                        status_code=status.HTTP_502_BAD_GATEWAY,
                        title="Bad Gateway",
                        detail=f"Failed to verify Facebook access token: {exc}",
                    ) from exc

                if debug_resp.status_code != 200:
                    raise ProblemException(
                        status_code=status.HTTP_401_UNAUTHORIZED,
                        title="Unauthorized",
                        detail="Invalid Facebook access token.",
                    )

                debug_data = debug_resp.json().get("data", {})
                if not debug_data.get("is_valid") or str(debug_data.get("app_id")) != settings.facebook_app_id.strip():
                    raise ProblemException(
                        status_code=status.HTTP_401_UNAUTHORIZED,
                        title="Unauthorized",
                        detail="Facebook access token is invalid or was issued for another app.",
                    )
        else:
            if not settings.facebook_app_id or not settings.facebook_app_secret:
                raise ProblemException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    title="OAuth Not Configured",
                    detail=(
                        "Facebook OAuth2 is not configured on the server. "
                        "Set FACEBOOK_APP_ID and FACEBOOK_APP_SECRET in .env."
                    ),
                )

            try:
                token_resp = await client.get(
                    FACEBOOK_TOKEN_URL,
                    params={
                        "client_id": settings.facebook_app_id.strip(),
                        "client_secret": settings.facebook_app_secret.strip(),
                        "redirect_uri": (redirect_uri or "").strip(),
                        "code": (code or "").strip(),
                    },
                )
            except httpx.HTTPError as exc:
                raise ProblemException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    title="Bad Gateway",
                    detail=f"Failed to exchange authorization code with Facebook: {exc}",
                ) from exc

            if token_resp.status_code != 200:
                err_detail = "Facebook authorization code exchange failed."
                try:
                    err_obj = token_resp.json().get("error", {})
                    if isinstance(err_obj, dict) and err_obj.get("message"):
                        err_detail = str(err_obj["message"])
                except ValueError:
                    pass
                raise ProblemException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    title="Unauthorized",
                    detail=err_detail,
                )

            resolved_token = str(token_resp.json().get("access_token") or "").strip()
            if not resolved_token:
                raise ProblemException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    title="Unauthorized",
                    detail="Facebook did not return an access token.",
                )

        try:
            me_resp = await client.get(
                FACEBOOK_ME_URL,
                params={
                    "fields": "id,name,email,picture.type(large)",
                    "access_token": resolved_token,
                },
            )
        except httpx.HTTPError as exc:
            raise ProblemException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                title="Bad Gateway",
                detail=f"Failed to fetch user profile from Facebook Graph API: {exc}",
            ) from exc

        if me_resp.status_code != 200:
            err_detail = "Failed to fetch Facebook user profile."
            try:
                err_obj = me_resp.json().get("error", {})
                if isinstance(err_obj, dict) and err_obj.get("message"):
                    err_detail = str(err_obj["message"])
            except ValueError:
                pass
            raise ProblemException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                title="Unauthorized",
                detail=err_detail,
            )

        me = me_resp.json()

    fb_id = str(me.get("id") or "").strip()
    email = str(me.get("email") or "").strip().lower()
    name = str(me.get("name") or "").strip()
    picture_url = None
    picture_obj = me.get("picture")
    if isinstance(picture_obj, dict):
        picture_data = picture_obj.get("data")
        if isinstance(picture_data, dict):
            picture_url = _normalize_avatar(picture_data.get("url"))

    if not fb_id:
        raise ProblemException(
            status_code=status.HTTP_400_BAD_REQUEST,
            title="Bad Request",
            detail="Facebook profile response did not include a valid user ID.",
        )

    if not email:
        raise ProblemException(
            status_code=status.HTTP_400_BAD_REQUEST,
            title="Email Permission Required",
            detail=(
                "Facebook did not provide an email address for this account. "
                "Please grant email access or sign in with email and password."
            ),
        )

    return OAuthUserProfile(
        provider=AuthProvider.FACEBOOK,
        provider_user_id=fb_id,
        email=email,
        full_name=name or email.split("@", 1)[0],
        avatar_url=picture_url,
        email_verified=True,
    )
