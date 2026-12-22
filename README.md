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

## Remotion + FFmpeg documentary renderer

The repository includes an on-demand workflow at **Actions → Next AI Documentary Render → Run workflow**. Enter a title, narration script (up to 12,000 characters), channel name and optional direct HTTPS media links:
- **Voice-over:** MP3, WAV, M4A, AAC, OGG or WebM (max 150 MB).
- **Footage:** MP4, WebM or MOV (max 500 MB); loops behind the text cards.
- **Image:** JPG, PNG or WebP (max 25 MB); used when footage is not supplied.
- **Music:** MP3, WAV, M4A, AAC, OGG or WebM (max 100 MB).

When a voice-over is supplied, the workflow uses Faster-Whisper's multilingual `base` model on the GitHub runner to create timestamped subtitles. The default language is Bengali (`bn`); change the workflow input to `en` for English or `auto` for automatic language detection. Captions are overlaid on the video and the matching SRT file is included in the one-day render artifact. Without a voice-over, subtitle generation is skipped.

Media URLs must be direct, publicly accessible HTTPS file links. The workflow rejects private/local hosts, redirects to private/local hosts, unsupported formats and oversized downloads. The renderer outputs a 1920×1080, 30 FPS H.264 MP4.

This is still an early renderer. AI image generation, automatic stock-footage discovery and FastAPI Agent job-queue rendering are not integrated yet. Subtitle accuracy depends on the voice recording and speech-recognition model; review the SRT before publishing.

## Agent Core v0.9

The authenticated endpoint `POST /v1/agent/plan` creates a structured plan with task intent, ordered steps, proposed tools, risks and verification tests. Plans are schema-validated and tool names are checked against a fixed allowlist.

Plans are persisted as approval-bound jobs in SQLite:
- `GET /v1/agent/jobs/{task_id}` retrieves the plan, status, hashes, result and audit events.
- `POST /v1/agent/jobs/{task_id}/generate` asks the coding model for a reviewable file patch. It validates paths, operation types and Python syntax but does not write files.
- `POST /v1/agent/jobs/{task_id}/approve` approves only the exact plan whose SHA-256 hash is supplied.
- `POST /v1/agent/jobs/{task_id}/execute` queues file changes only when the plan is approved, the plan hash matches, and the exact file-change payload hash matches.

The worker creates or updates bounded UTF-8 text files, rejects unsafe paths and validates Python syntax. It never executes generated code in its own process. Optional tests run in a disposable isolated sandbox. The documentary render workflow remains a separate GitHub Actions job.

## Deployment and security

The FastAPI API is not publicly hosted by this repository. GitHub Actions secrets do not automatically configure a separately hosted API. Keep all API and provider credentials server-side, never in an Android app or committed source files. The current API uses a single bearer token and SQLite for one API/worker pair; it is not yet multi-user or distributed.

