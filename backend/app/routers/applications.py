"""API эндпоинты для заявок участников.

Зачем: форма анкеты — единственный вход в систему. Здесь собираются все правила
приёма: обязательные поля и их длина под колонки БД, возраст 18–99, ответы «да/нет»,
три обязательных согласия и связка «health=yes → подробности здоровья». Заявка и
согласия пишутся одной транзакцией: сбой на любом шаге откатывает всё.
"""

import logging
from datetime import UTC, date, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Response, status
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)
from sqlalchemy.exc import SQLAlchemyError

from app.db import DbSession
from app.models.application import Application, ApplicationConsent, ApplicationStatus
from app.participant_cookies import set_participant_cookies
from app.security import create_participant_account, create_participant_session

router = APIRouter(prefix="/api", tags=["applications"])

logger = logging.getLogger(__name__)


def _log_save_error(exc: SQLAlchemyError) -> None:
    """Записать сбой БД в лог, не выводя SQL и параметры с персональными данными."""
    # AI: logger.exception с исходной ошибкой печатает str(exc), а SQLAlchemy кладёт
    # туда SQL и параметры INSERT — ФИО, мотивацию, здоровье. Поэтому логируем заново
    # созданную безопасную ошибку: traceback остаётся, текст исключения — без ПДн.
    try:
        raise RuntimeError(f"database error: {type(exc).__name__}") from None
    except RuntimeError:
        logger.exception("Не удалось сохранить заявку")


# Значения радиокнопок анкеты: только «да» или «нет».
YesNo = Literal["yes", "no"]

# Длины повторяют VARCHAR-колонки модели, чтобы запрос не падал уже в PostgreSQL.
Required255 = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
Required100 = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
RequiredText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
Optional255 = Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=255)]
Optional500 = Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=500)]
OptionalText = Annotated[str | None, StringConstraints(strip_whitespace=True)]
ParticipantPassword = Annotated[str, StringConstraints(min_length=8, max_length=1024)]


class ApplicationCreate(BaseModel):
    """Схема создания заявки: те же поля, что шлёт форма анкеты."""

    model_config = ConfigDict(populate_by_name=True)

    full_name: Required255 = Field(alias="fullName")
    birth_date: date = Field(alias="birthDate")
    age: Annotated[int, Field(ge=18, le=99)]
    course: Required100
    telegram: Required255
    vk: Optional255 = None
    organizations: Optional500 = None
    source: Optional255 = None
    motivation: RequiredText
    facts: RequiredText
    meme: Optional255 = None
    visited: YesNo
    fee: YesNo
    health: YesNo
    health_details: OptionalText = Field(default=None, alias="healthDetails")
    participant_password: ParticipantPassword = Field(alias="participantPassword")

    # AI: Literal[True] вместо bool — согласие без галочки не должно пройти даже
    # если клиент пришлёт false. Это правило схемы, а не проверка в обработчике.
    consent_school: Literal[True] = Field(alias="consentSchool")
    consent_responsibility: Literal[True] = Field(alias="consentResponsibility")
    consent_refund: Literal[True] = Field(alias="consentRefund")

    @field_validator("vk", "organizations", "source", "meme", "health_details", mode="before")
    @classmethod
    def _blank_optional_to_none(cls, value: object) -> object:
        """Пустая строка в необязательном поле — это отсутствие ответа, а не ''."""
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @field_validator("consent_school", "consent_responsibility", "consent_refund", mode="before")
    @classmethod
    def _consent_must_be_boolean_true(cls, value: object) -> object:
        """Согласие — только JSON boolean true; 1, 1.0, 'true', '1', false → 422."""
        # AI: Literal[True] в lax-режиме Pydantic принимает 1 и 1.0, поэтому
        # строгость проверяем по типу до основной валидации.
        if type(value) is not bool or value is not True:
            raise ValueError("Согласие должно быть подтверждено (true)")
        return value

    @model_validator(mode="after")
    def _health_details_required_for_yes(self) -> "ApplicationCreate":
        """При health=yes подробности обязательны: организаторам нужен текст."""
        if self.health == "yes" and not self.health_details:
            raise ValueError("Укажите подробности об особенностях здоровья")
        return self


class ApplicationResponse(BaseModel):
    """Ответ при успешном создании заявки и личного кабинета."""

    id: int
    status: str = "ok"
    participant_login: str


@router.post(
    "/applications",
    response_model=ApplicationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_application(
    data: ApplicationCreate,
    response: Response,
    db: DbSession,
) -> ApplicationResponse:
    """Создать заявку, согласия, аккаунт и сессию одной транзакцией."""
    try:
        application = Application(
            full_name=data.full_name,
            birth_date=data.birth_date,
            age=data.age,
            course=data.course,
            telegram=data.telegram,
            vk=data.vk,
            organizations=data.organizations,
            source=data.source,
            motivation=data.motivation,
            facts=data.facts,
            meme=data.meme,
            visited=data.visited,
            fee=data.fee,
            health=data.health,
            health_details=data.health_details,
            created_at=datetime.now(UTC).replace(tzinfo=None),
            # AI: статус задаёт только сервер. Поля status в ApplicationCreate нет,
            # поэтому значение из запроса клиента не может повлиять на заявку.
            status=ApplicationStatus.UNDER_REVIEW.value,
        )
        db.add(application)
        db.flush()  # чтобы получить application.id
        application_id = application.id

        consent = ApplicationConsent(
            application_id=application_id,
            consent_school=data.consent_school,
            consent_responsibility=data.consent_responsibility,
            consent_refund=data.consent_refund,
        )
        db.add(consent)
        participant = create_participant_account(db, application_id, data.participant_password)
        participant_login = participant.login
        _, participant_token, participant_csrf = create_participant_session(db, participant)
        db.commit()
    except SQLAlchemyError as exc:
        # AI: rollback обязателен до ответа. Иначе сессия остаётся в сломанной
        # транзакции, а клиент получает 500 с внутренним текстом ошибки базы.
        _log_save_error(exc)
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Не удалось сохранить заявку. Попробуйте ещё раз.",
        ) from None

    set_participant_cookies(response, participant_token, participant_csrf)
    return ApplicationResponse(
        id=application_id,
        status="ok",
        participant_login=participant_login,
    )
