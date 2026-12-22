from fastapi.testclient import TestClient

from app.agent_core import AgentPlan
from app.config import settings
from app.main import app


def test_plan_job_can_be_retrieved_and_approved(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "next_ai_api_token", "job-test-token")
    monkeypatch.setattr(settings, "workspace_root", tmp_path / "workspace")

    async def fake_create_agent_plan(instruction):
        plan = AgentPlan.model_validate({
            "summary": "Prepare a documentary project",
            "intent": "video_production",
            "steps": [{
                "title": "Inspect inputs",
                "description": "Review script and narration",
                "tool": "inspect_files",
                "requires_approval": True,
            }],
            "risks": ["Narration may be missing"],
            "tests": ["Check render duration"],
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
