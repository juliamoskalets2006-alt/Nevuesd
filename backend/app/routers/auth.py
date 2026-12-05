"""API авторизации организаторов.

Зачем: вход в панель управления заявками. Сессия — непрозрачный токен в HttpOnly
cookie, в БД только его хеш. Изменяющие запросы требуют CSRF-заголовок, а ошибки
входа не раскрывают, существует ли логин.
"""

import hmac
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Response, status
from pydantic import BaseModel, StringConstraints
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from app.config import settings
from app.db import DbSession
from app.models.organizer import Organizer, OrganizerSession
from app.security import (
    create_session,
    find_active_session,
    hash_token,
    verify_dummy_password,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])

INVALID_CREDENTIALS = "Неверный логин или пароль"
UNAUTHORIZED = "Требуется авторизация"
INVALID_CSRF = "Неверный CSRF-токен"


class LoginRequest(BaseModel):
    """Логин и пароль организатора."""

    login: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    password: Annotated[str, StringConstraints(min_length=1, max_length=1024)]


class OrganizerPublic(BaseModel):
    """Безопасные данные организатора: без хеша пароля и служебных полей."""

    id: int
    login: str


class StatusResponse(BaseModel):
    """Подтверждение успешного выхода."""

    status: str = "ok"


def _unauthorized() -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=UNAUTHORIZED)


def get_current_session(
    db: DbSession,
    session_token: Annotated[str | None, Cookie(alias=settings.session_cookie_name)] = None,
) -> OrganizerSession:
    """Вернуть действующую сессию из cookie или 401."""
    if not session_token:
        raise _unauthorized()
    session = find_active_session(db, session_token)
    if session is None:
        raise _unauthorized()
    return session


def get_current_organizer(
    session: Annotated[OrganizerSession, Depends(get_current_session)],
) -> Organizer:
    """Переиспользуемая зависимость для защиты будущих API организаторов."""
    return session.organizer


def require_csrf(
    session: Annotated[OrganizerSession, Depends(get_current_session)],
    csrf_token: Annotated[str | None, Header(alias="X-CSRF-Token")] = None,
) -> OrganizerSession:
    """Проверить CSRF-токен для изменяющего запроса или вернуть 403."""
    if not csrf_token or not hmac.compare_digest(hash_token(csrf_token), session.csrf_token_hash):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=INVALID_CSRF)
    return session


def _set_auth_cookies(response: Response, token: str, csrf_token: str) -> None:
    """Поставить HttpOnly-сессию и читаемую CSRF-cookie с общим сроком жизни."""
    response.set_cookie(
        key=settings.session_cookie_name,
        value=token,
        max_age=settings.session_ttl_seconds,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite=settings.session_cookie_samesite,
        path=settings.session_cookie_path,
    )
    response.set_cookie(
        key=settings.csrf_cookie_name,
        value=csrf_token,
        max_age=settings.session_ttl_seconds,
        httponly=False,
        secure=settings.session_cookie_secure,
        samesite=settings.session_cookie_samesite,
        path=settings.csrf_cookie_path,
    )


def _clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(
        key=settings.session_cookie_name,
        path=settings.session_cookie_path,
        secure=settings.session_cookie_secure,
        httponly=True,
        samesite=settings.session_cookie_samesite,
    )
    response.delete_cookie(
        key=settings.csrf_cookie_name,
        path=settings.csrf_cookie_path,
        secure=settings.session_cookie_secure,
        httponly=False,
        samesite=settings.session_cookie_samesite,
    )


@router.post("/login", response_model=OrganizerPublic)
def login(data: LoginRequest, response: Response, db: DbSession) -> OrganizerPublic:
    """Проверить учётные данные и создать серверную сессию."""
    organizer = db.execute(
        select(Organizer).where(Organizer.login == data.login)
    ).scalar_one_or_none()
    if organizer is None:
        verify_dummy_password(data.password)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=INVALID_CREDENTIALS)
    # AI: пароль проверяем до is_active: неактивная учётка должна отвечать так же,
    # как неверный пароль, и не отличаться по времени ответа.
    if not verify_password(data.password, organizer.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=INVALID_CREDENTIALS)
    if not organizer.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=INVALID_CREDENTIALS)

    organizer_id = organizer.id
    organizer_login = organizer.login
    try:
        _, token, csrf_token = create_session(db, organizer)
        db.commit()
    except SQLAlchemyError:
        # AI: как и при приёме заявки, не отдаём клиенту текст ошибки БД.
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Не удалось выполнить вход. Попробуйте позже.",
        ) from None
    _set_auth_cookies(response, token, csrf_token)
    return OrganizerPublic(id=organizer_id, login=organizer_login)


@router.get("/me", response_model=OrganizerPublic)
def me(
    organizer: Annotated[Organizer, Depends(get_current_organizer)],
) -> OrganizerPublic:
    """Вернуть текущего авторизованного организатора."""
    return OrganizerPublic(id=organizer.id, login=organizer.login)


@router.post("/logout", response_model=StatusResponse)
def logout(
    response: Response,
    session: Annotated[OrganizerSession, Depends(require_csrf)],
    db: DbSession,
) -> StatusResponse:
    """Отозвать текущую сессию и удалить обе cookie."""
    session.revoked_at = datetime.now(UTC).replace(tzinfo=None)
    db.commit()
    _clear_auth_cookies(response)
    return StatusResponse()
