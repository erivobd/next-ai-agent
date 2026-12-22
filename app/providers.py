from dataclasses import dataclass

import httpx

from app.config import settings


@dataclass(frozen=True)
class ProviderConfig:
    role: str
    base_url: str
    api_key: str
    model: str


def get_provider(role: str) -> ProviderConfig | None:
    if role not in {"reasoning", "coding", "fast", "fallback"}:
        raise ValueError(f"Unsupported model role: {role}")

    # Role-specific credentials/endpoints take precedence. Otherwise the
    # single OPENROUTER_API_KEY is used with OpenRouter's shared API endpoint.
    base_url = (
        getattr(settings, f"{role}_base_url").strip()
        or settings.openrouter_base_url.strip()
    )
    api_key = (
        getattr(settings, f"{role}_api_key").strip()
        or settings.openrouter_api_key.strip()
    )
    model = getattr(settings, f"{role}_model").strip()
    if not (base_url and api_key and model):
        return None

    return ProviderConfig(role, base_url.rstrip("/"), api_key, model)


async def chat_completion(provider: ProviderConfig, messages: list[dict]) -> str:
    url = provider.base_url + "/chat/completions"
    headers = {
        "Authorization": f"Bearer {provider.api_key}",
        "Content-Type": "application/json",
        "HTTP-Referer": "https://github.com/erivobd/next-ai-agent",
        "X-Title": "Next AI Agent",
    }
    payload = {
        "model": provider.model,
        "temperature": 0.2,
        "messages": messages,
    }
    async with httpx.AsyncClient(timeout=settings.provider_timeout_seconds) as client:
        response = await client.post(url, headers=headers, json=payload)
        response.raise_for_status()
        data = response.json()

    try:
        content = data["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise ValueError("Provider returned an unsupported Chat Completions response.") from exc

    if not isinstance(content, str) or not content.strip():
        raise ValueError("Provider returned an empty response.")
    return content.strip()
