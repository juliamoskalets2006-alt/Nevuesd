"""Объявления: управление организатором и видимость для участника.

Зачем: черновики и чужие команды не должны утекать участнику. Тесты держат
аудитории, публикацию, сортировку, роли, CSRF и approved-статус аккаунта.
"""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import settings
from app.models.announcement import Announcement, AnnouncementRecipient
from app.models.application import Application, ApplicationStatus
from app.models.organizer import Organizer
from app.models.participant import ParticipantAccount
from app.models.team import Team
from app.security import hash_password

ORGANIZER_PASSWORD = "organizer-announcements-password"
PARTICIPANT_PASSWORD = "participant-password"
VALID_APPLICATION = {
    "fullName": "Иван Петров",
    "birthDate": "2004-05-12",
    "age": 20,
    "course": "22ПИ-1",
    "telegram": "https://t.me/announcement_test",
    "motivation": "Мотивация",
    "facts": "Факты",
    "visited": "no",
    "fee": "yes",
    "health": "no",
    "participantPassword": PARTICIPANT_PASSWORD,
    "consentSchool": True,
    "consentResponsibility": True,
    "consentRefund": True,
}


def _create_organizer(db_session: Session, login: str = "organizer") -> Organizer:
    organizer = Organizer(
        login=login,
        password_hash=hash_password(ORGANIZER_PASSWORD),
    )
    db_session.add(organizer)
    db_session.flush()
    return organizer


def _login_organizer(client: TestClient, login: str = "organizer") -> str:
    response = client.post(
        "/api/auth/login",
        json={"login": login, "password": ORGANIZER_PASSWORD},
    )
    assert response.status_code == 200
    csrf = client.cookies.get(settings.csrf_cookie_name)
    assert csrf is not None
    return csrf


def _create_team(db_session: Session, name: str) -> Team:
    team = Team(name=name)
    db_session.add(team)
    db_session.flush()
    return team


def _create_participant(
    client: TestClient,
    db_session: Session,
    *,
    approved: bool = True,
    team_id: int | None = None,
) -> tuple[int, str]:
    response = client.post("/api/applications", json=VALID_APPLICATION)
    assert response.status_code == 201
    application_id = response.json()["id"]
    login = response.json()["participant_login"]
    application = db_session.get(Application, application_id)
    application.status = (
        ApplicationStatus.APPROVED.value if approved else ApplicationStatus.UNDER_REVIEW.value
    )
    application.team_id = team_id
    db_session.flush()
    client.cookies.clear()
    login_response = client.post(
        "/api/participant/auth/login",
        json={"login": login, "password": PARTICIPANT_PASSWORD},
    )
    assert login_response.status_code == 200
    return application_id, login


def _create_announcement(
    client: TestClient,
    csrf: str,
    *,
    title: str = "Общее объявление",
    audience: str = "all",
    team_id: int | None = None,
    target_status: str | None = None,
) -> dict[str, object]:
    response = client.post(
        "/api/organizer/announcements",
        json={
            "title": title,
            "body": "Текст объявления",
            "audience": audience,
            "team_id": team_id,
            **({"target_status": target_status} if target_status else {}),
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert response.status_code == 201
    return response.json()


def _publish(client: TestClient, csrf: str, announcement_id: int) -> dict[str, object]:
    response = client.post(
        f"/api/organizer/announcements/{announcement_id}/publish",
        headers={"X-CSRF-Token": csrf},
    )
    assert response.status_code == 200
    return response.json()


def test_create_list_and_publish_announcement(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    csrf = _login_organizer(client)

    draft = _create_announcement(client, csrf, title="Черновик")
    assert draft["status"] == "draft"
    assert draft["published_at"] is None

    published = _publish(client, csrf, draft["id"])
    assert published["status"] == "published"
    assert published["published_at"] is not None

    listing = client.get("/api/organizer/announcements")
    assert listing.status_code == 200
    assert listing.json()["items"][0]["title"] == "Черновик"
    assert listing.json()["items"][0]["status"] == "published"


def test_team_audience_requires_existing_team_and_edit(
    client: TestClient, db_session: Session
) -> None:
    _create_organizer(db_session)
    team = _create_team(db_session, "Тигры")
    csrf = _login_organizer(client)

    invalid = client.post(
        "/api/organizer/announcements",
        json={"title": "Ошибка", "body": "Текст", "audience": "team", "team_id": None},
        headers={"X-CSRF-Token": csrf},
    )
    assert invalid.status_code == 422

    created = _create_announcement(
        client, csrf, title="Командное", audience="team", team_id=team.id
    )
    assert created["team"] == {"id": team.id, "name": "Тигры"}

    edited = client.patch(
        f"/api/organizer/announcements/{created['id']}",
        json={
            "title": "Изменено",
            "body": "Новый текст",
            "audience": "all",
            "team_id": None,
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert edited.status_code == 200
    assert edited.json()["title"] == "Изменено"
    assert edited.json()["team"] is None


def test_new_target_status_is_rejected(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    csrf = _login_organizer(client)

    response = client.post(
        "/api/organizer/announcements",
        json={
            "title": "Устаревший статус",
            "body": "Текст",
            "audience": "status",
            "target_status": "new",
        },
        headers={"X-CSRF-Token": csrf},
    )

    assert response.status_code == 422


def test_delete_announcement_and_ownership(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    _create_organizer(db_session, login="other")
    csrf = _login_organizer(client)
    created = _create_announcement(client, csrf)

    client.cookies.clear()
    other_csrf = _login_organizer(client, "other")
    other_update = client.patch(
        f"/api/organizer/announcements/{created['id']}",
        json={"title": "Чужое", "body": "Текст", "audience": "all", "team_id": None},
        headers={"X-CSRF-Token": other_csrf},
    )
    other_delete = client.delete(
        f"/api/organizer/announcements/{created['id']}",
        headers={"X-CSRF-Token": other_csrf},
    )
    assert other_update.status_code == 404
    assert other_delete.status_code == 404

    client.cookies.clear()
    csrf = _login_organizer(client)
    deleted = client.delete(
        f"/api/organizer/announcements/{created['id']}",
        headers={"X-CSRF-Token": csrf},
    )
    assert deleted.status_code == 204
    assert client.get("/api/organizer/announcements").json() == {"items": []}


def test_organizer_mutations_require_auth_and_csrf(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    payload = {"title": "Объявление", "body": "Текст", "audience": "all"}

    without_auth = client.post("/api/organizer/announcements", json=payload)
    _login_organizer(client)
    without_csrf = client.post("/api/organizer/announcements", json=payload)

    assert without_auth.status_code == 401
    assert without_csrf.status_code == 403


def test_participant_sees_only_own_audience_and_no_drafts(
    client: TestClient, db_session: Session
) -> None:
    _create_organizer(db_session)
    team_a = _create_team(db_session, "A")
    team_b = _create_team(db_session, "B")
    organizer_csrf = _login_organizer(client)
    all_published = _create_announcement(client, organizer_csrf, title="Всем")
    _publish(client, organizer_csrf, all_published["id"])
    team_a_published = _create_announcement(
        client, organizer_csrf, title="Команде A", audience="team", team_id=team_a.id
    )
    _publish(client, organizer_csrf, team_a_published["id"])
    team_b_published = _create_announcement(
        client, organizer_csrf, title="Команде B", audience="team", team_id=team_b.id
    )
    _publish(client, organizer_csrf, team_b_published["id"])
    draft = _create_announcement(client, organizer_csrf, title="Черновик")

    client.cookies.clear()
    _create_participant(client, db_session, team_id=team_a.id)
    response = client.get("/api/participant/announcements")

    assert response.status_code == 200
    titles = [item["title"] for item in response.json()["items"]]
    assert titles == ["Команде A", "Всем"]
    assert "Черновик" not in titles
    assert "Команде B" not in titles
    assert draft["status"] == "draft"


def test_participant_team_none_sees_only_all(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    team = _create_team(db_session, "A")
    organizer_csrf = _login_organizer(client)
    all_announcement = _create_announcement(client, organizer_csrf, title="Всем")
    _publish(client, organizer_csrf, all_announcement["id"])
    team_announcement = _create_announcement(
        client, organizer_csrf, title="Команде", audience="team", team_id=team.id
    )
    _publish(client, organizer_csrf, team_announcement["id"])

    client.cookies.clear()
    _create_participant(client, db_session, team_id=None)
    titles = [
        item["title"] for item in client.get("/api/participant/announcements").json()["items"]
    ]
    assert titles == ["Всем"]


def test_non_approved_and_inactive_participants_see_nothing(
    client: TestClient, db_session: Session
) -> None:
    _create_organizer(db_session)
    organizer_csrf = _login_organizer(client)
    announcement = _create_announcement(client, organizer_csrf, title="Всем")
    _publish(client, organizer_csrf, announcement["id"])
    client.cookies.clear()
    _create_participant(client, db_session, approved=False)
    assert client.get("/api/participant/announcements").json() == {"items": []}

    from app.models.participant import ParticipantAccount

    account = db_session.query(ParticipantAccount).order_by(ParticipantAccount.id.desc()).first()
    assert account is not None
    account.is_active = False
    db_session.flush()
    client.cookies.clear()
    assert (
        client.post(
            "/api/participant/auth/login",
            json={"login": account.login, "password": PARTICIPANT_PASSWORD},
        ).status_code
        == 401
    )


def test_participant_cannot_manage_or_read_drafts(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    organizer_csrf = _login_organizer(client)
    draft = _create_announcement(client, organizer_csrf)
    client.cookies.clear()
    _create_participant(client, db_session)

    assert client.get("/api/organizer/announcements").status_code == 401
    assert (
        client.post(
            "/api/organizer/announcements",
            json={"title": "X", "body": "Y", "audience": "all"},
        ).status_code
        == 401
    )
    assert "Черновик" not in str(client.get("/api/participant/announcements").json())
    assert draft["id"] is not None


def test_announcement_sorting_newest_first(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    organizer_csrf = _login_organizer(client)
    first = _create_announcement(client, organizer_csrf, title="Первое")
    _publish(client, organizer_csrf, first["id"])
    second = _create_announcement(client, organizer_csrf, title="Второе")
    _publish(client, organizer_csrf, second["id"])
    client.cookies.clear()
    _create_participant(client, db_session)

    titles = [
        item["title"] for item in client.get("/api/participant/announcements").json()["items"]
    ]
    assert titles == ["Второе", "Первое"]


def _login_existing_participant(client: TestClient, login: str) -> None:
    client.cookies.clear()
    response = client.post(
        "/api/participant/auth/login",
        json={"login": login, "password": PARTICIPANT_PASSWORD},
    )
    assert response.status_code == 200


def test_status_recipients_are_fixed_at_publication(
    client: TestClient, db_session: Session
) -> None:
    _create_organizer(db_session)
    under_review_id, under_review_login = _create_participant(client, db_session, approved=False)
    rejected_id, rejected_login = _create_participant(client, db_session, approved=False)
    inactive_id, _ = _create_participant(client, db_session, approved=False)
    under_review = db_session.get(Application, under_review_id)
    rejected = db_session.get(Application, rejected_id)
    inactive = db_session.get(Application, inactive_id)
    under_review.status = ApplicationStatus.UNDER_REVIEW.value
    rejected.status = ApplicationStatus.REJECTED.value
    inactive.status = ApplicationStatus.UNDER_REVIEW.value
    inactive_account = (
        db_session.query(ParticipantAccount).filter_by(application_id=inactive_id).one()
    )
    inactive_account.is_active = False
    db_session.flush()

    client.cookies.clear()
    organizer_csrf = _login_organizer(client)
    status_draft = client.post(
        "/api/organizer/announcements",
        json={
            "title": "Для under_review",
            "body": "Получатели фиксируются при публикации",
            "audience": "status",
            "target_status": "under_review",
        },
        headers={"X-CSRF-Token": organizer_csrf},
    )
    assert status_draft.status_code == 201
    assert status_draft.json()["target_status"] == "under_review"

    assert db_session.query(AnnouncementRecipient).count() == 0
    published = _publish(client, organizer_csrf, status_draft.json()["id"])
    assert published["status"] == "published"
    assert db_session.query(AnnouncementRecipient).count() == 1
    # Повторная публикация не пересчитывает и не дублирует получателей.
    _publish(client, organizer_csrf, status_draft.json()["id"])
    assert db_session.query(AnnouncementRecipient).count() == 1

    _login_existing_participant(client, under_review_login)
    titles = [
        item["title"] for item in client.get("/api/participant/announcements").json()["items"]
    ]
    assert titles == ["Для under_review"]

    # Смена статуса не отбирает уже зафиксированное объявление.
    under_review.status = ApplicationStatus.APPROVED.value
    db_session.flush()
    _login_existing_participant(client, under_review_login)
    titles = [
        item["title"] for item in client.get("/api/participant/announcements").json()["items"]
    ]
    assert titles == ["Для under_review"]

    # Новое объявление для approved получает тот же участник.
    client.cookies.clear()
    organizer_csrf = _login_organizer(client)
    approved = client.post(
        "/api/organizer/announcements",
        json={
            "title": "Для approved",
            "body": "Новое сообщение",
            "audience": "status",
            "target_status": "approved",
        },
        headers={"X-CSRF-Token": organizer_csrf},
    )
    assert approved.status_code == 201
    _publish(client, organizer_csrf, approved.json()["id"])

    _login_existing_participant(client, under_review_login)
    titles = [
        item["title"] for item in client.get("/api/participant/announcements").json()["items"]
    ]
    assert set(titles) == {"Для under_review", "Для approved"}

    # Участник с другим статусом не получил первое объявление.
    _login_existing_participant(client, rejected_login)
    titles = [
        item["title"] for item in client.get("/api/participant/announcements").json()["items"]
    ]
    assert "Для under_review" not in titles
    assert "Для approved" not in titles


def test_published_status_audience_cannot_be_changed(
    client: TestClient, db_session: Session
) -> None:
    _create_organizer(db_session)
    organizer_csrf = _login_organizer(client)
    created = client.post(
        "/api/organizer/announcements",
        json={
            "title": "По статусу",
            "body": "Текст",
            "audience": "status",
            "target_status": "under_review",
        },
        headers={"X-CSRF-Token": organizer_csrf},
    ).json()
    _publish(client, organizer_csrf, created["id"])

    response = client.patch(
        f"/api/organizer/announcements/{created['id']}",
        json={
            "title": "Изменённый текст",
            "body": "Новый текст",
            "audience": "status",
            "target_status": "approved",
        },
        headers={"X-CSRF-Token": organizer_csrf},
    )
    assert response.status_code == 409

    text_edit = client.patch(
        f"/api/organizer/announcements/{created['id']}",
        json={
            "title": "Изменённый текст",
            "body": "Новый текст",
            "audience": "status",
            "target_status": "under_review",
        },
        headers={"X-CSRF-Token": organizer_csrf},
    )
    assert text_edit.status_code == 200
    assert text_edit.json()["target_status"] == "under_review"


def test_status_new_recipient_and_new_account_after_publication(
    client: TestClient, db_session: Session
) -> None:
    _create_organizer(db_session)
    _first_id, first_login = _create_participant(client, db_session, approved=False)
    client.cookies.clear()
    csrf = _login_organizer(client)
    announcement = _create_announcement(
        client, csrf, title="Для under_review", audience="status", target_status="under_review"
    )
    _publish(client, csrf, announcement["id"])
    assert db_session.query(AnnouncementRecipient).count() == 1

    _second_id, second_login = _create_participant(client, db_session, approved=False)
    _login_existing_participant(client, second_login)
    titles = [
        item["title"] for item in client.get("/api/participant/announcements").json()["items"]
    ]
    assert titles == []

    _login_existing_participant(client, first_login)
    titles = [
        item["title"] for item in client.get("/api/participant/announcements").json()["items"]
    ]
    assert titles == ["Для under_review"]


def test_recipient_failure_rolls_back_publication(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.routers import announcements as module

    _create_organizer(db_session)
    _create_participant(client, db_session, approved=False)
    client.cookies.clear()
    csrf = _login_organizer(client)
    announcement = _create_announcement(
        client, csrf, title="Сломанная публикация", audience="status", target_status="under_review"
    )

    def fail_recipient(**kwargs: object) -> None:
        raise SQLAlchemyError("recipient insert failed")

    monkeypatch.setattr(module, "AnnouncementRecipient", fail_recipient)
    response = client.post(
        f"/api/organizer/announcements/{announcement['id']}/publish",
        headers={"X-CSRF-Token": csrf},
    )

    db_session.expire_all()
    stored = db_session.get(Announcement, announcement["id"])
    assert response.status_code == 503
    assert stored is not None
    assert stored.status == "draft"
    assert stored.published_at is None
    assert db_session.query(AnnouncementRecipient).count() == 0


def test_text_edit_keeps_status_recipients(client: TestClient, db_session: Session) -> None:
    _create_organizer(db_session)
    _create_participant(client, db_session, approved=False)
    client.cookies.clear()
    csrf = _login_organizer(client)
    announcement = _create_announcement(
        client, csrf, title="До", audience="status", target_status="under_review"
    )
    _publish(client, csrf, announcement["id"])
    before = db_session.query(AnnouncementRecipient).count()

    response = client.patch(
        f"/api/organizer/announcements/{announcement['id']}",
        json={
            "title": "После",
            "body": "Новый текст",
            "audience": "status",
            "target_status": "under_review",
        },
        headers={"X-CSRF-Token": csrf},
    )

    assert response.status_code == 200
    assert db_session.query(AnnouncementRecipient).count() == before == 1


def test_published_all_team_audience_keeps_old_edit_behavior(
    client: TestClient, db_session: Session
) -> None:
    _create_organizer(db_session)
    team = _create_team(db_session, "Тигры")
    csrf = _login_organizer(client)
    all_published = _create_announcement(client, csrf, title="Всем")
    _publish(client, csrf, all_published["id"])
    to_team = client.patch(
        f"/api/organizer/announcements/{all_published['id']}",
        json={"title": "Всем", "body": "Текст", "audience": "team", "team_id": team.id},
        headers={"X-CSRF-Token": csrf},
    )
    assert to_team.status_code == 200
    assert to_team.json()["audience"] == "team"

    team_published = _create_announcement(
        client, csrf, title="Команде", audience="team", team_id=team.id
    )
    _publish(client, csrf, team_published["id"])
    to_all = client.patch(
        f"/api/organizer/announcements/{team_published['id']}",
        json={"title": "Команде", "body": "Текст", "audience": "all", "team_id": None},
        headers={"X-CSRF-Token": csrf},
    )
    assert to_all.status_code == 200
    assert to_all.json()["audience"] == "all"
