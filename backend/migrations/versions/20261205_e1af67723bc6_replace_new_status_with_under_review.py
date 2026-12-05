"""replace new status with under review

Ревизия: e1af67723bc6
Предыдущая: d98d35b8ea36
Создана: 2026-12-05 18:58:35.434135

Исторические записи со статусом new не переписываются: new остаётся допустимым
только в application_status_history. Миграция меняет текущее состояние заявок
и целевой статус существующих статусных объявлений.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e1af67723bc6"
down_revision: str | None = "d98d35b8ea36"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Перенести текущий new в under_review и сузить CHECK-ограничения."""
    op.execute("UPDATE applications SET status = 'under_review' WHERE status = 'new'")
    op.execute(
        "UPDATE announcements SET target_status = 'under_review' WHERE target_status = 'new'"
    )
    op.alter_column(
        "applications",
        "status",
        existing_type=sa.String(length=32),
        server_default=sa.text("'under_review'"),
        existing_nullable=False,
    )
    op.drop_constraint(op.f("ck_applications_status_valid"), "applications", type_="check")
    op.create_check_constraint(
        op.f("ck_applications_status_valid"),
        "applications",
        "status IN ('under_review', 'approved', 'rejected')",
    )
    op.drop_constraint(
        op.f("ck_announcements_target_status_valid"),
        "announcements",
        type_="check",
    )
    op.create_check_constraint(
        op.f("ck_announcements_target_status_valid"),
        "announcements",
        "target_status IS NULL OR target_status IN ('under_review', 'approved', 'rejected')",
    )


def downgrade() -> None:
    """Вернуть new в CHECK и default; данные обратно не переписываются."""
    op.drop_constraint(op.f("ck_applications_status_valid"), "applications", type_="check")
    op.create_check_constraint(
        op.f("ck_applications_status_valid"),
        "applications",
        "status IN ('new', 'under_review', 'approved', 'rejected')",
    )
    op.drop_constraint(
        op.f("ck_announcements_target_status_valid"),
        "announcements",
        type_="check",
    )
    op.create_check_constraint(
        op.f("ck_announcements_target_status_valid"),
        "announcements",
        "target_status IS NULL OR target_status IN ('new', 'under_review', 'approved', 'rejected')",
    )
    op.alter_column(
        "applications",
        "status",
        existing_type=sa.String(length=32),
        server_default=sa.text("'new'"),
        existing_nullable=False,
    )
