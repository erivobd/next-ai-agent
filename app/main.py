import secrets

from fastapi import FastAPI, Header, HTTPException
from httpx import HTTPError

from app.agent import run_task
from app.agent_core import create_agent_plan
from app.config import settings
from app.model_client import ModelConfigurationError, ModelProviderError
from app.schemas import AgentPlanResponse, TaskRequest, TaskResponse

app = FastAPI(title="Next AI Agent", version="0.4.0")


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
    return {"status": "ok", "service": "next-ai-agent", "version": "0.4.0"}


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
        "execution": "planning-only; generated code is not executed",
        "authentication": "Bearer token required for task requests",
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
    """Create a validated structured plan. This endpoint never executes tools."""
    require_api_token(authorization)
    try:
        task_id, plan, model_role, used_fallback = await create_agent_plan(request.instruction)
        return AgentPlanResponse(
            task_id=task_id,
            status="awaiting_approval",
            execution_started=False,
            model_role=model_role,
            used_fallback=used_fallback,
            plan=plan.model_dump(),
        )
    except ModelConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except (ModelProviderError, HTTPError) as exc:
        raise HTTPException(
            status_code=502,
            detail="The selected model provider failed or returned an invalid plan.",
        ) from exc
