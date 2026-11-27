from .conftest import register_and_login


def make_client(c, h, name="Иван Петров", **extra):
    r = c.post("/api/clients", json={"name": name, **extra}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def test_client_crud(client, auth):
    c = make_client(client, auth, company="ООО Ромашка")
    cid = c["id"]
    assert client.get(f"/api/clients/{cid}", headers=auth).json()["company"] == "ООО Ромашка"
    r = client.patch(f"/api/clients/{cid}", json={"phone": "+7 000 000-00-00"}, headers=auth)
    assert r.json()["phone"] == "+7 000 000-00-00"
    assert client.delete(f"/api/clients/{cid}", headers=auth).status_code == 204
    assert client.get(f"/api/clients/{cid}", headers=auth).status_code == 404


def test_client_search_and_pagination(client, auth):
    for i in range(25):
        make_client(client, auth, name=f"Клиент {i:02d}")
    make_client(client, auth, name="Особый", company="Альфа")
    r = client.get("/api/clients?page=2&page_size=10", headers=auth).json()
    assert r["total"] == 26 and len(r["items"]) == 10 and r["page"] == 2
    # ilike в SQLite регистронезависим только для ASCII, поэтому ищем с точным регистром
    found = client.get("/api/clients?q=Альфа", headers=auth).json()
    assert found["total"] == 1


def test_clients_isolated_between_users(client, auth):
    c = make_client(client, auth)
    other = register_and_login(client, email="b@example.com")
    assert client.get(f"/api/clients/{c['id']}", headers=other).status_code == 404
    assert client.get("/api/clients", headers=other).json()["total"] == 0
