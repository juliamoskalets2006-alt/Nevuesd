"""API кабинета организатора: список заявок.

Зачем: кабинету нужен только обзор заявок, без доступа к медицинским и прочим
подробностям анкеты. Поиск, фильтр, сортировка и пагинация считаются в SQL;
статистика приходит с backend, а не вычисляется из загруженной страницы.
"""

from datetime import UTC, date, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import selectinload

from app.db import DbSession
from app.models.application import (
    Application,
    ApplicationStatus,
    ApplicationStatusHistory,
    HistoricalApplicationStatus,
)
from app.models.organizer import Organizer, OrganizerSession
from app.routers.auth import get_current_organizer, require_csrf
from app.status_transitions import (
    InvalidStatusTransition,
    allowed_next_statuses,
    assert_transition_allowed,
)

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
    under_review: int
    approved: int
    rejected: int


class ApplicationListResponse(BaseModel):
    """Страница списка и общее количество найденных записей."""

    items: list[ApplicationListItem]
    total: int
    stats: ApplicationStats


class ApplicationConsentData(BaseModel):
    """Три согласия из анкеты."""

    model_config = ConfigDict(from_attributes=True)

    consent_school: bool
    consent_responsibility: bool
    consent_refund: bool


class StatusHistoryItem(BaseModel):
    """Событие истории статусов для отображения организатору."""

    previous_status: HistoricalApplicationStatus
    new_status: HistoricalApplicationStatus
    organizer_login: str
    changed_at: datetime


class ParticipantAccountInfo(BaseModel):
    """Состояние личного кабинета участника."""

    login: str
    is_active: bool


class ApplicationDetail(BaseModel):
    """Полная заявка для защищённого кабинета организатора."""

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
    consents: ApplicationConsentData | None
    history: list[StatusHistoryItem]
    allowed_transitions: list[ApplicationStatus]
    participant_account: ParticipantAccountInfo | None


class StatusUpdate(BaseModel):
    """Новый статус заявки."""

    status: ApplicationStatus


class StatusChangeResponse(BaseModel):
    """Результат попытки смены статуса."""

    id: int
    status: ApplicationStatus
    changed: bool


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
        under_review=counts.get(ApplicationStatus.UNDER_REVIEW.value, 0),
        approved=counts.get(ApplicationStatus.APPROVED.value, 0),
        rejected=counts.get(ApplicationStatus.REJECTED.value, 0),
    )

    return ApplicationListResponse(
        items=[ApplicationListItem.model_validate(application) for application in applications],
        total=total,
        stats=stats,
    )


@router.get("/applications/{application_id}", response_model=ApplicationDetail)
def get_application(
    application_id: int,
    _organizer: Annotated[Organizer, Depends(get_current_organizer)],
    db: DbSession,
) -> ApplicationDetail:
    """Вернуть полную анкету и историю статусов; только для организатора."""
    application = db.execute(
        select(Application)
        .where(Application.id == application_id)
        .options(
            selectinload(Application.consents),
            selectinload(Application.history).selectinload(ApplicationStatusHistory.organizer),
            selectinload(Application.participant_account),
        )
    ).scalar_one_or_none()
    if application is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Заявка не найдена")

    current_status = ApplicationStatus(application.status)
    history = sorted(
        application.history,
        key=lambda item: (item.changed_at, item.id),
        reverse=True,
    )
    return ApplicationDetail(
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
        status=current_status,
        consents=(
            ApplicationConsentData.model_validate(application.consents)
            if application.consents is not None
            else None
        ),
        history=[
            StatusHistoryItem(
                previous_status=HistoricalApplicationStatus(item.previous_status),
                new_status=HistoricalApplicationStatus(item.new_status),
                organizer_login=item.organizer.login,
                changed_at=item.changed_at,
            )
            for item in history
        ],
        allowed_transitions=list(allowed_next_statuses(current_status)),
        participant_account=(
            ParticipantAccountInfo(
                login=application.participant_account.login,
                is_active=application.participant_account.is_active,
            )
            if application.participant_account is not None
            else None
        ),
    )


@router.patch(
    "/applications/{application_id}/status",
    response_model=StatusChangeResponse,
)
def change_application_status(
    application_id: int,
    data: StatusUpdate,
    session: Annotated[OrganizerSession, Depends(require_csrf)],
    db: DbSession,
) -> StatusChangeResponse:
    """Сменить статус по матрице переходов и записать историю в той же транзакции."""
    # AI: FOR UPDATE сериализует одновременные изменения одной заявки. Второй
    # организатор дождётся коммита и увидит уже новый текущий статус.
    application = db.execute(
        select(Application).where(Application.id == application_id).with_for_update()
    ).scalar_one_or_none()
    if application is None:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Заявка не найдена")

    current_status = ApplicationStatus(application.status)
    stored_id = application.id
    if data.status == current_status:
        db.rollback()
        return StatusChangeResponse(id=stored_id, status=current_status, changed=False)

    try:
        assert_transition_allowed(current_status, data.status)
    except InvalidStatusTransition:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Недопустимый переход статуса",
        ) from None

    application.status = data.status.value
    db.add(
        ApplicationStatusHistory(
            application_id=stored_id,
            organizer_id=session.organizer_id,
            previous_status=current_status.value,
            new_status=data.status.value,
            changed_at=datetime.now(UTC).replace(tzinfo=None),
        )
    )
    try:
        db.commit()
    except SQLAlchemyError:
        # AI: статус и история коммитятся вместе; сбой истории откатывает и статус.
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Не удалось изменить статус. Попробуйте позже.",
        ) from None

    return StatusChangeResponse(id=stored_id, status=data.status, changed=True)
