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


class PlannedStepResponse(BaseModel):
    title: str
    description: str
    tool: str | None = None
    requires_approval: bool = True


class StructuredPlanResponse(BaseModel):
    summary: str
    intent: str
    steps: list[PlannedStepResponse]
    risks: list[str] = Field(default_factory=list)
    tests: list[str] = Field(default_factory=list)


class AgentPlanResponse(BaseModel):
    task_id: str
    status: str
    execution_started: bool = False
    model_role: str
    used_fallback: bool = False
    plan: StructuredPlanResponse
