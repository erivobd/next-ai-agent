"""Disposable, network-disabled Python test sandbox.

The Docker daemon must be dedicated to this workload and provide the runsc
(gVisor) runtime. Never expose this worker to untrusted users on a shared host.
"""
from __future__ import annotations

import io
import os
import re
import tarfile
import time
from pathlib import Path

from app.config import settings


class SandboxExecutionError(Exception):
    pass


_PROJECT_ID = re.compile(r"^[a-zA-Z0-9_-]{1,64}$")
_DENIED_PARTS = {".git", ".venv", "venv", "__pycache__", "node_modules"}
_DENIED_SUFFIXES = {".pyc", ".pyo", ".pem", ".key", ".p12", ".pfx", ".sqlite", ".sqlite3"}


def _project_archive(project_id: str) -> tuple[bytes, int, int]:
    if not _PROJECT_ID.fullmatch(project_id):
        raise SandboxExecutionError("Invalid project identifier.")
    root = (settings.workspace_root / project_id).resolve()
    workspace = settings.workspace_root.resolve()
    if root == workspace or not root.is_relative_to(workspace) or not root.is_dir():
        raise SandboxExecutionError("Project workspace was not found or is outside the workspace root.")

    buffer = io.BytesIO()
    total = 0
    count = 0
    try:
        with tarfile.open(fileobj=buffer, mode="w") as archive:
            for current, dirs, filenames in os.walk(root, followlinks=False):
                current_path = Path(current)
                dirs[:] = [
                    name for name in dirs
                    if name not in _DENIED_PARTS
                    and not name.startswith(".env")
                    and not (current_path / name).is_symlink()
                ]
                for filename in filenames:
                    path = current_path / filename
                    relative = path.relative_to(root)
                    if any(part in _DENIED_PARTS or part.startswith(".env") for part in relative.parts):
                        continue
                    if path.is_symlink() or not path.is_file() or path.suffix.lower() in _DENIED_SUFFIXES:
                        continue
                    size = path.stat().st_size
                    if size > 1_000_000:
                        raise SandboxExecutionError(f"{relative}: file exceeds 1 MB sandbox limit.")
                    total += size
                    count += 1
                    if total > settings.sandbox_max_project_bytes or count > 500:
                        raise SandboxExecutionError("Project exceeds the sandbox size or file-count limit.")
                    data = path.read_bytes()
                    info = tarfile.TarInfo(name=relative.as_posix())
                    info.size = len(data)
                    info.mode = 0o444
                    archive.addfile(info, io.BytesIO(data))
    except OSError as exc:
        raise SandboxExecutionError("Could not prepare the project for sandbox testing.") from exc
    if count == 0:
        raise SandboxExecutionError("Project contains no eligible source files.")
    return buffer.getvalue(), count, total


def run_python_tests(project_id: str) -> dict:
    """Run pytest in a short-lived gVisor container with no host mounts."""
    if not settings.sandbox_enabled:
        return {"status": "disabled", "executed": False, "exit_code": None, "output": ""}
    if settings.sandbox_runtime != "runsc":
        raise SandboxExecutionError("Sandbox refused to start: SANDBOX_RUNTIME must be 'runsc' (gVisor).")

    archive, file_count, total_bytes = _project_archive(project_id)
    container = None
    started = time.monotonic()
    try:
        import docker
        from docker.errors import DockerException

        client = docker.from_env(timeout=10)
        try:
            container = client.containers.create(
                image=settings.sandbox_image,
                command=["python", "-m", "pytest", "-q", "-p", "no:cacheprovider"],
                working_dir="/work",
                user="65534:65534",
                environment={
                    "HOME": "/tmp",
                    "PYTHONDONTWRITEBYTECODE": "1",
                    "PYTEST_DISABLE_PLUGIN_AUTOLOAD": "1",
                },
                runtime="runsc",
                network_disabled=True,
                read_only=True,
                cap_drop=["ALL"],
                security_opt=["no-new-privileges:true"],
                mem_limit="256m",
                nano_cpus=500_000_000,
                pids_limit=64,
                tmpfs={
                    "/tmp": "rw,noexec,nosuid,nodev,size=32m",
                    "/work": "rw,noexec,nosuid,nodev,size=128m",
                },
                detach=True,
                auto_remove=False,
                labels={"app": "next-ai-agent", "purpose": "disposable-test"},
            )
            if not container.put_archive("/work", archive):
                raise SandboxExecutionError("Could not copy project files into the disposable sandbox.")
            container.start()
            while True:
                container.reload()
                if container.status in {"exited", "dead"}:
                    break
                if time.monotonic() - started > settings.sandbox_timeout_seconds:
                    container.kill()
                    raise SandboxExecutionError(
                        f"Sandbox test timed out after {settings.sandbox_timeout_seconds} seconds."
                    )
                time.sleep(0.2)
            result = container.wait()
            exit_code = int(result.get("StatusCode", 1))
            raw_output = container.logs(stdout=True, stderr=True, tail=200)
            output = raw_output.decode("utf-8", errors="replace") if isinstance(raw_output, bytes) else str(raw_output)
            output = output[-16_000:]
            if exit_code == 5 and "no tests ran" in output.lower():
                return {
                    "status": "no_tests",
                    "executed": True,
                    "exit_code": exit_code,
                    "output": output,
                    "files_checked": file_count,
                    "bytes_checked": total_bytes,
                }
            if exit_code != 0:
                raise SandboxExecutionError(
                    f"Sandbox tests failed (exit {exit_code}). Output: {output[-4000:]}"
                )
            return {
                "status": "passed",
                "executed": True,
                "exit_code": exit_code,
                "output": output,
                "files_checked": file_count,
                "bytes_checked": total_bytes,
            }
        finally:
            if container is not None:
                try:
                    container.remove(force=True)
                except DockerException:
                    pass
            client.close()
    except SandboxExecutionError:
        raise
    except Exception as exc:
        raise SandboxExecutionError(
            "Disposable sandbox could not run. Verify the dedicated Docker host, sandbox image and runsc runtime."
        ) from exc
