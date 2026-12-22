import ast
from pathlib import Path

from app.workspace import (
    MAX_WORKSPACE_FILE_BYTES,
    WorkspaceError,
    _project_root,
    _safe_target,
    write_workspace_file,
)


class ExecutionError(Exception):
    pass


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

    # All requested files are validated before the first write. Each write is atomic.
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
