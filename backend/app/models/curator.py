"""Кураторы и их серверные сессии.

Зачем: куратор входит отдельно от организатора и видит только назначенную команду.
Пароль хранится Argon2id-хешем, сессионный токен — SHA-256-хешем, cookie и CSRF
у куратора отдельные от организаторских.
"""

from datetime import UTC, datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

if TYPE_CHECKING:
    from app.models.team import Team


def _utcnow() -> datetime:
    """Текущее время UTC без tzinfo: колонки DateTime хранят naive-значение."""
    return datetime.now(UTC).replace(tzinfo=None)


class Curator(Base):
    """Учётная запись куратора. Создаётся только организатором."""

    __tablename__ = "curators"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    login: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    display_name: Mapped[str] = mapped_column(String(100), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)

    team: Mapped["Team | None"] = relationship(
        "Team",
        back_populates="curator",
        uselist=False,
    )
    sessions: Mapped[list["CuratorSession"]] = relationship(
        "CuratorSession",
        back_populates="curator",
        cascade="all, delete-orphan",
    )


class CuratorSession(Base):
    """Серверная сессия куратора: в БД только хеши токена и CSRF."""

    __tablename__ = "curator_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    curator_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("curators.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    csrf_token_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, index=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    curator: Mapped[Curator] = relationship("Curator", back_populates="sessions")
