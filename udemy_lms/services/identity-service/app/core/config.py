from functools import lru_cache
from typing import Literal, Self

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def parse_ttl_seconds(value: str | int, default: int) -> int:
    """Convert duration strings like '15m', '7d', '1h', or '300' into seconds."""
    if isinstance(value, int):
        return value
    raw = value.strip().lower()
    if not raw:
        return default
    if raw.isdigit():
        return int(raw)
    unit = raw[-1]
    num = raw[:-1]
    if not num.isdigit():
        return default
    amount = int(num)
    multipliers = {"s": 1, "m": 60, "h": 3600, "d": 86400}
    return amount * multipliers.get(unit, 1)


MIN_SECRET_BYTES = 32


def is_weak_secret(value: str) -> bool:
    lowered = value.lower()
    return (
        "dev_" in lowered
        or "placeholder" in lowered
        or len(value.strip().encode("utf-8")) < MIN_SECRET_BYTES
    )


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore",
        # A failed check must not print the secrets into the logs.
        hide_input_in_errors=True,
    )

    app_env: Literal["development", "production"] = "development"
    service_name: str = "identity-service"
    port: int = 8001
    database_url: str = "postgresql://udemy_admin:udemy_secret_pass@postgres:5432/identity_db"
    redis_url: str = "redis://:redis_secret_pass@redis:6379/0"
    rabbitmq_url: str = "amqp://udemy_mq:udemy_mq_pass@rabbitmq:5672/"
    jwt_access_secret: str = "dev_jwt_access_secret_change_in_prod_32chars"
    jwt_refresh_secret: str = "dev_jwt_refresh_secret_change_in_prod_32chars"
    jwt_access_ttl: str = "15m"
    jwt_refresh_ttl: str = "7d"
    jwt_algorithm: str = "HS256"
    internal_api_token: str = "dev_internal_api_token_change_in_prod_32chars"
    google_client_id: str = ""
    google_client_secret: str = ""
    facebook_app_id: str = ""
    facebook_app_secret: str = ""
    frontend_url: str = "http://localhost:3000"

    @model_validator(mode="after")
    def refuse_unsafe_production(self) -> Self:
        """The defaults suit a laptop demo. Production must not start with them."""
        if self.app_env != "production":
            return self
        problems = [
            f"{name.upper()} must be a random value of at least {MIN_SECRET_BYTES} bytes"
            for name in ("jwt_access_secret", "jwt_refresh_secret", "internal_api_token")
            if is_weak_secret(getattr(self, name))
        ]
        if problems:
            raise ValueError("Unsafe settings for APP_ENV=production: " + "; ".join(problems))
        return self

    @property
    def async_database_url(self) -> str:
        url = self.database_url
        if url.startswith("postgresql+asyncpg://"):
            return url
        if url.startswith("postgresql://"):
            return url.replace("postgresql://", "postgresql+asyncpg://", 1)
        if url.startswith("postgres://"):
            return url.replace("postgres://", "postgresql+asyncpg://", 1)
        return url

    @property
    def access_ttl_seconds(self) -> int:
        return parse_ttl_seconds(self.jwt_access_ttl, 900)

    @property
    def refresh_ttl_seconds(self) -> int:
        return parse_ttl_seconds(self.jwt_refresh_ttl, 604800)


@lru_cache
def get_settings() -> Settings:
    return Settings()
