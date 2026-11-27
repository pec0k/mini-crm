from .conftest import register_and_login


def make_deal(c, h, client_id, title="Сделка", amount="1000.50", **extra):
    r = c.post("/api/deals", json={"title": title, "amount": amount, "client_id": client_id, **extra}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def new_client(c, h):
    return c.post("/api/clients", json={"name": "Клиент"}, headers=h).json()["id"]


def test_create_deal_defaults_to_new(client, auth):
    d = make_deal(client, auth, new_client(client, auth))
    assert d["stage"] == "new" and d["client_name"] == "Клиент"


def test_deal_with_foreign_client_rejected(client, auth):
    other = register_and_login(client, email="b@example.com")
    foreign = new_client(client, other)
    r = client.post("/api/deals", json={"title": "x", "client_id": foreign}, headers=auth)
    assert r.status_code == 404


def test_negative_amount_rejected(client, auth):
    cid = new_client(client, auth)
    r = client.post("/api/deals", json={"title": "x", "amount": "-5", "client_id": cid}, headers=auth)
    assert r.status_code == 422


def test_change_stage_and_invalid_stage(client, auth):
    d = make_deal(client, auth, new_client(client, auth))
    r = client.patch(f"/api/deals/{d['id']}/stage", json={"stage": "proposal"}, headers=auth)
    assert r.json()["stage"] == "proposal"
    r = client.patch(f"/api/deals/{d['id']}/stage", json={"stage": "nope"}, headers=auth)
    assert r.status_code == 422


def test_update_deal(client, auth):
    d = make_deal(client, auth, new_client(client, auth))
    r = client.patch(f"/api/deals/{d['id']}", json={"title": "Новое", "amount": "77"}, headers=auth)
    assert r.json()["title"] == "Новое" and r.json()["amount"] == "77.00"


def test_filters(client, auth):
    cid = new_client(client, auth)
    make_deal(client, auth, cid, title="Сайт", amount="100")
    make_deal(client, auth, cid, title="Бот", amount="500", stage="won")
    make_deal(client, auth, cid, title="CRM", amount="900")
    assert client.get("/api/deals?stage=won", headers=auth).json()["total"] == 1
    assert client.get("/api/deals?min_amount=200", headers=auth).json()["total"] == 2
    assert client.get("/api/deals?max_amount=200&q=Сайт", headers=auth).json()["total"] == 1
    assert client.get(f"/api/deals?client_id={cid}", headers=auth).json()["total"] == 3
    assert client.get("/api/deals?page_size=2", headers=auth).json()["items"].__len__() == 2


def test_deals_isolated(client, auth):
    d = make_deal(client, auth, new_client(client, auth))
    other = register_and_login(client, email="b@example.com")
    assert client.get(f"/api/deals/{d['id']}", headers=other).status_code == 404
    assert client.delete(f"/api/deals/{d['id']}", headers=other).status_code == 404


def test_tasks_and_comments(client, auth):
    d = make_deal(client, auth, new_client(client, auth))
    base = f"/api/deals/{d['id']}"
    t = client.post(f"{base}/tasks", json={"title": "Позвонить"}, headers=auth).json()
    assert t["done"] is False
    t = client.patch(f"{base}/tasks/{t['id']}", json={"done": True}, headers=auth).json()
    assert t["done"] is True
    assert len(client.get(f"{base}/tasks", headers=auth).json()) == 1
    client.post(f"{base}/comments", json={"text": "Договорились о звонке"}, headers=auth)
    assert client.get(f"{base}/comments", headers=auth).json()[0]["text"] == "Договорились о звонке"
    assert client.delete(f"{base}/tasks/{t['id']}", headers=auth).status_code == 204
    assert client.get(f"{base}/tasks", headers=auth).json() == []


def test_delete_client_cascades_deals(client, auth):
    cid = new_client(client, auth)
    d = make_deal(client, auth, cid)
    client.delete(f"/api/clients/{cid}", headers=auth)
    assert client.get(f"/api/deals/{d['id']}", headers=auth).status_code == 404
