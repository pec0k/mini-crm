from .conftest import register_and_login


def test_register_and_me(client):
    h = register_and_login(client)
    r = client.get("/api/auth/me", headers=h)
    assert r.status_code == 200
    assert r.json()["email"] == "a@example.com"
    assert "password" not in r.text


def test_duplicate_email_conflict(client):
    register_and_login(client)
    r = client.post("/api/auth/register", json={"email": "A@example.com", "name": "X", "password": "password123"})
    assert r.status_code == 409


def test_short_password_rejected(client):
    r = client.post("/api/auth/register", json={"email": "b@example.com", "name": "X", "password": "short"})
    assert r.status_code == 422


def test_wrong_password(client):
    register_and_login(client)
    r = client.post("/api/auth/login", json={"email": "a@example.com", "password": "wrong-password"})
    assert r.status_code == 401


def test_protected_requires_token(client):
    assert client.get("/api/clients").status_code == 401
    assert client.get("/api/clients", headers={"Authorization": "Bearer garbage"}).status_code == 401


def test_access_token_cannot_be_garbage_signed(client):
    import jwt

    forged = jwt.encode({"sub": "1", "typ": "access"}, "x" * 40, algorithm="HS256")
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401
