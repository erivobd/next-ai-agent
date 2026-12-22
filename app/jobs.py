import hashlib
import hmac
import json
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.config import settings


def _db_path() -> Path:
    root = settings.workspace_root.resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root / ".nextai-jobs.sqlite3"


def _connect() -> sqlite3.Connection:
    path = _db_path()
    connection = sqlite3.connect(path, timeout=10, isolation_level=None)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA journal_mode=WAL")
    connection.execute("PRAGMA busy_timeout=10000")
    connection.executescript(
        """
        CREATE TABLE IF NOT EXISTS agent_jobs (
            task_id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL,
            instruction TEXT NOT NULL,
            plan_json TEXT NOT NULL,
            plan_hash TEXT NOT NULL,
            status TEXT NOT NULL CHECK(status IN (
                'awaiting_approval', 'approved', 'queued', 'running',
                'succeeded', 'failed', 'cancelled'
            )),
            created_at TEXT NOT NULL,
            approved_at TEXT,
            execution_payload_json TEXT,
            result_json TEXT,
            error TEXT
        );
        CREATE TABLE IF NOT EXISTS agent_job_events (
            event_id INTEGER PRIMARY KEY AUTOINCREMENT,
            task_id TEXT NOT NULL,
            event TEXT NOT NULL,
            details_json TEXT NOT NULL,
            created_at TEXT NOT NULL,
            FOREIGN KEY(task_id) REFERENCES agent_jobs(task_id)
        );
        """
    )
    # Upgrade databases created by v0.6 without discarding existing jobs.
    columns = {
        row["name"] for row in connection.execute("PRAGMA table_info(agent_jobs)")
    }
    for name, definition in (
        ("execution_payload_json", "TEXT"),
        ("result_json", "TEXT"),
        ("error", "TEXT"),
    ):
        if name not in columns:
            connection.execute(f"ALTER TABLE agent_jobs ADD COLUMN {name} {definition}")
    return connection


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _canonical_plan(plan: dict[str, Any]) -> tuple[str, str]:
    encoded = json.dumps(plan, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return encoded, hashlib.sha256(encoded.encode("utf-8")).hexdigest()


def _event(connection: sqlite3.Connection, task_id: str, event: str, details: dict) -> None:
    connection.execute(
        """INSERT INTO agent_job_events (task_id, event, details_json, created_at)
           VALUES (?, ?, ?, ?)""",
        (task_id, event, json.dumps(details, ensure_ascii=False), _now()),
    )


def create_job(task_id: str, project_id: str, instruction: str, plan: dict[str, Any]) -> dict:
    plan_json, plan_hash = _canonical_plan(plan)
    created_at = _now()
    with closing(_connect()) as connection:
        connection.execute("BEGIN IMMEDIATE")
        connection.execute(
            """INSERT INTO agent_jobs
               (task_id, project_id, instruction, plan_json, plan_hash, status, created_at)
               VALUES (?, ?, ?, ?, ?, 'awaiting_approval', ?)""",
            (task_id, project_id, instruction, plan_json, plan_hash, created_at),
        )
        _event(connection, task_id, "plan_created", {})
        connection.commit()
    result = get_job(task_id)
    assert result is not None
    return result


def get_job(task_id: str) -> dict | None:
    with closing(_connect()) as connection:
        row = connection.execute(
            "SELECT * FROM agent_jobs WHERE task_id = ?", (task_id,)
        ).fetchone()
        if row is None:
            return None
        events = connection.execute(
            """SELECT event, details_json, created_at
               FROM agent_job_events WHERE task_id = ? ORDER BY event_id""",
            (task_id,),
        ).fetchall()
    result = dict(row)
    result["plan"] = json.loads(result.pop("plan_json"))
    result["execution_payload"] = (
        json.loads(result.pop("execution_payload_json"))
        if result.get("execution_payload_json") else None
    )
    result.pop("execution_payload_json", None)
    result["result"] = json.loads(result.pop("result_json")) if result.get("result_json") else None
    result["events"] = [
        {
            "event": event["event"],
            "details": json.loads(event["details_json"]),
            "created_at": event["created_at"],
        }
        for event in events
    ]
    result["execution_started"] = result["status"] in {
        "queued", "running", "succeeded", "failed"
    }
    return result


class JobStateError(Exception):
    def __init__(self, message: str, status_code: int = 409):
        super().__init__(message)
        self.status_code = status_code


def approve_job(task_id: str, expected_plan_hash: str) -> dict:
    with closing(_connect()) as connection:
        connection.execute("BEGIN IMMEDIATE")
        row = connection.execute(
            "SELECT status, plan_hash FROM agent_jobs WHERE task_id = ?", (task_id,)
        ).fetchone()
        if row is None:
            connection.rollback()
            raise JobStateError("Job not found.", 404)
        if not hmac.compare_digest(expected_plan_hash, row["plan_hash"]):
            connection.rollback()
            raise JobStateError("Plan hash mismatch. Review the latest plan before approving.", 409)
        if row["status"] == "approved":
            connection.commit()
        elif row["status"] != "awaiting_approval":
            connection.rollback()
            raise JobStateError(f"Job cannot be approved from status '{row['status']}'.")
        else:
            approved_at = _now()
            connection.execute(
                "UPDATE agent_jobs SET status = 'approved', approved_at = ? WHERE task_id = ?",
                (approved_at, task_id),
            )
            _event(connection, task_id, "approval_granted", {"plan_hash": row["plan_hash"]})
            connection.commit()
    result = get_job(task_id)
    assert result is not None
    return result


def enqueue_execution(
    task_id: str, expected_plan_hash: str, expected_changes_hash: str, changes: list[dict]
) -> dict:
    if not changes or len(changes) > 20:
        raise JobStateError("Provide between 1 and 20 file changes.", 422)
    canonical_changes = json.dumps(
        {"changes": changes}, ensure_ascii=False, sort_keys=True, separators=(",", ":")
    )
    actual_changes_hash = hashlib.sha256(canonical_changes.encode("utf-8")).hexdigest()
    if not hmac.compare_digest(expected_changes_hash, actual_changes_hash):
        raise JobStateError("File-change approval hash mismatch. Review the exact changes before confirming.", 409)
    with closing(_connect()) as connection:
        connection.execute("BEGIN IMMEDIATE")
        row = connection.execute(
            "SELECT status, plan_hash, plan_json FROM agent_jobs WHERE task_id = ?",
            (task_id,),
        ).fetchone()
        if row is None:
            connection.rollback()
            raise JobStateError("Job not found.", 404)
        if not hmac.compare_digest(expected_plan_hash, row["plan_hash"]):
            connection.rollback()
            raise JobStateError("Plan hash mismatch.", 409)
        if row["status"] != "approved":
            connection.rollback()
            raise JobStateError("The plan must be approved before execution can be queued.", 409)
        plan = json.loads(row["plan_json"])
        tools = {step.get("tool") for step in plan.get("steps", [])}
        if not tools.intersection({"create_file", "update_file"}):
            connection.rollback()
            raise JobStateError("The approved plan does not authorize file changes.", 403)
        for change in changes:
            required_tool = "create_file" if change.get("mode") == "create" else "update_file"
            if required_tool not in tools:
                connection.rollback()
                raise JobStateError(
                    f"The approved plan does not authorize '{change.get('mode')}' for {change.get('path')}.",
                    403,
                )
        payload = json.dumps({"changes": changes}, ensure_ascii=False)
        connection.execute(
            """UPDATE agent_jobs
               SET status = 'queued', execution_payload_json = ?, result_json = NULL, error = NULL
               WHERE task_id = ?""",
            (payload, task_id),
        )
        _event(connection, task_id, "execution_queued", {"file_count": len(changes)})
        connection.commit()
    result = get_job(task_id)
    assert result is not None
    return result


def claim_next_job() -> dict | None:
    with closing(_connect()) as connection:
        connection.execute("BEGIN IMMEDIATE")
        row = connection.execute(
            """SELECT task_id, project_id, execution_payload_json
               FROM agent_jobs WHERE status = 'queued'
               ORDER BY created_at LIMIT 1"""
        ).fetchone()
        if row is None:
            connection.commit()
            return None
        now = _now()
        updated = connection.execute(
            "UPDATE agent_jobs SET status = 'running' WHERE task_id = ? AND status = 'queued'",
            (row["task_id"],),
        ).rowcount
        if updated != 1:
            connection.rollback()
            return None
        _event(connection, row["task_id"], "worker_started", {})
        connection.commit()
    return {
        "task_id": row["task_id"],
        "project_id": row["project_id"],
        "payload": json.loads(row["execution_payload_json"] or "{}"),
    }


def finish_job(task_id: str, result: dict) -> None:
    with closing(_connect()) as connection:
        connection.execute("BEGIN IMMEDIATE")
        row = connection.execute(
            "SELECT status FROM agent_jobs WHERE task_id = ?", (task_id,)
        ).fetchone()
        if row is None or row["status"] != "running":
            connection.rollback()
            raise JobStateError("Job is not in the running state.")
        connection.execute(
            "UPDATE agent_jobs SET status = 'succeeded', result_json = ?, error = NULL WHERE task_id = ?",
            (json.dumps(result, ensure_ascii=False), task_id),
        )
        _event(connection, task_id, "execution_succeeded", result)
        connection.commit()


def fail_job(task_id: str, error: str) -> None:
    safe_error = error[:1000]
    with closing(_connect()) as connection:
        connection.execute("BEGIN IMMEDIATE")
        row = connection.execute(
            "SELECT status FROM agent_jobs WHERE task_id = ?", (task_id,)
        ).fetchone()
        if row is None or row["status"] != "running":
            connection.rollback()
            raise JobStateError("Job is not in the running state.")
        connection.execute(
            "UPDATE agent_jobs SET status = 'failed', error = ? WHERE task_id = ?",
            (safe_error, task_id),
        )
        _event(connection, task_id, "execution_failed", {"error": safe_error})
        connection.commit()
