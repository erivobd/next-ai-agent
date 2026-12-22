from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    app_env: str = "development"
    host: str = "127.0.0.1"
    port: int = 8000
    model_base_url: str = "https://api.openai.com/v1"
    model_api_key: str = ""
    model_name: str = ""
    workspace_root: Path = Path("./workspace")
    max_task_chars: int = 12_000

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

settings = Settings()
settings.workspace_root.mkdir(parents=True, exist_ok=True)
