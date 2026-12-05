"""API команд и ручного распределения участников.

Зачем: организатор сам создаёт команды, переименовывает и удаляет пустые, а также
вручную назначает одобренные заявки. Статус заявки при распределении не меняется.
Все изменяющие запросы требуют CSRF, все ответы — действующую сессию организатора.
"""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.db import DbSession
from app.models.application import Application, ApplicationStatus
from app.models.organizer import Organizer, OrganizerSession
from app.models.team import Team
from app.routers.auth import get_current_organizer, require_csrf

router = APIRouter(prefix="/api/organizer", tags=["teams"])

TeamName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]

DUPLICATE_TEAM = "Команда с таким названием уже существует"
TEAM_NOT_FOUND = "Команда не найдена"
APPLICATION_NOT_FOUND = "Заявка не найдена"
NON_APPROVED = "В команду можно добавить только одобренную заявку"
TEAM_HAS_MEMBERS = "Нельзя удалить команду с участниками"


class TeamCreate(BaseModel):
    """Название новой команды вводит организатор."""

    name: TeamName


class TeamRename(BaseModel):
    """Новое название существующей команды."""

    name: TeamName


class TeamCuratorShort(BaseModel):
    """Куратор команды в списке организатора."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    login: str
    display_name: str


class TeamSummary(BaseModel):
    """Команда в списке с количеством участников."""

    id: int
    name: str
    created_at: datetime
    member_count: int
    curator: TeamCuratorShort | None


class TeamListResponse(BaseModel):
    """Все реально созданные команды."""

    items: list[TeamSummary]


class TeamMemberItem(BaseModel):
    """Разрешённые поля участника в составе команды."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    course: str
    age: int
    status: ApplicationStatus


class TeamDetail(BaseModel):
    """Состав одной команды."""

    id: int
    name: str
    created_at: datetime
    member_count: int
    members: list[TeamMemberItem]
    curator: TeamCuratorShort | None


class UnassignedItem(BaseModel):
    """Одобренная заявка без команды: без чувствительных полей."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    course: str
    age: int
    created_at: datetime


class UnassignedListResponse(BaseModel):
    """Страница кандидатов без команды."""

    items: list[UnassignedItem]
    total: int


class TeamAssignment(BaseModel):
    """Назначение команды; null — исключение из команды."""

    team_id: int | None


class TeamAssignmentResponse(BaseModel):
    """Результат назначения или снятия команды."""

    id: int
    team_id: int | None
    changed: bool


def _member_count(db: Session, team_id: int) -> int:
    return db.execute(
        select(func.count()).select_from(Application).where(Application.team_id == team_id)
    ).scalar_one()


def _summary(team: Team, member_count: int) -> TeamSummary:
    return TeamSummary(
        id=team.id,
        name=team.name,
        created_at=team.created_at,
        member_count=member_count,
        curator=(
            TeamCuratorShort.model_validate(team.curator) if team.curator is not None else None
        ),
    )


@router.get("/teams", response_model=TeamListResponse)
def list_teams(
    _organizer: Annotated[Organizer, Depends(get_current_organizer)],
    db: DbSession,
) -> TeamListResponse:
    """Список созданных организатором команд с количеством участников."""
    rows = db.execute(
        select(Team, func.count(Application.id))
        .outerjoin(Application, Application.team_id == Team.id)
        .options(selectinload(Team.curator))
        .group_by(Team.id, Team.name, Team.created_at)
        .order_by(Team.name)
    ).all()
    return TeamListResponse(items=[_summary(team, member_count) for team, member_count in rows])


@router.post("/teams", response_model=TeamSummary, status_code=status.HTTP_201_CREATED)
def create_team(
    data: TeamCreate,
    _session: Annotated[OrganizerSession, Depends(require_csrf)],
    db: DbSession,
) -> TeamSummary:
    """Создать команду с названием, введённым организатором."""
    existing = db.execute(select(Team).where(Team.name == data.name)).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=DUPLICATE_TEAM)

    team = Team(name=data.name)
    db.add(team)
    try:
        db.flush()
        summary = TeamSummary(
            id=team.id,
            name=team.name,
            created_at=team.created_at,
            member_count=0,
            curator=None,
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=DUPLICATE_TEAM) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Не удалось создать команду. Попробуйте позже.",
        ) from None
    return summary


@router.get("/teams/unassigned", response_model=UnassignedListResponse)
def list_unassigned(
    _organizer: Annotated[Organizer, Depends(get_current_organizer)],
    db: DbSession,
    search: Annotated[str | None, Query(max_length=255)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> UnassignedListResponse:
    """Одобренные заявки без команды с поиском и пагинацией."""
    filters = [
        Application.status == ApplicationStatus.APPROVED.value,
        Application.team_id.is_(None),
    ]
    if search and search.strip():
        term = search.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        filters.append(Application.full_name.ilike(f"%{term}%", escape="\\"))

    total = db.execute(select(func.count()).select_from(Application).where(*filters)).scalar_one()
    applications = (
        db.execute(
            select(Application)
            .where(*filters)
            .order_by(Application.created_at.desc(), Application.id.desc())
            .offset(offset)
            .limit(limit)
        )
        .scalars()
        .all()
    )
    return UnassignedListResponse(
        items=[UnassignedItem.model_validate(application) for application in applications],
        total=total,
    )


@router.get("/teams/{team_id}", response_model=TeamDetail)
def get_team(
    team_id: int,
    _organizer: Annotated[Organizer, Depends(get_current_organizer)],
    db: DbSession,
) -> TeamDetail:
    """Вернуть команду и её участников без чувствительных полей анкеты."""
    team = db.execute(
        select(Team)
        .where(Team.id == team_id)
        .options(selectinload(Team.members), selectinload(Team.curator))
    ).scalar_one_or_none()
    if team is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=TEAM_NOT_FOUND)

    members = sorted(team.members, key=lambda application: application.full_name)
    return TeamDetail(
        id=team.id,
        name=team.name,
        created_at=team.created_at,
        member_count=len(members),
        members=[TeamMemberItem.model_validate(member) for member in members],
        curator=(
            TeamCuratorShort.model_validate(team.curator) if team.curator is not None else None
        ),
    )


@router.patch("/teams/{team_id}", response_model=TeamSummary)
def rename_team(
    team_id: int,
    data: TeamRename,
    _session: Annotated[OrganizerSession, Depends(require_csrf)],
    db: DbSession,
) -> TeamSummary:
    """Переименовать команду, не создавая новую."""
    team = db.execute(select(Team).where(Team.id == team_id)).scalar_one_or_none()
    if team is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=TEAM_NOT_FOUND)

    if team.name == data.name:
        return _summary(team, _member_count(db, team.id))

    duplicate = db.execute(
        select(Team).where(Team.name == data.name, Team.id != team.id)
    ).scalar_one_or_none()
    if duplicate is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=DUPLICATE_TEAM)

    team.name = data.name
    try:
        db.flush()
        summary = _summary(team, _member_count(db, team.id))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=DUPLICATE_TEAM) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Не удалось переименовать команду. Попробуйте позже.",
        ) from None
    return summary


@router.delete("/teams/{team_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_team(
    team_id: int,
    _session: Annotated[OrganizerSession, Depends(require_csrf)],
    db: DbSession,
) -> None:
    """Удалить только пустую команду."""
    team = db.execute(select(Team).where(Team.id == team_id).with_for_update()).scalar_one_or_none()
    if team is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=TEAM_NOT_FOUND)

    if _member_count(db, team.id) > 0:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=TEAM_HAS_MEMBERS)

    db.delete(team)
    try:
        db.commit()
    except IntegrityError:
        # AI: FK RESTRICT — страховка на случай назначения между проверкой и удалением.
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=TEAM_HAS_MEMBERS) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Не удалось удалить команду. Попробуйте позже.",
        ) from None


@router.patch(
    "/applications/{application_id}/team",
    response_model=TeamAssignmentResponse,
)
def assign_application_team(
    application_id: int,
    data: TeamAssignment,
    _session: Annotated[OrganizerSession, Depends(require_csrf)],
    db: DbSession,
) -> TeamAssignmentResponse:
    """Назначить команду, переместить или снять участника; статус не меняется."""
    application = db.execute(
        select(Application).where(Application.id == application_id).with_for_update()
    ).scalar_one_or_none()
    if application is None:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=APPLICATION_NOT_FOUND)

    if data.team_id is not None:
        team = db.execute(select(Team).where(Team.id == data.team_id)).scalar_one_or_none()
        if team is None:
            db.rollback()
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=TEAM_NOT_FOUND)
        if ApplicationStatus(application.status) != ApplicationStatus.APPROVED:
            db.rollback()
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=NON_APPROVED)

    stored_id = application.id
    if application.team_id == data.team_id:
        db.rollback()
        return TeamAssignmentResponse(
            id=stored_id,
            team_id=data.team_id,
            changed=False,
        )

    application.team_id = data.team_id
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=TEAM_NOT_FOUND) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Не удалось изменить команду. Попробуйте позже.",
        ) from None

    return TeamAssignmentResponse(
        id=stored_id,
        team_id=data.team_id,
        changed=True,
    )
