"""add application status history

Ревизия: b4bb7602068d
Предыдущая: 78f6e401cd8b
Создана: 2026-12-05 07:51:02.396047
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b4bb7602068d"
down_revision: str | None = "78f6e401cd8b"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Применить изменение схемы."""
    op.create_table(
        "application_status_history",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("application_id", sa.Integer(), nullable=False),
        sa.Column("organizer_id", sa.Integer(), nullable=False),
        sa.Column("previous_status", sa.String(length=32), nullable=False),
        sa.Column("new_status", sa.String(length=32), nullable=False),
        sa.Column("changed_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint(
            "previous_status IN ('new', 'under_review', 'approved', 'rejected') "
            "AND new_status IN ('new', 'under_review', 'approved', 'rejected')",
            name=op.f("ck_application_status_history_statuses_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["application_id"],
            ["applications.id"],
            name=op.f("fk_application_status_history_application_id_applications"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["organizer_id"],
            ["organizers.id"],
            name=op.f("fk_application_status_history_organizer_id_organizers"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_application_status_history")),
    )
    op.create_index(
        op.f("ix_application_status_history_application_changed"),
        "application_status_history",
        ["application_id", "changed_at"],
        unique=False,
    )


def downgrade() -> None:
    """Откатить изменение схемы — обратное upgrade, шаг в шаг."""
    op.drop_index(
        op.f("ix_application_status_history_application_changed"),
        table_name="application_status_history",
    )
    op.drop_table("application_status_history")
