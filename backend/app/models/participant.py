"""Учётные записи участников и их серверные сессии.

Зачем: личный кабинет создаётся автоматически при подаче анкеты. Аккаунт связан
один-к-одному с заявкой, пароль хранится Argon2id-хешем, сессия — отдельная от
организаторов и кураторов.
"""

from datetime import UTC, datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

if TYPE_CHECKING:
    from app.models.application import Application


def _utcnow() -> datetime:
    """Текущее время UTC без tzinfo: колонки DateTime хранят naive-значение."""
    return datetime.now(UTC).replace(tzinfo=None)


class ParticipantAccount(Base):
    """Учётная запись участника, привязанная к одной заявке."""

    __tablename__ = "participant_accounts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    application_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("applications.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    login: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)

    application: Mapped["Application"] = relationship(
        "Application",
        back_populates="participant_account",
        uselist=False,
    )
    sessions: Mapped[list["ParticipantSession"]] = relationship(
        "ParticipantSession",
        back_populates="participant",
        cascade="all, delete-orphan",
    )


class ParticipantSession(Base):
    """Серверная сессия участника: в БД только хеши токена и CSRF."""

    __tablename__ = "participant_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    participant_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("participant_accounts.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    csrf_token_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, index=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    participant: Mapped[ParticipantAccount] = relationship(
        "ParticipantAccount",
        back_populates="sessions",
    )
