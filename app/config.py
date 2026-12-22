from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    app_env: str = "development"
    host: str = "0.0.0.0"
    port: int = 8000
    workspace_root: Path = Path("./workspace")
    max_task_chars: int = 12_000
    provider_timeout_seconds: float = 90.0
    next_ai_api_token: str = ""

    # One OpenRouter key can serve every model role. Role-specific settings
    # still override these defaults when a dedicated provider is configured.
    openrouter_api_key: str = ""
    openrouter_base_url: str = "https://openrouter.ai/api/v1"

    reasoning_base_url: str = ""
    reasoning_api_key: str = ""
    reasoning_model: str = "openrouter/free"

    coding_base_url: str = ""
    coding_api_key: str = ""
    coding_model: str = "openrouter/free"

    fast_base_url: str = ""
    fast_api_key: str = ""
    fast_model: str = "openrouter/free"

    fallback_base_url: str = ""
    fallback_api_key: str = ""
    fallback_model: str = "openrouter/free"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

settings = Settings()
settings.workspace_root.mkdir(parents=True, exist_ok=True)
