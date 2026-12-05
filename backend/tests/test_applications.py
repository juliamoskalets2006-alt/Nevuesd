"""Приём заявок: валидация полей, атомарность сохранения и безопасные ошибки API.

Зачем: форма — вход в систему. Эти тесты держат границы: обязательные поля и их
длина, возраст 18–99, значения «да/нет», три обязательных согласия, связка
«health=yes → подробности». Отдельный тест проверяет, что при сбое записи согласия
не остаётся полузаявки, а клиент не видит внутренних деталей ошибки.
"""

import logging

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, text
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session

from app.models.application import Application, ApplicationConsent

VALID_PAYLOAD = {
    "fullName": "Иванов Иван Иванович",
    "birthDate": "2004-05-12",
    "age": 20,
    "course": "22ПИ-1",
    "telegram": "https://t.me/test_user",
    "vk": "https://vk.com/test_user",
    "organizations": "Клуб программистов",
    "source": "Telegram",
    "motivation": "Хочу познакомиться с крутыми ребятами",
    "facts": "1. Играю на гитаре\n2. Знаю три языка\n3. Сплю мало",
    "meme": "Кот в наушниках",
    "visited": "no",
    "fee": "yes",
    "health": "yes",
    "healthDetails": "Аллергия на цитрусовые",
    "participantPassword": "participant-password",
    "consentSchool": True,
    "consentResponsibility": True,
    "consentRefund": True,
}


def _payload(**overrides: object) -> dict[str, object]:
    """Валидная заявка с точечными правками для проверяемого случая."""
    data: dict[str, object] = dict(VALID_PAYLOAD)
    data.update(overrides)
    return data


# Сырой INSERT в applications для проверки ограничений самой базы, без модели.
RAW_APPLICATION_COLUMNS = (
    "full_name, birth_date, age, course, telegram, motivation, facts, "
    "visited, fee, health, created_at"
)
RAW_APPLICATION_VALUES = (
    "'Тест БД', DATE '2000-01-01', 20, '22ПИ-1', 'https://t.me/db_test', "
    "'Мотивация', 'Факты', 'no', 'yes', 'no', TIMESTAMP '2026-01-01 00:00:00'"
)


def test_new_application_gets_under_review_status(client: TestClient, db_session: Session) -> None:
    response = client.post("/api/applications", json=_payload())

    assert response.status_code == 201
    application = db_session.get(Application, response.json()["id"])
    assert application is not None
    assert application.status == "under_review"


def test_client_cannot_set_status_via_public_application(
    client: TestClient, db_session: Session
) -> None:
    response = client.post("/api/applications", json=_payload(status="approved"))

    assert response.status_code == 201
    assert response.json()["status"] == "ok"
    assert set(response.json()) == {"id", "status", "participant_login"}
    assert response.json()["participant_login"] == f"participant-{response.json()['id']}"
    application = db_session.get(Application, response.json()["id"])
    assert application is not None
    assert application.status == "under_review"


def test_database_defaults_status_to_under_review(db_session: Session) -> None:
    status = db_session.execute(
        text(
            f"INSERT INTO applications ({RAW_APPLICATION_COLUMNS}) "
            f"VALUES ({RAW_APPLICATION_VALUES}) RETURNING status"
        )
    ).scalar_one()

    assert status == "under_review"


def test_database_rejects_invalid_status(db_session: Session) -> None:
    with pytest.raises(IntegrityError):
        db_session.execute(
            text(
                f"INSERT INTO applications ({RAW_APPLICATION_COLUMNS}, status) "
                f"VALUES ({RAW_APPLICATION_VALUES}, 'unknown')"
            )
        )

    db_session.rollback()


def test_database_rejects_null_status(db_session: Session) -> None:
    with pytest.raises(IntegrityError):
        db_session.execute(
            text(
                f"INSERT INTO applications ({RAW_APPLICATION_COLUMNS}, status) "
                f"VALUES ({RAW_APPLICATION_VALUES}, NULL)"
            )
        )

    db_session.rollback()


def test_valid_application_is_saved_with_consents(client: TestClient, db_session: Session) -> None:
    response = client.post("/api/applications", json=_payload())

    assert response.status_code == 201
    body = response.json()
    assert body["status"] == "ok"
    assert isinstance(body["id"], int)

    application = db_session.get(Application, body["id"])
    assert application is not None
    assert application.full_name == "Иванов Иван Иванович"
    assert application.age == 20
    assert application.visited == "no"
    assert application.health_details == "Аллергия на цитрусовые"

    consent = (
        db_session.query(ApplicationConsent)
        .filter(ApplicationConsent.application_id == body["id"])
        .one()
    )
    assert consent.consent_school is True
    assert consent.consent_responsibility is True
    assert consent.consent_refund is True


@pytest.mark.parametrize(
    "field",
    [
        "fullName",
        "birthDate",
        "age",
        "course",
        "telegram",
        "motivation",
        "facts",
        "visited",
        "fee",
        "health",
        "consentSchool",
        "consentResponsibility",
        "consentRefund",
    ],
)
def test_missing_required_field_is_rejected(client: TestClient, field: str) -> None:
    payload = _payload()
    payload.pop(field)

    response = client.post("/api/applications", json=payload)

    assert response.status_code == 422


@pytest.mark.parametrize("field", ["fullName", "course", "telegram", "motivation", "facts"])
def test_blank_required_text_is_rejected(client: TestClient, field: str) -> None:
    response = client.post("/api/applications", json=_payload(**{field: "   "}))

    assert response.status_code == 422


@pytest.mark.parametrize("age", [17, 100])
def test_age_outside_18_99_is_rejected(client: TestClient, age: int) -> None:
    response = client.post("/api/applications", json=_payload(age=age))

    assert response.status_code == 422


@pytest.mark.parametrize("field", ["visited", "fee", "health"])
def test_yes_no_fields_reject_other_values(client: TestClient, field: str) -> None:
    response = client.post("/api/applications", json=_payload(**{field: "maybe"}))

    assert response.status_code == 422


@pytest.mark.parametrize("field", ["consentSchool", "consentResponsibility", "consentRefund"])
def test_each_consent_must_be_given(client: TestClient, field: str) -> None:
    response = client.post("/api/applications", json=_payload(**{field: False}))

    assert response.status_code == 422


@pytest.mark.parametrize("field", ["consentSchool", "consentResponsibility", "consentRefund"])
@pytest.mark.parametrize("value", [False, 1, 1.0, "true", "1"])
def test_consent_requires_strict_json_boolean_true(
    client: TestClient, field: str, value: object
) -> None:
    """Согласие принимается только как настоящий boolean true, не как 1 или строка."""
    response = client.post("/api/applications", json=_payload(**{field: value}))

    assert response.status_code == 422


def test_health_yes_requires_details(client: TestClient) -> None:
    without_details = _payload(health="yes")
    without_details.pop("healthDetails")

    assert client.post("/api/applications", json=without_details).status_code == 422
    assert client.post("/api/applications", json=_payload(healthDetails="   ")).status_code == 422


def test_health_no_allows_empty_details(client: TestClient) -> None:
    payload = _payload(health="no")
    payload.pop("healthDetails")

    assert client.post("/api/applications", json=payload).status_code == 201


@pytest.mark.parametrize(
    ("field", "length"),
    [
        ("fullName", 256),
        ("course", 101),
        ("telegram", 256),
        ("vk", 256),
        ("organizations", 501),
        ("source", 256),
        ("meme", 256),
    ],
)
def test_field_longer_than_database_limit_is_rejected(
    client: TestClient, field: str, length: int
) -> None:
    response = client.post("/api/applications", json=_payload(**{field: "a" * length}))

    assert response.status_code == 422


def test_blank_optional_fields_are_stored_as_none(client: TestClient, db_session: Session) -> None:
    payload = _payload(vk="", organizations="   ", source="", meme="")
    response = client.post("/api/applications", json=payload)

    assert response.status_code == 201
    application = db_session.get(Application, response.json()["id"])
    assert application.vk is None
    assert application.organizations is None
    assert application.source is None
    assert application.meme is None


def test_saving_error_rolls_back_and_hides_internals(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.routers import applications as router_module

    def broken_consent(**kwargs: object) -> None:
        raise OperationalError("INSERT INTO application_consents", {}, Exception("db down"))

    monkeypatch.setattr(router_module, "ApplicationConsent", broken_consent)

    response = client.post("/api/applications", json=_payload())

    assert response.status_code == 503
    assert "db down" not in response.text
    assert "INSERT" not in response.text
    assert db_session.query(Application).count() == 0


def test_database_error_is_logged_without_personal_data(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    from app.routers import applications as router_module

    pii_name = "Иванов Иван Иванович"
    pii_health = "Аллергия на цитрусовые"

    def broken_consent(**kwargs: object) -> None:
        raise OperationalError(
            f"INSERT INTO application_consents VALUES ('{pii_name}', '{pii_health}')",
            {"full_name": pii_name, "health_details": pii_health},
            Exception("db down"),
        )

    monkeypatch.setattr(router_module, "ApplicationConsent", broken_consent)

    with caplog.at_level(logging.ERROR, logger="app.routers.applications"):
        response = client.post("/api/applications", json=_payload())

    assert response.status_code == 503
    assert response.json() == {"detail": "Не удалось сохранить заявку. Попробуйте ещё раз."}

    rendered = "\n".join(logging.Formatter().format(record) for record in caplog.records)
    assert "Не удалось сохранить заявку" in rendered
    assert "database error: OperationalError" in rendered
    assert pii_name not in rendered
    assert pii_health not in rendered
    assert "INSERT" not in rendered


def test_real_consent_insert_failure_rolls_back_both_tables(
    client: TestClient, db_session: Session
) -> None:
    """Реальный сбой flush при вставке согласия не оставляет полузаявки."""

    def fail_consent_insert(session: Session, flush_context: object, instances: object) -> None:
        if any(isinstance(obj, ApplicationConsent) for obj in session.new):
            raise IntegrityError(
                "INSERT INTO application_consents",
                {"application_id": 1, "health_details": "Аллергия на цитрусовые"},
                Exception("consent write failed"),
            )

    event.listen(db_session, "before_flush", fail_consent_insert)
    try:
        response = client.post("/api/applications", json=_payload())
    finally:
        event.remove(db_session, "before_flush", fail_consent_insert)

    assert response.status_code == 503
    assert db_session.query(Application).count() == 0
    assert db_session.query(ApplicationConsent).count() == 0
