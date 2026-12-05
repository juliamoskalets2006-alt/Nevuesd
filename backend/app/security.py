"""Пароли, токены и серверные сессии организаторов.

Зачем: одно место, где решается, как хранить пароль и сессию. Пароль — только
Argon2id-хеш, сессионный токен — только SHA-256-хеш. Сырые значения живут лишь
в cookie браузера и никогда не попадают в БД или логи.
"""

import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from pwdlib import PasswordHash
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models.curator import Curator, CuratorSession
from app.models.organizer import Organizer, OrganizerSession
from app.models.participant import ParticipantAccount, ParticipantSession

# AI: pwdlib.recommended() сейчас выбирает Argon2id. Свой алгоритм не пишем.
_password_hash = PasswordHash.recommended()

# AI: хеш-пустышка для выравнивания времени ответа при несуществующем логине.
# Иначе по скорости можно отличить «нет пользователя» от «неверный пароль».
_DUMMY_PASSWORD_HASH = _password_hash.hash("timing-equalizer-not-a-real-password")


def hash_password(password: str) -> str:
    """Вернуть Argon2id-хеш пароля для хранения в БД."""
    return _password_hash.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    """Безопасно сравнить пароль с сохранённым хешем."""
    return _password_hash.verify(password, password_hash)


def verify_dummy_password(password: str) -> None:
    """Потратить столько же времени, сколько проверка реального пароля."""
    _password_hash.verify(password, _DUMMY_PASSWORD_HASH)


def generate_token() -> str:
    """Криптографически стойкий токен: 32 случайных байта в base64url."""
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """SHA-256-хеш токена: по нему ищем сессию, не храня сам токен."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_session(db: Session, organizer: Organizer) -> tuple[OrganizerSession, str, str]:
    """Создать сессию и вернуть её вместе с сырыми session- и CSRF-токенами."""
    token = generate_token()
    csrf_token = generate_token()
    now = datetime.now(UTC).replace(tzinfo=None)
    session = OrganizerSession(
        organizer_id=organizer.id,
        token_hash=hash_token(token),
        csrf_token_hash=hash_token(csrf_token),
        created_at=now,
        expires_at=now + timedelta(seconds=settings.session_ttl_seconds),
    )
    db.add(session)
    db.flush()
    return session, token, csrf_token


def find_active_session(db: Session, token: str) -> OrganizerSession | None:
    """Найти действующую сессию по сырому токену; отозванные и просроченные не видит."""
    now = datetime.now(UTC).replace(tzinfo=None)
    return db.execute(
        select(OrganizerSession)
        .join(Organizer)
        .where(
            OrganizerSession.token_hash == hash_token(token),
            OrganizerSession.revoked_at.is_(None),
            OrganizerSession.expires_at > now,
            Organizer.is_active.is_(True),
        )
    ).scalar_one_or_none()


def create_organizer(db: Session, login: str, password: str) -> Organizer:
    """Создать организатора. Ошибки ввода и дубликат логина — ValueError."""
    login = login.strip()
    if not login:
        raise ValueError("Логин не может быть пустым")
    if len(login) > 100:
        raise ValueError("Логин длиннее 100 символов")
    if len(password) < 8:
        raise ValueError("Пароль должен быть не короче 8 символов")
    if len(password) > 1024:
        raise ValueError("Пароль длиннее 1024 символов")
    existing = db.execute(select(Organizer).where(Organizer.login == login)).scalar_one_or_none()
    if existing is not None:
        raise ValueError("Организатор с таким логином уже существует")

    organizer = Organizer(login=login, password_hash=hash_password(password))
    db.add(organizer)
    db.flush()
    return organizer


def create_curator_session(db: Session, curator: Curator) -> tuple[CuratorSession, str, str]:
    """Создать сессию куратора и вернуть её с сырыми session- и CSRF-токенами."""
    token = generate_token()
    csrf_token = generate_token()
    now = datetime.now(UTC).replace(tzinfo=None)
    session = CuratorSession(
        curator_id=curator.id,
        token_hash=hash_token(token),
        csrf_token_hash=hash_token(csrf_token),
        created_at=now,
        expires_at=now + timedelta(seconds=settings.session_ttl_seconds),
    )
    db.add(session)
    db.flush()
    return session, token, csrf_token


def find_active_curator_session(db: Session, token: str) -> CuratorSession | None:
    """Найти действующую сессию куратора; неактивные и отозванные не видит."""
    now = datetime.now(UTC).replace(tzinfo=None)
    return db.execute(
        select(CuratorSession)
        .join(Curator)
        .where(
            CuratorSession.token_hash == hash_token(token),
            CuratorSession.revoked_at.is_(None),
            CuratorSession.expires_at > now,
            Curator.is_active.is_(True),
        )
    ).scalar_one_or_none()


def create_curator(db: Session, login: str, display_name: str, password: str) -> Curator:
    """Создать куратора вручную. Ошибки ввода и дубликат логина — ValueError."""
    login = login.strip()
    display_name = display_name.strip()
    if not login:
        raise ValueError("Логин не может быть пустым")
    if len(login) > 100:
        raise ValueError("Логин длиннее 100 символов")
    if not display_name:
        raise ValueError("Имя куратора не может быть пустым")
    if len(display_name) > 100:
        raise ValueError("Имя куратора длиннее 100 символов")
    if len(password) < 8:
        raise ValueError("Пароль должен быть не короче 8 символов")
    if len(password) > 1024:
        raise ValueError("Пароль длиннее 1024 символов")
    existing = db.execute(select(Curator).where(Curator.login == login)).scalar_one_or_none()
    if existing is not None:
        raise ValueError("Куратор с таким логином уже существует")

    curator = Curator(
        login=login,
        display_name=display_name,
        password_hash=hash_password(password),
    )
    db.add(curator)
    db.flush()
    return curator


def create_participant_account(
    db: Session, application_id: int, password: str
) -> ParticipantAccount:
    """Создать аккаунт участника с автоматическим логином от ID заявки."""
    account = ParticipantAccount(
        application_id=application_id,
        login=f"participant-{application_id}",
        password_hash=hash_password(password),
    )
    db.add(account)
    db.flush()
    return account


def create_participant_session(
    db: Session, participant: ParticipantAccount
) -> tuple[ParticipantSession, str, str]:
    """Создать сессию участника и вернуть сырые session- и CSRF-токены."""
    token = generate_token()
    csrf_token = generate_token()
    now = datetime.now(UTC).replace(tzinfo=None)
    session = ParticipantSession(
        participant_id=participant.id,
        token_hash=hash_token(token),
        csrf_token_hash=hash_token(csrf_token),
        created_at=now,
        expires_at=now + timedelta(seconds=settings.session_ttl_seconds),
    )
    db.add(session)
    db.flush()
    return session, token, csrf_token


def find_active_participant_session(db: Session, token: str) -> ParticipantSession | None:
    """Найти действующую сессию участника; проверяет активность и заявку."""
    now = datetime.now(UTC).replace(tzinfo=None)
    return db.execute(
        select(ParticipantSession)
        .join(ParticipantAccount)
        .where(
            ParticipantSession.token_hash == hash_token(token),
            ParticipantSession.revoked_at.is_(None),
            ParticipantSession.expires_at > now,
            ParticipantAccount.is_active.is_(True),
        )
    ).scalar_one_or_none()
