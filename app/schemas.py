from pydantic import BaseModel, Field

class TaskRequest(BaseModel):
    instruction: str = Field(min_length=1, max_length=12_000)
    project_id: str = Field(default="default", pattern=r"^[a-zA-Z0-9_-]{1,64}$")

class TaskResponse(BaseModel):
    task_id: str
    status: str
    plan: str
    model_role: str
    used_fallback: bool = False
