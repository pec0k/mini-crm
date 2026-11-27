from datetime import datetime
from decimal import Decimal
from typing import Generic, TypeVar

from pydantic import BaseModel, ConfigDict, Field

from .models import Stage

T = TypeVar("T")

EMAIL_RE = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


def example(**kw) -> ConfigDict:
    return ConfigDict(json_schema_extra={"examples": [kw]})


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int = Field(description="Всего записей с учётом фильтров")
    page: int
    page_size: int


class Detail(BaseModel):
    detail: str


# --- auth
class UserCreate(BaseModel):
    model_config = example(email="anna@example.com", name="Анна", password="correct-horse-battery")
    email: str = Field(pattern=EMAIL_RE, max_length=255)
    name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=8, max_length=128)


class UserLogin(BaseModel):
    model_config = example(email="demo@example.com", password="demo12345")
    email: str
    password: str


class UserOut(ORM):
    id: int
    email: str
    name: str


class Token(BaseModel):
    access_token: str = Field(description="Короткоживущий JWT; передавать как Authorization: Bearer ...")
    token_type: str = "bearer"
    expires_in: int = Field(description="Срок жизни access-токена, секунды")


class ForgotPassword(BaseModel):
    model_config = example(email="demo@example.com")
    email: str


class ResetPassword(BaseModel):
    model_config = example(token="<одноразовый токен из ссылки>", password="new-strong-password")
    token: str
    password: str = Field(min_length=8, max_length=128)


# --- clients
class ClientBase(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    company: str | None = Field(default=None, max_length=200)
    email: str | None = Field(default=None, max_length=255)
    phone: str | None = Field(default=None, max_length=50)


class ClientCreate(ClientBase):
    model_config = example(name="Анна Лебедева", company="ООО «Северный ветер»", email="anna@example.com")


class ClientUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    company: str | None = None
    email: str | None = None
    phone: str | None = None


class ClientOut(ORM, ClientBase):
    id: int
    created_at: datetime


class ImportRowError(BaseModel):
    row: int = Field(description="Номер строки в файле (заголовок — строка 1)")
    message: str


class ImportResult(BaseModel):
    created: int
    skipped: int = Field(description="Пропущено как дубликаты по email")
    errors: list[ImportRowError]


# --- deals
class DealBase(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    amount: Decimal = Field(default=Decimal(0), ge=0, max_digits=14, decimal_places=2)
    client_id: int


class DealCreate(DealBase):
    model_config = example(title="Лендинг для акции", amount="45000.00", client_id=1, stage="new")
    stage: Stage = Stage.new


class DealUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    amount: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    client_id: int | None = None


class StageChange(BaseModel):
    model_config = example(stage="negotiation", position=0)
    stage: Stage
    position: int | None = Field(
        default=None,
        ge=0,
        description="Индекс в целевой колонке (0 — сверху), считая без самой сделки. Не указан — в конец.",
    )


class DealOut(ORM):
    id: int
    title: str
    amount: Decimal
    stage: Stage
    position: int
    client_id: int
    client_name: str
    created_at: datetime
    updated_at: datetime


# --- tasks / comments
class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    due_date: datetime | None = None


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    due_date: datetime | None = None
    done: bool | None = None


class TaskOut(ORM):
    id: int
    deal_id: int
    title: str
    due_date: datetime | None
    done: bool


class CommentCreate(BaseModel):
    text: str = Field(min_length=1, max_length=5000)


class CommentOut(ORM):
    id: int
    deal_id: int
    author_id: int
    text: str
    created_at: datetime


# --- reports
class FunnelRow(BaseModel):
    stage: Stage
    count: int
    total_amount: Decimal


class FunnelReport(BaseModel):
    stages: list[FunnelRow]
    total_deals: int
    open_amount: Decimal
    won_amount: Decimal
    win_rate: float | None = Field(description="Выиграно / (выиграно + проиграно); null, если закрытых нет")


# --- webhook
class WebhookIn(BaseModel):
    model_config = example(url="https://example.com/hooks/crm", regenerate_secret=False)
    url: str | None = Field(description="null отключает вебхук", max_length=500)
    regenerate_secret: bool = False


class WebhookOut(BaseModel):
    url: str | None
    secret: str | None = Field(description="Ключ для проверки подписи X-CRM-Signature (HMAC-SHA256)")
