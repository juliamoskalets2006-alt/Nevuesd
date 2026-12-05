"""Объявления: управление организатором и чтение участником.

Зачем: организатор публикует общие или командные объявления; участник получает
только опубликованные и подходящие его аудитории. Черновики и чужие команды
отфильтровываются на backend.
"""

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, StringConstraints, model_validator
from sqlalchemy import and_, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import selectinload

from app.db import DbSession
from app.models.announcement import (
    Announcement,
    AnnouncementAudience,
    AnnouncementRecipient,
    AnnouncementStatus,
)
from app.models.application import Application, ApplicationStatus
from app.models.organizer import Organizer, OrganizerSession
from app.models.participant import ParticipantAccount
from app.models.team import Team
from app.routers.auth import get_current_organizer, require_csrf
from app.routers.participant import get_current_participant

organizer_router = APIRouter(prefix="/api/organizer/announcements", tags=["announcements"])
participant_router = APIRouter(prefix="/api/participant/announcements", tags=["announcements"])

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Body = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20000)]


class AnnouncementPayload(BaseModel):
    """Общие поля создания/редактирования объявления."""

    title: Title
    body: Body
    audience: AnnouncementAudience
    team_id: int | None = None
    target_status: ApplicationStatus | None = None

    @model_validator(mode="after")
    def _validate_audience(self) -> "AnnouncementPayload":
        if self.audience == AnnouncementAudience.ALL:
            if self.team_id is not None or self.target_status is not None:
                raise ValueError("Для аудитории «все» команда и статус не указываются")
        elif self.audience == AnnouncementAudience.TEAM:
            if self.team_id is None:
                raise ValueError("Для командной аудитории нужна команда")
            if self.target_status is not None:
                raise ValueError("Для командной аудитории статус не указывается")
        else:
            if self.target_status is None:
                raise ValueError("Для аудитории по статусу нужен статус")
            if self.team_id is not None:
                raise ValueError("Для аудитории по статусу команда не указывается")
        return self


class AnnouncementTeamInfo(BaseModel):
    """Команда-аудитория."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str


class OrganizerAnnouncement(BaseModel):
    """Объявление в кабинете организатора."""

    id: int
    title: str
    body: str
    audience: AnnouncementAudience
    team: AnnouncementTeamInfo | None
    target_status: ApplicationStatus | None
    status: AnnouncementStatus
    created_at: datetime
    published_at: datetime | None


class OrganizerAnnouncementList(BaseModel):
    """Все объявления текущего организатора."""

    items: list[OrganizerAnnouncement]


class ParticipantAnnouncement(BaseModel):
    """Опубликованное объявление для участника."""

    id: int
    title: str
    body: str
    audience: AnnouncementAudience
    team_name: str | None
    target_status: ApplicationStatus | None
    published_at: datetime


class ParticipantAnnouncementList(BaseModel):
    """Объявления, доступные текущему участнику."""

    items: list[ParticipantAnnouncement]


def _serialize(announcement: Announcement) -> OrganizerAnnouncement:
    return OrganizerAnnouncement(
        id=announcement.id,
        title=announcement.title,
        body=announcement.body,
        audience=AnnouncementAudience(announcement.audience),
        team=(
            AnnouncementTeamInfo.model_validate(announcement.team)
            if announcement.team is not None
            else None
        ),
        target_status=(
            ApplicationStatus(announcement.target_status)
            if announcement.target_status is not None
            else None
        ),
        status=AnnouncementStatus(announcement.status),
        created_at=announcement.created_at,
        published_at=announcement.published_at,
    )


def _validate_team(db: DbSession, data: AnnouncementPayload) -> None:
    if data.audience != AnnouncementAudience.TEAM:
        return
    assert data.team_id is not None
    team = db.execute(select(Team.id).where(Team.id == data.team_id)).scalar_one_or_none()
    if team is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Команда не найдена")


def _own_announcement(
    db: DbSession, organizer: Organizer, announcement_id: int, *, lock: bool = False
) -> Announcement:
    statement = select(Announcement).where(
        Announcement.id == announcement_id,
        Announcement.organizer_id == organizer.id,
    )
    if lock:
        statement = statement.with_for_update()
    announcement = db.execute(statement).scalar_one_or_none()
    if announcement is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Объявление не найдено")
    return announcement


@organizer_router.get("", response_model=OrganizerAnnouncementList)
def list_announcements(
    organizer: Annotated[Organizer, Depends(get_current_organizer)],
    db: DbSession,
) -> OrganizerAnnouncementList:
    """Список собственных объявлений включая черновики."""
    announcements = (
        db.execute(
            select(Announcement)
            .where(Announcement.organizer_id == organizer.id)
            .options(selectinload(Announcement.team))
            .order_by(Announcement.created_at.desc(), Announcement.id.desc())
        )
        .scalars()
        .all()
    )
    return OrganizerAnnouncementList(items=[_serialize(item) for item in announcements])


@organizer_router.post(
    "", response_model=OrganizerAnnouncement, status_code=status.HTTP_201_CREATED
)
def create_announcement(
    data: AnnouncementPayload,
    organizer: Annotated[Organizer, Depends(get_current_organizer)],
    _session: Annotated[OrganizerSession, Depends(require_csrf)],
    db: DbSession,
) -> OrganizerAnnouncement:
    """Создать черновик объявления."""
    _validate_team(db, data)
    announcement = Announcement(
        organizer_id=organizer.id,
        title=data.title,
        body=data.body,
        audience=data.audience.value,
        team_id=data.team_id,
        target_status=data.target_status.value if data.target_status else None,
        status=AnnouncementStatus.DRAFT.value,
    )
    db.add(announcement)
    try:
        db.flush()
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Не удалось сохранить объявление. Попробуйте позже.",
        ) from None
    return _serialize(announcement)


@organizer_router.patch("/{announcement_id}", response_model=OrganizerAnnouncement)
def update_announcement(
    announcement_id: int,
    data: AnnouncementPayload,
    organizer: Annotated[Organizer, Depends(get_current_organizer)],
    _session: Annotated[OrganizerSession, Depends(require_csrf)],
    db: DbSession,
) -> OrganizerAnnouncement:
    """Редактировать собственное объявление, не меняя статус публикации."""
    _validate_team(db, data)
    announcement = _own_announcement(db, organizer, announcement_id, lock=True)
    new_target = data.target_status.value if data.target_status else None
    if announcement.status == AnnouncementStatus.PUBLISHED.value:
        old_is_status = announcement.audience == AnnouncementAudience.STATUS.value
        new_is_status = data.audience == AnnouncementAudience.STATUS
        # AI: all/team сохраняют прежнее поведение; фиксация получателей касается
        # только статусной аудитории.
        if (old_is_status or new_is_status) and (
            announcement.audience != data.audience.value
            or announcement.team_id != data.team_id
            or announcement.target_status != new_target
        ):
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Аудитория опубликованного статусного объявления не изменяется",
            )
    announcement.title = data.title
    announcement.body = data.body
    announcement.audience = data.audience.value
    announcement.team_id = data.team_id
    announcement.target_status = new_target
    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Не удалось изменить объявление. Попробуйте позже.",
        ) from None
    return _serialize(announcement)


@organizer_router.post("/{announcement_id}/publish", response_model=OrganizerAnnouncement)
def publish_announcement(
    announcement_id: int,
    organizer: Annotated[Organizer, Depends(get_current_organizer)],
    _session: Annotated[OrganizerSession, Depends(require_csrf)],
    db: DbSession,
) -> OrganizerAnnouncement:
    """Опубликовать черновик; повторная публикация не меняет дату."""
    announcement = _own_announcement(db, organizer, announcement_id, lock=True)
    try:
        if announcement.status != AnnouncementStatus.PUBLISHED.value:
            announcement.status = AnnouncementStatus.PUBLISHED.value
            announcement.published_at = datetime.now(UTC).replace(tzinfo=None)
            if announcement.audience == AnnouncementAudience.STATUS.value:
                assert announcement.target_status is not None
                # AI: FOR UPDATE сериализует публикацию со сменой
                # статуса заявки: обе операции блокируют одну и ту же строку заявки.
                recipient_ids = (
                    db.execute(
                        select(ParticipantAccount.id)
                        .join(
                            Application,
                            ParticipantAccount.application_id == Application.id,
                        )
                        .where(
                            ParticipantAccount.is_active.is_(True),
                            Application.status == announcement.target_status,
                        )
                        .with_for_update()
                    )
                    .scalars()
                    .all()
                )
                db.add_all(
                    [
                        AnnouncementRecipient(
                            announcement_id=announcement.id,
                            participant_id=participant_id,
                        )
                        for participant_id in recipient_ids
                    ]
                )
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Не удалось опубликовать объявление. Попробуйте позже.",
        ) from None
    return _serialize(announcement)


@organizer_router.delete("/{announcement_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_announcement(
    announcement_id: int,
    organizer: Annotated[Organizer, Depends(get_current_organizer)],
    _session: Annotated[OrganizerSession, Depends(require_csrf)],
    db: DbSession,
) -> None:
    """Удалить собственное объявление."""
    announcement = _own_announcement(db, organizer, announcement_id, lock=True)
    db.delete(announcement)
    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Не удалось удалить объявление. Попробуйте позже.",
        ) from None


@participant_router.get("", response_model=ParticipantAnnouncementList)
def participant_announcements(
    participant: Annotated[ParticipantAccount, Depends(get_current_participant)],
    db: DbSession,
) -> ParticipantAnnouncementList:
    """Опубликованные объявления для активного approved-участника."""
    application = participant.application
    legacy_audience = None
    if application.status == ApplicationStatus.APPROVED.value:
        legacy_audience = Announcement.audience == AnnouncementAudience.ALL.value
        if application.team_id is not None:
            legacy_audience = or_(
                legacy_audience,
                and_(
                    Announcement.audience == AnnouncementAudience.TEAM.value,
                    Announcement.team_id == application.team_id,
                ),
            )
        elif application.team_id is None:
            legacy_audience = Announcement.audience == AnnouncementAudience.ALL.value

    status_recipient = and_(
        Announcement.audience == AnnouncementAudience.STATUS.value,
        AnnouncementRecipient.participant_id == participant.id,
    )
    visibility = (
        status_recipient if legacy_audience is None else or_(legacy_audience, status_recipient)
    )
    announcements = (
        db.execute(
            select(Announcement)
            .outerjoin(
                AnnouncementRecipient,
                and_(
                    AnnouncementRecipient.announcement_id == Announcement.id,
                    AnnouncementRecipient.participant_id == participant.id,
                ),
            )
            .where(
                Announcement.status == AnnouncementStatus.PUBLISHED.value,
                Announcement.published_at.is_not(None),
                visibility,
            )
            .distinct()
            .options(selectinload(Announcement.team))
            .order_by(Announcement.published_at.desc(), Announcement.id.desc())
        )
        .scalars()
        .all()
    )
    return ParticipantAnnouncementList(
        items=[
            ParticipantAnnouncement(
                id=item.id,
                title=item.title,
                body=item.body,
                audience=AnnouncementAudience(item.audience),
                team_name=item.team.name if item.team else None,
                target_status=(
                    ApplicationStatus(item.target_status)
                    if item.target_status is not None
                    else None
                ),
                published_at=item.published_at,
            )
            for item in announcements
        ]
    )
