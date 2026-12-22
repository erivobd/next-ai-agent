import os
import re
import tempfile
from pathlib import Path, PurePosixPath

from app.config import settings


MAX_WORKSPACE_FILE_BYTES = 1_000_000
PROJECT_ID_PATTERN = re.compile(r"^[a-zA-Z0-9_-]{1,64}$")
BLOCKED_PARTS = {".git", ".env", ".env.local", ".env.production", "secrets", "credentials", "id_rsa"}
BLOCKED_SUFFIXES = {".pem", ".key", ".p12", ".pfx"}


class WorkspaceError(Exception):
    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.status_code = status_code


def _project_root(project_id: str) -> Path:
    if not PROJECT_ID_PATTERN.fullmatch(project_id):
        raise WorkspaceError("Invalid project_id.")
    root = settings.workspace_root.resolve()
    project = root / project_id
    project.mkdir(parents=True, exist_ok=True)
    if project.is_symlink() or not project.resolve().is_relative_to(root):
        raise WorkspaceError("Project workspace escaped the configured workspace root.")
    return project.resolve()


def _safe_target(project_id: str, relative_path: str) -> Path:
    if not relative_path or "\x00" in relative_path or "\\" in relative_path:
        raise WorkspaceError("A valid relative POSIX file path is required.")
    relative = PurePosixPath(relative_path)
    if relative.is_absolute() or any(part in {"", ".", ".."} for part in relative.parts):
        raise WorkspaceError("Absolute paths and path traversal are not allowed.")
    for part in relative.parts:
        lowered = part.lower()
        if lowered in BLOCKED_PARTS or lowered.startswith(".env") or lowered.endswith(tuple(BLOCKED_SUFFIXES)):
            raise WorkspaceError("Access to secret or private-key files is blocked.")
    project = _project_root(project_id)
    target = project.joinpath(*relative.parts)
    current = project
    for part in relative.parts[:-1]:
        current = current / part
        if current.exists() and current.is_symlink():
            raise WorkspaceError("Symbolic links are not allowed in workspace paths.")
    if target.exists() and target.is_symlink():
        raise WorkspaceError("Symbolic links are not allowed in workspace paths.")
    if not target.resolve(strict=False).is_relative_to(project):
        raise WorkspaceError("File path escaped the project workspace.")
    return target


def read_workspace_file(project_id: str, relative_path: str) -> dict:
    target = _safe_target(project_id, relative_path)
    if not target.exists() or not target.is_file():
        raise WorkspaceError("File not found.", 404)
    if target.stat().st_size > MAX_WORKSPACE_FILE_BYTES:
        raise WorkspaceError("File exceeds the 1 MB workspace limit.", 413)
    try:
        content = target.read_text(encoding="utf-8")
    except UnicodeDecodeError as exc:
        raise WorkspaceError("Only UTF-8 text files can be read.") from exc
    return {
        "project_id": project_id,
        "path": relative_path,
        "content": content,
        "size_bytes": target.stat().st_size,
    }


def write_workspace_file(
    project_id: str,
    relative_path: str,
    content: str,
    mode: str,
    approved: bool,
) -> dict:
    if not approved:
        raise WorkspaceError("Explicit approval is required before writing workspace files.", 403)
    encoded = content.encode("utf-8")
    if len(encoded) > MAX_WORKSPACE_FILE_BYTES:
        raise WorkspaceError("File exceeds the 1 MB workspace limit.", 413)
    if mode not in {"create", "update"}:
        raise WorkspaceError("mode must be 'create' or 'update'.")
    target = _safe_target(project_id, relative_path)
    if mode == "create" and target.exists():
        raise WorkspaceError("File already exists; use update mode.", 409)
    if mode == "update" and (not target.exists() or not target.is_file()):
        raise WorkspaceError("File to update was not found.", 404)

    target.parent.mkdir(parents=True, exist_ok=True)
    # Re-check after creating parents so a pre-existing symlink cannot redirect a write.
    target = _safe_target(project_id, relative_path)
    fd, temporary_name = tempfile.mkstemp(prefix=".nextai-", dir=str(target.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as handle:
            handle.write(content)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary_name, target)
    finally:
        if os.path.exists(temporary_name):
            os.unlink(temporary_name)

    return {
        "project_id": project_id,
        "path": relative_path,
        "mode": mode,
        "size_bytes": len(encoded),
        "approved": True,
    }
