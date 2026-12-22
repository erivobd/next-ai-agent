from app.config import settings
from app.jobs import JobStateError, approve_job, create_job, get_job


def test_job_persists_plan_and_requires_hash_bound_approval(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "workspace_root", tmp_path / "workspace")
    plan = {
        "summary": "Create a documentary",
        "intent": "video_production",
        "steps": [{"title": "Inspect", "description": "Inspect inputs", "tool": "inspect_files", "requires_approval": True}],
        "risks": [],
        "tests": ["Validate output"],
    }
    job = create_job("task-123", "demo", "Make a video", plan)
    assert job["status"] == "awaiting_approval"
    assert job["execution_started"] is False
    assert len(job["plan_hash"]) == 64

    with pytest.raises(JobStateError):
        approve_job("task-123", "wrong-hash")

    approved = approve_job("task-123", job["plan_hash"])
    assert approved["status"] == "approved"
    assert approved["execution_started"] is False
    assert [event["event"] for event in approved["events"]] == ["plan_created", "approval_granted"]


def test_job_lookup_and_unknown_approval(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "workspace_root", tmp_path / "workspace")
    assert get_job("missing") is None
    with pytest.raises(JobStateError) as error:
        approve_job("missing", "anything")
    assert error.value.status_code == 404


import pytest
