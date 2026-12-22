import pytest

from app.agent_core import _parse_plan


def test_parse_valid_agent_plan():
    plan = _parse_plan(
        '{"summary":"Create a short documentary","intent":"video_production",'
        '"steps":[{"title":"Inspect inputs","description":"Review script and audio",'
        '"tool":"inspect_files","requires_approval":false}],'
        '"risks":["Audio may be missing"],"tests":["Check final video duration"]}'
    )
    assert plan.intent == "video_production"
    assert plan.steps[0].tool == "inspect_files"


def test_rejects_unknown_tool():
    with pytest.raises(ValueError):
        _parse_plan(
            '{"summary":"Do work","intent":"coding","steps":['
            '{"title":"Run","description":"Run an arbitrary command",'
            '"tool":"run_shell","requires_approval":true}]}'
        )


def test_rejects_invalid_intent():
    with pytest.raises(Exception):
        _parse_plan(
            '{"summary":"Do work","intent":"anything","steps":['
            '{"title":"Inspect","description":"Inspect files","tool":"inspect_files"}]}'
        )
