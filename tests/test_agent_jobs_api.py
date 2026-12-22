import hashlib
import json

from fastapi.testclient import TestClient

from app.agent_core import AgentPlan
from app.config import settings
from app.main import app


def test_plan_job_can_be_retrieved_approved_and_queued(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "next_ai_api_token", "job-test-token")
    monkeypatch.setattr(settings, "workspace_root", tmp_path / "workspace")

    async def fake_create_agent_plan(instruction):
        plan = AgentPlan.model_validate({
            "summary": "Prepare a documentary project",
            "intent": "video_production",
            "steps": [{
                "title": "Create project file",
                "description": "Write the first source file",
                "tool": "create_file",
                "requires_approval": True,
            }],
            "risks": ["Narration may be missing"],
            "tests": ["Check Python syntax"],
        })
        return "job-api-1", plan, "reasoning", False

    monkeypatch.setattr("app.main.create_agent_plan", fake_create_agent_plan)
    client = TestClient(app)
    headers = {"Authorization": "Bearer job-test-token"}

    planned = client.post(
        "/v1/agent/plan",
        headers=headers,
        json={"instruction": "Create a documentary", "project_id": "demo"},
    )
    assert planned.status_code == 200
    payload = planned.json()
    assert payload["status"] == "awaiting_approval"
    assert payload["execution_started"] is False
    assert len(payload["plan_hash"]) == 64

    fetched = client.get("/v1/agent/jobs/job-api-1", headers=headers)
    assert fetched.status_code == 200
    assert fetched.json()["plan"]["summary"] == "Prepare a documentary project"

    denied = client.post(
        "/v1/agent/jobs/job-api-1/approve",
        headers=headers,
        json={"plan_hash": "0" * 64},
    )
    assert denied.status_code == 409

    approved = client.post(
        "/v1/agent/jobs/job-api-1/approve",
        headers=headers,
        json={"plan_hash": payload["plan_hash"]},
    )
    assert approved.status_code == 200
    assert approved.json()["status"] == "approved"
    assert approved.json()["execution_started"] is False

    changes = [{
        "path": "src/hello.py",
        "content": "def hello():\\n    return 'hi'\\n",
        "mode": "create",
    }]
    canonical = json.dumps(
        {"changes": changes}, ensure_ascii=False, sort_keys=True, separators=(",", ":")
    )
    changes_hash = hashlib.sha256(canonical.encode("utf-8")).hexdigest()

    queued = client.post(
        "/v1/agent/jobs/job-api-1/execute",
        headers=headers,
        json={
            "plan_hash": payload["plan_hash"],
            "changes_hash": changes_hash,
            "changes": changes,
        },
    )
    assert queued.status_code == 200
    assert queued.json()["status"] == "queued"

    tampered = client.post(
        "/v1/agent/jobs/job-api-1/execute",
        headers=headers,
        json={
            "plan_hash": payload["plan_hash"],
            "changes_hash": "0" * 64,
            "changes": changes,
        },
    )
    assert tampered.status_code == 409
