# Next AI Public Chat Worker

This is a small, anonymous front door for the Android chat app. It does **not** contain provider credentials. It forwards requests to the existing authenticated Next AI Gateway and applies a Cloudflare Worker rate-limit binding first.

## Deploy in Cloudflare

1. Create a **new** Worker named `next-ai-public-chat`. Do not edit or replace the existing Next AI Gateway or Render Gateway.
2. Deploy the files in this folder (or connect this repository and set this folder as the Worker root).
3. Add the Worker secret `NEXT_AI_API_TOKEN`. It must match the credential configured on the existing Next AI Gateway. Never put it in the Android app or GitHub source.
4. Keep `NEXT_AI_GATEWAY_URL` as a **Text** variable (not a Secret), with the `/v1` suffix shown in `wrangler.toml`.
5. Ensure the `CHAT_LIMITER` rate-limit binding is present: 10 requests per IP per 60 seconds. The Worker fails closed with HTTP 503 if the binding is missing/unavailable.
6. **Important:** enable the `global_fetch_strictly_public` compatibility flag on this calling Worker. This is required when it fetches another Worker on the same Cloudflare zone through a `workers.dev` URL; without it, Cloudflare can return error 1042. With Wrangler, the flag is already declared in `wrangler.toml`. In the dashboard, open Settings → Runtime → Compatibility flags, add `global_fetch_strictly_public`, save, and deploy.
7. Deploy, then test `GET https://YOUR-WORKER.workers.dev/health`. It should return `{"ok":true,...}`.
8. The Android app must send chat requests to the actual public Worker URL plus `/v1/chat/completions`. It must not call the old authenticated gateway directly.

## Safety limits

- Only `openrouter/free` is accepted.
- 10 requests per IP per minute.
- Request body max 16 KB; at most 20 messages, 4,000 chars per message, 12,000 chars total.
- Upstream completion capped at 1,200 tokens.
- No API key or gateway token is shipped in the APK.
- If rate limiting is not configured, public chat is disabled (fail closed).

Free model availability and quotas are controlled by OpenRouter and are not guaranteed to be unlimited. IP rate limits are an abuse-reduction measure, not a guarantee against all abuse.
