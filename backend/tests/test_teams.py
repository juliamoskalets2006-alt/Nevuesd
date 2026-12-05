"""Команды и ручное распределение участников.

Зачем: команды создаёт только организатор вручную, а backend не даёт назначить
неодобренную заявку, удалить непустую команду или обойти CSRF. Тесты проверяют
CRUD, счётчики, кандидатов без команды, назначение/перемещение/снятие.
"""

from datetime import date, datetime

import pytest
from fastapi.testclient import TestClient
from pwdlib import PasswordHash
from sqlalchemy.orm import Session

from app.config import settings
from app.models.application import Application, ApplicationStatus
from app.models.organizer import Organizer
from app.models.team import Team

TEST_PASSWORD = "team-test-password"


def _create_organizer(db_session: Session, login: str = "organizer") -> Organizer:
    organizer = Organizer(
        login=login,
        password_hash=PasswordHash.recommended().hash(TEST_PASSWORD),
    )
    db_session.add(organizer)
    db_session.flush()
    return organizer


def _login(client: TestClient, login: str = "organizer") -> str:
    response = client.post(
        "/api/auth/login",
        json={"login": login, "password": TEST_PASSWORD},
    )
    assert response.status_code == 200
    csrf = client.cookies.get(settings.csrf_cookie_name)
    assert csrf is not None
    return csrf


def _headers(csrf: str | None) -> dict[str, str]:
    return {"X-CSRF-Token": csrf} if csrf else {}


def _create_team(db_session: Session, name: str) -> Team:
    team = Team(name=name)
    db_session.add(team)
    db_session.flush()
    return team


def _create_application(
    db_session: Session,
    full_name: str = "Иванов Иван Иванович",
    status: ApplicationStatus = ApplicationStatus.APPROVED,
    team_id: int | None = None,
    created_at: datetime | None = None,
) -> Application:
    application = Application(
        full_name=full_name,
        birth_date=date(2004, 5, 12),
        age=20,
        course="22ПИ-1",
        telegram="https://t.me/team_test",
        motivation="Мотивация",
        facts="Факты",
        visited="no",
        fee="yes",
        health="no",
        status=status.value,
        team_id=team_id,
        created_at=created_at or datetime(2026, 2, 3, 10, 30),
    )
    db_session.add(application)
    db_session.flush()
    return application


def test_teams_require_authorization(client: TestClient) -> None:
    assert client.get("/api/organizer/teams").status_code == 401
    assert client.post("/api/organizer/teams", json={"name": "Тигры"}).status_code == 401
    assert (
        client.patch("/api/organizer/applications/1/team", json={"team_id": None}).status_code
        == 401
    )


def test_empty_team_list(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    _login(client)

    response = client.get("/api/organizer/teams")

    assert response.status_code == 200
    assert response.json() == {"items": []}


def test_create_teams_with_cyrillic_latin_and_symbols(
    client: TestClient, db_session: Session
) -> None:
    _create_organizer(db_session)
    csrf = _login(client)

    first = client.post("/api/organizer/teams", json={"name": "Тигры"}, headers=_headers(csrf))
    second = client.post(
        "/api/organizer/teams",
        json={"name": "Tigers-42!"},
        headers=_headers(csrf),
    )

    assert first.status_code == 201
    assert first.json()["name"] == "Тигры"
    assert first.json()["member_count"] == 0
    assert second.status_code == 201
    assert second.json()["name"] == "Tigers-42!"
    assert db_session.query(Team).count() == 2


def test_create_team_trims_spaces(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    csrf = _login(client)

    response = client.post(
        "/api/organizer/teams",
        json={"name": "  Тигры  "},
        headers=_headers(csrf),
    )

    assert response.status_code == 201
    assert response.json()["name"] == "Тигры"


@pytest.mark.parametrize("name", ["", "   ", "a" * 101])
def test_create_team_rejects_invalid_name(
    client: TestClient, db_session: Session, name: str
) -> None:
    _create_organizer(db_session)
    csrf = _login(client)

    response = client.post("/api/organizer/teams", json={"name": name}, headers=_headers(csrf))

    assert response.status_code == 422
    assert db_session.query(Team).count() == 0


def test_create_team_accepts_100_characters(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    csrf = _login(client)

    response = client.post(
        "/api/organizer/teams",
        json={"name": "я" * 100},
        headers=_headers(csrf),
    )

    assert response.status_code == 201
    assert response.json()["name"] == "я" * 100


def test_duplicate_team_name_is_rejected(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    _create_team(db_session, "Тигры")
    csrf = _login(client)

    response = client.post("/api/organizer/teams", json={"name": "Тигры"}, headers=_headers(csrf))

    assert response.status_code == 409
    assert db_session.query(Team).count() == 1


def test_rename_team(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    team = _create_team(db_session, "Старое")
    csrf = _login(client)

    response = client.patch(
        f"/api/organizer/teams/{team.id}",
        json={"name": "Новое"},
        headers=_headers(csrf),
    )

    assert response.status_code == 200
    assert response.json()["name"] == "Новое"
    db_session.expire_all()
    assert db_session.get(Team, team.id).name == "Новое"


def test_rename_to_existing_name_is_rejected(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    first = _create_team(db_session, "Первая")
    _create_team(db_session, "Вторая")
    csrf = _login(client)

    response = client.patch(
        f"/api/organizer/teams/{first.id}",
        json={"name": "Вторая"},
        headers=_headers(csrf),
    )

    assert response.status_code == 409
    db_session.expire_all()
    assert db_session.get(Team, first.id).name == "Первая"


def test_rename_missing_team_returns_404(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    csrf = _login(client)

    response = client.patch(
        "/api/organizer/teams/999999",
        json={"name": "Новая"},
        headers=_headers(csrf),
    )

    assert response.status_code == 404


def test_delete_empty_team(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    team = _create_team(db_session, "Пустая")
    csrf = _login(client)

    response = client.delete(f"/api/organizer/teams/{team.id}", headers=_headers(csrf))

    assert response.status_code == 204
    assert db_session.get(Team, team.id) is None


def test_delete_nonempty_team_is_rejected(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    team = _create_team(db_session, "Занятая")
    _create_application(db_session, team_id=team.id)
    csrf = _login(client)

    response = client.delete(f"/api/organizer/teams/{team.id}", headers=_headers(csrf))

    assert response.status_code == 409
    assert db_session.get(Team, team.id) is not None


def test_delete_missing_team_returns_404(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    csrf = _login(client)

    response = client.delete("/api/organizer/teams/999999", headers=_headers(csrf))

    assert response.status_code == 404


def test_team_list_counts_and_detail(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    team = _create_team(db_session, "Тигры")
    member = _create_application(db_session, "Иван Петров", team_id=team.id)
    _create_application(db_session, "Пётр Сидоров")
    _login(client)

    listing = client.get("/api/organizer/teams")
    detail = client.get(f"/api/organizer/teams/{team.id}")

    assert listing.status_code == 200
    assert listing.json()["items"][0]["member_count"] == 1
    assert detail.status_code == 200
    body = detail.json()
    assert body["name"] == "Тигры"
    assert body["member_count"] == 1
    assert body["members"] == [
        {
            "id": member.id,
            "full_name": "Иван Петров",
            "course": "22ПИ-1",
            "age": 20,
            "status": "approved",
        }
    ]
    assert "health" not in body["members"][0]
    assert "motivation" not in body["members"][0]


def test_unassigned_returns_only_approved_without_team(
    client: TestClient, db_session: Session
) -> None:
    _create_organizer(db_session)
    team = _create_team(db_session, "Тигры")
    unassigned = _create_application(db_session, "Без команды")
    _create_application(db_session, "В команде", team_id=team.id)
    _create_application(db_session, "Новая", status=ApplicationStatus.UNDER_REVIEW)
    _create_application(db_session, "Отклонена", status=ApplicationStatus.REJECTED)
    _login(client)

    response = client.get("/api/organizer/teams/unassigned")

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 1
    assert body["items"] == [
        {
            "id": unassigned.id,
            "full_name": "Без команды",
            "course": "22ПИ-1",
            "age": 20,
            "created_at": "2026-02-03T10:30:00",
        }
    ]


def test_unassigned_search_and_pagination(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    _create_application(db_session, "Иван Петров", created_at=datetime(2026, 1, 1))
    _create_application(db_session, "Иван Сидоров", created_at=datetime(2026, 1, 2))
    _create_application(db_session, "Пётр Смирнов", created_at=datetime(2026, 1, 3))
    _login(client)

    response = client.get(
        "/api/organizer/teams/unassigned",
        params={"search": "Иван", "limit": 1, "offset": 1},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 2
    assert len(body["items"]) == 1


def test_assign_approved_application(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    team = _create_team(db_session, "Тигры")
    application = _create_application(db_session)
    csrf = _login(client)

    response = client.patch(
        f"/api/organizer/applications/{application.id}/team",
        json={"team_id": team.id},
        headers=_headers(csrf),
    )

    assert response.status_code == 200
    assert response.json() == {
        "id": application.id,
        "team_id": team.id,
        "changed": True,
    }
    db_session.expire_all()
    stored = db_session.get(Application, application.id)
    assert stored.team_id == team.id
    assert stored.status == ApplicationStatus.APPROVED.value


@pytest.mark.parametrize("status", [ApplicationStatus.UNDER_REVIEW, ApplicationStatus.REJECTED])
def test_assign_non_approved_application_is_rejected(
    client: TestClient, db_session: Session, status: ApplicationStatus
) -> None:
    _create_organizer(db_session)
    team = _create_team(db_session, "Тигры")
    application = _create_application(db_session, status=status)
    csrf = _login(client)

    response = client.patch(
        f"/api/organizer/applications/{application.id}/team",
        json={"team_id": team.id},
        headers=_headers(csrf),
    )

    assert response.status_code == 409
    db_session.expire_all()
    assert db_session.get(Application, application.id).team_id is None


def test_move_between_teams_and_unassign(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    first = _create_team(db_session, "Первая")
    second = _create_team(db_session, "Вторая")
    application = _create_application(db_session, team_id=first.id)
    csrf = _login(client)

    moved = client.patch(
        f"/api/organizer/applications/{application.id}/team",
        json={"team_id": second.id},
        headers=_headers(csrf),
    )
    removed = client.patch(
        f"/api/organizer/applications/{application.id}/team",
        json={"team_id": None},
        headers=_headers(csrf),
    )

    assert moved.status_code == 200
    assert moved.json()["team_id"] == second.id
    assert removed.status_code == 200
    assert removed.json()["team_id"] is None
    db_session.expire_all()
    assert db_session.get(Application, application.id).team_id is None


def test_same_team_assignment_is_noop(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    team = _create_team(db_session, "Тигры")
    application = _create_application(db_session, team_id=team.id)
    _login(client)
    csrf = client.cookies.get(settings.csrf_cookie_name)

    response = client.patch(
        f"/api/organizer/applications/{application.id}/team",
        json={"team_id": team.id},
        headers=_headers(csrf),
    )

    assert response.status_code == 200
    assert response.json()["changed"] is False
    assert db_session.get(Application, application.id).team_id == team.id


def test_assignment_missing_application_or_team_returns_404(
    client: TestClient, db_session: Session
) -> None:
    _create_organizer(db_session)
    team = _create_team(db_session, "Тигры")
    application = _create_application(db_session)
    csrf = _login(client)

    missing_application = client.patch(
        "/api/organizer/applications/999999/team",
        json={"team_id": team.id},
        headers=_headers(csrf),
    )
    missing_team = client.patch(
        f"/api/organizer/applications/{application.id}/team",
        json={"team_id": 999999},
        headers=_headers(csrf),
    )

    assert missing_application.status_code == 404
    assert missing_team.status_code == 404


def test_team_mutations_require_csrf(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    team = _create_team(db_session, "Тигры")
    application = _create_application(db_session)
    _login(client)

    create_without = client.post("/api/organizer/teams", json={"name": "Львы"})
    create_wrong = client.post(
        "/api/organizer/teams",
        json={"name": "Львы"},
        headers={"X-CSRF-Token": "wrong"},
    )
    assign_without = client.patch(
        f"/api/organizer/applications/{application.id}/team",
        json={"team_id": team.id},
    )
    rename_without = client.patch(f"/api/organizer/teams/{team.id}", json={"name": "Новое"})
    delete_without = client.delete(f"/api/organizer/teams/{team.id}")

    assert create_without.status_code == 403
    assert create_wrong.status_code == 403
    assert assign_without.status_code == 403
    assert rename_without.status_code == 403
    assert delete_without.status_code == 403
    assert db_session.query(Team).count() == 1
