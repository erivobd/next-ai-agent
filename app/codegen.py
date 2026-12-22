import ast
import hashlib
import json
from pathlib import Path

from pydantic import BaseModel, Field, ValidationError

from app.jobs import get_job
from app.model_client import ModelConfigurationError, ModelProviderError
from app.providers import chat_completion, get_provider
from app.workspace import WorkspaceError, _safe_target


CODEGEN_SYSTEM_PROMPT = """You are the coding engine for Next AI Agent.
Return ONLY valid JSON in this exact shape:
{"changes":[{"path":"relative/path.ext","content":"complete file contents","mode":"create"}]}
Generate complete UTF-8 text files only. Use relative POSIX paths inside the current project.
Never output shell commands, executable instructions, secrets, environment files, private keys,
binary files, symlinks, or files outside the project. Do not claim that tests were executed.
Use mode=create for new files and mode=update only for files included in the supplied context.
Return between 1 and 20 changes. Do not use markdown fences.
"""


class GeneratedFileChange(BaseModel):
    path: str = Field(min_length=1, max_length=512)
    content: str = Field(max_length=1_000_000)
    mode: str = Field(pattern=r"^(create|update)$")


class GeneratedChanges(BaseModel):
    changes: list[GeneratedFileChange] = Field(min_length=1, max_length=20)


def _parse_changes(raw: str) -> GeneratedChanges:
    value = raw.strip()
    if value.startswith("```"):
        value = value.split("\n", 1)[-1]
        if value.endswith("```"):
            value = value[:-3].strip()
    return GeneratedChanges.model_validate(json.loads(value))


def _validate_changes(project_id: str, plan: dict, changes: GeneratedChanges) -> list[dict]:
    tools = {step.get("tool") for step in plan.get("steps", [])}
    seen: set[str] = set()
    output: list[dict] = []
    for item in changes.changes:
        if item.path in seen:
            raise ModelProviderError("The coding model returned a duplicate file path.")
        seen.add(item.path)
        required_tool = "create_file" if item.mode == "create" else "update_file"
        if required_tool not in tools:
            raise ModelProviderError("The coding model proposed a file operation not authorized by the plan.")
        try:
            target = _safe_target(project_id, item.path)
        except WorkspaceError as exc:
            raise ModelProviderError("The coding model proposed a path outside the permitted workspace.") from exc
        if item.mode == "create" and target.exists():
            raise ModelProviderError("The coding model tried to create a file that already exists.")
        if item.mode == "update" and (not target.exists() or not target.is_file()):
            raise ModelProviderError("The coding model tried to update a file that is not present.")
        if Path(item.path).suffix.lower() == ".py":
            try:
                ast.parse(item.content, filename=item.path)
            except SyntaxError as exc:
                raise ModelProviderError(
                    f"The coding model returned invalid Python syntax in {item.path}."
                ) from exc
        output.append(item.model_dump())
    return output


def _changes_hash(changes: list[dict]) -> str:
    canonical = json.dumps(
        {"changes": changes}, ensure_ascii=False, sort_keys=True, separators=(",", ":")
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


async def generate_job_changes(
    task_id: str, context_files: list[dict]
) -> tuple[list[dict], str, str, bool]:
    job = get_job(task_id)
    if job is None:
        raise ModelConfigurationError("Job not found.")
    tools = {step.get("tool") for step in job["plan"].get("steps", [])}
    if not tools.intersection({"create_file", "update_file"}):
        raise ModelProviderError("This plan does not authorize source-file generation.")

    primary = get_provider("coding")
    fallback = get_provider("fallback")
    used_fallback = False
    if primary is None:
        if fallback is None:
            raise ModelConfigurationError("No coding or fallback model is configured.")
        primary = fallback
        used_fallback = True

    user_payload = {
        "task_instruction": job["instruction"],
        "approved_plan_preview": job["plan"],
        "project_id": job["project_id"],
        "existing_file_context": context_files,
        "constraints": {
            "max_files": 20,
            "max_bytes_per_file": 1_000_000,
            "allowed_operations": sorted(tools.intersection({"create_file", "update_file"})),
            "python_validation": "syntax only; do not execute",
        },
    }
    messages = [
        {"role": "system", "content": CODEGEN_SYSTEM_PROMPT},
        {"role": "user", "content": json.dumps(user_payload, ensure_ascii=False)},
    ]
    try:
        raw = await chat_completion(primary, messages)
        role = primary.role
    except Exception as primary_error:
        if fallback is None or primary.role == "fallback":
            raise ModelProviderError("The coding model failed to generate file changes.") from primary_error
        try:
            raw = await chat_completion(fallback, messages)
            role = fallback.role
            used_fallback = True
        except Exception as fallback_error:
            raise ModelProviderError("The coding and fallback models failed to generate file changes.") from fallback_error

    try:
        parsed = _parse_changes(raw)
    except (json.JSONDecodeError, ValidationError, TypeError, ValueError) as exc:
        raise ModelProviderError("The coding model returned invalid file-change JSON.") from exc
    changes = _validate_changes(job["project_id"], job["plan"], parsed)
    return changes, _changes_hash(changes), role, used_fallback
