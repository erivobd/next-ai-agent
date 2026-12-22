from fastapi.testclient import TestClient

from app.main import app
from app.config import settings


def test_workspace_read_and_write_endpoints(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "next_ai_api_token", "test-token")
    monkeypatch.setattr(settings, "workspace_root", tmp_path / "workspace")
    client = TestClient(app)
    headers = {"Authorization": "Bearer test-token"}

    denied = client.post(
        "/v1/workspace/write",
        headers=headers,
        json={"project_id": "demo", "path": "hello.txt", "content": "hello", "mode": "create", "approved": False},
    )
    assert denied.status_code == 403

    created = client.post(
        "/v1/workspace/write",
        headers=headers,
        json={"project_id": "demo", "path": "hello.txt", "content": "hello", "mode": "create", "approved": True},
    )
    assert created.status_code == 200

    read = client.post(
        "/v1/workspace/read",
        headers=headers,
        json={"project_id": "demo", "path": "hello.txt"},
    )
    assert read.status_code == 200
    assert read.json()["content"] == "hello"

    unauthenticated = client.post(
        "/v1/workspace/read",
        json={"project_id": "demo", "path": "hello.txt"},
    )
    assert unauthenticated.status_code == 401
