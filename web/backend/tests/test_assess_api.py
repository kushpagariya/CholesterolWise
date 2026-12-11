import pytest
from fastapi.testclient import TestClient

from backend.main import create_app

BASE = {"age": 45, "sex": "male", "height_cm": 172, "weight_kg": 74}


@pytest.fixture
def client():
    with TestClient(create_app()) as api:
        yield api


@pytest.fixture
def engine():
    return pytest.importorskip("backend.risk")


def test_minimal_body(client, engine):
    response = client.post("/api/assess", json=BASE)
    assert response.status_code == 200
    body = response.json()
    assert {"risk", "heart_age", "diet_plan"} <= body.keys()


def test_full_body_with_lab(client, engine):
    payload = {**BASE, "systolic": 128, "diastolic": 82, "waist_cm": 92, "tobacco": "smoke",
               "lab": {"total": 210, "hdl": 42, "ldl": 130, "triglycerides": 150}}
    response = client.post("/api/assess", json=payload)
    assert response.status_code == 200
    assert response.json()["risk"]["model"] == "framingham_lipid"


def test_bp_unknown_gives_range(client, engine):
    risk = client.post("/api/assess", json=BASE).json()["risk"]
    assert risk["percent"] is None
    assert risk["low"] < risk["high"]


def test_age_out_of_range(client):
    response = client.post("/api/assess", json={**BASE, "age": 12})
    assert response.status_code == 422
    body = response.json()
    assert "between" in body["field_errors"]["age"] and "years" in body["field_errors"]["age"]
    assert body["message"] == "Please check the highlighted answers."


def test_missing_and_wrong_type(client):
    response = client.post("/api/assess", json={"sex": "male", "height_cm": "tall", "weight_kg": 70})
    errors = response.json()["field_errors"]
    assert response.status_code == 422
    assert errors["age"] == "This answer is required."
    assert errors["height_cm"] == "Enter a number."


def test_only_systolic(client):
    response = client.post("/api/assess", json={**BASE, "systolic": 130})
    assert response.status_code == 422
    assert "systolic" in response.json()["field_errors"]


def test_diastolic_not_below_systolic(client):
    response = client.post("/api/assess", json={**BASE, "systolic": 120, "diastolic": 130})
    assert "systolic" in response.json()["field_errors"]


def test_hdl_not_below_total(client):
    response = client.post("/api/assess", json={**BASE, "lab": {"total": 150, "hdl": 160}})
    assert response.status_code == 422
    assert "hdl" in response.json()["field_errors"]


def test_lab_nested_range(client):
    response = client.post("/api/assess", json={**BASE, "lab": {"total": 9999, "hdl": 40}})
    assert "mg/dL" in response.json()["field_errors"]["total"]


def test_bad_sex(client):
    response = client.post("/api/assess", json={**BASE, "sex": "unspecified"})
    assert response.status_code == 422
    assert response.json()["field_errors"]["sex"] == "Choose one of the options."


def test_extra_field_rejected_without_echo(client):
    response = client.post("/api/assess", json={**BASE, "secret_note": "do-not-echo"})
    assert response.status_code == 422
    assert "do-not-echo" not in response.text


def test_health_and_legacy_routes(client):
    health = client.get("/api/health").json()
    assert health["status"] == "ok" and health["engine_version"]
    assert client.get("/api/reference-ranges").status_code == 200
    assert client.post("/api/analyze", json={"ldl": 120, "hdl": 45, "total": 210, "sex": "unspecified"}).status_code == 200
