# Next AI model setup and provider strategy

## Provider strategy

Use a provider-neutral OpenAI-compatible Chat Completions interface:

- Begin with a provider/model that offers a free allocation to your account, if available.
- Keep the design ready for paid models later.
- Configure reasoning, coding, fast, and fallback roles independently.
- Check current provider model catalogs, regional availability, usage limits, and data policies before selecting a model. Free allocations are not unlimited and can change.

## Configure a model

On the server, copy `.env.example` to `.env`. For each role, set all three values:

- `*_BASE_URL`: provider's OpenAI-compatible API root, without the final `/chat/completions` path.
- `*_API_KEY`: provider secret.
- `*_MODEL`: exact model identifier from that provider's current catalog.

The adapter appends `/chat/completions` to the base URL. You can use one provider/key for several roles or different providers for each role.

## Protect the API

Set `NEXT_AI_API_TOKEN` to a long random secret of at least 32 characters in the server's environment/secret manager. The API requires:

`Authorization: Bearer YOUR_NEXT_AI_API_TOKEN`

The token is required for `POST /v1/tasks`. If it is missing, the endpoint refuses task requests. Never put this token or model keys in GitHub source, chat messages, or an Android APK. For a future multi-user app, replace this shared prototype token with per-user authentication and quotas.

## Test

- `GET /health` checks whether the process is alive.
- `GET /v1/models/routes` reports which model roles are configured, without returning secrets.
- Authenticated `POST /v1/tasks` requests a plan from the selected model.

A successful plan response means inference worked. It does not mean code was edited, executed, or rendered.

## Current boundaries

This milestone supports model planning, role routing, fallback, and API authentication. It does not yet implement autonomous file editing, terminal execution, Remotion rendering, Android builds, a persistent public host, or multi-user auth. Those require additional isolated execution and approval controls.
