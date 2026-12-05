"""Матрица допустимых переходов статусов заявки.

Зачем: правила переходов — бизнес-логика backend. Их нельзя держать только во
фронте: любой запрос PATCH проверяется здесь, а полная заявка получает список
разрешённых следующих статусов из этой же матрицы.
"""

from app.models.application import ApplicationStatus

ALLOWED_TRANSITIONS: dict[ApplicationStatus, tuple[ApplicationStatus, ...]] = {
    ApplicationStatus.NEW: (
        ApplicationStatus.UNDER_REVIEW,
        ApplicationStatus.REJECTED,
    ),
    ApplicationStatus.UNDER_REVIEW: (
        ApplicationStatus.APPROVED,
        ApplicationStatus.REJECTED,
    ),
    ApplicationStatus.REJECTED: (ApplicationStatus.UNDER_REVIEW,),
    ApplicationStatus.APPROVED: (),
}


class InvalidStatusTransition(ValueError):
    """Запрошенный переход не разрешён матрицей."""


def allowed_next_statuses(current: ApplicationStatus) -> tuple[ApplicationStatus, ...]:
    """Вернуть допустимые следующие статусы в стабильном порядке."""
    return ALLOWED_TRANSITIONS[current]


def assert_transition_allowed(current: ApplicationStatus, new_status: ApplicationStatus) -> None:
    """Бросить InvalidStatusTransition, если переход запрещён."""
    if new_status not in ALLOWED_TRANSITIONS[current]:
        raise InvalidStatusTransition(f"Переход {current.value} -> {new_status.value} запрещён")
