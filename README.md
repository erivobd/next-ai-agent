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
