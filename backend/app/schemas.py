from datetime import datetime
from decimal import Decimal
from typing import Generic, TypeVar

from pydantic import BaseModel, ConfigDict, Field

from .models import Stage

T = TypeVar("T")


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int


# --- auth
class UserCreate(BaseModel):
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$", max_length=255)
    name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=8, max_length=128)


class UserLogin(BaseModel):
    email: str
    password: str


class UserOut(ORM):
    id: int
    email: str
    name: str


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


# --- clients
class ClientBase(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    company: str | None = Field(default=None, max_length=200)
    email: str | None = Field(default=None, max_length=255)
    phone: str | None = Field(default=None, max_length=50)


class ClientCreate(ClientBase):
    pass


class ClientUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    company: str | None = None
    email: str | None = None
    phone: str | None = None


class ClientOut(ORM, ClientBase):
    id: int
    created_at: datetime


# --- deals
class DealBase(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    amount: Decimal = Field(default=Decimal(0), ge=0, max_digits=14, decimal_places=2)
    client_id: int


class DealCreate(DealBase):
    stage: Stage = Stage.new


class DealUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    amount: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    client_id: int | None = None
    stage: Stage | None = None


class StageChange(BaseModel):
    stage: Stage


class DealOut(ORM):
    id: int
    title: str
    amount: Decimal
    stage: Stage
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
    win_rate: float | None
