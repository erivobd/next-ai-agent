from uuid import uuid4
from app.model_client import generate_plan

async def run_task(instruction: str) -> tuple[str, str]:
    task_id = str(uuid4())
    plan = await generate_plan(instruction)
    return task_id, plan
