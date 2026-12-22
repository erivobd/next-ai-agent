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

    reasoning_base_url: str = ""
    reasoning_api_key: str = ""
    reasoning_model: str = ""

    coding_base_url: str = ""
    coding_api_key: str = ""
    coding_model: str = ""

    fast_base_url: str = ""
    fast_api_key: str = ""
    fast_model: str = ""

    fallback_base_url: str = ""
    fallback_api_key: str = ""
    fallback_model: str = ""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

settings = Settings()
settings.workspace_root.mkdir(parents=True, exist_ok=True)
