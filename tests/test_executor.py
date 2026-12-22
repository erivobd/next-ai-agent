import hashlib
import json

import pytest

from app.config import settings
from app.executor import ExecutionError, execute_file_changes
from app.jobs import approve_job, create_job, enqueue_execution, get_job
from app.sandbox_runner import SandboxExecutionError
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


def test_worker_rolls_back_new_files_when_sandbox_tests_fail(monkeypatch, tmp_path):
    approved = _approved_job(monkeypatch, tmp_path, "rollback-create-task")
    changes = [{"path": "src/new_module.py", "content": "value = 42\\n", "mode": "create"}]
    enqueue_execution(
        approved["task_id"], approved["plan_hash"], _changes_hash(changes), changes
    )

    def fail_tests(_project_id):
        raise SandboxExecutionError("Sandbox tests failed.")

    monkeypatch.setattr("app.worker.run_python_tests", fail_tests)
    assert process_one() is True

    failed = get_job(approved["task_id"])
    assert failed["status"] == "failed"
    assert "Sandbox tests failed" in failed["error"]
    assert not (tmp_path / "workspace" / "demo" / "src" / "new_module.py").exists()


def test_worker_restores_updated_files_when_sandbox_tests_fail(monkeypatch, tmp_path):
    approved = _approved_job(monkeypatch, tmp_path, "rollback-update-task")
    project = tmp_path / "workspace" / "demo"
    project.mkdir(parents=True)
    target = project / "existing.py"
    target.write_text("value = 1\\n", encoding="utf-8")
    # This job's approved plan is deliberately changed to allow an update operation.
    from app.jobs import create_job as create_other_job, approve_job as approve_other_job
    from app.jobs import _connect
    from contextlib import closing
    with closing(_connect()) as connection:
        connection.execute(
            "UPDATE agent_jobs SET plan_json = ? WHERE task_id = ?",
            (json.dumps({
                "summary": "Update module",
                "intent": "coding",
                "steps": [{"title": "Update", "description": "Update file", "tool": "update_file", "requires_approval": True}],
                "risks": [],
                "tests": ["Run tests"],
            }), approved["task_id"]),
        )
    changes = [{"path": "existing.py", "content": "value = 2\\n", "mode": "update"}]
    # Recreate this job with a correctly hashed update plan through the public job helper.
    plan = {
        "summary": "Update module",
        "intent": "coding",
        "steps": [{"title": "Update", "description": "Update file", "tool": "update_file", "requires_approval": True}],
        "risks": [],
        "tests": ["Run tests"],
    }
    from app.jobs import _canonical_plan
    encoded, plan_hash = _canonical_plan(plan)
    with closing(_connect()) as connection:
        connection.execute(
            "UPDATE agent_jobs SET plan_json = ?, plan_hash = ?, status = 'awaiting_approval' WHERE task_id = ?",
            (encoded, plan_hash, approved["task_id"]),
        )
    approved = approve_other_job(approved["task_id"], plan_hash)
    enqueue_execution(
        approved["task_id"], approved["plan_hash"], _changes_hash(changes), changes
    )

    def fail_tests(_project_id):
        raise SandboxExecutionError("Sandbox tests failed.")

    monkeypatch.setattr("app.worker.run_python_tests", fail_tests)
    assert process_one() is True
    failed = get_job(approved["task_id"])
    assert failed["status"] == "failed"
    assert target.read_text(encoding="utf-8") == "value = 1\\n"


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
