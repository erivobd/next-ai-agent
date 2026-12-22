# Next AI Agent

**Next AI** is a general-purpose AI coding agent, with documentary video production planned as its first specialist workflow.

## Hybrid model gateway

Next AI routes tasks across four independently configurable model roles:
- **Reasoning** — planning and complex analysis.
- **Coding** — code generation, debugging, Android, Remotion and FFmpeg work.
- **Fast** — short explanations and lightweight tasks.
- **Fallback** — optional backup if the selected model is missing or unavailable.

A single `OPENROUTER_API_KEY` can configure all four roles. The default endpoint is `https://openrouter.ai/api/v1`, and the default model ID is `openrouter/free`. OpenRouter selects from eligible free models; model availability, capabilities, rate limits and free access can change. For more predictable behavior, set exact role-specific model IDs and/or credentials.

Role-specific `REASONING_*`, `CODING_*`, `FAST_*`, and `FALLBACK_*` settings override the shared OpenRouter defaults. All credentials must remain in the server environment or hosting secret manager.

## Agent Core v0.5

The authenticated endpoint `POST /v1/agent/plan` creates a structured plan with:
- task intent and summary;
- ordered steps with proposed tool names;
- risks, assumptions and verification tests;
- explicit approval requirements.

The planner validates its JSON output and rejects tools outside a fixed allowlist. **This endpoint is planning-only:** it does not read or write project files, run shell commands, execute generated code, or render videos. The response includes `execution_started: false` and `status: awaiting_approval`.

Allowed tool identifiers currently recognized by the planner: `inspect_files`, `create_file`, `update_file`, `run_tests`, `render_video`, and `analyze_media`. These are planning labels, not active executors.

## Confined project workspace v0.5

Authenticated workspace endpoints now support UTF-8 text file operations inside a project-specific directory under `WORKSPACE_ROOT` (default `./workspace`):
- `POST /v1/workspace/read` reads a file.
- `POST /v1/workspace/write` creates or updates a file and requires `approved: true`.

Each project ID is restricted to letters, numbers, underscores and hyphens. Absolute paths, traversal, symlinks, environment files, credential folders and private-key files are blocked. Files are limited to 1 MB. Writes use a temporary file and atomic replacement. These endpoints do not execute code.

Example write request:

```json
{
  "project_id": "demo",
  "path": "src/main.py",
  "content": "print('Hello from Next AI')",
  "mode": "create",
  "approved": true
}
```

The workspace is a path-confined application-level boundary, not a hardened operating-system sandbox. Do not expose arbitrary code execution or test runners on a public host until a separate isolated worker/container with network and resource restrictions is implemented. The current API does not execute generated code or run project tests.

## Run locally

Requires Python 3.11+.

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Set OPENROUTER_API_KEY and NEXT_AI_API_TOKEN in .env
uvicorn app.main:app --reload
```

- Health: `GET /health`
- Model readiness: `GET /v1/models/routes`
- Legacy text plan: authenticated `POST /v1/tasks`
- Structured agent plan: authenticated `POST /v1/agent/plan`

Example request:

```bash
curl -X POST http://localhost:8000/v1/agent/plan \
  -H "Authorization: Bearer YOUR_NEXT_AI_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"instruction":"Plan a short Remotion documentary from a script and voice-over file"}'
```

## Deployment

A Dockerfile is included for a container host. Configure `NEXT_AI_API_TOKEN` and `OPENROUTER_API_KEY` in the host's secret manager. A GitHub Actions repository secret is available only to workflows that explicitly map it into their environment; it does not automatically configure a separately hosted API service. Do not commit a real `.env` file.

## Security and current limits

- Task creation requires a server-side Bearer token; an unconfigured token fails closed.
- Provider credentials and the API token must never be placed in source code or an Android client.
- Provider errors are sanitized before being returned to clients.
- Model-generated plans are schema-validated; unknown tool names are rejected.
- No model-generated code or shell command is executed.
- Do not expose execution until isolated workspaces, command allowlists, resource limits, per-user authentication, audit logs, and approval gates exist.

## Roadmap

1. [x] Provider-neutral hybrid model router and fallback.
2. [x] Server-side task API authentication and container packaging.
3. [x] Shared OpenRouter key support for all model roles.
4. [x] Structured Agent Core planning endpoint and tool allowlist validation.
5. [ ] Provider health checks, usage budgets and improved semantic routing.
6. [ ] Sandboxed workspace file tools and controlled execution.
7. [ ] GitHub branch/PR integration behind explicit approval.
8. [ ] Remotion + FFmpeg video-production skill.
9. [ ] Android client and job coordination.
