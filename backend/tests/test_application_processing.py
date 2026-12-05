"""Полная заявка, смена статуса и история переходов.

Зачем: организатор видит чувствительные данные только в полной заявке, а смена
статуса проходит матрицу на backend. Тесты держат 401/404/403/409/422, все 16
комбинаций статусов, запись истории и откат статуса при сбое истории.
"""

from datetime import date, datetime

import pytest
from fastapi.testclient import TestClient
from pwdlib import PasswordHash
from sqlalchemy import event
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import settings
from app.models.application import (
    Application,
    ApplicationConsent,
    ApplicationStatus,
    ApplicationStatusHistory,
)
from app.models.organizer import Organizer
from app.status_transitions import ALLOWED_TRANSITIONS

TEST_PASSWORD = "processing-test-password"
ALL_STATUSES = list(ApplicationStatus)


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


def _create_application(
    db_session: Session,
    status: ApplicationStatus = ApplicationStatus.UNDER_REVIEW,
    with_consents: bool = True,
) -> Application:
    application = Application(
        full_name="Иванов Иван Иванович",
        birth_date=date(2004, 5, 12),
        age=20,
        course="22ПИ-1",
        telegram="https://t.me/test_user",
        vk="https://vk.com/test_user",
        organizations="Клуб программистов",
        source="Telegram",
        motivation="Хочу на НЕвыезд",
        facts="Умею играть на гитаре",
        meme="Кот в наушниках",
        visited="no",
        fee="yes",
        health="yes",
        health_details="Аллергия на цитрусовые",
        status=status.value,
        created_at=datetime(2026, 2, 3, 10, 30),
    )
    db_session.add(application)
    db_session.flush()
    if with_consents:
        db_session.add(
            ApplicationConsent(
                application_id=application.id,
                consent_school=True,
                consent_responsibility=True,
                consent_refund=True,
            )
        )
        db_session.flush()
    return application


def _patch_status(
    client: TestClient,
    application_id: int,
    new_status: ApplicationStatus | str,
    csrf: str | None,
) -> object:
    headers = {"X-CSRF-Token": csrf} if csrf else {}
    return client.patch(
        f"/api/organizer/applications/{application_id}/status",
        json={"status": new_status},
        headers=headers,
    )


def _history_rows(db_session: Session) -> list[ApplicationStatusHistory]:
    return db_session.query(ApplicationStatusHistory).order_by(ApplicationStatusHistory.id).all()


def test_full_application_requires_authorization(client: TestClient) -> None:
    response = client.get("/api/organizer/applications/1")

    assert response.status_code == 401
    assert response.json() == {"detail": "Требуется авторизация"}


def test_full_application_returns_all_fields_and_consents(
    client: TestClient, db_session: Session
) -> None:
    organizer = _create_organizer(db_session)
    application = _create_application(db_session, status=ApplicationStatus.REJECTED)
    csrf = _login(client)
    assert (
        _patch_status(client, application.id, ApplicationStatus.UNDER_REVIEW, csrf).status_code
        == 200
    )

    response = client.get(f"/api/organizer/applications/{application.id}")

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {
        "id",
        "full_name",
        "birth_date",
        "age",
        "course",
        "telegram",
        "vk",
        "organizations",
        "source",
        "motivation",
        "facts",
        "meme",
        "visited",
        "fee",
        "health",
        "health_details",
        "created_at",
        "status",
        "consents",
        "history",
        "allowed_transitions",
        "participant_account",
    }
    assert body["full_name"] == "Иванов Иван Иванович"
    assert body["birth_date"] == "2004-05-12"
    assert body["health"] == "yes"
    assert body["health_details"] == "Аллергия на цитрусовые"
    assert body["motivation"] == "Хочу на НЕвыезд"
    assert body["consents"] == {
        "consent_school": True,
        "consent_responsibility": True,
        "consent_refund": True,
    }
    assert body["status"] == "under_review"
    assert body["allowed_transitions"] == ["approved", "rejected"]
    assert body["participant_account"] is None
    assert len(body["history"]) == 1
    assert body["history"][0]["previous_status"] == "rejected"
    assert body["history"][0]["new_status"] == "under_review"
    assert body["history"][0]["organizer_login"] == organizer.login
    assert body["history"][0]["changed_at"] is not None


def test_full_application_without_consents_returns_null(
    client: TestClient, db_session: Session
) -> None:
    _create_organizer(db_session)
    application = _create_application(db_session, with_consents=False)
    _login(client)

    response = client.get(f"/api/organizer/applications/{application.id}")

    assert response.status_code == 200
    assert response.json()["consents"] is None


def test_full_application_missing_returns_404(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    _login(client)

    response = client.get("/api/organizer/applications/999999")

    assert response.status_code == 404


@pytest.mark.parametrize(
    ("current", "target"),
    [(current, target) for current in ALL_STATUSES for target in ALL_STATUSES],
)
def test_status_transition_matrix(
    client: TestClient,
    db_session: Session,
    current: ApplicationStatus,
    target: ApplicationStatus,
) -> None:
    organizer = _create_organizer(db_session)
    application = _create_application(db_session, status=current)
    csrf = _login(client)

    response = _patch_status(client, application.id, target, csrf)

    db_session.expire_all()
    stored = db_session.get(Application, application.id)
    history = _history_rows(db_session)

    if target == current:
        assert response.status_code == 200
        assert response.json() == {
            "id": application.id,
            "status": current.value,
            "changed": False,
        }
        assert stored is not None and stored.status == current.value
        assert history == []
        return

    if target in ALLOWED_TRANSITIONS[current]:
        assert response.status_code == 200
        assert response.json() == {
            "id": application.id,
            "status": target.value,
            "changed": True,
        }
        assert stored is not None and stored.status == target.value
        assert len(history) == 1
        assert history[0].previous_status == current.value
        assert history[0].new_status == target.value
        assert history[0].organizer_id == organizer.id
        return

    assert response.status_code == 409
    assert stored is not None and stored.status == current.value
    assert history == []


def test_invalid_status_value_is_rejected(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    application = _create_application(db_session)
    csrf = _login(client)

    response = _patch_status(client, application.id, "unknown", csrf)

    assert response.status_code == 422


def test_new_status_is_no_longer_accepted(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    application = _create_application(db_session)
    csrf = _login(client)

    response = _patch_status(client, application.id, "new", csrf)

    assert response.status_code == 422


def test_status_change_requires_authentication(client: TestClient, db_session: Session) -> None:
    application = _create_application(db_session)

    response = _patch_status(client, application.id, ApplicationStatus.UNDER_REVIEW, None)

    assert response.status_code == 401


def test_status_change_requires_csrf(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    application = _create_application(db_session)
    _login(client)

    without_token = _patch_status(client, application.id, ApplicationStatus.UNDER_REVIEW, None)
    wrong_token = _patch_status(client, application.id, ApplicationStatus.UNDER_REVIEW, "wrong")

    assert without_token.status_code == 403
    assert wrong_token.status_code == 403
    assert _history_rows(db_session) == []


def test_status_change_missing_application_returns_404(
    client: TestClient, db_session: Session
) -> None:
    _create_organizer(db_session)
    csrf = _login(client)

    response = _patch_status(client, 999999, ApplicationStatus.UNDER_REVIEW, csrf)

    assert response.status_code == 404


def test_history_is_returned_newest_first(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    application = _create_application(db_session, status=ApplicationStatus.REJECTED)
    csrf = _login(client)

    assert (
        _patch_status(client, application.id, ApplicationStatus.UNDER_REVIEW, csrf).status_code
        == 200
    )
    assert (
        _patch_status(client, application.id, ApplicationStatus.APPROVED, csrf).status_code == 200
    )

    response = client.get(f"/api/organizer/applications/{application.id}")

    history = response.json()["history"]
    assert [event["previous_status"] for event in history] == ["under_review", "rejected"]
    assert [event["new_status"] for event in history] == ["approved", "under_review"]


def test_history_failure_rolls_back_status(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    application = _create_application(db_session, status=ApplicationStatus.REJECTED)
    csrf = _login(client)

    def fail_history_insert(session: Session, flush_context: object, instances: object) -> None:
        if any(isinstance(obj, ApplicationStatusHistory) for obj in session.new):
            raise IntegrityError(
                "INSERT INTO application_status_history",
                {"application_id": application.id},
                Exception("history write failed"),
            )

    event.listen(db_session, "before_flush", fail_history_insert)
    try:
        response = _patch_status(client, application.id, ApplicationStatus.UNDER_REVIEW, csrf)
    finally:
        event.remove(db_session, "before_flush", fail_history_insert)

    db_session.expire_all()
    stored = db_session.get(Application, application.id)

    assert response.status_code == 503
    assert stored is not None and stored.status == ApplicationStatus.REJECTED.value
    assert _history_rows(db_session) == []


def test_history_has_no_mutation_endpoint(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    application = _create_application(db_session)
    csrf = _login(client)

    delete_response = client.delete(
        f"/api/organizer/applications/{application.id}/history",
        headers={"X-CSRF-Token": csrf},
    )
    patch_response = client.patch(
        f"/api/organizer/applications/{application.id}/history",
        json={"previous_status": "under_review", "new_status": "approved"},
        headers={"X-CSRF-Token": csrf},
    )

    assert delete_response.status_code in {404, 405}
    assert patch_response.status_code in {404, 405}
