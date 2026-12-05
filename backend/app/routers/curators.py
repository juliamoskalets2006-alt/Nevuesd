"""Управление кураторами организатором и назначение их на команды.

Зачем: организатор создаёт учётные записи кураторов и вручную закрепляет каждого
не более чем за одной командой. Пароль задаётся только при создании и никогда
не возвращается; назначение не меняет состав команды и статусы заявок.
"""

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, StringConstraints
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.db import DbSession
from app.models.curator import Curator, CuratorSession
from app.models.organizer import Organizer, OrganizerSession
from app.models.team import Team
from app.routers.auth import get_current_organizer, require_csrf
from app.security import create_curator

router = APIRouter(prefix="/api/organizer", tags=["curators"])

DUPLICATE_LOGIN = "Куратор с таким логином уже существует"
CURATOR_NOT_FOUND = "Куратор не найден"
TEAM_NOT_FOUND = "Команда не найдена"
INACTIVE_CURATOR = "Неактивного куратора нельзя назначить"
CURATOR_BUSY = "Куратор уже назначен на другую команду"
TEAM_BUSY = "У команды уже есть куратор"

Password = Annotated[str, StringConstraints(min_length=8, max_length=1024)]
Login = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
DisplayName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class CuratorCreate(BaseModel):
    """Данные нового куратора; пароль передаётся только здесь."""

    login: Login
    display_name: DisplayName
    password: Password


class CuratorActiveUpdate(BaseModel):
    """Активировать или деактивировать учётную запись."""

    is_active: bool


class CuratorTeamShort(BaseModel):
    """Команда, закреплённая за куратором."""

    id: int
    name: str


class CuratorPublic(BaseModel):
    """Публичные данные куратора без пароля и хеша."""

    id: int
    login: str
    display_name: str
    is_active: bool
    created_at: datetime
    team: CuratorTeamShort | None


class CuratorListResponse(BaseModel):
    """Список кураторов."""

    items: list[CuratorPublic]


class TeamCuratorAssignment(BaseModel):
    """Назначение куратора; null — снять назначение."""

    curator_id: int | None


class TeamCuratorAssignmentResponse(BaseModel):
    """Результат назначения куратора на команду."""

    team_id: int
    curator_id: int | None
    changed: bool


def _team_for_curator(db: DbSession, curator_id: int) -> CuratorTeamShort | None:
    team = db.execute(select(Team).where(Team.curator_id == curator_id)).scalar_one_or_none()
    return CuratorTeamShort(id=team.id, name=team.name) if team else None


def _public(db: DbSession, curator: Curator) -> CuratorPublic:
    return CuratorPublic(
        id=curator.id,
        login=curator.login,
        display_name=curator.display_name,
        is_active=curator.is_active,
        created_at=curator.created_at,
        team=_team_for_curator(db, curator.id),
    )


@router.get("/curators", response_model=CuratorListResponse)
def list_curators(
    _organizer: Annotated[Organizer, Depends(get_current_organizer)],
    db: DbSession,
) -> CuratorListResponse:
    """Список созданных кураторов с назначенной командой."""
    curators = (
        db.execute(select(Curator).order_by(Curator.display_name, Curator.login)).scalars().all()
    )
    return CuratorListResponse(items=[_public(db, curator) for curator in curators])


@router.post(
    "/curators",
    response_model=CuratorPublic,
    status_code=status.HTTP_201_CREATED,
)
def create_curator_account(
    data: CuratorCreate,
    _organizer: Annotated[Organizer, Depends(get_current_organizer)],
    _session: Annotated[OrganizerSession, Depends(require_csrf)],
    db: DbSession,
) -> CuratorPublic:
    """Создать куратора вручную; пароль не возвращается."""
    try:
        curator = create_curator(db, data.login, data.display_name, data.password)
        curator_id = curator.id
        curator_login = curator.login
        display_name = curator.display_name
        is_active = curator.is_active
        created_at = curator.created_at
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=DUPLICATE_LOGIN) from None
    except ValueError as exc:
        db.rollback()
        if "уже существует" in str(exc):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail=DUPLICATE_LOGIN
            ) from None
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Не удалось создать куратора. Попробуйте позже.",
        ) from None

    return CuratorPublic(
        id=curator_id,
        login=curator_login,
        display_name=display_name,
        is_active=is_active,
        created_at=created_at,
        team=None,
    )


@router.patch("/curators/{curator_id}/active", response_model=CuratorPublic)
def set_curator_active(
    curator_id: int,
    data: CuratorActiveUpdate,
    _organizer: Annotated[Organizer, Depends(get_current_organizer)],
    _session: Annotated[OrganizerSession, Depends(require_csrf)],
    db: DbSession,
) -> CuratorPublic:
    """Активировать/деактивировать куратора; деактивация отзывает его сессии."""
    curator = db.execute(select(Curator).where(Curator.id == curator_id)).scalar_one_or_none()
    if curator is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=CURATOR_NOT_FOUND)

    if not data.is_active:
        db.execute(
            update(CuratorSession)
            .where(
                CuratorSession.curator_id == curator_id,
                CuratorSession.revoked_at.is_(None),
            )
            .values(revoked_at=datetime.now(UTC).replace(tzinfo=None))
        )
    curator.is_active = data.is_active
    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Не удалось изменить куратора. Попробуйте позже.",
        ) from None

    return _public(db, curator)


@router.patch(
    "/teams/{team_id}/curator",
    response_model=TeamCuratorAssignmentResponse,
)
def assign_team_curator(
    team_id: int,
    data: TeamCuratorAssignment,
    _organizer: Annotated[Organizer, Depends(get_current_organizer)],
    _session: Annotated[OrganizerSession, Depends(require_csrf)],
    db: DbSession,
) -> TeamCuratorAssignmentResponse:
    """Назначить одного куратора на свободную команду или снять назначение."""
    team = db.execute(select(Team).where(Team.id == team_id).with_for_update()).scalar_one_or_none()
    if team is None:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=TEAM_NOT_FOUND)

    if data.curator_id is None:
        if team.curator_id is None:
            db.rollback()
            return TeamCuratorAssignmentResponse(team_id=team_id, curator_id=None, changed=False)
        team.curator_id = None
        try:
            db.commit()
        except SQLAlchemyError:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Не удалось снять куратора. Попробуйте позже.",
            ) from None
        return TeamCuratorAssignmentResponse(team_id=team_id, curator_id=None, changed=True)

    curator = db.execute(select(Curator).where(Curator.id == data.curator_id)).scalar_one_or_none()
    if curator is None:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=CURATOR_NOT_FOUND)
    if not curator.is_active:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=INACTIVE_CURATOR)
    if team.curator_id == curator.id:
        db.rollback()
        return TeamCuratorAssignmentResponse(team_id=team_id, curator_id=curator.id, changed=False)
    if team.curator_id is not None:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=TEAM_BUSY)

    other_team = db.execute(
        select(Team.id).where(
            Team.curator_id == curator.id,
            Team.id != team_id,
        )
    ).scalar_one_or_none()
    if other_team is not None:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=CURATOR_BUSY)

    team.curator_id = curator.id
    try:
        db.commit()
    except IntegrityError:
        # AI: уникальность teams.curator_id — последняя защита при гонке.
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=CURATOR_BUSY) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Не удалось назначить куратора. Попробуйте позже.",
        ) from None

    return TeamCuratorAssignmentResponse(team_id=team_id, curator_id=curator.id, changed=True)
