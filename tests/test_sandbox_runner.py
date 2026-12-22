import io
import tarfile
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.config import settings
from app.sandbox_runner import SandboxExecutionError, _project_archive, run_python_tests


def test_sandbox_disabled_is_explicit(monkeypatch):
    monkeypatch.setattr(settings, "sandbox_enabled", False)
    result = run_python_tests("demo")
    assert result["status"] == "disabled"
    assert result["executed"] is False


def test_project_archive_excludes_secrets_and_git(monkeypatch, tmp_path):
    root = tmp_path / "workspace"
    project = root / "demo"
    project.mkdir(parents=True)
    (project / "main.py").write_text("print('ok')\n")
    (project / ".env").write_text("SECRET=never-copy")
    (project / ".git").mkdir()
    (project / ".git" / "config").write_text("private")
    monkeypatch.setattr(settings, "workspace_root", root)

    data, count, size = _project_archive("demo")
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:") as archive:
        names = archive.getnames()
    assert names == ["main.py"]
    assert count == 1
    assert size == len("print('ok')\n")


def test_archive_rejects_invalid_project_id(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "workspace_root", tmp_path)
    with pytest.raises(SandboxExecutionError):
        _project_archive("../escape")


def test_sandbox_refuses_non_gvisor_runtime(monkeypatch):
    monkeypatch.setattr(settings, "sandbox_enabled", True)
    monkeypatch.setattr(settings, "sandbox_runtime", "runc")
    with pytest.raises(SandboxExecutionError, match="runsc"):
        run_python_tests("demo")
