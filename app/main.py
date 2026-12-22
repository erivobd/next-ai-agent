import secrets

from fastapi import FastAPI, Header, HTTPException
from httpx import HTTPError

from app.agent import run_task
from app.agent_core import create_agent_plan
from app.config import settings
from app.codegen import generate_job_changes
from app.jobs import (
    JobStateError,
    approve_job,
    create_job,
    enqueue_execution,
    get_job,
)
from app.model_client import ModelConfigurationError, ModelProviderError
from app.schemas import (
    AgentJobResponse,
    AgentPlanResponse,
    CodeGenerationRequest,
    CodeGenerationResponse,
    JobApprovalRequest,
    JobExecuteRequest,
    TaskRequest,
    TaskResponse,
    WorkspaceReadRequest,
    WorkspaceReadResponse,
    WorkspaceWriteRequest,
    WorkspaceWriteResponse,
)
from app.workspace import WorkspaceError, read_workspace_file, write_workspace_file

app = FastAPI(title="Next AI Agent", version="0.9.0")


def require_api_token(authorization: str | None) -> None:
    configured = settings.next_ai_api_token
    if not configured:
        raise HTTPException(
            status_code=503,
            detail="Server authentication is not configured. Set NEXT_AI_API_TOKEN.",
        )
    expected = f"Bearer {configured}"
    if authorization is None or not secrets.compare_digest(authorization, expected):
        raise HTTPException(status_code=401, detail="A valid Bearer token is required.")


@app.get("/health")
async def health():
    return {"status": "ok", "service": "next-ai-agent", "version": "0.9.0"}


@app.get("/v1/models/routes")
async def model_routes():
    roles = {}
    for role in ("reasoning", "coding", "fast", "fallback"):
        roles[role] = {
            "configured": bool(
                (getattr(settings, f"{role}_base_url") or settings.openrouter_base_url)
                and (getattr(settings, f"{role}_api_key") or settings.openrouter_api_key)
                and getattr(settings, f"{role}_model")
            )
        }
    return {
        "roles": roles,
        "routing": "intent-based with one optional fallback attempt",
        "execution": "approval-bound-file-worker-with-optional-disposable-gvisor-tests",
        "executor_enabled": True,
        "executor_capabilities": ["model_generated_file_changes", "approved_text_file_changes", "python_syntax_validation", "optional_disposable_python_tests"],
        "shell_execution": False,
        "test_execution": settings.sandbox_enabled,\n        "test_execution_runtime": "runsc-required" if settings.sandbox_enabled else "disabled",
        "authentication": "Bearer token required for task, job and workspace requests",
        "secrets_exposed": False,
    }


@app.post("/v1/tasks", response_model=TaskResponse)
async def create_task(
    request: TaskRequest,
    authorization: str | None = Header(default=None),
):
    require_api_token(authorization)
    try:
        task_id, plan, model_role, used_fallback = await run_task(request.instruction)
        return TaskResponse(
            task_id=task_id,
            status="planned",
            plan=plan,
            model_role=model_role,
            used_fallback=used_fallback,
        )
    except ModelConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except (ModelProviderError, HTTPError) as exc:
        raise HTTPException(
            status_code=502,
            detail="The selected model provider failed. Check server logs and provider status.",
        ) from exc


@app.post("/v1/agent/plan", response_model=AgentPlanResponse)
async def plan_agent_task(
    request: TaskRequest,
    authorization: str | None = Header(default=None),
):
    require_api_token(authorization)
    try:
        task_id, plan, model_role, used_fallback = await create_agent_plan(request.instruction)
        saved_job = create_job(
            task_id=task_id,
            project_id=request.project_id,
            instruction=request.instruction,
            plan=plan.model_dump(mode="json"),
        )
        return AgentPlanResponse(
            task_id=task_id,
            status=saved_job["status"],
            execution_started=False,
            model_role=model_role,
            used_fallback=used_fallback,
            plan_hash=saved_job["plan_hash"],
            plan=plan.model_dump(),
        )
    except ModelConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except (ModelProviderError, HTTPError) as exc:
        raise HTTPException(
            status_code=502,
            detail="The selected model provider failed or returned an invalid plan.",
        ) from exc


@app.get("/v1/agent/jobs/{task_id}", response_model=AgentJobResponse)
async def read_agent_job(
    task_id: str,
    authorization: str | None = Header(default=None),
):
    require_api_token(authorization)
    job = get_job(task_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found.")
    return job


@app.post("/v1/agent/jobs/{task_id}/approve", response_model=AgentJobResponse)
async def approve_agent_job(
    task_id: str,
    request: JobApprovalRequest,
    authorization: str | None = Header(default=None),
):
    require_api_token(authorization)
    try:
        return approve_job(task_id, request.plan_hash)
    except JobStateError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc



@app.post("/v1/agent/jobs/{task_id}/generate", response_model=CodeGenerationResponse)
async def generate_agent_code(
    task_id: str,
    request: CodeGenerationRequest,
    authorization: str | None = Header(default=None),
):
    """Generate a reviewable patch. This endpoint never writes or executes files."""
    require_api_token(authorization)
    job = get_job(task_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found.")
    context_files = []
    total_context_bytes = 0
    for path in request.context_paths:
        try:
            file_data = read_workspace_file(job["project_id"], path)
        except WorkspaceError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
        total_context_bytes += file_data["size_bytes"]
        if total_context_bytes > 500_000:
            raise HTTPException(status_code=413, detail="Combined code context exceeds 500 KB.")
        context_files.append({"path": path, "content": file_data["content"]})
    try:
        changes, changes_hash, model_role, used_fallback = await generate_job_changes(
            job, context_files
        )
        return CodeGenerationResponse(
            task_id=task_id,
            plan_hash=job["plan_hash"],
            model_role=model_role,
            used_fallback=used_fallback,
            changes_hash=changes_hash,
            changes=changes,
        )
    except ModelConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except (ModelProviderError, HTTPError) as exc:
        raise HTTPException(
            status_code=502,
            detail="The coding model failed or returned invalid file changes.",
        ) from exc


@app.post("/v1/agent/jobs/{task_id}/execute", response_model=AgentJobResponse)
async def execute_agent_job(
    task_id: str,
    request: JobExecuteRequest,
    authorization: str | None = Header(default=None),
):
    """Queue approved file changes for the separate, network-isolated worker."""
    require_api_token(authorization)
    try:
        return enqueue_execution(
            task_id,
            request.plan_hash,
            request.changes_hash,
            [change.model_dump() for change in request.changes],
        )
    except JobStateError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@app.post("/v1/workspace/read", response_model=WorkspaceReadResponse)
async def workspace_read(
    request: WorkspaceReadRequest,
    authorization: str | None = Header(default=None),
):
    require_api_token(authorization)
    try:
        return read_workspace_file(request.project_id, request.path)
    except WorkspaceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@app.post("/v1/workspace/write", response_model=WorkspaceWriteResponse)
async def workspace_write(
    request: WorkspaceWriteRequest,
    authorization: str | None = Header(default=None),
):
    require_api_token(authorization)
    try:
        return write_workspace_file(
            project_id=request.project_id,
            relative_path=request.path,
            content=request.content,
            mode=request.mode,
            approved=request.approved,
        )
    except WorkspaceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
