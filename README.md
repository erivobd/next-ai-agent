# Next AI Agent

**Next AI** is a general-purpose autonomous coding agent, with documentary video production as its first specialist workflow.

## MVP 0.1
- FastAPI service with health and task-planning endpoints.
- Configurable OpenAI-compatible model endpoint (hosted provider or local inference server).
- Clear separation between model reasoning and tools.
- Safe-by-default foundation: no arbitrary shell, GitHub write access, or secret access in this first milestone.

## Architecture
`Client -> API -> Agent Orchestrator -> Model -> approved tools -> isolated workspace`

Video specialist (planned): `script + voice -> scene plan -> Remotion project -> render + QA -> MP4`.

## Run locally
Requires Python 3.11+ and an OpenAI-compatible chat-completions endpoint.

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env with your model endpoint, model name and key
uvicorn app.main:app --reload
```

Health: `http://127.0.0.1:8000/health`

Create a planning task:
```bash
curl -X POST http://127.0.0.1:8000/v1/tasks \
  -H "Content-Type: application/json" \
  -d '{"instruction":"Plan a small Python hello-world project","project_id":"demo"}'
```

## Security
- Never commit API keys, GitHub tokens, or credentials.
- Keep provider credentials in environment secrets, never in the Android app.
- All future file tools must be restricted to a per-user workspace.
- Any code execution must run in an isolated sandbox with resource limits.
- Destructive actions and GitHub pushes require explicit approval.
- Do not expose the API publicly until authentication, rate limits and per-user isolation exist.

## Roadmap
1. Model adapter + structured response validation.
2. Workspace file read/write tools and path traversal tests.
3. Sandboxed command runner with a strict allowlist.
4. GitHub branch/PR integration behind approval.
5. Video-production skill using Remotion + FFmpeg.
6. Android client and Cloudflare job coordination.
