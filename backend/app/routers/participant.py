"""Авторизация участника и его личный кабинет.

Зачем: аккаунт создаётся вместе с заявкой, поэтому участник сразу авторизован.
Он видит только собственную заявку; сессии и cookie отдельны от организаторов
и кураторов.
"""

import hmac
from datetime import UTC, date, datetime
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Response, status
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import selectinload

from app.config import settings
from app.db import DbSession
from app.models.application import Application, ApplicationStatus
from app.models.participant import ParticipantAccount, ParticipantSession
from app.models.team import Team
from app.participant_cookies import clear_participant_cookies, set_participant_cookies
from app.security import (
    create_participant_session,
    find_active_participant_session,
    hash_password,
    hash_token,
    verify_dummy_password,
    verify_password,
)

router = APIRouter(prefix="/api/participant", tags=["participant"])

INVALID_CREDENTIALS = "Неверный логин или пароль"
UNAUTHORIZED = "Требуется авторизация участника"
INVALID_CSRF = "Неверный CSRF-токен"
APPLICATION_NOT_FOUND = "Заявка не найдена"

Password = Annotated[str, StringConstraints(min_length=8, max_length=1024)]
Login = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class ParticipantLoginRequest(BaseModel):
    """Логин и пароль участника."""

    login: Login
    password: Annotated[str, StringConstraints(min_length=1, max_length=1024)]


class ParticipantPublic(BaseModel):
    """Публичные данные участника."""

    id: int
    login: str
    full_name: str


class ParticipantConsentData(BaseModel):
    """Собственные согласия участника."""

    model_config = ConfigDict(from_attributes=True)

    consent_school: bool
    consent_responsibility: bool
    consent_refund: bool


class ParticipantTeamInfo(BaseModel):
    """Команда участника."""

    id: int
    name: str


class ParticipantCuratorInfo(BaseModel):
    """Куратор команды участника."""

    display_name: str


class ParticipantApplicationDetail(BaseModel):
    """Собственная заявка участника без чужих данных."""

    id: int
    full_name: str
    birth_date: date
    age: int
    course: str
    telegram: str
    vk: str | None
    organizations: str | None
    source: str | None
    motivation: str
    facts: str
    meme: str | None
    visited: str
    fee: str
    health: str
    health_details: str | None
    created_at: datetime
    status: ApplicationStatus
    last_status_changed_at: datetime | None
    team: ParticipantTeamInfo | None
    curator: ParticipantCuratorInfo | None
    consents: ParticipantConsentData | None


class ChangePasswordRequest(BaseModel):
    """Смена пароля с подтверждением текущего."""

    current_password: Annotated[str, StringConstraints(min_length=1, max_length=1024)]
    new_password: Password


class StatusResponse(BaseModel):
    """Подтверждение операции."""

    status: str = "ok"


def _unauthorized() -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=UNAUTHORIZED)


def get_current_participant_session(
    db: DbSession,
    session_token: Annotated[
        str | None, Cookie(alias=settings.participant_session_cookie_name)
    ] = None,
) -> ParticipantSession:
    """Вернуть действующую сессию участника из отдельной cookie или 401."""
    if not session_token:
        raise _unauthorized()
    session = find_active_participant_session(db, session_token)
    if session is None:
        raise _unauthorized()
    return session


def get_current_participant(
    session: Annotated[ParticipantSession, Depends(get_current_participant_session)],
) -> ParticipantAccount:
    """Переиспользуемая зависимость для API участника."""
    return session.participant


def require_participant_csrf(
    session: Annotated[ParticipantSession, Depends(get_current_participant_session)],
    csrf_token: Annotated[str | None, Header(alias="X-CSRF-Token")] = None,
) -> ParticipantSession:
    """Проверить CSRF участника для изменяющего запроса."""
    if not csrf_token or not hmac.compare_digest(hash_token(csrf_token), session.csrf_token_hash):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=INVALID_CSRF)
    return session


def _public(participant: ParticipantAccount) -> ParticipantPublic:
    return ParticipantPublic(
        id=participant.id,
        login=participant.login,
        full_name=participant.application.full_name,
    )


@router.post("/auth/login", response_model=ParticipantPublic)
def login(data: ParticipantLoginRequest, response: Response, db: DbSession) -> ParticipantPublic:
    """Войти в личный кабинет участника по логину и паролю."""
    participant = db.execute(
        select(ParticipantAccount)
        .where(ParticipantAccount.login == data.login)
        .options(selectinload(ParticipantAccount.application))
    ).scalar_one_or_none()
    if participant is None:
        verify_dummy_password(data.password)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=INVALID_CREDENTIALS)
    if not verify_password(data.password, participant.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=INVALID_CREDENTIALS)
    if not participant.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=INVALID_CREDENTIALS)

    public = _public(participant)
    try:
        _, token, csrf_token = create_participant_session(db, participant)
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Не удалось выполнить вход. Попробуйте позже.",
        ) from None
    set_participant_cookies(response, token, csrf_token)
    return public


@router.get("/auth/me", response_model=ParticipantPublic)
def me(
    participant: Annotated[ParticipantAccount, Depends(get_current_participant)],
) -> ParticipantPublic:
    """Вернуть текущего участника."""
    return _public(participant)


@router.post("/auth/logout", response_model=StatusResponse)
def logout(
    response: Response,
    session: Annotated[ParticipantSession, Depends(require_participant_csrf)],
    db: DbSession,
) -> StatusResponse:
    """Отозвать сессию участника и удалить cookie."""
    session.revoked_at = datetime.now(UTC).replace(tzinfo=None)
    db.commit()
    clear_participant_cookies(response)
    return StatusResponse()


@router.post("/auth/change-password", response_model=StatusResponse)
def change_password(
    data: ChangePasswordRequest,
    session: Annotated[ParticipantSession, Depends(require_participant_csrf)],
    db: DbSession,
) -> StatusResponse:
    """Сменить пароль, проверив текущий, и отозвать другие сессии."""
    participant = session.participant
    if not verify_password(data.current_password, participant.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Текущий пароль неверен",
        )
    participant.password_hash = hash_password(data.new_password)
    now = datetime.now(UTC).replace(tzinfo=None)
    db.execute(
        update(ParticipantSession)
        .where(
            ParticipantSession.participant_id == participant.id,
            ParticipantSession.id != session.id,
            ParticipantSession.revoked_at.is_(None),
        )
        .values(revoked_at=now)
    )
    db.commit()
    return StatusResponse()


@router.get("/me/application", response_model=ParticipantApplicationDetail)
def my_application(
    participant: Annotated[ParticipantAccount, Depends(get_current_participant)],
    db: DbSession,
) -> ParticipantApplicationDetail:
    """Вернуть только заявку, привязанную к текущему аккаунту."""
    application = db.execute(
        select(Application)
        .where(Application.id == participant.application_id)
        .options(
            selectinload(Application.consents),
            selectinload(Application.history),
            selectinload(Application.team).selectinload(Team.curator),
        )
    ).scalar_one_or_none()
    if application is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=APPLICATION_NOT_FOUND)

    history = sorted(
        application.history,
        key=lambda item: (item.changed_at, item.id),
        reverse=True,
    )
    team = application.team
    return ParticipantApplicationDetail(
        id=application.id,
        full_name=application.full_name,
        birth_date=application.birth_date,
        age=application.age,
        course=application.course,
        telegram=application.telegram,
        vk=application.vk,
        organizations=application.organizations,
        source=application.source,
        motivation=application.motivation,
        facts=application.facts,
        meme=application.meme,
        visited=application.visited,
        fee=application.fee,
        health=application.health,
        health_details=application.health_details,
        created_at=application.created_at,
        status=ApplicationStatus(application.status),
        last_status_changed_at=history[0].changed_at if history else None,
        team=ParticipantTeamInfo(id=team.id, name=team.name) if team else None,
        curator=(
            ParticipantCuratorInfo(display_name=team.curator.display_name)
            if team and team.curator
            else None
        ),
        consents=(
            ParticipantConsentData.model_validate(application.consents)
            if application.consents
            else None
        ),
    )
