"""Настройки приложения из переменных окружения.

Зачем: адрес базы и прочие параметры разные на компьютере разработчика, в тестах
и на сервере, поэтому в коде их нет. Значения приходят из окружения: их задаёт
docker compose, а при запуске без него — файл .env рядом с проектом.
"""

from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Все настройки приложения в одном месте."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # AI: значения по умолчанию нет намеренно. Забыли задать DATABASE_URL —
    # приложение падает при старте с понятной ошибкой, а не подключается к чужой базе.
    database_url: str

    # AI: localhost по HTTP работает с Secure=false. На сервере включается
    # переменной SESSION_COOKIE_SECURE=true, код при этом не меняется.
    session_ttl_seconds: int = 12 * 60 * 60
    session_cookie_name: str = "organizer_session"
    session_cookie_path: str = "/api"
    session_cookie_secure: bool = False
    session_cookie_samesite: Literal["lax", "strict", "none"] = "lax"

    # AI: CSRF-cookie должна быть читаема фронтом, поэтому Path=/ и HttpOnly=False.
    # Сам токен в БД лежит только хешем и сверяется с заголовком X-CSRF-Token.
    csrf_cookie_name: str = "organizer_csrf"
    csrf_cookie_path: str = "/"

    # AI: у куратора отдельные cookie и CSRF. Одинаковые имена позволили бы
    # организаторской сессии случайно пройти проверку куратора.
    curator_session_cookie_name: str = "curator_session"
    curator_session_cookie_path: str = "/api"
    curator_csrf_cookie_name: str = "curator_csrf"
    curator_csrf_cookie_path: str = "/"

    # AI: участник — третий независимый тип сессии.
    participant_session_cookie_name: str = "participant_session"
    participant_session_cookie_path: str = "/api"
    participant_csrf_cookie_name: str = "participant_csrf"
    participant_csrf_cookie_path: str = "/"

    @model_validator(mode="after")
    def _same_site_none_requires_secure(self) -> "Settings":
        """Браузер отбросит SameSite=None без Secure — падаем на старте, а не молча."""
        if self.session_cookie_samesite == "none" and not self.session_cookie_secure:
            raise ValueError("SameSite=None требует SESSION_COOKIE_SECURE=true")
        return self


settings = Settings()
