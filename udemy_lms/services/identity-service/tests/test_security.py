import uuid
from datetime import UTC, datetime, timedelta

import jwt
import pytest

from app.core import security
from app.core.config import Settings
from app.core.exceptions import ProblemException
from app.core.internal_auth import require_internal_token

USER = uuid.uuid4()
IDENTITY = (USER, "a@example.com", "STUDENT")


def settings(**changes) -> Settings:
    return Settings(_env_file=None, app_env="development", **changes)


@pytest.fixture(autouse=True)
def default_settings(monkeypatch):
    monkeypatch.setattr(security, "get_settings", settings)


def refused(decode, token: str) -> str:
    with pytest.raises(ProblemException) as error:
        decode(token)
    assert error.value.status_code == 401
    return error.value.detail


def test_each_token_opens_with_its_own_decoder():
    access = security.decode_access_token(security.create_access_token(*IDENTITY))
    assert (access["sub"], access["role"], access["type"]) == (str(USER), "STUDENT", "access")
    token, jti, ttl = security.create_refresh_token(*IDENTITY)
    refresh = security.decode_refresh_token(token)
    assert (refresh["jti"], refresh["exp"] - refresh["iat"]) == (jti, ttl)


def test_tokens_cannot_be_swapped():
    refused(security.decode_access_token, security.create_refresh_token(*IDENTITY)[0])
    refused(security.decode_refresh_token, security.create_access_token(*IDENTITY))


def test_type_is_checked_even_if_both_secrets_are_the_same(monkeypatch):
    same = "s" * 40
    monkeypatch.setattr(
        security, "get_settings", lambda: settings(jwt_access_secret=same, jwt_refresh_secret=same)
    )
    refresh, access = security.create_refresh_token(*IDENTITY)[0], security.create_access_token(*IDENTITY)
    assert "claims" in refused(security.decode_access_token, refresh)
    assert "claims" in refused(security.decode_refresh_token, access)


def test_expired_tokens(monkeypatch):
    monkeypatch.setattr(Settings, "access_ttl_seconds", property(lambda _: -10))
    monkeypatch.setattr(Settings, "refresh_ttl_seconds", property(lambda _: -10))
    access, refresh = security.create_access_token(*IDENTITY), security.create_refresh_token(*IDENTITY)[0]
    assert "expired" in refused(security.decode_access_token, access)
    assert "expired" in refused(security.decode_refresh_token, refresh)


def test_tampered_signature():
    head, body, signature = security.create_access_token(*IDENTITY).split(".")
    changed = ("A" if signature[0] != "A" else "B") + signature[1:]
    refused(security.decode_access_token, f"{head}.{body}.{changed}")


def test_tampered_role():
    head, _, signature = security.create_access_token(*IDENTITY).split(".")
    forged = security.create_access_token(USER, "a@example.com", "ADMIN").split(".")[1]
    refused(security.decode_access_token, f"{head}.{forged}.{signature}")


@pytest.mark.parametrize(("secret", "algorithm"), [("", "none"), ("another-secret-" * 3, "HS256")])
def test_unsigned_or_foreign_tokens(secret, algorithm):
    claims = {"sub": str(USER), "type": "access", "exp": datetime.now(UTC) + timedelta(hours=1)}
    refused(security.decode_access_token, jwt.encode(claims, secret, algorithm=algorithm))


def test_passwords():
    hashed = security.hash_password("Learn123!")
    assert security.verify_password("Learn123!", hashed)
    assert not security.verify_password("learn123!", hashed)
    assert not security.verify_password("Learn123!", None)


def test_internal_token():
    require_internal_token(Settings().internal_api_token)
    for wrong in (None, "", "wrong", "ខុស"):
        refused(require_internal_token, wrong)
