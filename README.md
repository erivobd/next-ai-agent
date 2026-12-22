# Next AI Agent

**Next AI** is a general-purpose AI coding agent, with documentary video production planned as its first specialist workflow.

## Hybrid model gateway

Next AI routes tasks across four independently configurable model roles:
- **Reasoning** — planning and complex analysis.
- **Coding** — code generation, debugging, Android, Remotion and FFmpeg work.
- **Fast** — short explanations and lightweight tasks.
- **Fallback** — optional backup if the selected model is missing or unavailable.

A single `OPENROUTER_API_KEY` can configure all four roles. The default endpoint is `https://openrouter.ai/api/v1`, and the default model ID is `openrouter/free`. OpenRouter selects from eligible free models; model availability, capabilities, rate limits and free access can change. For more predictable behavior, set exact role-specific model IDs and/or credentials.

Role-specific `REASONING_*`, `CODING_*`, `FAST_*`, and `FALLBACK_*` settings override the shared OpenRouter defaults. All credentials must remain in the API server environment or hosting secret manager. The worker does not receive model-provider credentials.

### Optional Cloudflare Worker gateway

The API's provider client already supports an OpenAI-compatible base URL, so a Cloudflare Worker can proxy requests to OpenRouter without changing the agent's planning/code-generation logic.

Configure the **API server's** environment as follows. The repository example is prefilled with your deployed Worker URL; keep this URL unless you replace the Worker:

```dotenv
OPENROUTER_BASE_URL=https://royal-bread-467enext-ai-gateway.rdridoybd.workers.dev/v1
OPENROUTER_API_KEY=<the value stored as the Worker's NEXT_AI_API_TOKEN secret>
```

In the Cloudflare Worker, keep these two secrets:
- `OPENROUTER_API_KEY`: the real OpenRouter key.
- `NEXT_AI_API_TOKEN`: a separate long random gateway credential. The API server sends this value as the Bearer key to the Worker. In GitHub Actions, add repository secrets `OPENROUTER_BASE_URL` (the Worker `/v1` URL) and `OPENROUTER_API_KEY` (the Worker's `NEXT_AI_API_TOKEN` value) if you want the smoke-test workflow to check the gateway.

Keep the Next AI API's own `NEXT_AI_API_TOKEN` separate from the Cloudflare gateway credential. Do not put either credential in an Android app, source code, a committed `.env` file, or public logs. If role-specific provider credentials/base URLs are set, they override the shared gateway settings; leave them blank to route all four roles through Cloudflare.

The Worker health endpoint (`GET /health`) confirms that the Worker is deployed, but does not prove that the authenticated OpenRouter proxy works. Test `POST /v1/chat/completions` using the gateway Bearer token from a trusted server-side environment. The Cloudflare Worker is a proxy, not a replacement for the FastAPI Agent Core.

**Deployment status:** adding these settings does not deploy or host the FastAPI API. The API server must still be run on a host/service, and these environment variables must be set there. A GitHub Actions secret does not automatically configure a separately hosted API.


## Remotion + FFmpeg documentary renderer (MVP)

The repository includes an on-demand workflow at **Actions → Next AI Documentary Render → Run workflow**. Enter a title, narration script (up to 12,000 characters), channel name and optional direct HTTPS media links:
- **Voice-over:** MP3, WAV, M4A, AAC, OGG or WebM (max 150 MB).
- **Footage:** MP4, WebM or MOV (max 500 MB); loops behind the text cards.
- **Image:** JPG, PNG or WebP (max 25 MB); used when footage is not supplied.
- **Music:** MP3, WAV, M4A, AAC, OGG or WebM (max 100 MB).

When a voice-over is supplied, the workflow uses Faster-Whisper's multilingual `base` model on the GitHub runner to create timestamped subtitles. The default language is Bengali (`bn`); change the workflow input to `en` for English or `auto` for automatic language detection. Captions are overlaid on the video and the matching SRT file is included in the one-day render artifact. Without a voice-over, subtitle generation is skipped.

Media URLs must be direct, publicly accessible HTTPS file links. The workflow rejects private/local hosts, redirects to private/local hosts, unsupported formats and oversized downloads. The renderer outputs a 1920×1080, 30 FPS H.264 MP4.

Optional AI-generated scene backgrounds are available through Cloudflare Workers AI when the required GitHub Actions secrets are configured; see [AI image generation setup](docs/AI_IMAGE_GENERATION.md). When automatic stock footage is enabled (default), the workflow uses Pixabay's video API to find up to six landscape MP4 clips from English search queries generated through the configured OpenRouter-compatible gateway. Add the repository Actions secret `PIXABAY_API_KEY`; the existing `OPENROUTER_BASE_URL` and `OPENROUTER_API_KEY` secrets help translate Bengali narration into visual search terms. The workflow caches Pixabay search responses for 24 hours as required by its API terms. If the gateway is unavailable, the workflow falls back to the title. If the Pixabay key is absent or no suitable clips are found, rendering continues with AI images or the default background. Manual footage/image links take priority. A `sources.json` manifest records the Pixabay video page and creator profile for each downloaded clip. See [stock footage setup and API limits](docs/STOCK_FOOTAGE.md). FastAPI Agent job-queue rendering is not integrated yet. Subtitle accuracy depends on the voice recording and speech-recognition model; review the SRT before publishing.

## Agent Core v0.9

The authenticated endpoint `POST /v1/agent/plan` creates a structured plan with task intent, ordered steps, proposed tools, risks and verification tests. Plans are schema-validated and tool names are checked against a fixed allowlist.

Plans are persisted as approval-bound jobs in SQLite:
- `GET /v1/agent/jobs/{task_id}` retrieves the plan, status, hashes, result and audit events.
- `POST /v1/agent/jobs/{task_id}/generate` asks the coding model for a reviewable file patch. It validates paths, operation types and Python syntax but does not write files.
- `POST /v1/agent/jobs/{task_id}/approve` approves only the exact plan whose SHA-256 hash is supplied.
- `POST /v1/agent/jobs/{task_id}/execute` queues file changes only when the plan is approved, the plan hash matches, and the exact file-change payload hash matches.
- Job states include `awaiting_approval`, `approved`, `queued`, `running`, `succeeded`, and `failed`.

### Worker capabilities

The separate worker currently supports:
- Creating and updating UTF-8 text files inside the selected project workspace.
- Rejecting absolute paths, traversal, symlinks, secret-like paths and oversized files.
- Validating Python syntax with Python's AST parser before writing any requested files.
- Atomic replacement per file, and job status plus audit events.

The worker never executes generated code in its own process. When `SANDBOX_ENABLED=true`, Python-bearing jobs are copied into a disposable `next-ai-sandbox` container and tested with pytest. The runner requires Docker's `runsc` (gVisor) runtime, disables networking, mounts no host paths, uses a read-only root, non-root UID, dropped capabilities, no-new-privileges, tmpfs-only writable paths, and strict CPU/RAM/PID/time/file-size limits. The container is removed after each run. When disabled, test status is reported as `disabled`; when no tests are collected, status is `no_tests`. Test failures fail the job, but files written before the test run remain in the workspace and are not automatically rolled back. Shell commands, package installation and network access remain unavailable to this API worker. A separate, manually triggered GitHub Actions workflow now renders a bounded text-only documentary MVP with Remotion and FFmpeg; it is not yet wired into the API job queue.

### Ephemeral cloud test runner

The repository also includes `.github/workflows/cloud-sandbox.yml`. It runs on pull requests to `main` and can be started manually from GitHub Actions. GitHub-hosted `ubuntu-latest` runners are temporary cloud VMs; tests run inside a Docker container with no network, no secrets, no persisted checkout credentials, a read-only source mount, non-root UID, dropped capabilities, no-new-privileges, memory/CPU/PID limits and a 10-minute job timeout. The VM is discarded by GitHub after the job. This avoids requiring a separately managed always-on Docker host for repository-based test runs.

This is not gVisor: the isolation boundary is the disposable GitHub-hosted VM plus the Docker container. The workflow tests code present in the checked-out Git branch. It does not yet transport arbitrary project workspaces from a deployed Next AI API to GitHub Actions. That requires a hosted API, secure job/artifact transport and a GitHub dispatch credential, none of which is provisioned by an Actions secret alone. GitHub Actions usage quotas and policy apply.

### Exact change approval

The caller must show the proposed file changes to the user and compute a SHA-256 hash over canonical JSON before queueing them. Canonicalization is UTF-8 JSON with sorted keys, no extra whitespace, and this outer object: `{"changes":[...]}`.

Example client-side hash calculation:

```python
import hashlib
import json

changes = [
    {"path": "src/hello.py", "content": "def hello():\\n    return 'hi'\\n", "mode": "create"}
]
canonical = json.dumps(
    {"changes": changes}, ensure_ascii=False, sort_keys=True, separators=(",", ":")
)
changes_hash = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
```

Then submit the returned `plan_hash`, the calculated `changes_hash`, and the same `changes` array to the execute endpoint. The server recomputes the hash and rejects a mismatch. The API token is a bearer credential; whoever holds it can make authenticated requests, so keep it private and only let a trusted client collect approval.

## Confined project workspace v0.5

Authenticated workspace endpoints support UTF-8 text file operations inside a project-specific directory under `WORKSPACE_ROOT` (default `./workspace`):
- `POST /v1/workspace/read` reads a file.
- `POST /v1/workspace/write` creates or updates a file and requires `approved: true`.

Each project ID is restricted to letters, numbers, underscores and hyphens. Absolute paths, traversal, symlinks, environment files, credential folders and private-key files are blocked. Files are limited to 1 MB. These APIs do not execute code.

The workspace is a path-confined application-level boundary, not a hardened operating-system sandbox. The worker runs separately from the API, but its file operations still rely on the shared mounted workspace and the application path checks.

## Run locally

Requires Python 3.11+.

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Set NEXT_AI_API_TOKEN and either direct OpenRouter credentials
# or the Cloudflare gateway settings described above.
uvicorn app.main:app --reload
```

The local API-only command does not start the worker. To run the API and the separate worker together with Docker Compose:

```bash
export NEXT_AI_API_TOKEN="use-a-long-random-secret"
# Direct mode: export OPENROUTER_API_KEY="your-openrouter-key"
# Cloudflare mode: export OPENROUTER_BASE_URL="https://royal-bread-467enext-ai-gateway.rdridoybd.workers.dev/v1"
# and export OPENROUTER_API_KEY="the-Worker-NEXT_AI_API_TOKEN-secret"
docker compose up --build -d
docker compose logs -f api worker
```

Docker Compose configures the worker with `network_mode: none`, a read-only container root, a non-root UID, dropped Linux capabilities, no-new-privileges, temporary no-exec storage, and CPU/RAM/process limits. To enable disposable test containers, build the sandbox image with `docker compose --profile sandbox-build build sandbox-image`, install/configure gVisor (`runsc`) on a **dedicated sandbox Docker host**, then set `SANDBOX_ENABLED=true`, `SANDBOX_DOCKER_SOCKET=/var/run/docker.sock`, and the correct `DOCKER_GID`. The Docker socket is mounted as `/dev/null` by default, so it is not exposed while sandbox testing is disabled. When explicitly enabled, the worker uses the Docker socket to request short-lived containers; access to that socket is effectively privileged control of the Docker daemon. Never run this Compose configuration on a shared/public host or expose the daemon socket to untrusted users. A dedicated host/VM and a properly configured gVisor runtime are required. This is a safer execution boundary, not a guarantee against kernel/runtime vulnerabilities.

- Health: `GET /health`
- Model readiness: `GET /v1/models/routes`
- Legacy text plan: authenticated `POST /v1/tasks`
- Structured plan + persistent job: authenticated `POST /v1/agent/plan`
- Generate a reviewable code patch: authenticated `POST /v1/agent/jobs/{task_id}/generate`
- Job status/details: authenticated `GET /v1/agent/jobs/{task_id}`
- Approve exact plan: authenticated `POST /v1/agent/jobs/{task_id}/approve`
- Queue exact approved file changes: authenticated `POST /v1/agent/jobs/{task_id}/execute`
- Workspace read/write: authenticated `POST /v1/workspace/read` and `POST /v1/workspace/write`

Example plan request:

```bash
curl -X POST http://localhost:8000/v1/agent/plan \
  -H "Authorization: Bearer YOUR_NEXT_AI_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"instruction":"Plan a small Python utility and create its source file","project_id":"demo"}'
```

The plan endpoint returns a `task_id` and `plan_hash`. Call the generate endpoint with optional existing-file paths to get a coding-model patch. Review the proposed file contents, approve the plan, calculate the `changes_hash` for the exact patch, and then queue those changes. Poll the job endpoint until it reaches a terminal state. Generation is a separate preview step; it never writes files by itself.

## Deployment

Use Docker Compose on a host that supports Docker networking and container resource limits. Configure `NEXT_AI_API_TOKEN` and either direct OpenRouter credentials or the Cloudflare gateway settings in the host's secret manager/environment. Persist the named `nextai_workspace` volume; it contains project files and the SQLite job database. Back it up securely.

A GitHub Actions repository secret is available only to workflows that explicitly map it into their environment; it does not automatically configure a separately hosted API service. Do not commit a real `.env` file or place the API token/model key in an Android client.

## Security and current limits

- Task creation, job retrieval, approval, execution queueing and workspace requests require a server-side Bearer token; an unconfigured token fails closed.
- Provider credentials are only supplied to the API service, never the worker.
- Provider errors are sanitized before being returned to clients.
- Model-generated plans are schema-validated; unknown tool names are rejected.
- Both the plan and exact file-change payload are hash-checked before queueing.
- The worker has no network and no general shell-command feature. Optional Python tests run only inside disposable gVisor containers; this requires a dedicated Docker host because the worker controls its Docker daemon.
- The current single-token authentication is not multi-user identity or per-user authorization.
- SQLite is intended for a single API/worker pair on one persistent shared volume, not distributed multi-instance scheduling.
- No public hosted deployment is configured by this repository change.

## Roadmap

1. [x] Provider-neutral hybrid model router and fallback.
2. [x] Server-side task API authentication and container packaging.
3. [x] Shared OpenRouter key support for all model roles.
4. [x] Structured Agent Core planning endpoint and tool allowlist validation.
5. [x] Persistent job records, plan-hash approval and audit events.
6. [x] Confined workspace text-file read/write APIs.
7. [x] Separate worker service with network isolation and resource limits.
8. [x] Approved file creation/update and Python syntax validation.
9. [ ] Real test execution in a hardened disposable sandbox.
10. [ ] Provider health checks, usage budgets and improved semantic routing.
11. [ ] GitHub branch/PR integration behind explicit approval.
12. [x] Basic Remotion + FFmpeg text-card renderer through manual GitHub Actions workflow.\n13. [ ] Narration audio, footage/image layers, subtitle timing and Agent job-queue integration.
14. [ ] Cloudflare queue/storage, Android client and multi-user authentication.
