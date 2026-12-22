from fastapi import FastAPI, HTTPException
from httpx import HTTPError
from app.config import settings
from app.schemas import TaskRequest, TaskResponse
from app.agent import run_task
from app.model_client import ModelConfigurationError, ModelProviderError

app = FastAPI(title="Next AI Agent", version="0.2.1")

@app.get("/health")
async def health():
    return {"status": "ok", "service": "next-ai-agent", "version": "0.2.1"}

@app.get("/v1/models/routes")
async def model_routes():
    roles = {}
    for role in ("reasoning", "coding", "fast", "fallback"):
        roles[role] = {
            "configured": bool(
                getattr(settings, f"{role}_base_url")
                and getattr(settings, f"{role}_api_key")
                and getattr(settings, f"{role}_model")
            )
        }
    return {
        "roles": roles,
        "routing": "intent-based with one optional fallback attempt",
        "execution": "planning-only; generated code is not executed",
        "secrets_exposed": False,
    }

@app.post("/v1/tasks", response_model=TaskResponse)
async def create_task(request: TaskRequest):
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
    except ModelProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc))
    except HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"Model provider request failed: {exc}")
