"""Модель заявки участника и согласий."""

from datetime import UTC, date, datetime

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def _utcnow() -> datetime:
    """Текущее время UTC без tzinfo: колонка DateTime хранит naive-значение."""
    return datetime.now(UTC).replace(tzinfo=None)


class Application(Base):
    """Таблица заявок участников."""

    __tablename__ = "applications"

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

    consents: Mapped["ApplicationConsent"] = relationship(
        "ApplicationConsent",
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
