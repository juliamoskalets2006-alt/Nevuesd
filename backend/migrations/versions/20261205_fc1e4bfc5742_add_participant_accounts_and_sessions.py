"""add participant accounts and sessions

Ревизия: fc1e4bfc5742
Предыдущая: d4d38844fead
Создана: 2026-12-05 10:14:00.730927
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "fc1e4bfc5742"
down_revision: str | None = "d4d38844fead"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Применить изменение схемы. Аккаунты старых заявок не создаются."""
    op.create_table(
        "participant_accounts",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("application_id", sa.Integer(), nullable=False),
        sa.Column("login", sa.String(length=100), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["application_id"],
            ["applications.id"],
            name=op.f("fk_participant_accounts_application_id_applications"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_participant_accounts")),
        sa.UniqueConstraint(
            "application_id",
            name=op.f("uq_participant_accounts_application_id"),
        ),
        sa.UniqueConstraint("login", name=op.f("uq_participant_accounts_login")),
    )
    op.create_table(
        "participant_sessions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("participant_id", sa.Integer(), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("csrf_token_hash", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("revoked_at", sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(
            ["participant_id"],
            ["participant_accounts.id"],
            name=op.f("fk_participant_sessions_participant_id_participant_accounts"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_participant_sessions")),
        sa.UniqueConstraint(
            "token_hash",
            name=op.f("uq_participant_sessions_token_hash"),
        ),
    )
    op.create_index(
        op.f("ix_participant_sessions_expires_at"),
        "participant_sessions",
        ["expires_at"],
        unique=False,
    )
    op.create_index(
        op.f("ix_participant_sessions_participant_id"),
        "participant_sessions",
        ["participant_id"],
        unique=False,
    )


def downgrade() -> None:
    """Откатить изменение схемы — обратное upgrade, шаг в шаг."""
    op.drop_index(
        op.f("ix_participant_sessions_participant_id"),
        table_name="participant_sessions",
    )
    op.drop_index(
        op.f("ix_participant_sessions_expires_at"),
        table_name="participant_sessions",
    )
    op.drop_table("participant_sessions")
    op.drop_table("participant_accounts")
