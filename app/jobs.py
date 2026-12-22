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
    return root.parent / f".{root.name}.nextai-jobs.sqlite3"


def _connect() -> sqlite3.Connection:
    path = _db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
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
            approved_at TEXT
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
    return connection


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _canonical_plan(plan: dict[str, Any]) -> tuple[str, str]:
    encoded = json.dumps(plan, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return encoded, hashlib.sha256(encoded.encode("utf-8")).hexdigest()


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
        connection.execute(
            """INSERT INTO agent_job_events (task_id, event, details_json, created_at)
               VALUES (?, 'plan_created', '{}', ?)""",
            (task_id, created_at),
        )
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
            connection.execute(
                """INSERT INTO agent_job_events (task_id, event, details_json, created_at)
                   VALUES (?, 'approval_granted', ?, ?)""",
                (task_id, json.dumps({"plan_hash": row["plan_hash"]}), approved_at),
            )
            connection.commit()
    result = get_job(task_id)
    assert result is not None
    return result
