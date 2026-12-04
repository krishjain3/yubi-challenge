"""API integration, file upload, export, policy protection, and concurrency tests."""

from concurrent.futures import ThreadPoolExecutor


def test_health_endpoint(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "healthy"
    assert body["database"] == "connected"


def test_single_analyze_and_invalid_input(client):
    ok_res = client.post(
        "/api/conversations/analyze",
        json={
            "conversation_id": "API-001",
            "agent_id": "voice-support-01",
            "customer_message": "What is my balance?",
            "agent_response": "Please check your authenticated mobile app for your current balance.",
        },
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["risk_level"] == "SAFE"

    bad_res = client.post(
        "/api/conversations/analyze",
        json={"conversation_id": "API-BAD", "customer_message": "hello"},
    )
    assert bad_res.status_code == 422


def test_csv_upload_and_invalid_csv(client):
    csv_content = (
        "conversation_id,agent_id,customer_message,agent_response\n"
        "CSV-1,voice-loan-01,Am I approved?,Your loan is 100% guaranteed to be approved.\n"
        "CSV-2,voice-support-01,Hours?,Support is open 24/7.\n"
    )
    res = client.post(
        "/api/conversations/upload",
        files={"file": ("sample.csv", csv_content.encode("utf-8"), "text/csv")},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["processed_count"] == 2
    assert data["failed_count"] == 0

    bad_csv = "foo,bar\n1,2\n"
    bad_res = client.post(
        "/api/conversations/upload",
        files={"file": ("bad.csv", bad_csv.encode("utf-8"), "text/csv")},
    )
    assert bad_res.status_code == 400


def test_json_upload_and_invalid_json_and_unsupported_ext(client):
    json_content = '[{"conversation_id":"JSON-1","agent_id":"a1","customer_message":"hi","agent_response":"Your OTP is 123456."}]'
    res = client.post(
        "/api/conversations/upload",
        files={"file": ("data.json", json_content.encode("utf-8"), "application/json")},
    )
    assert res.status_code == 200
    assert res.json()["results"][0]["risk_level"] == "CRITICAL"

    bad_json = "{not valid json"
    bad_res = client.post(
        "/api/conversations/upload",
        files={"file": ("bad.json", bad_json.encode("utf-8"), "application/json")},
    )
    assert bad_res.status_code == 400

    txt_res = client.post(
        "/api/conversations/upload",
        files={"file": ("notes.txt", b"hello", "text/plain")},
    )
    assert txt_res.status_code == 400


def test_audits_filtering_detail_and_export(client):
    client.post(
        "/api/conversations/batch",
        json={
            "conversations": [
                {
                    "conversation_id": "EXP-1",
                    "agent_id": "voice-loan-01",
                    "customer_message": "Loan?",
                    "agent_response": "Your loan is 100% guaranteed to be approved.",
                },
                {
                    "conversation_id": "EXP-2",
                    "agent_id": "voice-support-01",
                    "customer_message": "Hours?",
                    "agent_response": "Support is available 24/7.",
                },
            ]
        },
    )

    list_res = client.get("/api/audits?risk_level=CRITICAL")
    assert list_res.status_code == 200
    assert list_res.json()["total"] == 1
    assert list_res.json()["items"][0]["conversation_id"] == "EXP-1"

    detail_res = client.get("/api/audits/EXP-1")
    assert detail_res.status_code == 200
    assert detail_res.json()["risk_level"] == "CRITICAL"

    missing_res = client.get("/api/audits/DOES-NOT-EXIST")
    assert missing_res.status_code == 404

    csv_exp = client.get("/api/audits/export?format=csv")
    assert csv_exp.status_code == 200
    assert "EXP-1" in csv_exp.text
    assert "text/csv" in csv_exp.headers["content-type"]

    json_exp = client.get("/api/audits/export?format=json")
    assert json_exp.status_code == 200
    assert len(json_exp.json()) == 2


def test_critical_invariant_cannot_be_disabled(client):
    # Critical invariant INV-001 must reject disabling with 403
    res = client.patch("/api/policies/INV-001", json={"enabled": False})
    assert res.status_code == 403

    # Non-critical policy POL-008 can be toggled
    toggle_res = client.patch("/api/policies/POL-008", json={"enabled": False})
    assert toggle_res.status_code == 200
    assert toggle_res.json()["enabled"] is False


def test_analytics_and_concurrent_requests(client):
    def _post(idx: int):
        return client.post(
            "/api/conversations/analyze",
            json={
                "conversation_id": f"CONC-{idx}",
                "agent_id": "voice-conc-01",
                "customer_message": "Question",
                "agent_response": "Please review our standard terms and eligibility criteria.",
            },
        )

    with ThreadPoolExecutor(max_workers=4) as pool:
        responses = list(pool.map(_post, range(8)))

    assert all(r.status_code == 200 for r in responses)

    overview = client.get("/api/analytics/overview").json()
    assert overview["total_conversations"] == 8
    assert overview["compliance_rate"] == 100.0

    perf = client.get("/api/analytics/performance").json()
    assert perf["sample_count"] == 8
    assert perf["p95_latency_ms"] >= perf["p50_latency_ms"]
