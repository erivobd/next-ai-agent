import asyncio
from types import SimpleNamespace

from app import model_client


def test_missing_primary_uses_fallback_and_marks_it(monkeypatch):
    fallback = SimpleNamespace(role="fallback")
    monkeypatch.setattr(model_client, "get_provider", lambda role: fallback if role == "fallback" else None)

    async def fake_chat(provider, messages):
        return "fallback plan"

    monkeypatch.setattr(model_client, "chat_completion", fake_chat)
    result, role, used_fallback = asyncio.run(model_client.generate_plan("Explain how to design a product"))

    assert result == "fallback plan"
    assert role == "fallback"
    assert used_fallback is True


def test_primary_error_uses_fallback(monkeypatch):
    primary = SimpleNamespace(role="reasoning")
    fallback = SimpleNamespace(role="fallback")
    monkeypatch.setattr(model_client, "get_provider", lambda role: primary if role == "reasoning" else fallback)

    async def fake_chat(provider, messages):
        if provider.role == "reasoning":
            raise RuntimeError("temporary provider error")
        return "backup plan"

    monkeypatch.setattr(model_client, "chat_completion", fake_chat)
    result, role, used_fallback = asyncio.run(model_client.generate_plan("Plan a multi-stage product launch"))

    assert result == "backup plan"
    assert role == "fallback"
    assert used_fallback is True
