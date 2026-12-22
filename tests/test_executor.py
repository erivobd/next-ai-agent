import hashlib
import json

import pytest

from app.config import settings
from app.executor import ExecutionError, execute_file_changes
from app.jobs import approve_job, create_job, enqueue_execution, get_job
from app.worker import process_one


def _changes_hash(changes):
    canonical = json.dumps(
        {"changes": changes}, ensure_ascii=False, sort_keys=True, separators=(",", ":")
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _approved_job(monkeypatch, tmp_path, task_id="worker-task"):
    monkeypatch.setattr(settings, "workspace_root", tmp_path / "workspace")
    plan = {
        "summary": "Create a small Python module",
        "intent": "coding",
        "steps": [{
            "title": "Write module",
            "description": "Create the requested source file",
            "tool": "create_file",
            "requires_approval": True,
        }],
        "risks": [],
        "tests": ["Check Python syntax"],
    }
    job = create_job(task_id, "demo", "Create module", plan)
    return approve_job(task_id, job["plan_hash"])


def test_worker_writes_approved_file_and_checks_python_syntax(monkeypatch, tmp_path):
    approved = _approved_job(monkeypatch, tmp_path)
    changes = [{
        "path": "src/hello.py",
        "content": "def hello():\\n    return 'hi'\\n",
        "mode": "create",
    }]
    queued = enqueue_execution(
        approved["task_id"], approved["plan_hash"], _changes_hash(changes), changes
    )
    assert queued["status"] == "queued"
    assert queued["execution_started"] is True

    assert process_one() is True
    finished = get_job(approved["task_id"])
    assert finished["status"] == "succeeded"
    assert finished["result"]["files_written"] == ["src/hello.py"]
    assert finished["result"]["python_syntax_checked"] == ["src/hello.py"]
    assert finished["result"]["tests_executed"] is False
    assert (tmp_path / "workspace" / "demo" / "src" / "hello.py").read_text() == changes[0]["content"]


def test_worker_rejects_invalid_python_before_writing(monkeypatch, tmp_path):
    approved = _approved_job(monkeypatch, tmp_path, "syntax-task")
    changes = [{"path": "bad.py", "content": "def broken(:\\n", "mode": "create"}]
    enqueue_execution(
        approved["task_id"], approved["plan_hash"], _changes_hash(changes), changes
    )
    assert process_one() is True
    failed = get_job(approved["task_id"])
    assert failed["status"] == "failed"
    assert "Python syntax error" in failed["error"]
    assert not (tmp_path / "workspace" / "demo" / "bad.py").exists()


def test_execution_requires_approval_and_matching_hashes(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "workspace_root", tmp_path / "workspace")
    plan = {
        "summary": "Write file",
        "intent": "coding",
        "steps": [{
            "title": "Write",
            "description": "Write file",
            "tool": "create_file",
            "requires_approval": True,
        }],
        "risks": [],
        "tests": [],
    }
    job = create_job("not-approved", "demo", "Write file", plan)
    changes = [{"path": "x.py", "content": "x=1", "mode": "create"}]
    with pytest.raises(Exception):
        enqueue_execution(
            "not-approved", job["plan_hash"], _changes_hash(changes), changes
        )
    approved = approve_job("not-approved", job["plan_hash"])
    with pytest.raises(Exception):
        enqueue_execution("not-approved", approved["plan_hash"], "0" * 64, changes)


def test_executor_blocks_traversal(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "workspace_root", tmp_path / "workspace")
    with pytest.raises(ExecutionError):
        execute_file_changes(
            "demo", [{"path": "../escape.py", "content": "x=1", "mode": "create"}]
        )


def test_worker_rejects_file_mode_not_allowed_by_plan(monkeypatch, tmp_path):
    approved = _approved_job(monkeypatch, tmp_path, "mode-task")
    changes = [{"path": "existing.py", "content": "x = 2\\n", "mode": "update"}]
    with pytest.raises(Exception):
        enqueue_execution(
            approved["task_id"], approved["plan_hash"], _changes_hash(changes), changes
        )
