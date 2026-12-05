"""add status announcements and recipients

Ревизия: d98d35b8ea36
Предыдущая: c6ddb5b7df10
Создана: 2026-12-05 11:15:52.377836
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d98d35b8ea36"
down_revision: str | None = "c6ddb5b7df10"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Применить изменение схемы. Получатели фиксируются только при публикации."""
    op.create_table(
        "announcement_recipients",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("announcement_id", sa.Integer(), nullable=False),
        sa.Column("participant_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["announcement_id"],
            ["announcements.id"],
            name=op.f("fk_announcement_recipients_announcement_id_announcements"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["participant_id"],
            ["participant_accounts.id"],
            name=op.f("fk_announcement_recipients_participant_id_participant_accounts"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_announcement_recipients")),
        sa.UniqueConstraint(
            "announcement_id",
            "participant_id",
            name="uq_announcement_recipients_pair",
        ),
    )
    op.create_index(
        op.f("ix_announcement_recipients_announcement_id"),
        "announcement_recipients",
        ["announcement_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_announcement_recipients_participant_id"),
        "announcement_recipients",
        ["participant_id"],
        unique=False,
    )
    op.add_column(
        "announcements",
        sa.Column("target_status", sa.String(length=32), nullable=True),
    )
    op.drop_constraint(op.f("ck_announcements_audience_valid"), "announcements", type_="check")
    op.drop_constraint(
        op.f("ck_announcements_audience_team_matches"), "announcements", type_="check"
    )
    op.create_check_constraint(
        op.f("ck_announcements_audience_valid"),
        "announcements",
        "audience IN ('all', 'team', 'status')",
    )
    op.create_check_constraint(
        op.f("ck_announcements_audience_team_matches"),
        "announcements",
        "(audience = 'all' AND team_id IS NULL AND target_status IS NULL) "
        "OR (audience = 'team' AND team_id IS NOT NULL AND target_status IS NULL) "
        "OR (audience = 'status' AND team_id IS NULL AND target_status IS NOT NULL)",
    )
    op.create_check_constraint(
        op.f("ck_announcements_target_status_valid"),
        "announcements",
        "target_status IS NULL OR target_status IN ('new', 'under_review', 'approved', 'rejected')",
    )


def downgrade() -> None:
    """Откатить изменение схемы — только если нет статусных объявлений."""
    connection = op.get_bind()
    status_count = connection.execute(
        sa.text("SELECT count(*) FROM announcements WHERE audience = 'status'")
    ).scalar_one()
    if status_count:
        raise RuntimeError(
            "Нельзя откатить миграцию: есть статусные объявления "
            f"({status_count}). Их удаление привело бы к потере данных."
        )
    op.drop_constraint(op.f("ck_announcements_target_status_valid"), "announcements", type_="check")
    op.drop_constraint(
        op.f("ck_announcements_audience_team_matches"), "announcements", type_="check"
    )
    op.drop_constraint(op.f("ck_announcements_audience_valid"), "announcements", type_="check")
    op.create_check_constraint(
        op.f("ck_announcements_audience_valid"),
        "announcements",
        "audience IN ('all', 'team')",
    )
    op.create_check_constraint(
        op.f("ck_announcements_audience_team_matches"),
        "announcements",
        "(audience = 'all' AND team_id IS NULL) OR (audience = 'team' AND team_id IS NOT NULL)",
    )
    op.drop_column("announcements", "target_status")
    op.drop_index(
        op.f("ix_announcement_recipients_participant_id"),
        table_name="announcement_recipients",
    )
    op.drop_index(
        op.f("ix_announcement_recipients_announcement_id"),
        table_name="announcement_recipients",
    )
    op.drop_table("announcement_recipients")
