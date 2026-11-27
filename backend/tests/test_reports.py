def test_funnel_empty(client, auth):
    r = client.get("/api/reports/funnel", headers=auth).json()
    assert [s["stage"] for s in r["stages"]] == ["new", "negotiation", "proposal", "won", "lost"]
    assert r["total_deals"] == 0 and r["win_rate"] is None


def test_funnel_sums_and_win_rate(client, auth):
    cid = client.post("/api/clients", json={"name": "К"}, headers=auth).json()["id"]
    for amount, stage in [("100", "new"), ("200", "new"), ("300", "proposal"), ("1000", "won"), ("50", "lost")]:
        client.post("/api/deals", json={"title": "d", "amount": amount, "client_id": cid, "stage": stage}, headers=auth)
    r = client.get("/api/reports/funnel", headers=auth).json()
    by = {s["stage"]: s for s in r["stages"]}
    assert by["new"]["count"] == 2 and float(by["new"]["total_amount"]) == 300
    assert float(r["open_amount"]) == 600
    assert float(r["won_amount"]) == 1000
    assert r["win_rate"] == 0.5
    assert r["total_deals"] == 5
