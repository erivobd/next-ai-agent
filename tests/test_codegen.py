import json
from types import SimpleNamespace

import pytest

from app.codegen import generate_job_changes
from app.config import settings
from app.jobs import create_job
from app.model_client import ModelProviderError


def _job(monkeypatch, tmp_path, task_id="codegen-job"):
    monkeypatch.setattr(settings, "workspace_root", tmp_path / "workspace")
    plan = {
        "summary": "Create a Python helper",
        "intent": "coding",
        "steps": [{
            "title": "Create helper",
            "description": "Write a small Python helper module",
            "tool": "create_file",
            "requires_approval": True,
        }],
        "risks": [],
        "tests": ["Validate syntax"],
    }
    return create_job(task_id, "demo", "Create a hello helper", plan)


@pytest.mark.asyncio
async def test_codegen_returns_reviewable_changes_and_hash(monkeypatch, tmp_path):
    job = _job(monkeypatch, tmp_path)
    provider = SimpleNamespace(role="coding")
    async def fake_chat_completion(selected_provider, messages):
        assert selected_provider is provider
        assert "Create a hello helper" in messages[1]["content"]
        return json.dumps({
            "changes": [{
                "path": "src/hello.py",
                "content": "def hello():\\n    return 'hi'\\n",
                "mode": "create",
            }]
        })
    monkeypatch.setattr("app.codegen.get_provider", lambda role: provider if role == "coding" else None)
    monkeypatch.setattr("app.codegen.chat_completion", fake_chat_completion)

    changes, changes_hash, role, used_fallback = await generate_job_changes(job, [])
    assert role == "coding"
    assert used_fallback is False
    assert changes[0]["path"] == "src/hello.py"
    assert len(changes_hash) == 64


@pytest.mark.asyncio
async def test_codegen_rejects_invalid_python_before_returning(monkeypatch, tmp_path):
    job = _job(monkeypatch, tmp_path, "bad-codegen")
    provider = SimpleNamespace(role="coding")
    async def fake_chat_completion(selected_provider, messages):
        return json.dumps({
            "changes": [{
                "path": "bad.py",
                "content": "def broken(:\\n",
                "mode": "create",
            }]
        })
    monkeypatch.setattr("app.codegen.get_provider", lambda role: provider if role == "coding" else None)
    monkeypatch.setattr("app.codegen.chat_completion", fake_chat_completion)

    with pytest.raises(ModelProviderError):
        await generate_job_changes(job, [])
