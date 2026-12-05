"""Авторизация куратора и его кабинет.

Зачем: куратор — отдельный тип пользователя с отдельными cookie и сессиями.
Он видит только назначенную ему команду и базовые поля участников; организаторские
API и полные анкеты для него недоступны.
"""

import hmac
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Response, status
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import selectinload

from app.config import settings
from app.db import DbSession
from app.models.curator import Curator, CuratorSession
from app.models.team import Team
from app.security import (
    create_curator_session,
    find_active_curator_session,
    hash_token,
    verify_dummy_password,
    verify_password,
)

router = APIRouter(prefix="/api/curator", tags=["curator"])

INVALID_CREDENTIALS = "Неверный логин или пароль"
UNAUTHORIZED = "Требуется авторизация куратора"
INVALID_CSRF = "Неверный CSRF-токен"
TEAM_NOT_FOUND = "Команда не найдена"


class CuratorLoginRequest(BaseModel):
    """Логин и пароль куратора."""

    login: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    password: Annotated[str, StringConstraints(min_length=1, max_length=1024)]


class CuratorPublic(BaseModel):
    """Публичные данные куратора без пароля и хеша."""

    id: int
    login: str
    display_name: str


class StatusResponse(BaseModel):
    """Подтверждение выхода."""

    status: str = "ok"


class CuratorTeamSummary(BaseModel):
    """Назначенная куратору команда в списке."""

    id: int
    name: str
    created_at: datetime
    member_count: int


class CuratorTeamList(BaseModel):
    """Список из нуля или одной команды куратора."""

    items: list[CuratorTeamSummary]


class CuratorTeamMember(BaseModel):
    """Поля участника, достаточные куратору для знакомства и связи."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    course: str
    age: int
    telegram: str
    vk: str | None
    facts: str


class CuratorTeamDetail(BaseModel):
    """Команда куратора и её участники."""

    id: int
    name: str
    created_at: datetime
    member_count: int
    members: list[CuratorTeamMember]


def _unauthorized() -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=UNAUTHORIZED)


def get_current_curator_session(
    db: DbSession,
    session_token: Annotated[str | None, Cookie(alias=settings.curator_session_cookie_name)] = None,
) -> CuratorSession:
    """Вернуть действующую сессию куратора из отдельной cookie или 401."""
    if not session_token:
        raise _unauthorized()
    session = find_active_curator_session(db, session_token)
    if session is None:
        raise _unauthorized()
    return session


def get_current_curator(
    session: Annotated[CuratorSession, Depends(get_current_curator_session)],
) -> Curator:
    """Переиспользуемая зависимость для API куратора."""
    return session.curator


def require_curator_csrf(
    session: Annotated[CuratorSession, Depends(get_current_curator_session)],
    csrf_token: Annotated[str | None, Header(alias="X-CSRF-Token")] = None,
) -> CuratorSession:
    """Проверить CSRF куратора для изменяющего запроса."""
    if not csrf_token or not hmac.compare_digest(hash_token(csrf_token), session.csrf_token_hash):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=INVALID_CSRF)
    return session


def _set_auth_cookies(response: Response, token: str, csrf_token: str) -> None:
    response.set_cookie(
        key=settings.curator_session_cookie_name,
        value=token,
        max_age=settings.session_ttl_seconds,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite=settings.session_cookie_samesite,
        path=settings.curator_session_cookie_path,
    )
    response.set_cookie(
        key=settings.curator_csrf_cookie_name,
        value=csrf_token,
        max_age=settings.session_ttl_seconds,
        httponly=False,
        secure=settings.session_cookie_secure,
        samesite=settings.session_cookie_samesite,
        path=settings.curator_csrf_cookie_path,
    )


def _clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(
        key=settings.curator_session_cookie_name,
        path=settings.curator_session_cookie_path,
        secure=settings.session_cookie_secure,
        httponly=True,
        samesite=settings.session_cookie_samesite,
    )
    response.delete_cookie(
        key=settings.curator_csrf_cookie_name,
        path=settings.curator_csrf_cookie_path,
        secure=settings.session_cookie_secure,
        httponly=False,
        samesite=settings.session_cookie_samesite,
    )


@router.post("/auth/login", response_model=CuratorPublic)
def login(data: CuratorLoginRequest, response: Response, db: DbSession) -> CuratorPublic:
    """Проверить куратора и создать отдельную серверную сессию."""
    curator = db.execute(select(Curator).where(Curator.login == data.login)).scalar_one_or_none()
    if curator is None:
        verify_dummy_password(data.password)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=INVALID_CREDENTIALS)
    if not verify_password(data.password, curator.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=INVALID_CREDENTIALS)
    if not curator.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=INVALID_CREDENTIALS)

    curator_id = curator.id
    curator_login = curator.login
    display_name = curator.display_name
    try:
        _, token, csrf_token = create_curator_session(db, curator)
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Не удалось выполнить вход. Попробуйте позже.",
        ) from None
    _set_auth_cookies(response, token, csrf_token)
    return CuratorPublic(id=curator_id, login=curator_login, display_name=display_name)


@router.get("/auth/me", response_model=CuratorPublic)
def me(
    curator: Annotated[Curator, Depends(get_current_curator)],
) -> CuratorPublic:
    """Вернуть текущего куратора."""
    return CuratorPublic(id=curator.id, login=curator.login, display_name=curator.display_name)


@router.post("/auth/logout", response_model=StatusResponse)
def logout(
    response: Response,
    session: Annotated[CuratorSession, Depends(require_curator_csrf)],
    db: DbSession,
) -> StatusResponse:
    """Отозвать сессию куратора и удалить его cookie."""
    session.revoked_at = datetime.now(UTC).replace(tzinfo=None)
    db.commit()
    _clear_auth_cookies(response)
    return StatusResponse()


@router.get("/teams", response_model=CuratorTeamList)
def my_teams(
    curator: Annotated[Curator, Depends(get_current_curator)],
    db: DbSession,
) -> CuratorTeamList:
    """Вернуть только команду, назначенную текущему куратору."""
    teams = (
        db.execute(
            select(Team).where(Team.curator_id == curator.id).options(selectinload(Team.members))
        )
        .scalars()
        .all()
    )
    return CuratorTeamList(
        items=[
            CuratorTeamSummary(
                id=team.id,
                name=team.name,
                created_at=team.created_at,
                member_count=len(team.members),
            )
            for team in teams
        ]
    )


@router.get("/teams/{team_id}", response_model=CuratorTeamDetail)
def my_team(
    team_id: int,
    curator: Annotated[Curator, Depends(get_current_curator)],
    db: DbSession,
) -> CuratorTeamDetail:
    """Вернуть команду только если она назначена текущему куратору."""
    team = db.execute(
        select(Team)
        .where(Team.id == team_id, Team.curator_id == curator.id)
        .options(selectinload(Team.members))
    ).scalar_one_or_none()
    if team is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=TEAM_NOT_FOUND)

    members = sorted(team.members, key=lambda application: application.full_name)
    return CuratorTeamDetail(
        id=team.id,
        name=team.name,
        created_at=team.created_at,
        member_count=len(members),
        members=[CuratorTeamMember.model_validate(member) for member in members],
    )
