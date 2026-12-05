"""API кабинета организатора: список заявок.

Зачем: кабинету нужен только обзор заявок, без доступа к медицинским и прочим
подробностям анкеты. Поиск, фильтр, сортировка и пагинация считаются в SQL;
статистика приходит с backend, а не вычисляется из загруженной страницы.
"""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, select

from app.db import DbSession
from app.models.application import Application, ApplicationStatus
from app.models.organizer import Organizer
from app.routers.auth import get_current_organizer

router = APIRouter(prefix="/api/organizer", tags=["organizer"])


class ApplicationListItem(BaseModel):
    """Разрешённые для списка поля заявки."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    course: str
    age: int
    created_at: datetime
    status: ApplicationStatus


class ApplicationStats(BaseModel):
    """Счётчики по всем заявкам независимо от текущего фильтра."""

    all: int
    new: int
    under_review: int
    approved: int
    rejected: int


class ApplicationListResponse(BaseModel):
    """Страница списка и общее количество найденных записей."""

    items: list[ApplicationListItem]
    total: int
    stats: ApplicationStats


@router.get("/applications", response_model=ApplicationListResponse)
def list_applications(
    _organizer: Annotated[Organizer, Depends(get_current_organizer)],
    db: DbSession,
    search: Annotated[str | None, Query(max_length=255)] = None,
    application_status: Annotated[ApplicationStatus | None, Query(alias="status")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> ApplicationListResponse:
    """Вернуть страницу заявок с поиском, фильтром и общей статистикой."""
    filters = []
    if search and search.strip():
        # AI: экранируем % и _, чтобы пользователь искал буквальный текст, а не SQL-шаблон.
        term = search.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        filters.append(Application.full_name.ilike(f"%{term}%", escape="\\"))
    if application_status is not None:
        filters.append(Application.status == application_status.value)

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

    counts = dict(
        db.execute(select(Application.status, func.count()).group_by(Application.status)).all()
    )
    stats = ApplicationStats(
        all=sum(counts.values()),
        new=counts.get(ApplicationStatus.NEW.value, 0),
        under_review=counts.get(ApplicationStatus.UNDER_REVIEW.value, 0),
        approved=counts.get(ApplicationStatus.APPROVED.value, 0),
        rejected=counts.get(ApplicationStatus.REJECTED.value, 0),
    )

    return ApplicationListResponse(
        items=[ApplicationListItem.model_validate(application) for application in applications],
        total=total,
        stats=stats,
    )
