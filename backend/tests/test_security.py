from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.main import app
from app.models import PasswordResetToken, RefreshToken
from app.security import as_utc

from .conftest import register_and_login


def login(client, email="a@example.com", password="password123"):
    return client.post("/api/auth/login", json={"email": email, "password": password})


_opened: list[Session] = []


def db_session() -> Session:
    db = next(app.dependency_overrides[get_db]())
    _opened.append(db)
    return db


@pytest.fixture(autouse=True)
def _close_sessions():
    """Незакрытая сессия держит транзакцию и блокирует TRUNCATE на PostgreSQL."""
    yield
    while _opened:
        _opened.pop().close()


# --- ограничение частоты попыток входа
def test_login_rate_limit_blocks_after_failures(client):
    register_and_login(client)
    for _ in range(5):
        assert login(client, password="wrong-password").status_code == 401
    r = login(client)  # даже верный пароль заблокирован
    assert r.status_code == 429
    assert int(r.headers["Retry-After"]) > 0


def test_rate_limit_is_per_account(client):
    register_and_login(client)
    register_and_login(client, email="b@example.com")
    for _ in range(5):
        login(client, password="wrong-password")
    assert login(client, email="b@example.com").status_code == 200


def test_success_resets_failure_counter(client):
    register_and_login(client)
    for _ in range(4):
        login(client, password="wrong-password")
    assert login(client).status_code == 200
    for _ in range(4):
        login(client, password="wrong-password")
    assert login(client).status_code == 200


# --- refresh-токен в HttpOnly-cookie
def test_login_sets_httponly_refresh_cookie(client):
    register_and_login(client)
    set_cookie = login(client).headers["set-cookie"].lower()
    assert "refresh_token=" in set_cookie
    assert "httponly" in set_cookie and "samesite=strict" in set_cookie and "path=/api/auth" in set_cookie


def test_login_body_has_no_refresh_token(client):
    register_and_login(client)
    body = login(client).json()
    assert set(body) == {"access_token", "token_type", "expires_in"}
    assert body["expires_in"] == 15 * 60


def test_refresh_rotates_and_returns_working_access_token(client):
    register_and_login(client)
    login(client)
    first = client.cookies.get("refresh_token")
    r = client.post("/api/auth/refresh")
    assert r.status_code == 200
    assert client.cookies.get("refresh_token") != first
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {r.json()['access_token']}"})
    assert me.json()["email"] == "a@example.com"


def test_refresh_without_cookie_is_401(client):
    assert client.post("/api/auth/refresh").status_code == 401


def test_refresh_reuse_revokes_all_sessions(client):
    register_and_login(client)
    login(client)
    stolen = client.cookies.get("refresh_token")
    assert client.post("/api/auth/refresh").status_code == 200  # легальная ротация
    client.cookies.set("refresh_token", stolen, path="/api/auth")
    assert client.post("/api/auth/refresh").status_code == 401  # повтор старого токена
    # новая (легальная) сессия тоже отозвана
    db = db_session()
    assert all(t.revoked_at is not None for t in db.scalars(select(RefreshToken)))


def test_logout_revokes_refresh(client):
    register_and_login(client)
    login(client)
    token = client.cookies.get("refresh_token")
    assert client.post("/api/auth/logout").status_code == 204
    client.cookies.set("refresh_token", token, path="/api/auth")
    assert client.post("/api/auth/refresh").status_code == 401


def test_expired_refresh_rejected(client):
    register_and_login(client)
    login(client)
    db = db_session()
    for row in db.scalars(select(RefreshToken)):
        row.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    db.commit()
    assert client.post("/api/auth/refresh").status_code == 401


# --- сброс пароля
def test_password_reset_flow(client, outbox):
    register_and_login(client)
    r = client.post("/api/auth/forgot-password", json={"email": "a@example.com"})
    assert r.status_code == 202
    assert len(outbox) == 1 and outbox[0][0] == "a@example.com"
    token = outbox[0][1].split("reset_token=")[1]
    assert (
        client.post("/api/auth/reset-password", json={"token": token, "password": "brand-new-pass"}).status_code == 204
    )
    assert login(client).status_code == 401  # старый пароль не работает
    assert login(client, password="brand-new-pass").status_code == 200


def test_reset_token_is_single_use(client, outbox):
    register_and_login(client)
    client.post("/api/auth/forgot-password", json={"email": "a@example.com"})
    token = outbox[0][1].split("reset_token=")[1]
    body = {"token": token, "password": "brand-new-pass"}
    assert client.post("/api/auth/reset-password", json=body).status_code == 204
    assert client.post("/api/auth/reset-password", json=body).status_code == 400


def test_reset_token_expires(client, outbox):
    register_and_login(client)
    client.post("/api/auth/forgot-password", json={"email": "a@example.com"})
    token = outbox[0][1].split("reset_token=")[1]
    db = db_session()
    row = db.scalar(select(PasswordResetToken))
    assert as_utc(row.expires_at) > datetime.now(UTC)
    row.expires_at = datetime.now(UTC) - timedelta(minutes=1)
    db.commit()
    assert (
        client.post("/api/auth/reset-password", json={"token": token, "password": "brand-new-pass"}).status_code == 400
    )


def test_forgot_does_not_reveal_unknown_email(client, outbox):
    r = client.post("/api/auth/forgot-password", json={"email": "nobody@example.com"})
    assert r.status_code == 202 and outbox == []
    register_and_login(client)
    known = client.post("/api/auth/forgot-password", json={"email": "a@example.com"})
    assert known.json() == r.json()


def test_reset_revokes_sessions_and_stores_only_hash(client, outbox):
    register_and_login(client)
    login(client)
    client.post("/api/auth/forgot-password", json={"email": "a@example.com"})
    token = outbox[0][1].split("reset_token=")[1]
    assert token not in db_session().scalar(select(PasswordResetToken)).token_hash
    client.post("/api/auth/reset-password", json={"token": token, "password": "brand-new-pass"})
    assert client.post("/api/auth/refresh").status_code == 401


def test_reset_with_garbage_token(client):
    r = client.post("/api/auth/reset-password", json={"token": "nope", "password": "brand-new-pass"})
    assert r.status_code == 400


def test_forgot_password_rate_limited(client):
    for _ in range(5):
        client.post("/api/auth/forgot-password", json={"email": "x@example.com"})
    assert client.post("/api/auth/forgot-password", json={"email": "x@example.com"}).status_code == 429


# --- CORS и заголовки
def preflight(client, origin):
    return client.options(
        "/api/clients",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization",
        },
    )


def test_cors_allows_listed_origin_only(client):
    ok = preflight(client, "http://localhost:5173")
    assert ok.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert ok.headers["access-control-allow-credentials"] == "true"
    assert "access-control-allow-origin" not in preflight(client, "https://evil.example").headers


def test_cors_wildcard_is_rejected_in_settings():
    import pytest

    from app.config import Settings

    with pytest.raises(ValueError):
        Settings(cors_origins="*")


def test_prod_requires_strong_secret():
    import pytest

    from app.config import Settings

    with pytest.raises(ValueError):
        Settings(env="prod")
    assert Settings(env="prod", secret_key="s" * 40).env == "prod"


def test_security_headers(client):
    h = client.get("/api/health").headers
    assert h["x-content-type-options"] == "nosniff" and h["x-frame-options"] == "DENY"
