"""Модели данных — таблицы базы.

Каждую новую модель импортировать здесь. Alembic и тест на совпадение моделей
с миграциями видят только то, что импортировано в этот пакет.
"""

from app.db import Base
from app.models.application import (
    Application,
    ApplicationConsent,
    ApplicationStatus,
    ApplicationStatusHistory,
)
from app.models.organizer import Organizer, OrganizerSession

__all__ = [
    "Base",
    "Application",
    "ApplicationConsent",
    "ApplicationStatus",
    "ApplicationStatusHistory",
    "Organizer",
    "OrganizerSession",
]
