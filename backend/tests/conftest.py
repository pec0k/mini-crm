import os

os.environ.setdefault("BCRYPT_ROUNDS", "4")  # быстрые хэши в тестах; до импорта app

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app import mailer, webhooks  # noqa: E402
from app.database import Base, get_db, make_engine  # noqa: E402
from app.main import app  # noqa: E402
from app.routers import auth as auth_router  # noqa: E402

TEST_DB_URL = os.environ.get("TEST_DATABASE_URL")  # postgresql://... — прогон на PostgreSQL


@pytest.fixture(scope="session")
def engine():
    if TEST_DB_URL:
        eng = make_engine(TEST_DB_URL)
        Base.metadata.drop_all(eng)
        with eng.begin() as c:
            c.execute(text("DROP TABLE IF EXISTS alembic_version"))
        cfg = Config(os.path.join(os.path.dirname(__file__), "..", "alembic.ini"))
        cfg.set_main_option("sqlalchemy.url", TEST_DB_URL)
        command.upgrade(cfg, "head")  # на PostgreSQL схема создаётся реальными миграциями
        yield eng
        eng.dispose()
    else:
        eng = make_engine("sqlite:///:memory:")
        Base.metadata.create_all(eng)
        yield eng


@pytest.fixture()
def client(engine):
    names = ", ".join(f'"{t.name}"' for t in Base.metadata.sorted_tables)
    with engine.begin() as c:
        if engine.dialect.name == "postgresql":
            c.execute(text(f"TRUNCATE {names} RESTART IDENTITY CASCADE"))
        else:
            for t in reversed(Base.metadata.sorted_tables):
                c.execute(t.delete())
    Session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    def override():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override
    auth_router.reset_limiters()
    yield TestClient(app)  # без with: lifespan не нужен
    app.dependency_overrides.clear()


@pytest.fixture()
def outbox(monkeypatch):
    """Перехватывает «письма» (ссылки сброса пароля)."""
    sent: list[tuple[str, str]] = []
    monkeypatch.setattr(mailer, "send_password_reset", lambda email, link: sent.append((email, link)))
    return sent


@pytest.fixture()
def hooks(monkeypatch):
    """Перехватывает исходящие вебхуки."""
    calls: list[tuple[str, str, dict]] = []
    monkeypatch.setattr(webhooks, "deliver", lambda url, secret, payload: calls.append((url, secret, payload)))
    return calls


def register_and_login(c: TestClient, email="a@example.com", password="password123") -> dict:
    c.post("/api/auth/register", json={"email": email, "name": "Тест", "password": password})
    token = c.post("/api/auth/login", json={"email": email, "password": password}).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def auth(client):
    return register_and_login(client)
