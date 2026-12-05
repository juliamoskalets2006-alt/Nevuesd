"""Управление личным кабинетом участника организатором.

Зачем: аккаунты новых заявок создаются автоматически, но организатору нужно
деактивировать доступ и выдать временный пароль по запросу участника.
"""

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, StringConstraints
from sqlalchemy import select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import selectinload

from app.db import DbSession
from app.models.application import Application
from app.models.organizer import Organizer, OrganizerSession
from app.models.participant import ParticipantAccount, ParticipantSession
from app.routers.auth import get_current_organizer, require_csrf
from app.security import hash_password

router = APIRouter(prefix="/api/organizer", tags=["participant-admin"])

Password = Annotated[str, StringConstraints(min_length=8, max_length=1024)]


class ParticipantActiveUpdate(BaseModel):
    """Активировать или деактивировать личный кабинет."""

    is_active: bool


class ParticipantPasswordUpdate(BaseModel):
    """Новый временный пароль участника."""

    new_password: Password


class ParticipantAccountInfo(BaseModel):
    """Публичное состояние личного кабинета."""

    login: str
    is_active: bool


class StatusResponse(BaseModel):
    """Подтверждение операции."""

    status: str = "ok"


def _application_with_account(db: DbSession, application_id: int) -> Application:
    application = db.execute(
        select(Application)
        .where(Application.id == application_id)
        .options(selectinload(Application.participant_account))
    ).scalar_one_or_none()
    if application is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Заявка не найдена")
    if application.participant_account is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Личный кабинет не создан",
        )
    return application


@router.patch(
    "/applications/{application_id}/participant-account/active",
    response_model=ParticipantAccountInfo,
)
def set_participant_active(
    application_id: int,
    data: ParticipantActiveUpdate,
    _organizer: Annotated[Organizer, Depends(get_current_organizer)],
    _session: Annotated[OrganizerSession, Depends(require_csrf)],
    db: DbSession,
) -> ParticipantAccountInfo:
    """Деактивировать доступ участника или вернуть его."""
    application = _application_with_account(db, application_id)
    account = application.participant_account
    assert account is not None
    # AI: блокируем аккаунт, чтобы публикация статусного объявления не увидела
    # is_active=true параллельно с деактивацией.
    account = db.execute(
        select(ParticipantAccount).where(ParticipantAccount.id == account.id).with_for_update()
    ).scalar_one()
    if not data.is_active:
        db.execute(
            update(ParticipantSession)
            .where(
                ParticipantSession.participant_id == account.id,
                ParticipantSession.revoked_at.is_(None),
            )
            .values(revoked_at=datetime.now(UTC).replace(tzinfo=None))
        )
    account.is_active = data.is_active
    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Не удалось изменить личный кабинет. Попробуйте позже.",
        ) from None
    return ParticipantAccountInfo(login=account.login, is_active=account.is_active)


@router.post(
    "/applications/{application_id}/participant-account/password",
    response_model=StatusResponse,
)
def reset_participant_password(
    application_id: int,
    data: ParticipantPasswordUpdate,
    _organizer: Annotated[Organizer, Depends(get_current_organizer)],
    _session: Annotated[OrganizerSession, Depends(require_csrf)],
    db: DbSession,
) -> StatusResponse:
    """Установить временный пароль и отозвать все сессии участника."""
    application = _application_with_account(db, application_id)
    account = application.participant_account
    assert account is not None
    account.password_hash = hash_password(data.new_password)
    db.execute(
        update(ParticipantSession)
        .where(
            ParticipantSession.participant_id == account.id,
            ParticipantSession.revoked_at.is_(None),
        )
        .values(revoked_at=datetime.now(UTC).replace(tzinfo=None))
    )
    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Не удалось изменить пароль. Попробуйте позже.",
        ) from None
    return StatusResponse()
