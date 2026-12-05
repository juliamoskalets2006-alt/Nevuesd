"""add curators and team curator assignment

Ревизия: d4d38844fead
Предыдущая: d6c43d88a7c4
Создана: 2026-12-05 08:41:20.012659
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d4d38844fead"
down_revision: str | None = "d6c43d88a7c4"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Применить изменение схемы. Кураторы и назначения не создаются."""
    op.create_table(
        "curators",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("login", sa.String(length=100), nullable=False),
        sa.Column("display_name", sa.String(length=100), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_curators")),
        sa.UniqueConstraint("login", name=op.f("uq_curators_login")),
    )
    op.create_table(
        "curator_sessions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("curator_id", sa.Integer(), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("csrf_token_hash", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("revoked_at", sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(
            ["curator_id"],
            ["curators.id"],
            name=op.f("fk_curator_sessions_curator_id_curators"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_curator_sessions")),
        sa.UniqueConstraint("token_hash", name=op.f("uq_curator_sessions_token_hash")),
    )
    op.create_index(
        op.f("ix_curator_sessions_curator_id"),
        "curator_sessions",
        ["curator_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_curator_sessions_expires_at"),
        "curator_sessions",
        ["expires_at"],
        unique=False,
    )
    op.add_column("teams", sa.Column("curator_id", sa.Integer(), nullable=True))
    op.create_index(
        op.f("ix_teams_curator_id"),
        "teams",
        ["curator_id"],
        unique=False,
    )
    op.create_unique_constraint(
        "uq_teams_curator_id",
        "teams",
        ["curator_id"],
    )
    op.create_foreign_key(
        op.f("fk_teams_curator_id_curators"),
        "teams",
        "curators",
        ["curator_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    """Откатить изменение схемы — обратное upgrade, шаг в шаг."""
    op.drop_constraint(
        op.f("fk_teams_curator_id_curators"),
        "teams",
        type_="foreignkey",
    )
    op.drop_constraint("uq_teams_curator_id", "teams", type_="unique")
    op.drop_index(op.f("ix_teams_curator_id"), table_name="teams")
    op.drop_column("teams", "curator_id")
    op.drop_index(
        op.f("ix_curator_sessions_expires_at"),
        table_name="curator_sessions",
    )
    op.drop_index(
        op.f("ix_curator_sessions_curator_id"),
        table_name="curator_sessions",
    )
    op.drop_table("curator_sessions")
    op.drop_table("curators")
