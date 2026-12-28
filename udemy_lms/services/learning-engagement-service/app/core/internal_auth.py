"""Protects /api/v1/internal routes. They are for other services only."""

import hmac

from fastapi import Header, status

from app.core.config import get_settings
from app.core.exceptions import ProblemException


def require_internal_token(x_internal_token: str | None = Header(default=None)) -> None:
    expected = get_settings().internal_api_token
    # Bytes: compare_digest refuses text with non-ASCII characters.
    if not hmac.compare_digest((x_internal_token or "").encode(), expected.encode()):
        raise ProblemException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            title="Unauthorized",
            detail="Missing or invalid internal service token.",
        )


def internal_headers() -> dict[str, str]:
    return {"X-Internal-Token": get_settings().internal_api_token}
