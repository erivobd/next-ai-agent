import argparse
import logging
import time

from app.executor import ExecutionError, execute_file_changes
from app.jobs import claim_next_job, fail_job, finish_job
from app.sandbox_runner import SandboxExecutionError, run_python_tests

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("nextai-worker")


def process_one() -> bool:
    job = claim_next_job()
    if job is None:
        return False
    task_id = job["task_id"]
    try:
        changes = job["payload"].get("changes", [])
        result = execute_file_changes(job["project_id"], changes)
        has_python = any(str(change.get("path", "")).lower().endswith(".py") for change in changes)
        if has_python:
            test_result = run_python_tests(job["project_id"])
            result["tests"] = test_result
            result["tests_executed"] = bool(test_result.get("executed"))
        else:
            result["tests"] = {"status": "not_applicable", "executed": False}
        finish_job(task_id, result)
        logger.info(
            "Job %s completed: %d file(s), sandbox tests=%s",
            task_id, len(result["files_written"]), result["tests"]["status"],
        )
    except (ExecutionError, SandboxExecutionError, KeyError, TypeError, ValueError) as exc:
        fail_job(task_id, str(exc))
        logger.warning("Job %s rejected or failed: %s", task_id, exc)
    except Exception:
        logger.exception("Unexpected worker failure for job %s", task_id)
        fail_job(task_id, "Worker failed unexpectedly. Check private worker logs.")
    return True


def main() -> None:
    parser = argparse.ArgumentParser(description="Next AI isolated file worker")
    parser.add_argument("--once", action="store_true", help="Process at most one queued job.")
    parser.add_argument("--poll-seconds", type=float, default=2.0)
    args = parser.parse_args()
    if args.poll_seconds < 0.5 or args.poll_seconds > 60:
        parser.error("--poll-seconds must be between 0.5 and 60.")
    logger.info("Next AI worker started; generated code is never executed in this process.")
    while True:
        processed = process_one()
        if args.once:
            break
        if not processed:
            time.sleep(args.poll_seconds)


if __name__ == "__main__":
    main()
