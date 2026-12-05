"""add announcements

Ревизия: c6ddb5b7df10
Предыдущая: fc1e4bfc5742
Создана: 2026-12-05 10:51:44.867374
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c6ddb5b7df10"
down_revision: str | None = "fc1e4bfc5742"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Применить изменение схемы. Объявления не создаются."""
    op.create_table(
        "announcements",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("organizer_id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("audience", sa.String(length=20), nullable=False),
        sa.Column("team_id", sa.Integer(), nullable=True),
        sa.Column(
            "status",
            sa.String(length=20),
            server_default=sa.text("'draft'"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("published_at", sa.DateTime(), nullable=True),
        sa.CheckConstraint(
            "(audience = 'all' AND team_id IS NULL) OR (audience = 'team' AND team_id IS NOT NULL)",
            name=op.f("ck_announcements_audience_team_matches"),
        ),
        sa.CheckConstraint(
            "audience IN ('all', 'team')",
            name=op.f("ck_announcements_audience_valid"),
        ),
        sa.CheckConstraint(
            "status IN ('draft', 'published')",
            name=op.f("ck_announcements_status_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["organizer_id"],
            ["organizers.id"],
            name=op.f("fk_announcements_organizer_id_organizers"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["team_id"],
            ["teams.id"],
            name=op.f("fk_announcements_team_id_teams"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_announcements")),
    )
    op.create_index(
        op.f("ix_announcements_organizer_id"),
        "announcements",
        ["organizer_id"],
        unique=False,
    )
    op.create_index(
        "ix_announcements_status_published_at",
        "announcements",
        ["status", "published_at"],
        unique=False,
    )
    op.create_index(
        op.f("ix_announcements_team_id"),
        "announcements",
        ["team_id"],
        unique=False,
    )


def downgrade() -> None:
    """Откатить изменение схемы — обратное upgrade, шаг в шаг."""
    op.drop_index(op.f("ix_announcements_team_id"), table_name="announcements")
    op.drop_index("ix_announcements_status_published_at", table_name="announcements")
    op.drop_index(op.f("ix_announcements_organizer_id"), table_name="announcements")
    op.drop_table("announcements")
