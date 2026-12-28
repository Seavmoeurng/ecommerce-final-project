from functools import lru_cache
from typing import Literal, Self

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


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
    service_name: str = "catalog-service"
    port: int = 8002
    database_url: str = "postgresql://udemy_admin:udemy_secret_pass@postgres:5432/catalog_db"
    redis_url: str = "redis://:redis_secret_pass@redis:6379/1"
    rabbitmq_url: str = "amqp://udemy_mq:udemy_mq_pass@rabbitmq:5672/"
    jwt_access_secret: str = "dev_jwt_access_secret_change_in_prod_32chars"
    jwt_algorithm: str = "HS256"
    internal_api_token: str = "dev_internal_api_token_change_in_prod_32chars"
    identity_service_url: str = "http://identity-service:8001"
    learning_service_url: str = "http://learning-engagement-service:8004"
    media_grpc_addr: str = "media-worker-service:8005"

    @model_validator(mode="after")
    def refuse_unsafe_production(self) -> Self:
        """The defaults suit a laptop demo. Production must not start with them."""
        if self.app_env != "production":
            return self
        problems = [
            f"{name.upper()} must be a random value of at least {MIN_SECRET_BYTES} bytes"
            for name in ("jwt_access_secret", "internal_api_token")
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


@lru_cache
def get_settings() -> Settings:
    return Settings()
