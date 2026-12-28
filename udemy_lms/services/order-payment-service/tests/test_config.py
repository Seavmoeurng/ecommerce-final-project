import pytest
from pydantic import ValidationError

from app.core.config import Settings

STRONG = "9f" * 24
SAFE = {
    "app_env": "production",
    "jwt_access_secret": STRONG,
    "internal_api_token": STRONG,
    "payment_sandbox_mode": False,
    "khqr_mode": "off",
}


def test_development_accepts_the_defaults():
    assert Settings(_env_file=None, app_env="development").payment_sandbox_mode


def test_production_accepts_safe_settings():
    assert Settings(_env_file=None, **SAFE).app_env == "production"


@pytest.mark.parametrize(
    ("changes", "named"),
    [
        ({"jwt_access_secret": "dev_" + STRONG}, "JWT_ACCESS_SECRET"),
        ({"jwt_access_secret": "Placeholder" + STRONG}, "JWT_ACCESS_SECRET"),
        ({"jwt_access_secret": "x" * 31}, "JWT_ACCESS_SECRET"),
        ({"internal_api_token": ""}, "INTERNAL_API_TOKEN"),
        ({"payment_sandbox_mode": True}, "PAYMENT_SANDBOX_MODE"),
        ({"khqr_mode": " Simulated "}, "KHQR_MODE"),
    ],
)
def test_production_refuses_unsafe_settings(changes, named):
    with pytest.raises(ValidationError, match=named) as error:
        Settings(_env_file=None, **(SAFE | changes))
    assert STRONG not in str(error.value)
