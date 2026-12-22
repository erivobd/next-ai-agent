import ast
from pathlib import Path

from app.workspace import (
    MAX_WORKSPACE_FILE_BYTES,
    WorkspaceError,
    _safe_target,
    write_workspace_file,
)


class ExecutionError(Exception):
    pass


def snapshot_file_changes(project_id: str, changes: list[dict]) -> list[dict]:
    """Capture the exact pre-write state so a failed job can be rolled back."""
    snapshots: list[dict] = []
    seen: set[str] = set()
    for change in changes:
        path = change["path"]
        if path in seen:
            raise ExecutionError("A file may only be changed once per job.")
        seen.add(path)
        try:
            target = _safe_target(project_id, path)
        except WorkspaceError as exc:
            raise ExecutionError(str(exc)) from exc
        if target.exists():
            if not target.is_file():
                raise ExecutionError(f"{path}: target is not a regular file.")
            try:
                previous_content = target.read_text(encoding="utf-8")
            except (OSError, UnicodeDecodeError) as exc:
                raise ExecutionError(f"{path}: existing file is not readable UTF-8 text.") from exc
            snapshots.append({"path": path, "existed": True, "content": previous_content})
        else:
            snapshots.append({"path": path, "existed": False, "content": None})
    return snapshots


def rollback_file_changes(project_id: str, snapshots: list[dict]) -> None:
    """Restore previous UTF-8 files and remove files created by the failed job."""
    for snapshot in reversed(snapshots):
        path = snapshot["path"]
        try:
            target = _safe_target(project_id, path)
            if snapshot["existed"]:
                write_workspace_file(
                    project_id=project_id,
                    relative_path=path,
                    content=snapshot["content"],
                    mode="update",
                    approved=True,
                )
            elif target.exists():
                if not target.is_file() or target.is_symlink():
                    raise ExecutionError(f"{path}: refusing to remove a non-regular rollback target.")
                target.unlink()
        except WorkspaceError as exc:
            raise ExecutionError(f"Rollback failed for {path}: {exc}") from exc


def execute_file_changes(project_id: str, changes: list[dict]) -> dict:
    if not changes or len(changes) > 20:
        raise ExecutionError("A job must contain between 1 and 20 file changes.")

    seen: set[str] = set()
    prepared: list[dict] = []
    for change in changes:
        path = change["path"]
        content = change["content"]
        mode = change["mode"]
        if path in seen:
            raise ExecutionError("A file may only be changed once per job.")
        seen.add(path)
        encoded = content.encode("utf-8")
        if len(encoded) > MAX_WORKSPACE_FILE_BYTES:
            raise ExecutionError(f"{path}: file exceeds the 1 MB limit.")
        try:
            target = _safe_target(project_id, path)
        except WorkspaceError as exc:
            raise ExecutionError(str(exc)) from exc
        if mode == "create" and target.exists():
            raise ExecutionError(f"{path}: file already exists.")
        if mode == "update" and (not target.exists() or not target.is_file()):
            raise ExecutionError(f"{path}: file to update does not exist.")
        if Path(path).suffix.lower() == ".py":
            try:
                ast.parse(content, filename=path)
            except SyntaxError as exc:
                raise ExecutionError(
                    f"{path}: Python syntax error at line {exc.lineno}: {exc.msg}"
                ) from exc
        prepared.append(change)

    # Validate every file before the first write. Each individual write is atomic.
    written: list[str] = []
    for change in prepared:
        try:
            write_workspace_file(
                project_id=project_id,
                relative_path=change["path"],
                content=change["content"],
                mode=change["mode"],
                approved=True,
            )
            written.append(change["path"])
        except WorkspaceError as exc:
            raise ExecutionError(
                f"Write failed after {len(written)} file(s): {exc}"
            ) from exc

    return {
        "files_written": written,
        "python_syntax_checked": [
            change["path"] for change in prepared
            if Path(change["path"]).suffix.lower() == ".py"
        ],
        "tests_executed": False,
        "commands_executed": [],
    }
