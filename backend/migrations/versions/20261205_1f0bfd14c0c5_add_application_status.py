"""add application status

Ревизия: 1f0bfd14c0c5
Предыдущая: 1786ae917e4e
Создана: 2026-12-05 06:39:24.688167
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "1f0bfd14c0c5"
down_revision: str | None = "1786ae917e4e"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Применить изменение схемы."""
    # AI: server_default не снимаем после заполнения. NOT NULL + DEFAULT 'new'
    # одной командой заполняет существующие заявки и остаётся страховкой для
    # вставок в обход приложения.
    op.add_column(
        "applications",
        sa.Column("status", sa.String(length=32), server_default="new", nullable=False),
    )
    op.create_check_constraint(
        op.f("ck_applications_status_valid"),
        "applications",
        "status IN ('new', 'under_review', 'approved', 'rejected')",
    )


def downgrade() -> None:
    """Откатить изменение схемы — обратное upgrade, шаг в шаг."""
    op.drop_constraint(op.f("ck_applications_status_valid"), "applications", type_="check")
    op.drop_column("applications", "status")
