"""Миграции: одна линия истории, откат работает, модели совпадают со схемой.

Зачем: схема базы — самый дорогой артефакт. Эти тесты ловят три типовые поломки:
две миграции от одного родителя (две «головы»), миграцию без рабочего downgrade
и модель, поменянную без миграции.
"""

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import CheckConstraint, inspect, text


def test_single_head(alembic_config: Config) -> None:
    heads = ScriptDirectory.from_config(alembic_config).get_heads()

    assert len(heads) <= 1, f"У миграций несколько голов: {heads}. Нужна одна линия истории"


def test_downgrade_and_upgrade_again(alembic_config: Config) -> None:
    # AI: прогоняем полный цикл на тестовой базе. Миграция, у которой downgrade
    # не обратен upgrade, падает здесь, а не на сервере в момент отката релиза.
    command.downgrade(alembic_config, "base")
    command.upgrade(alembic_config, "head")


def test_existing_applications_get_under_review_status_on_migration(alembic_config: Config) -> None:
    """Заявка, созданная до появления статуса, после миграции получает under_review."""
    from app.db import engine

    # AI: откатываемся к ревизии до статусов и вставляем строку сырым SQL — модели
    # уже знают про status, поэтому проверить перенос данных можно только так.
    command.downgrade(alembic_config, "1786ae917e4e")
    application_id: int | None = None
    try:
        with engine.begin() as connection:
            application_id = connection.execute(
                text(
                    "INSERT INTO applications "
                    "(full_name, birth_date, age, course, telegram, motivation, facts, "
                    "visited, fee, health, created_at) VALUES "
                    "('Миграционный Тест', DATE '2000-01-01', 20, '22ПИ-1', "
                    "'https://t.me/migration', 'Мотивация', 'Факты', 'no', 'yes', 'no', "
                    "TIMESTAMP '2026-01-01 00:00:00') RETURNING id"
                )
            ).scalar_one()

        command.upgrade(alembic_config, "head")

        with engine.connect() as connection:
            status, team_id = connection.execute(
                text("SELECT status, team_id FROM applications WHERE id = :id"),
                {"id": application_id},
            ).one()
            account_count = connection.execute(
                text("SELECT count(*) FROM participant_accounts WHERE application_id = :id"),
                {"id": application_id},
            ).scalar_one()

        assert status == "under_review"
        assert team_id is None
        assert account_count == 0
    finally:
        command.upgrade(alembic_config, "head")
        if application_id is not None:
            with engine.begin() as connection:
                connection.execute(
                    text("DELETE FROM applications WHERE id = :id"),
                    {"id": application_id},
                )


def test_models_match_migrations() -> None:
    import app.models  # noqa: F401 — регистрирует модели в Base.metadata
    from app.db import Base, engine

    with engine.connect() as connection:
        context = MigrationContext.configure(connection, opts={"compare_type": True})
        diff = compare_metadata(context, Base.metadata)

    assert diff == [], (
        "Модели расходятся со схемой, которую дают миграции. Создайте миграцию: "
        f"alembic revision --autogenerate -m '...'. Расхождения: {diff}"
    )


def test_status_check_constraint_has_model_name() -> None:
    """Имя CHECK-ограничения совпадает с именем из naming convention модели."""
    from app.db import engine

    with engine.connect() as connection:
        names = {
            constraint["name"]
            for constraint in inspect(connection).get_check_constraints("applications")
        }

    assert "ck_applications_status_valid" in names, names


def test_auth_tables_have_constraints_and_cascade() -> None:
    """Организаторы уникальны по логину, сессии — по хешу, FK удаляет сессии каскадом."""
    from app.db import engine

    inspector = inspect(engine)

    organizer_uniques = {
        constraint["name"] for constraint in inspector.get_unique_constraints("organizers")
    }
    assert "uq_organizers_login" in organizer_uniques

    session_uniques = {
        constraint["name"] for constraint in inspector.get_unique_constraints("organizer_sessions")
    }
    assert "uq_organizer_sessions_token_hash" in session_uniques

    foreign_keys = inspector.get_foreign_keys("organizer_sessions")
    assert len(foreign_keys) == 1
    assert foreign_keys[0]["referred_table"] == "organizers"
    assert foreign_keys[0]["options"].get("ondelete") == "CASCADE"

    indexes = {index["name"] for index in inspector.get_indexes("organizer_sessions")}
    assert {
        "ix_organizer_sessions_organizer_id",
        "ix_organizer_sessions_expires_at",
    } <= indexes

    columns = {column["name"]: column for column in inspector.get_columns("organizers")}
    assert columns["is_active"]["nullable"] is False
    assert "true" in (columns["is_active"]["default"] or "").lower()


def test_status_history_schema() -> None:
    """История статусов связана с заявкой и организатором, значения ограничены CHECK."""
    from app.db import engine

    inspector = inspect(engine)

    foreign_keys = {
        (fk["referred_table"], fk["options"].get("ondelete"))
        for fk in inspector.get_foreign_keys("application_status_history")
    }
    assert ("applications", "CASCADE") in foreign_keys
    assert ("organizers", "RESTRICT") in foreign_keys

    indexes = {index["name"] for index in inspector.get_indexes("application_status_history")}
    assert "ix_application_status_history_application_changed" in indexes

    checks = {
        constraint["name"]
        for constraint in inspector.get_check_constraints("application_status_history")
    }
    assert "ck_application_status_history_statuses_valid" in checks

    columns = {
        column["name"]: column for column in inspector.get_columns("application_status_history")
    }
    for name in (
        "application_id",
        "organizer_id",
        "previous_status",
        "new_status",
        "changed_at",
    ):
        assert columns[name]["nullable"] is False


def test_team_schema_and_no_seeded_teams() -> None:
    """Команды не создаются миграцией; связь заявки с командой nullable и RESTRICT."""
    from app.db import engine

    inspector = inspect(engine)

    team_uniques = {constraint["name"] for constraint in inspector.get_unique_constraints("teams")}
    assert "uq_teams_name" in team_uniques

    columns = {column["name"]: column for column in inspector.get_columns("applications")}
    assert columns["team_id"]["nullable"] is True

    foreign_keys = {
        (fk["referred_table"], fk["options"].get("ondelete"))
        for fk in inspector.get_foreign_keys("applications")
    }
    assert ("teams", "RESTRICT") in foreign_keys

    indexes = {index["name"] for index in inspector.get_indexes("applications")}
    assert "ix_applications_team_id" in indexes

    with engine.connect() as connection:
        team_count = connection.execute(text("SELECT count(*) FROM teams")).scalar_one()
    assert team_count == 0


def test_curator_schema_and_no_seeded_curators() -> None:
    """Кураторы не создаются миграцией; связь команды уникальна и nullable."""
    from app.db import engine

    inspector = inspect(engine)

    curator_uniques = {
        constraint["name"] for constraint in inspector.get_unique_constraints("curators")
    }
    assert "uq_curators_login" in curator_uniques

    session_uniques = {
        constraint["name"] for constraint in inspector.get_unique_constraints("curator_sessions")
    }
    assert "uq_curator_sessions_token_hash" in session_uniques

    session_fks = {
        (fk["referred_table"], fk["options"].get("ondelete"))
        for fk in inspector.get_foreign_keys("curator_sessions")
    }
    assert ("curators", "CASCADE") in session_fks

    team_uniques = {constraint["name"] for constraint in inspector.get_unique_constraints("teams")}
    assert "uq_teams_curator_id" in team_uniques

    team_fks = {
        (fk["referred_table"], fk["options"].get("ondelete"))
        for fk in inspector.get_foreign_keys("teams")
    }
    assert ("curators", "SET NULL") in team_fks

    indexes = {index["name"] for index in inspector.get_indexes("teams")}
    assert "ix_teams_curator_id" in indexes

    columns = {column["name"]: column for column in inspector.get_columns("teams")}
    assert columns["curator_id"]["nullable"] is True

    with engine.connect() as connection:
        curator_count = connection.execute(text("SELECT count(*) FROM curators")).scalar_one()
    assert curator_count == 0


def test_curator_schema_and_no_seeded_accounts() -> None:
    """Кураторы/сессии создаются миграцией без строк; у команды один nullable куратор."""
    from app.db import engine

    inspector = inspect(engine)

    curator_uniques = {
        constraint["name"] for constraint in inspector.get_unique_constraints("curators")
    }
    assert "uq_curators_login" in curator_uniques

    session_uniques = {
        constraint["name"] for constraint in inspector.get_unique_constraints("curator_sessions")
    }
    assert "uq_curator_sessions_token_hash" in session_uniques

    session_fks = {
        (fk["referred_table"], fk["options"].get("ondelete"))
        for fk in inspector.get_foreign_keys("curator_sessions")
    }
    assert ("curators", "CASCADE") in session_fks

    team_uniques = {constraint["name"] for constraint in inspector.get_unique_constraints("teams")}
    assert "uq_teams_curator_id" in team_uniques

    team_fks = {
        (fk["referred_table"], fk["options"].get("ondelete"))
        for fk in inspector.get_foreign_keys("teams")
    }
    assert ("curators", "SET NULL") in team_fks

    indexes = {index["name"] for index in inspector.get_indexes("teams")}
    assert "ix_teams_curator_id" in indexes

    columns = {column["name"]: column for column in inspector.get_columns("teams")}
    assert columns["curator_id"]["nullable"] is True

    with engine.connect() as connection:
        curator_count = connection.execute(text("SELECT count(*) FROM curators")).scalar_one()
    assert curator_count == 0


def test_participant_schema_and_no_seeded_accounts() -> None:
    """Миграция создаёт только схему, старые заявки не получают аккаунты."""
    from app.db import engine

    inspector = inspect(engine)

    account_uniques = {
        constraint["name"]
        for constraint in inspector.get_unique_constraints("participant_accounts")
    }
    assert {
        "uq_participant_accounts_application_id",
        "uq_participant_accounts_login",
    } <= account_uniques

    session_uniques = {
        constraint["name"]
        for constraint in inspector.get_unique_constraints("participant_sessions")
    }
    assert "uq_participant_sessions_token_hash" in session_uniques

    session_fks = {
        (fk["referred_table"], fk["options"].get("ondelete"))
        for fk in inspector.get_foreign_keys("participant_sessions")
    }
    assert ("participant_accounts", "CASCADE") in session_fks

    indexes = {index["name"] for index in inspector.get_indexes("participant_sessions")}
    assert {
        "ix_participant_sessions_participant_id",
        "ix_participant_sessions_expires_at",
    } <= indexes

    with engine.connect() as connection:
        account_count = connection.execute(
            text("SELECT count(*) FROM participant_accounts")
        ).scalar_one()
    assert account_count == 0


def test_announcements_schema_and_no_seeded_rows() -> None:
    """Объявления создаются только организатором; CHECK/FK/индексы на месте."""
    from app.db import engine

    inspector = inspect(engine)
    checks = {constraint["name"] for constraint in inspector.get_check_constraints("announcements")}
    assert {
        "ck_announcements_audience_valid",
        "ck_announcements_status_valid",
        "ck_announcements_audience_team_matches",
    } <= checks

    fks = {
        (fk["referred_table"], fk["options"].get("ondelete"))
        for fk in inspector.get_foreign_keys("announcements")
    }
    assert ("organizers", "RESTRICT") in fks
    assert ("teams", "CASCADE") in fks

    indexes = {index["name"] for index in inspector.get_indexes("announcements")}
    assert {
        "ix_announcements_organizer_id",
        "ix_announcements_team_id",
        "ix_announcements_status_published_at",
    } <= indexes

    with engine.connect() as connection:
        count = connection.execute(text("SELECT count(*) FROM announcements")).scalar_one()
    assert count == 0


def test_status_announcements_schema_and_recipients() -> None:
    """Получатели статусных объявлений хранятся отдельной таблицей, без seed."""
    from app.db import engine

    inspector = inspect(engine)
    columns = {column["name"]: column for column in inspector.get_columns("announcements")}
    assert columns["target_status"]["nullable"] is True

    checks = {constraint["name"] for constraint in inspector.get_check_constraints("announcements")}
    assert {
        "ck_announcements_audience_valid",
        "ck_announcements_audience_team_matches",
        "ck_announcements_target_status_valid",
    } <= checks

    from app.models.announcement import Announcement

    model_checks = {}
    for constraint in Announcement.__table__.constraints:
        if not isinstance(constraint, CheckConstraint):
            continue
        name = str(constraint.name)
        model_checks[name if name.startswith("ck_") else f"ck_announcements_{name}"] = str(
            constraint.sqltext
        )
    assert set(model_checks) == checks
    assert "target_status" in model_checks["ck_announcements_audience_team_matches"]
    assert "target_status" in model_checks["ck_announcements_target_status_valid"]

    uniques = {
        constraint["name"]
        for constraint in inspector.get_unique_constraints("announcement_recipients")
    }
    assert "uq_announcement_recipients_pair" in uniques

    fks = {
        (fk["referred_table"], fk["options"].get("ondelete"))
        for fk in inspector.get_foreign_keys("announcement_recipients")
    }
    assert ("announcements", "CASCADE") in fks
    assert ("participant_accounts", "CASCADE") in fks

    with engine.connect() as connection:
        count = connection.execute(
            text("SELECT count(*) FROM announcement_recipients")
        ).scalar_one()
    assert count == 0


def test_downgrade_is_blocked_when_status_announcements_exist(
    alembic_config: Config,
) -> None:
    """Downgrade не удаляет статусные объявления и прерывается до DDL."""
    from app.db import engine

    with engine.begin() as connection:
        organizer_id = connection.execute(
            text(
                "INSERT INTO organizers (login, password_hash, is_active, created_at) "
                "VALUES ('migration-status-check', 'unused', true, now()) RETURNING id"
            )
        ).scalar_one()
        announcement_id = connection.execute(
            text(
                "INSERT INTO announcements "
                "(organizer_id, title, body, audience, target_status, status, "
                "created_at, published_at) VALUES "
                "(:organizer_id, 'Статусное', 'Текст', 'status', 'under_review', 'published', "
                "now(), now()) RETURNING id"
            ),
            {"organizer_id": organizer_id},
        ).scalar_one()

    try:
        with pytest.raises(RuntimeError, match="статусные объявления"):
            command.downgrade(alembic_config, "c6ddb5b7df10")

        with engine.connect() as connection:
            stored = connection.execute(
                text("SELECT audience, target_status FROM announcements WHERE id = :id"),
                {"id": announcement_id},
            ).one()
            column = connection.execute(
                text(
                    "SELECT 1 FROM information_schema.columns "
                    "WHERE table_name = 'announcements' AND column_name = 'target_status'"
                )
            ).scalar_one_or_none()
        assert stored == ("status", "under_review")
        assert column == 1
    finally:
        with engine.begin() as connection:
            connection.execute(
                text("DELETE FROM announcements WHERE id = :id"),
                {"id": announcement_id},
            )
            connection.execute(
                text("DELETE FROM organizers WHERE id = :id"),
                {"id": organizer_id},
            )
        command.upgrade(alembic_config, "head")


def test_new_status_migration_preserves_recipients_and_history(
    alembic_config: Config,
) -> None:
    """new→under_review переносит текущие заявки/аудиторию, не переписывая историю."""
    from app.db import engine

    command.downgrade(alembic_config, "d98d35b8ea36")
    organizer_id = application_id = account_id = announcement_id = recipient_id = None
    try:
        with engine.begin() as connection:
            organizer_id = connection.execute(
                text(
                    "INSERT INTO organizers (login, password_hash, is_active, created_at) "
                    "VALUES ('migration-new-status', 'unused', true, now()) RETURNING id"
                )
            ).scalar_one()
            application_id = connection.execute(
                text(
                    "INSERT INTO applications "
                    "(full_name, birth_date, age, course, telegram, motivation, facts, "
                    "visited, fee, health, created_at, status) VALUES "
                    "('Миграция', DATE '2004-01-01', 20, '22ПИ-1', 'https://t.me/m', "
                    "'m', 'f', 'no', 'yes', 'no', now(), 'new') RETURNING id"
                )
            ).scalar_one()
            account_id = connection.execute(
                text(
                    "INSERT INTO participant_accounts "
                    "(application_id, login, password_hash, is_active, created_at) "
                    "VALUES (:application_id, 'participant-migration', 'unused', true, now()) "
                    "RETURNING id"
                ),
                {"application_id": application_id},
            ).scalar_one()
            announcement_id = connection.execute(
                text(
                    "INSERT INTO announcements "
                    "(organizer_id, title, body, audience, target_status, status, "
                    "created_at, published_at) VALUES "
                    "(:organizer_id, 'Статусное', 'Текст', 'status', 'new', 'published', "
                    "now(), now()) RETURNING id"
                ),
                {"organizer_id": organizer_id},
            ).scalar_one()
            recipient_id = connection.execute(
                text(
                    "INSERT INTO announcement_recipients "
                    "(announcement_id, participant_id) VALUES "
                    "(:announcement_id, :participant_id) RETURNING id"
                ),
                {"announcement_id": announcement_id, "participant_id": account_id},
            ).scalar_one()

        command.upgrade(alembic_config, "head")

        with engine.connect() as connection:
            status = connection.execute(
                text("SELECT status FROM applications WHERE id = :id"),
                {"id": application_id},
            ).scalar_one()
            target = connection.execute(
                text("SELECT target_status FROM announcements WHERE id = :id"),
                {"id": announcement_id},
            ).scalar_one()
            recipient_exists = connection.execute(
                text("SELECT 1 FROM announcement_recipients WHERE id = :id"),
                {"id": recipient_id},
            ).scalar_one_or_none()
            history_count = connection.execute(
                text("SELECT count(*) FROM application_status_history WHERE application_id = :id"),
                {"id": application_id},
            ).scalar_one()

        assert status == "under_review"
        assert target == "under_review"
        assert recipient_exists == 1
        assert history_count == 0
    finally:
        command.upgrade(alembic_config, "head")
        with engine.begin() as connection:
            if recipient_id is not None:
                connection.execute(
                    text("DELETE FROM announcement_recipients WHERE id = :id"),
                    {"id": recipient_id},
                )
            if announcement_id is not None:
                connection.execute(
                    text("DELETE FROM announcements WHERE id = :id"),
                    {"id": announcement_id},
                )
            if account_id is not None:
                connection.execute(
                    text("DELETE FROM participant_accounts WHERE id = :id"),
                    {"id": account_id},
                )
            if application_id is not None:
                connection.execute(
                    text("DELETE FROM applications WHERE id = :id"),
                    {"id": application_id},
                )
            if organizer_id is not None:
                connection.execute(
                    text("DELETE FROM organizers WHERE id = :id"),
                    {"id": organizer_id},
                )
