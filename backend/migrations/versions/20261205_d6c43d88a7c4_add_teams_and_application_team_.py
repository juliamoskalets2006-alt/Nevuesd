"""add teams and application team assignment

Ревизия: d6c43d88a7c4
Предыдущая: b4bb7602068d
Создана: 2026-12-05 08:16:15.464032
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d6c43d88a7c4"
down_revision: str | None = "b4bb7602068d"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Применить изменение схемы. Команды не создаются — только таблица."""
    op.create_table(
        "teams",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_teams")),
        sa.UniqueConstraint("name", name=op.f("uq_teams_name")),
    )
    op.add_column("applications", sa.Column("team_id", sa.Integer(), nullable=True))
    op.create_index(
        op.f("ix_applications_team_id"),
        "applications",
        ["team_id"],
        unique=False,
    )
    op.create_foreign_key(
        op.f("fk_applications_team_id_teams"),
        "applications",
        "teams",
        ["team_id"],
        ["id"],
        ondelete="RESTRICT",
    )


def downgrade() -> None:
    """Откатить изменение схемы — обратное upgrade, шаг в шаг."""
    op.drop_constraint(
        op.f("fk_applications_team_id_teams"),
        "applications",
        type_="foreignkey",
    )
    op.drop_index(op.f("ix_applications_team_id"), table_name="applications")
    op.drop_column("applications", "team_id")
    op.drop_table("teams")
