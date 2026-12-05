"""Установка и удаление cookie участника.

Зачем: и приём анкеты, и отдельный login/logout должны использовать одинаковые
имена, Path, HttpOnly и SameSite. Cookie ставятся только после успешного commit.
"""

from fastapi import Response

from app.config import settings


def set_participant_cookies(response: Response, token: str, csrf_token: str) -> None:
    """Поставить HttpOnly-сессию и читаемую CSRF-cookie участника."""
    response.set_cookie(
        key=settings.participant_session_cookie_name,
        value=token,
        max_age=settings.session_ttl_seconds,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite=settings.session_cookie_samesite,
        path=settings.participant_session_cookie_path,
    )
    response.set_cookie(
        key=settings.participant_csrf_cookie_name,
        value=csrf_token,
        max_age=settings.session_ttl_seconds,
        httponly=False,
        secure=settings.session_cookie_secure,
        samesite=settings.session_cookie_samesite,
        path=settings.participant_csrf_cookie_path,
    )


def clear_participant_cookies(response: Response) -> None:
    """Удалить обе cookie участника."""
    response.delete_cookie(
        key=settings.participant_session_cookie_name,
        path=settings.participant_session_cookie_path,
        secure=settings.session_cookie_secure,
        httponly=True,
        samesite=settings.session_cookie_samesite,
    )
    response.delete_cookie(
        key=settings.participant_csrf_cookie_name,
        path=settings.participant_csrf_cookie_path,
        secure=settings.session_cookie_secure,
        httponly=False,
        samesite=settings.session_cookie_samesite,
    )
