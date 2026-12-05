"""Кураторы: управление организатором, отдельная авторизация и доступ к команде.

Зачем: куратор — отдельный пользователь с отдельными cookie и сессиями. Тесты
держат создание с Argon2id, назначение максимум на одну команду, 409-конфликты,
деактивацию, изоляцию от организаторских API и отсутствие чувствительных полей.
"""

from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import settings
from app.models.application import Application, ApplicationStatus
from app.models.curator import Curator, CuratorSession
from app.models.organizer import Organizer
from app.models.team import Team
from app.security import hash_password, verify_password

ORGANIZER_PASSWORD = "organizer-test-password"
CURATOR_PASSWORD = "curator-test-password"
INVALID = {"detail": "Неверный логин или пароль"}


def _create_organizer(db_session: Session, login: str = "organizer") -> Organizer:
    organizer = Organizer(
        login=login,
        password_hash=hash_password(ORGANIZER_PASSWORD),
    )
    db_session.add(organizer)
    db_session.flush()
    return organizer


def _login_organizer(client: TestClient) -> str:
    response = client.post(
        "/api/auth/login",
        json={"login": "organizer", "password": ORGANIZER_PASSWORD},
    )
    assert response.status_code == 200
    csrf = client.cookies.get(settings.csrf_cookie_name)
    assert csrf is not None
    return csrf


def _create_curator_db(
    db_session: Session,
    login: str = "curator",
    display_name: str = "Куратор",
    is_active: bool = True,
) -> Curator:
    curator = Curator(
        login=login,
        display_name=display_name,
        password_hash=hash_password(CURATOR_PASSWORD),
        is_active=is_active,
    )
    db_session.add(curator)
    db_session.flush()
    return curator


def _login_curator(
    client: TestClient,
    login: str = "curator",
    password: str = CURATOR_PASSWORD,
) -> str:
    response = client.post(
        "/api/curator/auth/login",
        json={"login": login, "password": password},
    )
    assert response.status_code == 200
    csrf = client.cookies.get(settings.curator_csrf_cookie_name)
    assert csrf is not None
    return csrf


def _create_team(db_session: Session, name: str, curator_id: int | None = None) -> Team:
    team = Team(name=name, curator_id=curator_id)
    db_session.add(team)
    db_session.flush()
    return team


def _create_application(
    db_session: Session,
    full_name: str = "Иванов Иван Иванович",
    status: ApplicationStatus = ApplicationStatus.APPROVED,
    team_id: int | None = None,
    vk: str | None = None,
    facts: str = "Факты",
) -> Application:
    application = Application(
        full_name=full_name,
        birth_date=date(2004, 5, 12),
        age=20,
        course="22ПИ-1",
        telegram="https://t.me/curator_test",
        vk=vk,
        motivation="Мотивация",
        facts=facts,
        visited="no",
        fee="yes",
        health="yes",
        health_details="Аллергия",
        status=status.value,
        team_id=team_id,
        created_at=datetime(2026, 2, 3, 10, 30),
    )
    db_session.add(application)
    db_session.flush()
    return application


def _organizer_headers(csrf: str | None) -> dict[str, str]:
    return {"X-CSRF-Token": csrf} if csrf else {}


def test_create_curator_hashes_password_and_returns_public_data(
    client: TestClient, db_session: Session
) -> None:
    _create_organizer(db_session)
    csrf = _login_organizer(client)

    response = client.post(
        "/api/organizer/curators",
        json={
            "login": "curator",
            "display_name": "Анна Куратор",
            "password": CURATOR_PASSWORD,
        },
        headers=_organizer_headers(csrf),
    )

    assert response.status_code == 201
    body = response.json()
    assert set(body) == {
        "id",
        "login",
        "display_name",
        "is_active",
        "created_at",
        "team",
    }
    assert body["login"] == "curator"
    assert body["display_name"] == "Анна Куратор"
    assert body["is_active"] is True
    assert body["team"] is None
    assert "password" not in response.text
    assert "$argon2" not in response.text

    curator = db_session.execute(select(Curator)).scalar_one()
    assert curator.password_hash.startswith("$argon2id$")
    assert curator.password_hash != CURATOR_PASSWORD
    assert verify_password(CURATOR_PASSWORD, curator.password_hash) is True


def test_duplicate_curator_login_is_rejected(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    _create_curator_db(db_session, login="curator")
    csrf = _login_organizer(client)

    response = client.post(
        "/api/organizer/curators",
        json={"login": "curator", "display_name": "Другой", "password": CURATOR_PASSWORD},
        headers=_organizer_headers(csrf),
    )

    assert response.status_code == 409
    assert db_session.query(Curator).count() == 1


@pytest.mark.parametrize("password", ["short", "x" * 1025])
def test_create_curator_rejects_invalid_password(
    client: TestClient, db_session: Session, password: str
) -> None:
    _create_organizer(db_session)
    csrf = _login_organizer(client)

    response = client.post(
        "/api/organizer/curators",
        json={"login": "curator", "display_name": "Анна", "password": password},
        headers=_organizer_headers(csrf),
    )

    assert response.status_code == 422
    assert db_session.query(Curator).count() == 0


def test_create_curator_requires_auth_and_csrf(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)

    without_auth = client.post(
        "/api/organizer/curators",
        json={"login": "curator", "display_name": "Анна", "password": CURATOR_PASSWORD},
    )
    _login_organizer(client)
    without_csrf = client.post(
        "/api/organizer/curators",
        json={"login": "curator", "display_name": "Анна", "password": CURATOR_PASSWORD},
    )

    assert without_auth.status_code == 401
    assert without_csrf.status_code == 403


def test_curator_list_shows_team_and_active_status(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    curator = _create_curator_db(db_session, display_name="Анна")
    team = _create_team(db_session, "Тигры", curator_id=curator.id)
    _login_organizer(client)

    response = client.get("/api/organizer/curators")

    assert response.status_code == 200
    item = response.json()["items"][0]
    assert item["team"] == {"id": team.id, "name": "Тигры"}
    assert item["is_active"] is True


def test_deactivation_revokes_sessions_and_keeps_assignment(
    client: TestClient, db_session: Session
) -> None:
    _create_organizer(db_session)
    curator = _create_curator_db(db_session)
    team = _create_team(db_session, "Тигры", curator_id=curator.id)
    organizer_csrf = _login_organizer(client)
    _login_curator(client)

    response = client.patch(
        f"/api/organizer/curators/{curator.id}/active",
        json={"is_active": False},
        headers=_organizer_headers(organizer_csrf),
    )

    assert response.status_code == 200
    assert response.json()["is_active"] is False
    assert client.get("/api/curator/auth/me").status_code == 401
    db_session.expire_all()
    assert db_session.get(Team, team.id).curator_id == curator.id


def test_curator_login_sets_separate_hashed_session(
    client: TestClient, db_session: Session
) -> None:
    curator = _create_curator_db(db_session)

    response = client.post(
        "/api/curator/auth/login",
        json={"login": "curator", "password": CURATOR_PASSWORD},
    )

    assert response.status_code == 200
    assert response.json() == {
        "id": curator.id,
        "login": "curator",
        "display_name": "Куратор",
    }
    session_cookie = client.cookies.get(settings.curator_session_cookie_name)
    assert session_cookie is not None
    header = next(
        value
        for value in response.headers.get_list("set-cookie")
        if settings.curator_session_cookie_name in value
    )
    assert "HttpOnly" in header
    assert "SameSite=lax" in header
    assert f"Path={settings.curator_session_cookie_path}" in header
    assert "organizer_session" not in response.text

    session = db_session.execute(select(CuratorSession)).scalar_one()
    assert session.token_hash != session_cookie
    assert len(session.token_hash) == 64
    assert session.revoked_at is None


def test_curator_login_uses_same_error_for_bad_credentials(
    client: TestClient, db_session: Session
) -> None:
    _create_curator_db(db_session, login="active")
    _create_curator_db(db_session, login="disabled", is_active=False)

    wrong_password = client.post(
        "/api/curator/auth/login",
        json={"login": "active", "password": "wrong-password"},
    )
    unknown = client.post(
        "/api/curator/auth/login",
        json={"login": "unknown", "password": CURATOR_PASSWORD},
    )
    inactive = client.post(
        "/api/curator/auth/login",
        json={"login": "disabled", "password": CURATOR_PASSWORD},
    )

    assert wrong_password.status_code == unknown.status_code == inactive.status_code == 401
    assert wrong_password.json() == unknown.json() == inactive.json() == INVALID
    assert client.cookies.get(settings.curator_session_cookie_name) is None


def test_curator_me_and_logout(client: TestClient, db_session: Session) -> None:
    _create_curator_db(db_session)
    assert client.get("/api/curator/auth/me").status_code == 401
    csrf = _login_curator(client)

    me = client.get("/api/curator/auth/me")
    assert me.status_code == 200
    assert me.json()["login"] == "curator"

    assert client.post("/api/curator/auth/logout").status_code == 403
    assert (
        client.post("/api/curator/auth/logout", headers={"X-CSRF-Token": csrf}).status_code == 200
    )
    assert client.cookies.get(settings.curator_session_cookie_name) is None
    assert client.get("/api/curator/auth/me").status_code == 401


def test_curator_logout_old_cookie_is_revoked(client: TestClient, db_session: Session) -> None:
    _create_curator_db(db_session)
    csrf = _login_curator(client)
    old_cookie = client.cookies.get(settings.curator_session_cookie_name)
    assert (
        client.post("/api/curator/auth/logout", headers={"X-CSRF-Token": csrf}).status_code == 200
    )

    client.cookies.set(
        settings.curator_session_cookie_name,
        old_cookie,
        path=settings.curator_session_cookie_path,
    )
    assert client.get("/api/curator/auth/me").status_code == 401


def test_expired_curator_session_is_rejected(client: TestClient, db_session: Session) -> None:
    _create_curator_db(db_session)
    _login_curator(client)

    session = db_session.execute(select(CuratorSession)).scalar_one()
    session.expires_at = datetime.now(UTC).replace(tzinfo=None) - timedelta(seconds=1)
    db_session.flush()

    assert client.get("/api/curator/auth/me").status_code == 401


def test_sessions_are_not_interchangeable(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    _create_curator_db(db_session)
    _login_organizer(client)

    assert client.get("/api/curator/auth/me").status_code == 401
    assert client.get("/api/curator/teams").status_code == 401

    client.cookies.clear()
    _login_curator(client)

    assert client.get("/api/organizer/teams").status_code == 401
    assert client.get("/api/organizer/applications").status_code == 401
    assert client.get("/api/organizer/curators").status_code == 401
    assert client.get("/api/organizer/applications/1").status_code == 401
    assert (
        client.patch("/api/organizer/applications/1/team", json={"team_id": None}).status_code
        == 401
    )
    assert (
        client.patch(
            "/api/organizer/applications/1/status", json={"status": "approved"}
        ).status_code
        == 401
    )
    assert client.get("/api/curator/teams/1").status_code == 404


def test_assign_curator_to_free_team(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    curator = _create_curator_db(db_session)
    team = _create_team(db_session, "Тигры")
    csrf = _login_organizer(client)

    response = client.patch(
        f"/api/organizer/teams/{team.id}/curator",
        json={"curator_id": curator.id},
        headers=_organizer_headers(csrf),
    )

    assert response.status_code == 200
    assert response.json() == {
        "team_id": team.id,
        "curator_id": curator.id,
        "changed": True,
    }
    db_session.expire_all()
    assert db_session.get(Team, team.id).curator_id == curator.id


def test_curator_cannot_be_assigned_to_two_teams(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    curator = _create_curator_db(db_session)
    first = _create_team(db_session, "Первая", curator_id=curator.id)
    second = _create_team(db_session, "Вторая")
    csrf = _login_organizer(client)

    response = client.patch(
        f"/api/organizer/teams/{second.id}/curator",
        json={"curator_id": curator.id},
        headers=_organizer_headers(csrf),
    )

    assert response.status_code == 409
    db_session.expire_all()
    assert db_session.get(Team, first.id).curator_id == curator.id
    assert db_session.get(Team, second.id).curator_id is None


def test_team_cannot_have_two_curators(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    first = _create_curator_db(db_session, login="first")
    second = _create_curator_db(db_session, login="second")
    team = _create_team(db_session, "Тигры", curator_id=first.id)
    csrf = _login_organizer(client)

    response = client.patch(
        f"/api/organizer/teams/{team.id}/curator",
        json={"curator_id": second.id},
        headers=_organizer_headers(csrf),
    )

    assert response.status_code == 409
    db_session.expire_all()
    assert db_session.get(Team, team.id).curator_id == first.id


def test_unassign_then_assign_to_another_team(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    curator = _create_curator_db(db_session)
    first = _create_team(db_session, "Первая", curator_id=curator.id)
    second = _create_team(db_session, "Вторая")
    csrf = _login_organizer(client)

    removed = client.patch(
        f"/api/organizer/teams/{first.id}/curator",
        json={"curator_id": None},
        headers=_organizer_headers(csrf),
    )
    assigned = client.patch(
        f"/api/organizer/teams/{second.id}/curator",
        json={"curator_id": curator.id},
        headers=_organizer_headers(csrf),
    )

    assert removed.status_code == 200
    assert removed.json()["changed"] is True
    assert assigned.status_code == 200
    db_session.expire_all()
    assert db_session.get(Team, first.id).curator_id is None
    assert db_session.get(Team, second.id).curator_id == curator.id


def test_inactive_curator_cannot_be_assigned(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    curator = _create_curator_db(db_session, is_active=False)
    team = _create_team(db_session, "Тигры")
    csrf = _login_organizer(client)

    response = client.patch(
        f"/api/organizer/teams/{team.id}/curator",
        json={"curator_id": curator.id},
        headers=_organizer_headers(csrf),
    )

    assert response.status_code == 409


def test_assignment_missing_team_or_curator_returns_404(
    client: TestClient, db_session: Session
) -> None:
    _create_organizer(db_session)
    curator = _create_curator_db(db_session)
    team = _create_team(db_session, "Тигры")
    csrf = _login_organizer(client)

    missing_team = client.patch(
        "/api/organizer/teams/999999/curator",
        json={"curator_id": curator.id},
        headers=_organizer_headers(csrf),
    )
    missing_curator = client.patch(
        f"/api/organizer/teams/{team.id}/curator",
        json={"curator_id": 999999},
        headers=_organizer_headers(csrf),
    )

    assert missing_team.status_code == 404
    assert missing_curator.status_code == 404


def test_database_unique_constraint_blocks_second_team(
    db_session: Session,
) -> None:
    curator = _create_curator_db(db_session)
    _create_team(db_session, "Первая", curator_id=curator.id)

    with pytest.raises(IntegrityError):
        db_session.add(Team(name="Вторая", curator_id=curator.id))
        db_session.flush()
    db_session.rollback()


def test_curator_sees_only_assigned_team_and_basic_fields(
    client: TestClient, db_session: Session
) -> None:
    curator = _create_curator_db(db_session)
    own_team = _create_team(db_session, "Своя", curator_id=curator.id)
    other_team = _create_team(db_session, "Чужая")
    member = _create_application(db_session, "Иван Петров", team_id=own_team.id)
    _create_application(db_session, "Чужой", team_id=other_team.id)
    _login_curator(client)

    teams = client.get("/api/curator/teams")
    detail = client.get(f"/api/curator/teams/{own_team.id}")
    foreign = client.get(f"/api/curator/teams/{other_team.id}")

    assert teams.status_code == 200
    assert [item["id"] for item in teams.json()["items"]] == [own_team.id]
    assert detail.status_code == 200
    body = detail.json()
    assert body["members"] == [
        {
            "id": member.id,
            "full_name": "Иван Петров",
            "course": "22ПИ-1",
            "age": 20,
            "telegram": "https://t.me/curator_test",
            "vk": None,
            "facts": "Факты",
        }
    ]
    assert "status" not in body["members"][0]
    assert "health" not in body["members"][0]
    assert "health_details" not in body["members"][0]
    assert "motivation" not in body["members"][0]
    assert "birth_date" not in body["members"][0]
    assert foreign.status_code == 404


def test_curator_member_contacts_and_empty_facts(client: TestClient, db_session: Session) -> None:
    curator = _create_curator_db(db_session)
    team = _create_team(db_session, "Своя", curator_id=curator.id)
    member = _create_application(
        db_session,
        "Иван Петров",
        team_id=team.id,
        vk="https://vk.com/ivan",
        facts="",
    )
    _login_curator(client)

    response = client.get(f"/api/curator/teams/{team.id}")

    assert response.status_code == 200
    item = response.json()["members"][0]
    assert item["id"] == member.id
    assert item["telegram"] == "https://t.me/curator_test"
    assert item["vk"] == "https://vk.com/ivan"
    assert item["facts"] == ""


def test_curator_without_team_has_empty_list(client: TestClient, db_session: Session) -> None:
    _create_curator_db(db_session)
    _login_curator(client)

    response = client.get("/api/curator/teams")

    assert response.status_code == 200
    assert response.json() == {"items": []}


def test_curator_management_mutations_require_csrf(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    curator = _create_curator_db(db_session)
    team = _create_team(db_session, "Тигры")
    _login_organizer(client)

    active = client.patch(
        f"/api/organizer/curators/{curator.id}/active",
        json={"is_active": False},
    )
    assigned = client.patch(
        f"/api/organizer/teams/{team.id}/curator",
        json={"curator_id": curator.id},
    )

    assert active.status_code == 403
    assert assigned.status_code == 403


def test_curator_assignment_does_not_change_application(
    client: TestClient, db_session: Session
) -> None:
    _create_organizer(db_session)
    curator = _create_curator_db(db_session)
    team = _create_team(db_session, "Тигры")
    application = _create_application(db_session, team_id=team.id)
    csrf = _login_organizer(client)

    response = client.patch(
        f"/api/organizer/teams/{team.id}/curator",
        json={"curator_id": curator.id},
        headers=_organizer_headers(csrf),
    )

    assert response.status_code == 200
    db_session.expire_all()
    stored = db_session.get(Application, application.id)
    assert stored.team_id == team.id
    assert stored.status == ApplicationStatus.APPROVED.value
