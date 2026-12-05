"""Личный кабинет участника: автокабинет, сессии, заявка и пароль.

Зачем: аккаунт создаётся вместе с заявкой и не должен оставаться без неё.
Тесты держат атомарность, отдельные cookie, доступ только к своей заявке,
смену пароля и управление аккаунтом организатором.
"""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import settings
from app.models.application import Application, ApplicationConsent
from app.models.curator import Curator
from app.models.organizer import Organizer
from app.models.participant import ParticipantAccount, ParticipantSession
from app.models.team import Team
from app.security import hash_password, verify_password

PASSWORD = "participant-password"
ORGANIZER_PASSWORD = "organizer-password"
VALID = {
    "fullName": "Иванов Иван Иванович",
    "birthDate": "2004-05-12",
    "age": 20,
    "course": "22ПИ-1",
    "telegram": "https://t.me/participant",
    "vk": "https://vk.com/participant",
    "organizations": "Клуб программистов",
    "source": "Telegram",
    "motivation": "Хочу на НЕвыезд",
    "facts": "Люблю шахматы и Python",
    "meme": "Кот в наушниках",
    "visited": "no",
    "fee": "yes",
    "health": "no",
    "participantPassword": PASSWORD,
    "consentSchool": True,
    "consentResponsibility": True,
    "consentRefund": True,
}


def _payload(**overrides: object) -> dict[str, object]:
    data: dict[str, object] = dict(VALID)
    data.update(overrides)
    return data


def _create_application(client: TestClient) -> dict[str, object]:
    response = client.post("/api/applications", json=_payload())
    assert response.status_code == 201
    return response.json()


def _account(db_session: Session) -> ParticipantAccount:
    return db_session.execute(select(ParticipantAccount)).scalar_one()


def _login_participant(client: TestClient, login: str, password: str) -> object:
    return client.post(
        "/api/participant/auth/login",
        json={"login": login, "password": password},
    )


def _login_organizer(client: TestClient, db_session: Session) -> str:
    db_session.add(Organizer(login="organizer", password_hash=hash_password(ORGANIZER_PASSWORD)))
    db_session.flush()
    response = client.post(
        "/api/auth/login",
        json={"login": "organizer", "password": ORGANIZER_PASSWORD},
    )
    assert response.status_code == 200
    csrf = client.cookies.get(settings.csrf_cookie_name)
    assert csrf is not None
    return csrf


def test_application_creates_participant_account_and_session(
    client: TestClient, db_session: Session
) -> None:
    body = _create_application(client)

    login = body["participant_login"]
    assert login == f"participant-{body['id']}"
    assert "password" not in str(body).lower()
    assert client.cookies.get(settings.participant_session_cookie_name) is not None
    assert client.cookies.get(settings.participant_csrf_cookie_name) is not None

    application = db_session.get(Application, body["id"])
    consent = db_session.execute(select(ApplicationConsent)).scalar_one()
    account = _account(db_session)
    session = db_session.execute(select(ParticipantSession)).scalar_one()
    assert application is not None
    assert consent.application_id == application.id
    assert account.application_id == application.id
    assert account.login == login
    assert account.password_hash.startswith("$argon2id$")
    assert account.password_hash != PASSWORD
    assert verify_password(PASSWORD, account.password_hash) is True
    assert session.participant_id == account.id
    assert session.token_hash != client.cookies.get(settings.participant_session_cookie_name)

    me = client.get("/api/participant/auth/me")
    assert me.status_code == 200
    assert me.json() == {
        "id": account.id,
        "login": login,
        "full_name": "Иванов Иван Иванович",
    }


def test_account_failure_rolls_back_everything(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.routers import applications as module

    def fail(*args: object, **kwargs: object) -> None:
        raise SQLAlchemyError("account failed")

    monkeypatch.setattr(module, "create_participant_account", fail)
    response = client.post("/api/applications", json=_payload())

    assert response.status_code == 503
    assert db_session.query(Application).count() == 0
    assert db_session.query(ApplicationConsent).count() == 0
    assert db_session.query(ParticipantAccount).count() == 0
    assert db_session.query(ParticipantSession).count() == 0
    assert client.cookies.get(settings.participant_session_cookie_name) is None


def test_session_failure_rolls_back_everything(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.routers import applications as module

    def fail(*args: object, **kwargs: object) -> None:
        raise SQLAlchemyError("session failed")

    monkeypatch.setattr(module, "create_participant_session", fail)
    response = client.post("/api/applications", json=_payload())

    assert response.status_code == 503
    assert db_session.query(Application).count() == 0
    assert db_session.query(ApplicationConsent).count() == 0
    assert db_session.query(ParticipantAccount).count() == 0
    assert db_session.query(ParticipantSession).count() == 0
    assert client.cookies.get(settings.participant_session_cookie_name) is None


@pytest.mark.parametrize("value", ["", "short", "x" * 1025])
def test_application_rejects_invalid_participant_password(client: TestClient, value: str) -> None:
    response = client.post("/api/applications", json=_payload(participantPassword=value))
    assert response.status_code == 422


def test_participant_login_logout_and_separate_cookies(
    client: TestClient, db_session: Session
) -> None:
    body = _create_application(client)
    login = body["participant_login"]
    csrf = client.cookies.get(settings.participant_csrf_cookie_name)
    client.cookies.clear()

    wrong = _login_participant(client, login, "wrong-password")
    unknown = _login_participant(client, "participant-999999", PASSWORD)
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()

    success = _login_participant(client, login, PASSWORD)
    assert success.status_code == 200
    assert success.json()["login"] == login
    csrf = client.cookies.get(settings.participant_csrf_cookie_name)
    assert csrf is not None
    client.cookies.set(settings.participant_csrf_cookie_name, csrf, path="/")
    logout = client.post(
        "/api/participant/auth/logout",
        headers={"X-CSRF-Token": csrf},
    )
    assert logout.status_code == 200
    assert client.cookies.get(settings.participant_session_cookie_name) is None
    assert client.get("/api/participant/auth/me").status_code == 401


def test_inactive_and_expired_participant_sessions(client: TestClient, db_session: Session) -> None:
    _create_application(client)
    account = _account(db_session)
    session = db_session.execute(select(ParticipantSession)).scalar_one()

    session.expires_at = datetime.now(UTC).replace(tzinfo=None) - timedelta(seconds=1)
    db_session.flush()
    assert client.get("/api/participant/auth/me").status_code == 401

    session.expires_at = datetime.now(UTC).replace(tzinfo=None) + timedelta(hours=1)
    account.is_active = False
    db_session.flush()
    assert client.get("/api/participant/auth/me").status_code == 401


def test_participant_sees_only_own_application_with_team_and_curator(
    client: TestClient, db_session: Session
) -> None:
    body = _create_application(client)
    application = db_session.get(Application, body["id"])
    team = Team(name="Тигры")
    db_session.add(team)
    db_session.flush()
    curator = Curator(
        login="curator",
        display_name="Анна Куратор",
        password_hash=hash_password("curator-password"),
    )
    db_session.add(curator)
    db_session.flush()
    team.curator_id = curator.id
    application.team_id = team.id
    db_session.flush()

    response = client.get("/api/participant/me/application")

    assert response.status_code == 200
    data = response.json()
    assert data["id"] == application.id
    assert data["facts"] == "Люблю шахматы и Python"
    assert data["team"] == {"id": team.id, "name": "Тигры"}
    assert data["curator"] == {"display_name": "Анна Куратор"}
    assert data["consents"]["consent_school"] is True
    assert "password" not in response.text
    assert "health_details" in data


def test_participant_cannot_use_other_roles_or_endpoints(
    client: TestClient, db_session: Session
) -> None:
    _create_application(client)
    assert client.get("/api/organizer/applications").status_code == 401
    assert client.get("/api/organizer/teams").status_code == 401
    assert client.get("/api/organizer/curators").status_code == 401
    assert client.get("/api/curator/teams").status_code == 401
    assert (
        client.patch(
            "/api/organizer/applications/1/status", json={"status": "approved"}
        ).status_code
        == 401
    )


def test_change_password_revokes_other_sessions(client: TestClient, db_session: Session) -> None:
    body = _create_application(client)
    login = body["participant_login"]
    first_token = client.cookies.get(settings.participant_session_cookie_name)
    client.cookies.clear()
    assert _login_participant(client, login, PASSWORD).status_code == 200
    csrf = client.cookies.get(settings.participant_csrf_cookie_name)
    assert csrf is not None

    response = client.post(
        "/api/participant/auth/change-password",
        json={"current_password": PASSWORD, "new_password": "new-participant-password"},
        headers={"X-CSRF-Token": csrf},
    )

    assert response.status_code == 200
    sessions = db_session.execute(select(ParticipantSession)).scalars().all()
    assert sum(1 for session in sessions if session.revoked_at is None) == 1
    assert sum(1 for session in sessions if session.revoked_at is not None) == 1
    client.cookies.clear()
    assert _login_participant(client, login, PASSWORD).status_code == 401
    assert _login_participant(client, login, "new-participant-password").status_code == 200
    assert first_token is not None


def test_change_password_wrong_current_and_short_new(
    client: TestClient, db_session: Session
) -> None:
    _create_application(client)
    csrf = client.cookies.get(settings.participant_csrf_cookie_name)
    assert csrf is not None

    wrong = client.post(
        "/api/participant/auth/change-password",
        json={"current_password": "wrong", "new_password": "new-password-123"},
        headers={"X-CSRF-Token": csrf},
    )
    short = client.post(
        "/api/participant/auth/change-password",
        json={"current_password": PASSWORD, "new_password": "short"},
        headers={"X-CSRF-Token": csrf},
    )

    assert wrong.status_code == 400
    assert short.status_code == 422


def test_organizer_can_deactivate_and_reset_participant_password(
    client: TestClient, db_session: Session
) -> None:
    body = _create_application(client)
    application_id = body["id"]
    participant_login = body["participant_login"]
    session_cookie = client.cookies.get(settings.participant_session_cookie_name)
    client.cookies.clear()
    organizer_csrf = _login_organizer(client, db_session)

    deactivate = client.patch(
        f"/api/organizer/applications/{application_id}/participant-account/active",
        json={"is_active": False},
        headers={"X-CSRF-Token": organizer_csrf},
    )
    assert deactivate.status_code == 200
    assert deactivate.json()["is_active"] is False
    client.cookies.set(
        settings.participant_session_cookie_name,
        session_cookie,
        path=settings.participant_session_cookie_path,
    )
    assert client.get("/api/participant/auth/me").status_code == 401

    reset = client.post(
        f"/api/organizer/applications/{application_id}/participant-account/password",
        json={"new_password": "temporary-password"},
        headers={"X-CSRF-Token": organizer_csrf},
    )
    assert reset.status_code == 200
    assert "temporary-password" not in reset.text
    account = _account(db_session)
    assert verify_password("temporary-password", account.password_hash) is True
    assert participant_login == account.login


def test_participant_cookie_attributes(client: TestClient) -> None:
    response = client.post("/api/applications", json=_payload())
    assert response.status_code == 201
    headers = response.headers.get_list("set-cookie")

    session_header = next(
        value for value in headers if settings.participant_session_cookie_name in value
    )
    csrf_header = next(value for value in headers if settings.participant_csrf_cookie_name in value)

    assert "HttpOnly" in session_header
    assert "SameSite=lax" in session_header
    assert f"Path={settings.participant_session_cookie_path}" in session_header
    assert f"Max-Age={settings.session_ttl_seconds}" in session_header

    assert "HttpOnly" not in csrf_header
    assert "SameSite=lax" in csrf_header
    assert f"Path={settings.participant_csrf_cookie_path}" in csrf_header
    assert f"Max-Age={settings.session_ttl_seconds}" in csrf_header
