import hashlib
import hmac
import json

import httpx
import pytest

from app import webhooks

from .test_deals import make_deal, new_client

PUBLIC_URL = "https://93.184.216.34/hooks/crm"  # IP-литерал: проверка не ходит в DNS


def test_export_csv(client, auth):
    client.post("/api/clients", json={"name": "Иван", "company": "ООО А", "email": "i@example.com"}, headers=auth)
    r = client.get("/api/clients/export.csv", headers=auth)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    assert "attachment" in r.headers["content-disposition"]
    lines = r.content.decode("utf-8-sig").splitlines()
    assert lines[0] == "name,company,email,phone"
    assert lines[1] == "Иван,ООО А,i@example.com,"


def test_export_neutralizes_formula_injection(client, auth):
    client.post("/api/clients", json={"name": '=HYPERLINK("http://x")'}, headers=auth)
    body = client.get("/api/clients/export.csv", headers=auth).content.decode("utf-8-sig")
    assert "'=HYPERLINK" in body


def test_import_csv_creates_skips_and_reports(client, auth):
    client.post("/api/clients", json={"name": "Уже есть", "email": "dup@example.com"}, headers=auth)
    csv_text = (
        "name,company,email,phone\n"
        "Новый,ООО Б,new@example.com,+7 000\n"
        "Дубль,,DUP@example.com,\n"
        ",,empty@example.com,\n"
        "Плохой email,,not-an-email,\n"
        "Без email,,,\n"
    )
    r = client.post(
        "/api/clients/import", files={"file": ("c.csv", csv_text.encode("utf-8-sig"), "text/csv")}, headers=auth
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["created"] == 2 and body["skipped"] == 1
    assert [(e["row"], e["message"]) for e in body["errors"]] == [(4, "Пустое имя"), (5, "Некорректный email")]
    assert client.get("/api/clients", headers=auth).json()["total"] == 3


def test_import_semicolon_delimiter_and_roundtrip(client, auth):
    client.post("/api/clients", json={"name": "Ольга", "company": "Кофейня", "email": "o@example.com"}, headers=auth)
    exported = client.get("/api/clients/export.csv", headers=auth).content
    from .conftest import register_and_login

    other = register_and_login(client, email="b@example.com")
    r = client.post("/api/clients/import", files={"file": ("c.csv", exported, "text/csv")}, headers=other)
    assert r.json()["created"] == 1
    semi = "name;email\nПётр;p@example.com\n".encode()
    r = client.post("/api/clients/import", files={"file": ("c.csv", semi, "text/csv")}, headers=other)
    assert r.json()["created"] == 1


def test_import_rejects_bad_files(client, auth):
    def post(raw):
        return client.post("/api/clients/import", files={"file": ("c.csv", raw, "text/csv")}, headers=auth)

    assert post(b"title,x\nA,1\n").status_code == 400  # нет колонки name
    assert post("name\nÄ".encode("cp1251", errors="ignore") + b"\xff\xfe").status_code == 400  # не UTF-8
    assert post(b"a" * (1024 * 1024 + 10)).status_code == 400  # слишком большой


def test_webhook_config_and_ssrf_protection(client, auth):
    assert client.get("/api/webhook", headers=auth).json() == {"url": None, "secret": None}
    for bad in [
        "http://127.0.0.1/x",
        "http://localhost/x",
        "http://10.0.0.5/x",
        "http://169.254.169.254/",
        "ftp://example.com/x",
        "nonsense",
    ]:
        assert client.put("/api/webhook", json={"url": bad}, headers=auth).status_code == 400, bad
    r = client.put("/api/webhook", json={"url": PUBLIC_URL}, headers=auth).json()
    assert r["url"] == PUBLIC_URL and len(r["secret"]) >= 32
    same = client.put("/api/webhook", json={"url": PUBLIC_URL}, headers=auth).json()
    assert same["secret"] == r["secret"]
    new = client.put("/api/webhook", json={"url": PUBLIC_URL, "regenerate_secret": True}, headers=auth).json()
    assert new["secret"] != r["secret"]
    assert client.put("/api/webhook", json={"url": None}, headers=auth).json()["url"] is None


def test_stage_change_triggers_webhook(client, auth, hooks):
    secret = client.put("/api/webhook", json={"url": PUBLIC_URL}, headers=auth).json()["secret"]
    d = make_deal(client, auth, new_client(client, auth), title="Сайт")
    client.patch(f"/api/deals/{d['id']}/stage", json={"stage": "negotiation"}, headers=auth)
    assert len(hooks) == 1
    url, got_secret, payload = hooks[0]
    assert url == PUBLIC_URL and got_secret == secret
    assert payload["event"] == "deal.stage_changed"
    assert (payload["from_stage"], payload["to_stage"]) == ("new", "negotiation")
    assert payload["deal"]["title"] == "Сайт"


def test_no_webhook_when_stage_unchanged_or_not_configured(client, auth, hooks):
    d = make_deal(client, auth, new_client(client, auth))
    client.patch(f"/api/deals/{d['id']}/stage", json={"stage": "won"}, headers=auth)  # вебхук не настроен
    client.put("/api/webhook", json={"url": PUBLIC_URL}, headers=auth)
    client.patch(f"/api/deals/{d['id']}/stage", json={"stage": "won", "position": 0}, headers=auth)  # та же стадия
    assert hooks == []


def test_deliver_signs_body_and_retries(monkeypatch):
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(500 if len(seen) == 1 else 200)

    monkeypatch.setattr(webhooks, "_client", lambda: httpx.Client(transport=httpx.MockTransport(handler)))
    assert webhooks.deliver(PUBLIC_URL, "topsecret", {"event": "deal.stage_changed", "n": "Ё"}) is True
    assert len(seen) == 2  # первая попытка 500, вторая успешна
    req = seen[-1]
    expected = "sha256=" + hmac.new(b"topsecret", req.content, hashlib.sha256).hexdigest()
    assert req.headers["x-crm-signature"] == expected
    assert json.loads(req.content)["n"] == "Ё"


def test_deliver_gives_up_after_two_failures(monkeypatch):
    monkeypatch.setattr(
        webhooks, "_client", lambda: httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(503)))
    )
    assert webhooks.deliver(PUBLIC_URL, "s", {"event": "x"}) is False


def test_deliver_refuses_private_target():
    with pytest.raises(ValueError):
        webhooks.validate_webhook_url("http://192.168.1.10/hook")
    assert webhooks.deliver("http://192.168.1.10/hook", "s", {"event": "x"}) is False
