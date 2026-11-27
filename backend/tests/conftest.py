import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db, make_engine
from app.main import app


@pytest.fixture()
def client():
    engine = make_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    def override():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override
    # без контекстного менеджера: lifespan (create_all на реальной БД) не запускается
    yield TestClient(app)
    app.dependency_overrides.clear()


def register_and_login(c: TestClient, email="a@example.com", password="password123") -> dict:
    c.post("/api/auth/register", json={"email": email, "name": "Тест", "password": password})
    token = c.post("/api/auth/login", json={"email": email, "password": password}).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def auth(client):
    return register_and_login(client)
