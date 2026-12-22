# Next AI model setup and provider strategy

## Decision

Use a hybrid, provider-neutral design:

- **Free-first during development:** begin with a provider that offers a free allocation for an eligible account and model.
- **Paid-ready:** each role accepts its own OpenAI-compatible base URL, model ID, and secret. A paid provider can be added later without rewriting the agent.
- **Fallback:** a backup role can handle a missing or failed primary provider.
- **No model lock-in:** model names and provider URLs stay in server environment variables.

A free allocation is not unlimited and can change. Before production use, review the provider's current rate limits, data policy, region availability, and billing requirements.

## Suggested first experiment

Groq documents the OpenAI-compatible base URL:

`https://api.groq.com/openai/v1`

Its live model catalog is available from the provider documentation. One model ID shown in its documentation is `openai/gpt-oss-120b`; model availability and free-tier eligibility must be checked in your own account before use.

Suggested role mapping for a small prototype:

| Role | Initial choice |
|---|---|
| reasoning | A capable reasoning model from the provider you select |
| coding | A coding-capable model from the provider you select |
| fast | A lower-latency model |
| fallback | A second model or provider |

You may copy one provider key into more than one role's server environment variables. The current MVP intentionally keeps each role independently configurable.

## Configuration

Copy `.env.example` to `.env` on the server and fill in the role-specific triplets:

- `*_BASE_URL`: provider's OpenAI-compatible API root, not the full `/chat/completions` path.
- `*_API_KEY`: secret key.
- `*_MODEL`: exact model ID from the provider's model catalog.

The application appends `/chat/completions` to the base URL.

Never put provider keys in source code, GitHub commits, public issue reports, client-side JavaScript, or an Android APK. Use the hosting platform's secret/environment-variable manager. Do not send keys to the assistant.

## Verification

- `GET /health`: checks that the API process is running.
- `GET /v1/models/routes`: reports whether each role has all three settings. It does not reveal values or secrets.
- `POST /v1/tasks`: requests a plan from the routed model.

A successful plan response means only that model inference worked. It does not mean code was edited, executed, or rendered.

## Current boundaries

This repository currently implements planning, provider routing, and one fallback attempt. It does not yet implement autonomous file editing, terminal execution, Remotion rendering, Android builds, or a persistent public API host. Those capabilities must be added behind an isolated workspace, strict tool allowlists, resource limits, logs, and explicit approval for destructive operations or GitHub pushes.
