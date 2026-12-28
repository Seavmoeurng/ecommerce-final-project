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
    service_name: str = "order-payment-service"
    port: int = 8003
    database_url: str = "postgresql://udemy_admin:udemy_secret_pass@postgres:5432/order_db"
    redis_url: str = "redis://:redis_secret_pass@redis:6379/2"
    rabbitmq_url: str = "amqp://udemy_mq:udemy_mq_pass@rabbitmq:5672/"
    catalog_service_url: str = "http://catalog-service:8002"
    jwt_access_secret: str = "dev_jwt_access_secret_change_in_prod_32chars"
    jwt_algorithm: str = "HS256"
    internal_api_token: str = "dev_internal_api_token_change_in_prod_32chars"
    stripe_secret_key: str = ""
    stripe_webhook_secret: str = ""
    payment_sandbox_mode: bool = True
    # KHQR: "simulated" (no money moves), "live" (real Bakong payments) or "off".
    khqr_mode: str = "simulated"
    bakong_account_id: str = ""
    bakong_api_token: str = ""
    bakong_api_url: str = "https://api-bakong.nbc.gov.kh"
    khqr_merchant_name: str = "Udemy LMS"
    khqr_merchant_city: str = "Phnom Penh"
    khqr_expiry_minutes: int = 10
    refund_window_days: int = 30
    frontend_url: str = "http://localhost:3000"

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
        if self.payment_sandbox_mode:
            problems.append("PAYMENT_SANDBOX_MODE must be false")
        if self.khqr_mode.strip().lower() == "simulated":
            problems.append("KHQR_MODE must be live or off")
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
    def has_live_stripe_key(self) -> bool:
        key = self.stripe_secret_key.strip()
        return key.startswith("sk_") and "placeholder" not in key.lower()

    @property
    def active_khqr_mode(self) -> str:
        """The KHQR mode that can really run. Incomplete live settings switch KHQR off."""
        mode = self.khqr_mode.strip().lower()
        if mode == "live":
            ready = "@" in self.bakong_account_id and bool(self.bakong_api_token.strip())
            return "live" if ready else "off"
        if mode == "simulated" and self.payment_sandbox_mode:
            return "simulated"
        return "off"

    @property
    def has_live_webhook_secret(self) -> bool:
        sec = self.stripe_webhook_secret.strip()
        return sec.startswith("whsec_") and "placeholder" not in sec.lower()


@lru_cache
def get_settings() -> Settings:
    return Settings()
