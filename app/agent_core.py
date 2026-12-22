import json
from uuid import uuid4

from pydantic import BaseModel, Field, ValidationError

from app.model_client import ModelConfigurationError, ModelProviderError
from app.model_router import route_task
from app.providers import chat_completion, get_provider


ALLOWED_TOOLS = {
    "inspect_files",
    "create_file",
    "update_file",
    "run_tests",
    "render_video",
    "analyze_media",
}
APPROVAL_REQUIRED_TOOLS = {"create_file", "update_file", "run_tests", "render_video"}

PLANNER_SYSTEM_PROMPT = """You are Next AI Agent, an autonomous software and creative-work planner.
Convert the user's request into a safe, actionable plan. Return ONLY valid JSON matching:
{
  "summary": "one sentence",
  "intent": "coding|debugging|video_production|research|general",
  "steps": [{"title": "short title", "description": "clear action", "tool": "one allowed tool or null", "requires_approval": true}],
  "risks": ["risk or assumption"],
  "tests": ["verification step"]
}
Allowed tool names: inspect_files, create_file, update_file, run_tests, render_video, analyze_media.
Never invent other tool names. Do not include shell commands, executable code, credentials, or claim that work has already been performed.
Every step that changes files, runs tests, or renders media must set requires_approval=true.
Planning only: no tools are executed by this endpoint. Keep the plan concise and specific.
"""


class PlannedStep(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    description: str = Field(min_length=1, max_length=1200)
    tool: str | None = None
    requires_approval: bool = True


class AgentPlan(BaseModel):
    summary: str = Field(min_length=1, max_length=500)
    intent: str = Field(pattern=r"^(coding|debugging|video_production|research|general)$")
    steps: list[PlannedStep] = Field(min_length=1, max_length=15)
    risks: list[str] = Field(default_factory=list, max_length=12)
    tests: list[str] = Field(default_factory=list, max_length=12)


def _parse_plan(raw: str) -> AgentPlan:
    text = raw.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[-1]
        if text.endswith("```"):
            text = text[:-3].strip()
    data = json.loads(text)
    plan = AgentPlan.model_validate(data)
    for step in plan.steps:
        if step.tool is not None and step.tool not in ALLOWED_TOOLS:
            raise ValueError("Planner selected a tool outside the allowlist.")
        if step.tool in APPROVAL_REQUIRED_TOOLS:
            step.requires_approval = True
    return plan


async def create_agent_plan(instruction: str) -> tuple[str, AgentPlan, str, bool]:
    task_id = str(uuid4())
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
        {"role": "system", "content": PLANNER_SYSTEM_PROMPT},
        {"role": "user", "content": instruction},
    ]

    try:
        raw = await chat_completion(primary, messages)
        role = primary.role
    except Exception as primary_error:
        if fallback is None or primary.role == "fallback":
            raise ModelProviderError("The selected model provider failed to create a plan.") from primary_error
        try:
            raw = await chat_completion(fallback, messages)
            role = fallback.role
            used_fallback = True
        except Exception as fallback_error:
            raise ModelProviderError("The primary and fallback model providers failed.") from fallback_error

    try:
        plan = _parse_plan(raw)
    except (json.JSONDecodeError, ValidationError, ValueError, TypeError) as exc:
        raise ModelProviderError("The model returned a plan that did not pass validation.") from exc

    return task_id, plan, role, used_fallback
