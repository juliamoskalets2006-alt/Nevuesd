"""Модели данных — таблицы базы.

Каждую новую модель импортировать здесь. Alembic и тест на совпадение моделей
с миграциями видят только то, что импортировано в этот пакет.
"""

from app.db import Base
from app.models.announcement import (
    Announcement,
    AnnouncementAudience,
    AnnouncementRecipient,
    AnnouncementStatus,
)
from app.models.application import (
    Application,
    ApplicationConsent,
    ApplicationStatus,
    ApplicationStatusHistory,
)
from app.models.curator import Curator, CuratorSession
from app.models.organizer import Organizer, OrganizerSession
from app.models.participant import ParticipantAccount, ParticipantSession
from app.models.team import Team

__all__ = [
    "Base",
    "Application",
    "ApplicationConsent",
    "ApplicationStatus",
    "ApplicationStatusHistory",
    "Announcement",
    "AnnouncementAudience",
    "AnnouncementRecipient",
    "AnnouncementStatus",
    "Curator",
    "CuratorSession",
    "Organizer",
    "OrganizerSession",
    "ParticipantAccount",
    "ParticipantSession",
    "Team",
]
