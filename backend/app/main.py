from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from . import models  # noqa: F401  (регистрация таблиц в metadata)
from .config import get_settings
from .routers import auth, clients, deals, reports, webhook

DESCRIPTION = """
Учебно-демонстрационная CRM: клиенты, сделки с канбан-стадиями, задачи, комментарии, отчёт-воронка.

**Авторизация.** `POST /api/auth/login` возвращает короткоживущий access-токен (передавайте
`Authorization: Bearer <token>`) и ставит refresh-токен в HttpOnly-cookie. `POST /api/auth/refresh`
выдаёт новый access-токен.

**Схема БД** управляется миграциями Alembic (`alembic upgrade head`).
"""

TAGS = [
    {"name": "auth", "description": "Регистрация, вход, обновление сессии, сброс пароля"},
    {"name": "clients", "description": "Клиенты: CRUD, поиск, пагинация, импорт и экспорт CSV"},
    {"name": "deals", "description": "Сделки, порядок карточек, задачи и комментарии"},
    {"name": "reports", "description": "Воронка и суммы по стадиям"},
    {"name": "integrations", "description": "Исходящий вебхук на смену стадии сделки"},
]

settings = get_settings()
app = FastAPI(
    title="Mini CRM",
    version="1.1.0",
    description=DESCRIPTION,
    openapi_tags=TAGS,
    license_info={"name": "MIT"},
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    return response


for r in (auth.router, clients.router, deals.router, reports.router, webhook.router):
    app.include_router(r)


@app.get("/api/health", tags=["meta"])
def health():
    return {"status": "ok"}
