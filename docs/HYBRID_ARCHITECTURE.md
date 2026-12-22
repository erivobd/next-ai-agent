# Next AI Hybrid Model Architecture

## Design
Next AI uses a provider-neutral model gateway. Each role can point to a different OpenAI-compatible endpoint or model:
- `reasoning`: planning, architecture, complex analysis.
- `coding`: code generation, debugging, refactoring, Remotion/FFmpeg work.
- `fast`: short explanations and lightweight tasks.
- `fallback`: optional backup used when the selected role is unavailable.

The router selects a role from task intent. The gateway resolves that role's credentials and endpoint, calls the provider, and falls back only when a configured fallback exists.

## Configuration
Set each role independently using environment variables:
- `REASONING_BASE_URL`, `REASONING_API_KEY`, `REASONING_MODEL`
- `CODING_BASE_URL`, `CODING_API_KEY`, `CODING_MODEL`
- `FAST_BASE_URL`, `FAST_API_KEY`, `FAST_MODEL`
- `FALLBACK_BASE_URL`, `FALLBACK_API_KEY`, `FALLBACK_MODEL`

A role is considered configured only when all three values are present. The app does not assume that any particular provider or model is free or always available.

## Routing policy
1. Code, debugging, programming, Android, Remotion, and FFmpeg tasks go to the coding role.
2. Explicit short-answer or summary tasks go to the fast role.
3. Other tasks go to reasoning.
4. If the selected role is not configured, the gateway tries the fallback role.
5. If the selected provider errors, the gateway tries fallback once, unless it was already using fallback.

## Safety and limits
- Provider secrets stay in server environment variables, never in the Android client or Git.
- This milestone only requests a plan; it does not execute model-generated code.
- Future tool execution must use isolated workspaces, strict command allowlists, resource limits, audit logs, and approval for destructive actions.
- All configured endpoints must be trusted by the server operator. Do not allow end users to submit arbitrary provider URLs.

## Future improvements
- Capability-based routing using provider metadata and benchmark scores.
- Token/cost budgets and latency-aware routing.
- Streaming responses and provider health/circuit breakers.
- Structured tool calling and specialist video-production agents.
