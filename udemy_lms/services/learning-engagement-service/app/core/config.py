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
    service_name: str = "learning-engagement-service"
    port: int = 8004
    database_url: str = "postgresql://udemy_admin:udemy_secret_pass@postgres:5432/learning_db"
    redis_url: str = "redis://:redis_secret_pass@redis:6379/3"
    rabbitmq_url: str = "amqp://udemy_mq:udemy_mq_pass@rabbitmq:5672/"
    catalog_service_url: str = "http://catalog-service:8002"
    identity_service_url: str = "http://identity-service:8001"
    media_grpc_addr: str = "media-worker-service:8005"
    minio_endpoint: str = "http://minio:9000"
    minio_public_endpoint: str = "http://localhost:9000"
    minio_access_key: str = "minioadmin"
    minio_secret_key: str = "minioadmin123"
    minio_bucket_certificates: str = "certificates"
    jwt_access_secret: str = "dev_jwt_access_secret_change_in_prod_32chars"
    jwt_algorithm: str = "HS256"
    internal_api_token: str = "dev_internal_api_token_change_in_prod_32chars"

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
