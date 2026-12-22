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
    plan_hash: str
    plan: StructuredPlanResponse


class AgentJobResponse(BaseModel):
    task_id: str
    project_id: str
    instruction: str
    status: str
    plan_hash: str
    plan: dict
    created_at: str
    approved_at: str | None = None
    execution_started: bool = False
    execution_payload: dict | None = None
    result: dict | None = None
    error: str | None = None
    events: list[dict] = Field(default_factory=list)


class JobApprovalRequest(BaseModel):
    plan_hash: str = Field(pattern=r"^[a-f0-9]{64}$")


class FileChange(BaseModel):
    path: str = Field(min_length=1, max_length=512)
    content: str = Field(max_length=1_000_000)
    mode: str = Field(pattern=r"^(create|update)$")


class JobExecuteRequest(BaseModel):
    plan_hash: str = Field(pattern=r"^[a-f0-9]{64}$")
    changes_hash: str = Field(pattern=r"^[a-f0-9]{64}$")
    changes: list[FileChange] = Field(min_length=1, max_length=20)


class CodeGenerationRequest(BaseModel):
    context_paths: list[str] = Field(default_factory=list, max_length=5)


class CodeGenerationResponse(BaseModel):
    task_id: str
    plan_hash: str
    model_role: str
    used_fallback: bool = False
    changes_hash: str
    changes: list[FileChange]


class WorkspaceReadRequest(BaseModel):
    project_id: str = Field(default="default", pattern=r"^[a-zA-Z0-9_-]{1,64}$")
    path: str = Field(min_length=1, max_length=512)


class WorkspaceWriteRequest(WorkspaceReadRequest):
    content: str = Field(max_length=1_000_000)
    mode: str = Field(pattern=r"^(create|update)$")
    approved: bool = False


class WorkspaceReadResponse(BaseModel):
    project_id: str
    path: str
    content: str
    size_bytes: int


class WorkspaceWriteResponse(BaseModel):
    project_id: str
    path: str
    mode: str
    size_bytes: int
    approved: bool
