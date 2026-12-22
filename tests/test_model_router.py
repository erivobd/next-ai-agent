from app.model_router import route_task

def test_routes_code_tasks_to_coding():
    assert route_task("Fix this Python bug and refactor the API").role == "coding"

def test_routes_remotion_video_code_to_coding():
    assert route_task("Write Remotion code for documentary scenes").role == "coding"

def test_routes_short_explanation_to_fast():
    assert route_task("Explain briefly what an API is").role == "fast"

def test_routes_general_planning_to_reasoning():
    assert route_task("Design a multi-stage product launch plan").role == "reasoning"
