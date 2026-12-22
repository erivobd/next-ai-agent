# Next AI Agent

**Next AI** is a general-purpose AI coding agent, with documentary video production planned as its first specialist workflow.

## Hybrid model gateway (v0.3)

Next AI routes tasks across four independently configurable model roles:
- **Reasoning** — planning and complex analysis.
- **Coding** — code generation, debugging, Android, Remotion and FFmpeg work.
- **Fast** — short explanations and lightweight tasks.
- **Fallback** — optional backup if the selected model is missing or unavailable.

Each role uses an OpenAI-compatible Chat Completions endpoint. Providers are configured through server environment variables. No provider is assumed to be free or always available.

## Run locally

Requires Python 3.11+.

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Set NEXT_AI_API_TOKEN and configure at least one model role in .env
uvicorn app.main:app --reload
```

- Health: `GET /health`
- Model readiness: `GET /v1/models/routes`
- Plan a task: authenticated `POST /v1/tasks`

Example request:

```bash
curl -X POST http://localhost:8000/v1/tasks \
  -H "Authorization: Bearer YOUR_NEXT_AI_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"instruction":"Plan a small Remotion documentary project"}'
```

## Deployment

A Dockerfile is included for a container host. Configure `NEXT_AI_API_TOKEN` and model-role environment variables in the host's secret manager. Do not commit a real `.env` file.

## Security and current limits

- Task creation requires a server-side Bearer token; an unconfigured token fails closed.
- Provider credentials and the API token must never be placed in source code or an Android client.
- Provider errors are sanitized before being returned to clients.
- This milestone plans tasks only; it does not execute model-generated code.
- Do not expose code execution until isolated workspaces, command allowlists, resource limits, per-user authentication, audit logs, and approval gates exist.

## Roadmap

1. [x] Provider-neutral hybrid model router and fallback.
2. [x] Server-side task API authentication and container packaging.
3. [ ] Provider health checks, usage budgets and improved semantic routing.
4. [ ] Sandboxed workspace file tools and controlled execution.
5. [ ] GitHub branch/PR integration behind explicit approval.
6. [ ] Remotion + FFmpeg video-production skill.
7. [ ] Android client and job coordination.
