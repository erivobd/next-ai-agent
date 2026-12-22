import pytest

from app.config import settings
from app.workspace import WorkspaceError, read_workspace_file, write_workspace_file


@pytest.fixture
def workspace_root(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "workspace_root", tmp_path / "workspace")
    return settings.workspace_root


def test_create_and_read_file(workspace_root):
    result = write_workspace_file("demo", "src/main.py", "print('hello')\n", "create", True)
    assert result["approved"] is True
    loaded = read_workspace_file("demo", "src/main.py")
    assert loaded["content"] == "print('hello')\n"


def test_write_requires_explicit_approval(workspace_root):
    with pytest.raises(WorkspaceError) as error:
        write_workspace_file("demo", "notes.txt", "hello", "create", False)
    assert error.value.status_code == 403


def test_create_does_not_overwrite_existing_file(workspace_root):
    write_workspace_file("demo", "notes.txt", "first", "create", True)
    with pytest.raises(WorkspaceError) as error:
        write_workspace_file("demo", "notes.txt", "second", "create", True)
    assert error.value.status_code == 409
    assert read_workspace_file("demo", "notes.txt")["content"] == "first"


def test_update_requires_existing_file(workspace_root):
    with pytest.raises(WorkspaceError) as error:
        write_workspace_file("demo", "missing.txt", "x", "update", True)
    assert error.value.status_code == 404


@pytest.mark.parametrize("path", ["../outside.txt", "/etc/passwd", "src/../../outside.txt", ".env", "secrets/token.txt"])
def test_blocks_unsafe_paths(workspace_root, path):
    with pytest.raises(WorkspaceError):
        write_workspace_file("demo", path, "blocked", "create", True)


def test_blocks_symlink_escape(workspace_root, tmp_path):
    project = workspace_root / "demo"
    project.mkdir(parents=True)
    outside = tmp_path / "outside"
    outside.mkdir()
    (project / "link").symlink_to(outside, target_is_directory=True)
    with pytest.raises(WorkspaceError):
        write_workspace_file("demo", "link/pwned.txt", "blocked", "create", True)
