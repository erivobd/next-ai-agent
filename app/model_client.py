from app.model_router import route_task
from app.providers import get_provider, chat_completion

class ModelConfigurationError(RuntimeError):
    pass

class ModelProviderError(RuntimeError):
    pass

SYSTEM_PROMPT = (
    "You are Next AI Agent, a careful software engineering planner. "
    "Return a concise numbered implementation plan. Never claim you changed "
    "files or ran commands. Include risks, assumptions, and tests."
)

async def generate_plan(instruction: str) -> tuple[str, str, bool]:
    route = route_task(instruction)
    primary = get_provider(route.role)
    fallback = get_provider("fallback")
    used_fallback = False

    if primary is None:
        if fallback is None:
            raise ModelConfigurationError(
                f"No model is configured for the '{route.role}' role and no fallback is configured."
            )
        primary = fallback
        used_fallback = True

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": instruction},
    ]
    try:
        result = await chat_completion(primary, messages)
        return result, primary.role, used_fallback
    except Exception as primary_error:
        if fallback is None or primary.role == "fallback":
            raise ModelProviderError(
                f"Model role '{route.role}' failed and no usable fallback is available: {primary_error}"
            ) from primary_error
        try:
            result = await chat_completion(fallback, messages)
            return result, fallback.role, True
        except Exception as fallback_error:
            raise ModelProviderError(
                f"Primary model failed ({primary_error}); fallback model also failed ({fallback_error})."
            ) from fallback_error
