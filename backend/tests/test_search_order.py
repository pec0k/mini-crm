from .test_clients import make_client
from .test_deals import make_deal, new_client


def names(r):
    return [i["name"] for i in r["items"]]


def test_client_search_is_case_insensitive_for_cyrillic(client, auth):
    make_client(client, auth, name="Анна Лебедева", company="ООО «Северный ветер»")
    make_client(client, auth, name="Максим Орлов")
    for q in ["анна", "АННА", "лебедЕВА", "северный", "СЕВЕРНЫЙ ВЕТЕР"]:
        assert names(client.get("/api/clients", params={"q": q}, headers=auth).json()) == ["Анна Лебедева"], q


def test_search_treats_yo_as_ye(client, auth):
    make_client(client, auth, name="Фёдор Ершов")
    assert client.get("/api/clients", params={"q": "федор"}, headers=auth).json()["total"] == 1
    assert client.get("/api/clients", params={"q": "ФЁДОР"}, headers=auth).json()["total"] == 1


def test_search_updates_after_edit(client, auth):
    c = make_client(client, auth, name="Старое имя")
    client.patch(f"/api/clients/{c['id']}", json={"name": "Новое имя"}, headers=auth)
    assert client.get("/api/clients", params={"q": "старое"}, headers=auth).json()["total"] == 0
    assert client.get("/api/clients", params={"q": "НОВОЕ"}, headers=auth).json()["total"] == 1


def test_search_escapes_like_wildcards(client, auth):
    make_client(client, auth, name="Скидка 100%")
    make_client(client, auth, name="Обычный")
    assert client.get("/api/clients", params={"q": "%"}, headers=auth).json()["total"] == 1
    assert client.get("/api/clients", params={"q": "_"}, headers=auth).json()["total"] == 0


def test_deal_search_cyrillic(client, auth):
    cid = new_client(client, auth)
    make_deal(client, auth, cid, title="Интеграция CRM")
    make_deal(client, auth, cid, title="Лендинг")
    r = client.get("/api/deals", params={"q": "ИНТЕГРАЦИЯ"}, headers=auth).json()
    assert [d["title"] for d in r["items"]] == ["Интеграция CRM"]


# --- порядок карточек
def board(client, auth, stage):
    items = client.get("/api/deals", params={"stage": stage}, headers=auth).json()["items"]
    return [d["title"] for d in items]


def setup_three(client, auth):
    cid = new_client(client, auth)
    return [make_deal(client, auth, cid, title=t) for t in ("A", "B", "C")]


def test_new_deals_are_appended_in_order(client, auth):
    setup_three(client, auth)
    assert board(client, auth, "new") == ["A", "B", "C"]
    items = client.get("/api/deals", headers=auth).json()["items"]
    assert [d["position"] for d in items] == [0, 1, 2]


def test_reorder_within_column(client, auth):
    a, _b, c = setup_three(client, auth)
    client.patch(f"/api/deals/{c['id']}/stage", json={"stage": "new", "position": 0}, headers=auth)
    assert board(client, auth, "new") == ["C", "A", "B"]
    client.patch(f"/api/deals/{a['id']}/stage", json={"stage": "new", "position": 2}, headers=auth)
    assert board(client, auth, "new") == ["C", "B", "A"]


def test_move_to_other_column_at_position_and_compacts_old(client, auth):
    a, b, c = setup_three(client, auth)
    cid = a["client_id"]
    x = make_deal(client, auth, cid, title="X", stage="proposal")
    y = make_deal(client, auth, cid, title="Y", stage="proposal")
    client.patch(f"/api/deals/{b['id']}/stage", json={"stage": "proposal", "position": 1}, headers=auth)
    assert board(client, auth, "proposal") == ["X", "B", "Y"]
    assert board(client, auth, "new") == ["A", "C"]
    pos = [d["position"] for d in client.get("/api/deals", params={"stage": "new"}, headers=auth).json()["items"]]
    assert pos == [0, 1]
    assert x["stage"] == y["stage"] == "proposal" and c["stage"] == "new"


def test_move_without_position_goes_to_end_and_position_is_clamped(client, auth):
    a, b, _c = setup_three(client, auth)
    client.patch(f"/api/deals/{a['id']}/stage", json={"stage": "won"}, headers=auth)
    client.patch(f"/api/deals/{b['id']}/stage", json={"stage": "won", "position": 99}, headers=auth)
    assert board(client, auth, "won") == ["A", "B"]


def test_negative_position_rejected(client, auth):
    a, *_ = setup_three(client, auth)
    r = client.patch(f"/api/deals/{a['id']}/stage", json={"stage": "new", "position": -1}, headers=auth)
    assert r.status_code == 422
