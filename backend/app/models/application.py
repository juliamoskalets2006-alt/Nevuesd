"""Модель заявки участника и согласий."""

from datetime import UTC, date, datetime
from enum import StrEnum
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

if TYPE_CHECKING:
    from app.models.organizer import Organizer
    from app.models.participant import ParticipantAccount
    from app.models.team import Team


def _utcnow() -> datetime:
    """Текущее время UTC без tzinfo: колонка DateTime хранит naive-значение."""
    return datetime.now(UTC).replace(tzinfo=None)


class ApplicationStatus(StrEnum):
    """Текущие статусы заявки: стабильные строки для БД и API."""

    UNDER_REVIEW = "under_review"
    APPROVED = "approved"
    REJECTED = "rejected"


class HistoricalApplicationStatus(StrEnum):
    """Значения истории: старый new остаётся историческим, но не текущим."""

    NEW = "new"
    UNDER_REVIEW = "under_review"
    APPROVED = "approved"
    REJECTED = "rejected"


HISTORY_STATUS_VALUES_SQL = "'new', 'under_review', 'approved', 'rejected'"


class Application(Base):
    """Таблица заявок участников."""

    __tablename__ = "applications"

    # AI: статус храним строкой с CHECK, а не PostgreSQL ENUM. Добавить значение
    # в CHECK — обычная миграция; ALTER TYPE ... ADD VALUE хуже переносится и
    # привязывает код к одному диалекту.
    __table_args__ = (
        CheckConstraint(
            "status IN ('under_review', 'approved', 'rejected')",
            name="status_valid",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    birth_date: Mapped[date] = mapped_column(Date, nullable=False)
    age: Mapped[int] = mapped_column(Integer, nullable=False)
    course: Mapped[str] = mapped_column(String(100), nullable=False)
    telegram: Mapped[str] = mapped_column(String(255), nullable=False)
    vk: Mapped[str | None] = mapped_column(String(255), nullable=True)
    organizations: Mapped[str | None] = mapped_column(String(500), nullable=True)
    source: Mapped[str | None] = mapped_column(String(255), nullable=True)
    motivation: Mapped[str] = mapped_column(Text, nullable=False)
    facts: Mapped[str] = mapped_column(Text, nullable=False)
    meme: Mapped[str | None] = mapped_column(String(255), nullable=True)
    visited: Mapped[str] = mapped_column(String(10), nullable=False)
    fee: Mapped[str] = mapped_column(String(10), nullable=False)
    health: Mapped[str] = mapped_column(String(10), nullable=False)
    health_details: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)
    status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default=ApplicationStatus.UNDER_REVIEW.value,
        server_default=ApplicationStatus.UNDER_REVIEW.value,
    )
    team_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("teams.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
    )

    consents: Mapped["ApplicationConsent"] = relationship(
        "ApplicationConsent",
        back_populates="application",
        cascade="all, delete-orphan",
        uselist=False,
    )
    history: Mapped[list["ApplicationStatusHistory"]] = relationship(
        "ApplicationStatusHistory",
        back_populates="application",
        cascade="all, delete-orphan",
    )
    team: Mapped["Team | None"] = relationship("Team", back_populates="members")
    participant_account: Mapped["ParticipantAccount | None"] = relationship(
        "ParticipantAccount",
        back_populates="application",
        cascade="all, delete-orphan",
        uselist=False,
    )


class ApplicationConsent(Base):
    """Таблица согласий участника, привязанная к заявке."""

    __tablename__ = "application_consents"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    application_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("applications.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    consent_school: Mapped[bool] = mapped_column(Boolean, nullable=False)
    consent_responsibility: Mapped[bool] = mapped_column(Boolean, nullable=False)
    consent_refund: Mapped[bool] = mapped_column(Boolean, nullable=False)

    application: Mapped[Application] = relationship("Application", back_populates="consents")


class ApplicationStatusHistory(Base):
    """История переходов статуса заявки: кто, когда и с какого на какой статус."""

    __tablename__ = "application_status_history"
    __table_args__ = (
        CheckConstraint(
            f"previous_status IN ({HISTORY_STATUS_VALUES_SQL}) "
            f"AND new_status IN ({HISTORY_STATUS_VALUES_SQL})",
            name="statuses_valid",
        ),
        Index(
            "ix_application_status_history_application_changed",
            "application_id",
            "changed_at",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    application_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("applications.id", ondelete="CASCADE"),
        nullable=False,
    )
    organizer_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("organizers.id", ondelete="RESTRICT"),
        nullable=False,
    )
    previous_status: Mapped[str] = mapped_column(String(32), nullable=False)
    new_status: Mapped[str] = mapped_column(String(32), nullable=False)
    changed_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)

    application: Mapped[Application] = relationship(
        "Application",
        back_populates="history",
    )
    organizer: Mapped["Organizer"] = relationship("Organizer")
