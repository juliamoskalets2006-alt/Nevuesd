"""Объявления организатора для участников.

Зачем: организатор публикует общие объявления или объявления конкретной команде,
а участник видит только опубликованные и подходящие его аудитории. Черновики
остаются доступны только организатору.
"""

from datetime import UTC, datetime
from enum import StrEnum
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

if TYPE_CHECKING:
    from app.models.organizer import Organizer
    from app.models.team import Team


def _utcnow() -> datetime:
    """Текущее время UTC без tzinfo: колонки DateTime хранят naive-значение."""
    return datetime.now(UTC).replace(tzinfo=None)


class AnnouncementStatus(StrEnum):
    """Статус объявления."""

    DRAFT = "draft"
    PUBLISHED = "published"


class AnnouncementAudience(StrEnum):
    """Аудитория объявления."""

    ALL = "all"
    TEAM = "team"
    STATUS = "status"


class Announcement(Base):
    """Объявление, созданное организатором."""

    __tablename__ = "announcements"
    __table_args__ = (
        CheckConstraint(
            "audience IN ('all', 'team', 'status')",
            name="audience_valid",
        ),
        CheckConstraint(
            "status IN ('draft', 'published')",
            name="status_valid",
        ),
        CheckConstraint(
            "(audience = 'all' AND team_id IS NULL AND target_status IS NULL) "
            "OR (audience = 'team' AND team_id IS NOT NULL AND target_status IS NULL) "
            "OR (audience = 'status' AND team_id IS NULL AND target_status IS NOT NULL)",
            name="audience_team_matches",
        ),
        CheckConstraint(
            "target_status IS NULL OR target_status IN "
            "('new', 'under_review', 'approved', 'rejected')",
            name="target_status_valid",
        ),
        Index("ix_announcements_status_published_at", "status", "published_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    organizer_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("organizers.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    audience: Mapped[str] = mapped_column(String(20), nullable=False)
    team_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("teams.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    target_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=AnnouncementStatus.DRAFT.value,
        server_default=text("'draft'"),
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)
    published_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    organizer: Mapped["Organizer"] = relationship("Organizer")
    team: Mapped["Team | None"] = relationship("Team")
    recipients: Mapped[list["AnnouncementRecipient"]] = relationship(
        "AnnouncementRecipient",
        back_populates="announcement",
        cascade="all, delete-orphan",
    )


class AnnouncementRecipient(Base):
    """Зафиксированный получатель объявления, определённый при публикации."""

    __tablename__ = "announcement_recipients"
    __table_args__ = (
        UniqueConstraint(
            "announcement_id",
            "participant_id",
            name="uq_announcement_recipients_pair",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    announcement_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("announcements.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    participant_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("participant_accounts.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    announcement: Mapped[Announcement] = relationship(
        "Announcement",
        back_populates="recipients",
    )
