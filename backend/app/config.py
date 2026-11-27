from functools import lru_cache

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_SECRET = "dev-only-secret-change-me-0123456789abcdef"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    env: str = "dev"  # dev | prod: в prod слабый SECRET_KEY не даст запуститься
    database_url: str = "sqlite:///./crm.db"
    secret_key: str = DEFAULT_SECRET
    access_token_minutes: int = 15
    refresh_token_days: int = 14
    reset_token_minutes: int = 30
    cookie_secure: bool = False  # true при работе по HTTPS
    cors_origins: str = "http://localhost:5173,http://localhost:8080"
    app_url: str = "http://localhost:5173"  # база ссылки сброса пароля
    bcrypt_rounds: int = 12
    login_max_attempts: int = 5
    login_window_seconds: int = 300
    trust_proxy: bool = False  # доверять X-Forwarded-For (только за своим reverse proxy)
    allow_private_webhooks: bool = False  # true только для локальной отладки

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @model_validator(mode="after")
    def _check(self):
        if "*" in self.cors_list:
            raise ValueError("CORS_ORIGINS: подстановка * запрещена, перечислите источники явно")
        if self.env == "prod" and (self.secret_key == DEFAULT_SECRET or len(self.secret_key) < 32):
            raise ValueError("В prod нужен SECRET_KEY длиной от 32 символов, не значение по умолчанию")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
