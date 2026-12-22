from fastapi.testclient import TestClient

from app.config import settings
from app.main import app

client = TestClient(app)


def test_task_endpoint_fails_closed_without_server_token(monkeypatch):
    monkeypatch.setattr(settings, "next_ai_api_token", "")
    response = client.post("/v1/tasks", json={"instruction": "Make a plan"})
    assert response.status_code == 503


def test_task_endpoint_rejects_wrong_token(monkeypatch):
    monkeypatch.setattr(settings, "next_ai_api_token", "a" * 40)
    response = client.post(
        "/v1/tasks",
        headers={"Authorization": "Bearer wrong"},
        json={"instruction": "Make a plan"},
    )
    assert response.status_code == 401


def test_task_endpoint_requires_bearer_token(monkeypatch):
    monkeypatch.setattr(settings, "next_ai_api_token", "b" * 40)
    response = client.post("/v1/tasks", json={"instruction": "Make a plan"})
    assert response.status_code == 401
