"""Авторизация организаторов: вход, сессия, CSRF и безопасность.

Зачем: панель организаторов получает доступ к персональным данным заявок. Эти тесты
держат границы: пароль не хранится открытым, cookie HttpOnly, сессия живёт в БД
хешем, logout её отзывает, просроченная и отозванная сессия не работают, а ответы
и логи не раскрывают пароль, хеш или токен.
"""

import hashlib
import logging
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from pwdlib import PasswordHash
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.config import Settings, settings
from app.models.organizer import Organizer, OrganizerSession
from app.security import create_organizer, verify_password

TEST_PASSWORD = "strong-test-password"
WRONG_LOGIN_ERROR = {"detail": "Неверный логин или пароль"}
UNAUTHORIZED_ERROR = {"detail": "Требуется авторизация"}


def _password_hash(password: str = TEST_PASSWORD) -> str:
    return PasswordHash.recommended().hash(password)


def _create_organizer(
    db_session: Session,
    login: str = "organizer",
    password: str = TEST_PASSWORD,
    is_active: bool = True,
) -> Organizer:
    organizer = Organizer(
        login=login,
        password_hash=_password_hash(password),
        is_active=is_active,
    )
    db_session.add(organizer)
    db_session.flush()
    return organizer


def _login(client: TestClient, login: str = "organizer", password: str = TEST_PASSWORD) -> object:
    return client.post("/api/auth/login", json={"login": login, "password": password})


def _session_cookie_header(response: object) -> str:
    headers = response.headers.get_list("set-cookie")  # type: ignore[attr-defined]
    return next(header for header in headers if settings.session_cookie_name in header)


def test_login_sets_hashed_session_and_returns_only_public_data(
    client: TestClient, db_session: Session
) -> None:
    organizer = _create_organizer(db_session)

    response = _login(client)

    assert response.status_code == 200
    assert response.json() == {"id": organizer.id, "login": "organizer"}
    assert "password" not in response.text
    assert "$argon2" not in response.text

    session_cookie = client.cookies.get(settings.session_cookie_name)
    assert session_cookie is not None
    cookie_header = _session_cookie_header(response)
    assert "HttpOnly" in cookie_header
    assert "SameSite=lax" in cookie_header
    assert f"Path={settings.session_cookie_path}" in cookie_header
    assert f"Max-Age={settings.session_ttl_seconds}" in cookie_header
    assert "Secure" not in cookie_header

    csrf_header = next(
        header
        for header in response.headers.get_list("set-cookie")
        if settings.csrf_cookie_name in header
    )
    assert "HttpOnly" not in csrf_header
    assert "SameSite=lax" in csrf_header
    assert f"Path={settings.csrf_cookie_path}" in csrf_header
    assert f"Max-Age={settings.session_ttl_seconds}" in csrf_header

    stored = db_session.execute(select(OrganizerSession)).scalar_one()
    assert stored.token_hash == hashlib.sha256(session_cookie.encode()).hexdigest()
    assert stored.token_hash != session_cookie
    assert stored.organizer_id == organizer.id
    assert stored.revoked_at is None
    assert stored.expires_at > datetime.now(UTC).replace(tzinfo=None)


def test_login_wrong_password_unknown_and_inactive_share_same_error(
    client: TestClient, db_session: Session
) -> None:
    _create_organizer(db_session, login="active")
    _create_organizer(db_session, login="disabled", is_active=False)

    wrong_password = _login(client, "active", "wrong-password")
    unknown_login = _login(client, "unknown", TEST_PASSWORD)
    inactive = _login(client, "disabled", TEST_PASSWORD)

    assert wrong_password.status_code == 401
    assert unknown_login.status_code == 401
    assert inactive.status_code == 401
    assert wrong_password.json() == WRONG_LOGIN_ERROR
    assert unknown_login.json() == WRONG_LOGIN_ERROR
    assert inactive.json() == WRONG_LOGIN_ERROR
    assert client.cookies.get(settings.session_cookie_name) is None


def test_me_requires_session_and_returns_organizer(client: TestClient, db_session: Session) -> None:
    organizer = _create_organizer(db_session)

    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me").json() == UNAUTHORIZED_ERROR

    assert _login(client).status_code == 200
    response = client.get("/api/auth/me")

    assert response.status_code == 200
    assert response.json() == {"id": organizer.id, "login": "organizer"}


def test_logout_revokes_session_and_old_cookie_stops_working(
    client: TestClient, db_session: Session
) -> None:
    _create_organizer(db_session)
    assert _login(client).status_code == 200
    session_cookie = client.cookies.get(settings.session_cookie_name)
    csrf_cookie = client.cookies.get(settings.csrf_cookie_name)

    response = client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf_cookie})

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    stored = db_session.execute(select(OrganizerSession)).scalar_one()
    assert stored.revoked_at is not None
    assert client.cookies.get(settings.session_cookie_name) is None
    assert client.cookies.get(settings.csrf_cookie_name) is None

    client.cookies.set(
        settings.session_cookie_name, session_cookie, path=settings.session_cookie_path
    )
    assert client.get("/api/auth/me").status_code == 401


def test_logout_requires_valid_csrf_token(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    assert _login(client).status_code == 200
    csrf_cookie = client.cookies.get(settings.csrf_cookie_name)

    without_token = client.post("/api/auth/logout")
    wrong_token = client.post("/api/auth/logout", headers={"X-CSRF-Token": "wrong"})

    assert without_token.status_code == 403
    assert wrong_token.status_code == 403
    stored = db_session.execute(select(OrganizerSession)).scalar_one()
    assert stored.revoked_at is None

    with_token = client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf_cookie})
    assert with_token.status_code == 200


def test_expired_session_is_rejected(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    assert _login(client).status_code == 200

    stored = db_session.execute(select(OrganizerSession)).scalar_one()
    stored.expires_at = datetime.now(UTC).replace(tzinfo=None) - timedelta(seconds=1)
    db_session.flush()

    response = client.get("/api/auth/me")

    assert response.status_code == 401
    assert response.json() == UNAUTHORIZED_ERROR


def test_session_of_deactivated_organizer_is_rejected(
    client: TestClient, db_session: Session
) -> None:
    organizer = _create_organizer(db_session)
    assert _login(client).status_code == 200

    organizer.is_active = False
    db_session.flush()

    response = client.get("/api/auth/me")

    assert response.status_code == 401
    assert response.json() == UNAUTHORIZED_ERROR


def test_cookie_secure_flag_comes_from_settings(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _create_organizer(db_session)
    monkeypatch.setattr(settings, "session_cookie_secure", True)

    response = _login(client)

    assert response.status_code == 200
    assert "Secure" in _session_cookie_header(response)


def test_samesite_none_requires_secure_cookie() -> None:
    base = {"database_url": "postgresql+psycopg://user:pass@localhost/db"}

    with pytest.raises(ValidationError, match="SESSION_COOKIE_SECURE"):
        Settings(**base, session_cookie_samesite="none", session_cookie_secure=False)

    safe = Settings(**base, session_cookie_samesite="none", session_cookie_secure=True)
    assert safe.session_cookie_secure is True


def test_login_does_not_leak_secrets_to_logs(
    client: TestClient, db_session: Session, caplog: pytest.LogCaptureFixture
) -> None:
    _create_organizer(db_session)

    with caplog.at_level(logging.DEBUG):
        response = _login(client)

    assert response.status_code == 200
    token = client.cookies.get(settings.session_cookie_name)
    assert token is not None
    assert TEST_PASSWORD not in caplog.text
    assert TEST_PASSWORD not in response.text
    assert token not in caplog.text
    assert token not in response.text
    assert "$argon2" not in caplog.text
    assert "$argon2" not in response.text


def test_create_organizer_stores_argon2id_hash(db_session: Session) -> None:
    organizer = create_organizer(db_session, "cli_user", "strong-password")

    assert organizer.password_hash != "strong-password"
    assert organizer.password_hash.startswith("$argon2id$")
    assert verify_password("strong-password", organizer.password_hash) is True
    assert verify_password("wrong-password", organizer.password_hash) is False


def test_login_database_error_is_safe(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _create_organizer(db_session)
    from app.routers import auth as auth_module

    def broken_session(*args: object, **kwargs: object) -> None:
        raise OperationalError(
            "INSERT INTO organizer_sessions",
            {"login": "organizer", "password": TEST_PASSWORD},
            Exception("db down"),
        )

    monkeypatch.setattr(auth_module, "create_session", broken_session)

    response = _login(client)

    assert response.status_code == 503
    assert response.json() == {"detail": "Не удалось выполнить вход. Попробуйте позже."}
    assert TEST_PASSWORD not in response.text
    assert "INSERT" not in response.text
    assert client.cookies.get(settings.session_cookie_name) is None


def test_create_organizer_rejects_duplicate_login(db_session: Session) -> None:
    create_organizer(db_session, "dup_user", "strong-password")

    with pytest.raises(ValueError, match="уже существует"):
        create_organizer(db_session, "dup_user", "another-password")


def test_read_credentials_asks_twice_and_rejects_mismatch(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import app.cli as cli

    monkeypatch.setattr("builtins.input", lambda prompt: " new_login ")
    answers = iter(["password-one", "password-one"])
    monkeypatch.setattr(cli.getpass, "getpass", lambda prompt: next(answers))
    assert cli.read_credentials() == ("new_login", "password-one")

    answers = iter(["password-one", "password-two"])
    monkeypatch.setattr(cli.getpass, "getpass", lambda prompt: next(answers))
    with pytest.raises(ValueError, match="не совпадают"):
        cli.read_credentials()


def test_cli_reports_duplicate_login(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    import app.cli as cli

    class DummySession:
        def __enter__(self) -> "DummySession":
            return self

        def __exit__(self, *args: object) -> bool:
            return False

    monkeypatch.setattr("builtins.input", lambda prompt: "dup_user")
    answers = iter(["strong-password", "strong-password"])
    monkeypatch.setattr(cli.getpass, "getpass", lambda prompt: next(answers))
    monkeypatch.setattr(cli, "SessionLocal", DummySession)

    def fail(*args: object, **kwargs: object) -> None:
        raise ValueError(cli.DUPLICATE_MESSAGE)

    monkeypatch.setattr(cli, "create_organizer", fail)

    assert cli.main(["create-organizer"]) == 1
    assert "уже существует" in capsys.readouterr().err
