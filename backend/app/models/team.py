"""Команды участников.

Зачем: организатор сам создаёт команды и вручную распределяет в них одобренные
заявки. Таблица не содержит предустановленных строк: миграция создаёт только схему.
"""

from datetime import UTC, datetime
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

if TYPE_CHECKING:
    from app.models.application import Application


def _utcnow() -> datetime:
    """Текущее время UTC без tzinfo: колонка DateTime хранит naive-значение."""
    return datetime.now(UTC).replace(tzinfo=None)


class Team(Base):
    """Команда, созданная организатором вручную."""

    __tablename__ = "teams"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)

    members: Mapped[list["Application"]] = relationship(
        "Application",
        back_populates="team",
    )
