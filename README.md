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

## Agent Core v0.6

The authenticated endpoint `POST /v1/agent/plan` creates a structured plan with task intent, ordered steps, proposed tools, risks, assumptions and verification tests. Plans are schema-validated and tools are checked against a fixed allowlist.

The plan is now persisted as an approval-bound job in SQLite:
- `GET /v1/agent/jobs/{task_id}` retrieves the plan, status, plan hash and audit events.
- `POST /v1/agent/jobs/{task_id}/approve` approves only the exact plan whose SHA-256 hash is supplied.
- Job records survive API process restarts when the configured workspace volume is persistent.
- Status begins at `awaiting_approval` and moves to `approved` only after a valid approval.
- Approval is idempotent for an already approved job; an unknown job or mismatched plan hash is rejected.

Example approval request:

```json
{
  "plan_hash": "64-character-sha256-hash-returned-by-the-plan-endpoint"
}
```

**Important:** approval does not execute the plan. The executor is intentionally disabled until an isolated worker with resource limits, network controls, command allowlists and stronger per-user authorization is available. The current job state machine and audit log are the orchestration foundation, not a claim of autonomous code execution.

Allowed tool identifiers currently recognized by the planner: `inspect_files`, `create_file`, `update_file`, `run_tests`, `render_video`, and `analyze_media`. These are planning labels, not active executors.

## Confined project workspace v0.5

Authenticated workspace endpoints support UTF-8 text file operations inside a project-specific directory under `WORKSPACE_ROOT` (default `./workspace`):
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

The workspace is a path-confined application-level boundary, not a hardened operating-system sandbox. Do not expose arbitrary code execution or test runners on a public host until a separate isolated worker/container with network and resource restrictions is implemented.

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
- Structured plan + persistent job: authenticated `POST /v1/agent/plan`
- Job status/details: authenticated `GET /v1/agent/jobs/{task_id}`
- Approve exact plan: authenticated `POST /v1/agent/jobs/{task_id}/approve`
- Workspace read/write: authenticated `POST /v1/workspace/read` and `POST /v1/workspace/write`

Example plan request:

```bash
curl -X POST http://localhost:8000/v1/agent/plan \
  -H "Authorization: Bearer YOUR_NEXT_AI_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"instruction":"Plan a short Remotion documentary from a script and voice-over file","project_id":"demo"}'
```

## Deployment

A Dockerfile is included for a container host. Configure `NEXT_AI_API_TOKEN` and `OPENROUTER_API_KEY` in the host's secret manager. Persist the configured workspace volume so SQLite job records survive container replacement. A GitHub Actions repository secret is available only to workflows that explicitly map it into their environment; it does not automatically configure a separately hosted API service. Do not commit a real `.env` file.

## Security and current limits

- Task creation, job retrieval, approval and workspace requests require a server-side Bearer token; an unconfigured token fails closed.
- Provider credentials and the API token must never be placed in source code or an Android client.
- Provider errors are sanitized before being returned to clients.
- Model-generated plans are schema-validated; unknown tool names are rejected.
- Approval is bound to the immutable plan hash stored with the job.
- Audit events record plan creation and approval.
- No model-generated code or shell command is executed.
- The current single-token authentication is not multi-user identity or per-user authorization.
- The current SQLite job store is suitable for a single API instance with a persistent volume, not distributed multi-instance scheduling.

## Roadmap

1. [x] Provider-neutral hybrid model router and fallback.
2. [x] Server-side task API authentication and container packaging.
3. [x] Shared OpenRouter key support for all model roles.
4. [x] Structured Agent Core planning endpoint and tool allowlist validation.
5. [x] Persistent job records, plan-hash approval and audit events.
6. [x] Confined workspace text-file read/write APIs.
7. [ ] Provider health checks, usage budgets and improved semantic routing.
8. [ ] Isolated execution worker with command allowlists and resource limits.
9. [ ] GitHub branch/PR integration behind explicit approval.
10. [ ] Remotion + FFmpeg video-production skill and render worker.
11. [ ] Android client, multi-user authentication and job coordination.
