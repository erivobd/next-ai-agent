# Next AI Agent

**Next AI** is a general-purpose autonomous coding agent, with documentary video production as its first specialist workflow.

## Hybrid model gateway (v0.2)
Next AI routes tasks across four independently configurable model roles:
- **Reasoning** — planning and complex analysis.
- **Coding** — code generation, debugging, Android, Remotion and FFmpeg work.
- **Fast** — short explanations and lightweight tasks.
- **Fallback** — optional backup if the selected model is missing or unavailable.

Each role uses an OpenAI-compatible Chat Completions endpoint. Providers are configured through server environment variables. No provider is assumed to be free or always available.

See [Hybrid Architecture](docs/HYBRID_ARCHITECTURE.md).

## Run locally
Requires Python 3.11+ and one or more compatible model endpoints.

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Configure the role endpoint, key and model in .env
uvicorn app.main:app --reload
```

- Health: `GET /health`
- Routing description: `GET /v1/models/routes`
- Plan a task: `POST /v1/tasks`

## Security
- Never commit API keys, GitHub tokens, or credentials.
- Keep provider credentials on the server, never in the Android client.
- This milestone plans tasks only; it does not execute model-generated code.
- Future execution requires isolated workspaces, strict command allowlists, resource limits, audit logs, and explicit approval for destructive actions.
- Do not expose the API publicly until authentication, rate limits and per-user isolation exist.

## Roadmap
1. [x] Provider-neutral hybrid model router and fallback.
2. [ ] Capability-aware routing, budgets and provider health checks.
3. [ ] Workspace file tools and isolated execution.
4. [ ] GitHub branch/PR integration behind approval.
5. [ ] Video-production skill using Remotion + FFmpeg.
6. [ ] Android client and Cloudflare job coordination.


## Model setup

Next AI uses a provider-neutral OpenAI-compatible Chat Completions adapter. Start with a free-tier provider for experiments, then add paid providers later without changing the agent interface. Provider quotas and model availability vary by account and can change.

1. Copy `.env.example` to `.env` in the server environment.
2. Add the provider base URL, API key, and exact model ID for each role you want enabled.
3. Keep keys on the server only. Never commit `.env`, paste keys into chat, or bundle keys in an Android APK.
4. Check `GET /v1/models/routes` to see which roles are configured. It reports only booleans and never returns credentials.
5. Send a test task to `POST /v1/tasks`.

For a first experiment, Groq documents an OpenAI-compatible endpoint at `https://api.groq.com/openai/v1`. Check its live model catalog and account limits before selecting a model. This project does not promise unlimited free inference.

See [Model setup and provider strategy](docs/MODEL_SETUP.md).
