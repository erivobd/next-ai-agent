import httpx
from app.config import settings

class ModelConfigurationError(RuntimeError):
    pass

async def generate_plan(instruction: str) -> str:
    if not settings.model_name:
        raise ModelConfigurationError("MODEL_NAME is missing. Configure it in .env.")
    if not settings.model_api_key:
        raise ModelConfigurationError("MODEL_API_KEY is missing. Configure it in .env.")

    url = settings.model_base_url.rstrip("/") + "/chat/completions"
    headers = {"Authorization": f"Bearer {settings.model_api_key}"}
    payload = {
        "model": settings.model_name,
        "temperature": 0.2,
        "messages": [
            {"role": "system", "content": (
                "You are Next AI Agent, a careful software engineering planner. "
                "Return a concise numbered implementation plan. Never claim you "
                "changed files or ran commands. Include risks and tests."
            )},
            {"role": "user", "content": instruction},
        ],
    }
    async with httpx.AsyncClient(timeout=90) as client:
        response = await client.post(url, headers=headers, json=payload)
        response.raise_for_status()
        data = response.json()
    return data["choices"][0]["message"]["content"]
