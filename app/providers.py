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
    prefix = role.upper()
    base_url = getattr(settings, f"{role}_base_url")
    api_key = getattr(settings, f"{role}_api_key")
    model = getattr(settings, f"{role}_model")
    if not (base_url and api_key and model):
        return None
    return ProviderConfig(role, base_url.rstrip("/"), api_key, model)

async def chat_completion(provider: ProviderConfig, messages: list[dict], timeout: float = 90) -> str:
    url = provider.base_url + "/chat/completions"
    headers = {"Authorization": f"Bearer {provider.api_key}"}
    payload = {
        "model": provider.model,
        "temperature": 0.2,
        "messages": messages,
    }
    async with httpx.AsyncClient(timeout=timeout) as client:
        response = await client.post(url, headers=headers, json=payload)
        response.raise_for_status()
        data = response.json()
    content = data["choices"][0]["message"]["content"]
    if not isinstance(content, str) or not content.strip():
        raise ValueError("Provider returned an empty response.")
    return content
