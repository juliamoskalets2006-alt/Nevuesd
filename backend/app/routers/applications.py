"""API эндпоинты для заявок участников."""

from datetime import date, datetime

from fastapi import APIRouter, status
from pydantic import BaseModel, Field

from app.db import DbSession
from app.models.application import Application, ApplicationConsent

router = APIRouter(prefix="/api", tags=["applications"])


class ApplicationCreate(BaseModel):
    """Схема создания заявки."""

    full_name: str = Field(..., alias="fullName")
    birth_date: date = Field(..., alias="birthDate")
    age: int
    course: str
    telegram: str
    vk: str | None = None
    organizations: str | None = None
    source: str | None = None
    motivation: str
    facts: str
    meme: str | None = None
    visited: str
    fee: str
    health: str
    health_details: str | None = Field(None, alias="healthDetails")
    consent_school: bool = Field(..., alias="consentSchool")
    consent_responsibility: bool = Field(..., alias="consentResponsibility")
    consent_refund: bool = Field(..., alias="consentRefund")

    class Config:
        populate_by_name = True


class ApplicationResponse(BaseModel):
    """Ответ при успешном создании заявки."""

    id: int
    status: str = "ok"


@router.post(
    "/applications",
    response_model=ApplicationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_application(data: ApplicationCreate, db: DbSession) -> ApplicationResponse:
    """Создать новую заявку участника с согласиями."""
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
        created_at=datetime.utcnow(),
    )
    db.add(application)
    db.flush()  # чтобы получить application.id

    consent = ApplicationConsent(
        application_id=application.id,
        consent_school=data.consent_school,
        consent_responsibility=data.consent_responsibility,
        consent_refund=data.consent_refund,
    )
    db.add(consent)
    db.commit()

    return ApplicationResponse(id=application.id, status="ok")
