from fastapi import FastAPI, HTTPException
from httpx import HTTPError
from app.schemas import TaskRequest, TaskResponse
from app.agent import run_task
from app.model_client import ModelConfigurationError

app = FastAPI(title="Next AI Agent", version="0.1.0")

@app.get("/health")
async def health():
    return {"status": "ok", "service": "next-ai-agent", "version": "0.1.0"}

@app.post("/v1/tasks", response_model=TaskResponse)
async def create_task(request: TaskRequest):
    try:
        task_id, plan = await run_task(request.instruction)
        return TaskResponse(task_id=task_id, status="planned", plan=plan)
    except ModelConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"Model provider request failed: {exc}")
    except (KeyError, IndexError, TypeError, ValueError):
        raise HTTPException(status_code=502, detail="Model provider returned an unexpected response.")
