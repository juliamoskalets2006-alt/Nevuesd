"""Список заявок для кабинета организатора.

Зачем: кабинет показывает только разрешённые поля и работает через backend-поиск,
фильтр и пагинацию. Тесты держат контракт: без авторизации 401, лишние поля не
утекают, сортировка/поиск/фильтр/счётчики считаются в SQL, а не на фронте.
"""

from datetime import date, datetime, timedelta

from fastapi.testclient import TestClient
from pwdlib import PasswordHash
from sqlalchemy.orm import Session

from app.models.application import Application, ApplicationStatus
from app.models.organizer import Organizer

TEST_PASSWORD = "organizer-test-password"


def _create_organizer(db_session: Session, login: str = "organizer") -> Organizer:
    organizer = Organizer(
        login=login,
        password_hash=PasswordHash.recommended().hash(TEST_PASSWORD),
    )
    db_session.add(organizer)
    db_session.flush()
    return organizer


def _login(client: TestClient, login: str = "organizer") -> None:
    response = client.post(
        "/api/auth/login",
        json={"login": login, "password": TEST_PASSWORD},
    )
    assert response.status_code == 200


def _create_application(
    db_session: Session,
    full_name: str,
    status: ApplicationStatus = ApplicationStatus.UNDER_REVIEW,
    created_at: datetime | None = None,
    course: str = "22ПИ-1",
    age: int = 20,
) -> Application:
    application = Application(
        full_name=full_name,
        birth_date=date(2004, 5, 12),
        age=age,
        course=course,
        telegram="https://t.me/test",
        motivation="Мотивация",
        facts="Факты",
        visited="no",
        fee="yes",
        health="no",
        status=status.value,
        created_at=created_at or datetime(2026, 1, 1, 12, 0),
    )
    db_session.add(application)
    db_session.flush()
    return application


def test_list_requires_authorization(client: TestClient) -> None:
    response = client.get("/api/organizer/applications")

    assert response.status_code == 401
    assert response.json() == {"detail": "Требуется авторизация"}


def test_list_returns_only_allowed_fields(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    _create_application(db_session, "Иванов Иван Иванович")
    _login(client)

    response = client.get("/api/organizer/applications")

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 1
    item = body["items"][0]
    assert set(item) == {"id", "full_name", "course", "age", "created_at", "status"}
    assert item["full_name"] == "Иванов Иван Иванович"
    assert item["status"] == "under_review"
    assert "motivation" not in item
    assert "health_details" not in item
    assert "telegram" not in item


def test_list_sorts_by_created_at_newest_first(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    _create_application(db_session, "Старая", created_at=datetime(2026, 1, 1, 10, 0))
    _create_application(db_session, "Новая", created_at=datetime(2026, 1, 3, 10, 0))
    _create_application(db_session, "Средняя", created_at=datetime(2026, 1, 2, 10, 0))
    _login(client)

    response = client.get("/api/organizer/applications")

    names = [item["full_name"] for item in response.json()["items"]]
    assert names == ["Новая", "Средняя", "Старая"]


def test_search_by_full_name_is_case_insensitive(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    _create_application(db_session, "Иван Петров", created_at=datetime(2026, 1, 1))
    _create_application(db_session, "Пётр Иванов", created_at=datetime(2026, 1, 2))
    _create_application(db_session, "Анна Сидорова", created_at=datetime(2026, 1, 3))
    _login(client)

    response = client.get("/api/organizer/applications", params={"search": "иван"})

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 2
    assert {item["full_name"] for item in body["items"]} == {"Иван Петров", "Пётр Иванов"}


def test_search_treats_percent_as_literal_character(
    client: TestClient, db_session: Session
) -> None:
    _create_organizer(db_session)
    _create_application(db_session, "Иван 100% Молодец", created_at=datetime(2026, 1, 1))
    _create_application(db_session, "Иван Петров", created_at=datetime(2026, 1, 2))
    _create_application(db_session, "Анна Сидорова", created_at=datetime(2026, 1, 3))
    _login(client)

    response = client.get("/api/organizer/applications", params={"search": "%"})

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 1
    assert [item["full_name"] for item in body["items"]] == ["Иван 100% Молодец"]


def test_search_treats_underscore_as_literal_character(
    client: TestClient, db_session: Session
) -> None:
    _create_organizer(db_session)
    _create_application(db_session, "Иван_Тест", created_at=datetime(2026, 1, 1))
    _create_application(db_session, "Иван Тест", created_at=datetime(2026, 1, 2))
    _create_application(db_session, "ИванXТест", created_at=datetime(2026, 1, 3))
    _login(client)

    response = client.get("/api/organizer/applications", params={"search": "_"})

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 1
    assert [item["full_name"] for item in body["items"]] == ["Иван_Тест"]


def test_filter_by_status(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    _create_application(db_session, "Новая", status=ApplicationStatus.UNDER_REVIEW)
    _create_application(db_session, "Одобренная", status=ApplicationStatus.APPROVED)
    _create_application(db_session, "Отклонённая", status=ApplicationStatus.REJECTED)
    _login(client)

    response = client.get("/api/organizer/applications", params={"status": "approved"})

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 1
    assert [item["full_name"] for item in body["items"]] == ["Одобренная"]


def test_invalid_status_is_rejected(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    _login(client)

    response = client.get("/api/organizer/applications", params={"status": "unknown"})

    assert response.status_code == 422


def test_pagination_and_total(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    for index in range(3):
        _create_application(
            db_session,
            f"Заявка {index}",
            created_at=datetime(2026, 1, 1) + timedelta(days=index),
        )
    _login(client)

    response = client.get(
        "/api/organizer/applications",
        params={"limit": 1, "offset": 1},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 3
    assert len(body["items"]) == 1
    assert body["items"][0]["full_name"] == "Заявка 1"


def test_invalid_pagination_is_rejected(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    _login(client)

    assert client.get("/api/organizer/applications", params={"limit": 0}).status_code == 422
    assert client.get("/api/organizer/applications", params={"limit": 101}).status_code == 422
    assert client.get("/api/organizer/applications", params={"offset": -1}).status_code == 422


def test_stats_are_counted_by_status(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    _create_application(db_session, "Новая 1", status=ApplicationStatus.UNDER_REVIEW)
    _create_application(db_session, "Новая 2", status=ApplicationStatus.UNDER_REVIEW)
    _create_application(db_session, "На рассмотрении", status=ApplicationStatus.UNDER_REVIEW)
    _create_application(db_session, "Одобренная", status=ApplicationStatus.APPROVED)
    _create_application(db_session, "Отклонённая", status=ApplicationStatus.REJECTED)
    _login(client)

    response = client.get("/api/organizer/applications")

    assert response.status_code == 200
    assert response.json()["stats"] == {
        "all": 5,
        "under_review": 3,
        "approved": 1,
        "rejected": 1,
    }


def test_empty_list_is_valid(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    _login(client)

    response = client.get("/api/organizer/applications")

    assert response.status_code == 200
    assert response.json() == {
        "items": [],
        "total": 0,
        "stats": {
            "all": 0,
            "under_review": 0,
            "approved": 0,
            "rejected": 0,
        },
    }


def test_search_without_matches_returns_empty_list(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    _create_application(db_session, "Иван Петров")
    _login(client)

    response = client.get("/api/organizer/applications", params={"search": "нет такого"})

    assert response.status_code == 200
    assert response.json()["items"] == []
    assert response.json()["total"] == 0


def test_created_at_is_utc_iso(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    _create_application(db_session, "Иван", created_at=datetime(2026, 2, 3, 10, 30))
    _login(client)

    response = client.get("/api/organizer/applications")

    assert response.status_code == 200
    assert response.json()["items"][0]["created_at"] == "2026-02-03T10:30:00"


def test_stats_do_not_change_with_filters(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    _create_application(db_session, "Новая", status=ApplicationStatus.UNDER_REVIEW)
    _create_application(db_session, "Одобренная", status=ApplicationStatus.APPROVED)
    _login(client)

    response = client.get("/api/organizer/applications", params={"status": "approved"})

    assert response.status_code == 200
    assert response.json()["total"] == 1
    assert response.json()["stats"]["all"] == 2
    assert response.json()["stats"]["under_review"] == 1
    assert response.json()["stats"]["approved"] == 1
