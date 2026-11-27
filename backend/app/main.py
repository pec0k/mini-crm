from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import models  # noqa: F401  (регистрация таблиц)
from .config import get_settings
from .database import Base, engine
from .routers import auth, clients, deals, reports


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Для демо таблицы создаются автоматически; в продакшене нужны миграции (Alembic).
    Base.metadata.create_all(engine)
    yield


app = FastAPI(title="Mini CRM", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_list,
    allow_methods=["*"],
    allow_headers=["*"],
)

for r in (auth.router, clients.router, deals.router, reports.router):
    app.include_router(r)


@app.get("/api/health", tags=["meta"])
def health():
    return {"status": "ok"}
