# Next AI Public Chat Worker

This is a small, anonymous front door for the Android chat app. It does **not** contain provider credentials. It forwards requests to the existing authenticated Next AI Gateway and applies a Cloudflare Worker rate-limit binding first.

## Deploy in Cloudflare

1. Create a **new** Worker named `next-ai-public-chat`. Do not edit or replace the existing Next AI Gateway or Render Gateway.
2. Upload/deploy the files in this folder (or connect this repository and set this folder as the Worker root).
3. Add the Worker secret `NEXT_AI_API_TOKEN`. Use the same long random value already configured as the `NEXT_AI_API_TOKEN` secret on the existing Next AI Gateway. Do not put it in the Android app or GitHub source.
4. Keep the `NEXT_AI_GATEWAY_URL` variable as configured in `wrangler.toml`.
5. Ensure the `CHAT_LIMITER` rate-limit binding is present: 10 requests per IP per 60 seconds. The Worker fails closed with HTTP 503 if the binding is missing/unavailable.
6. Deploy, then test `GET https://YOUR-WORKER.workers.dev/health`. It should return `{"ok":true,...}`.
7. In the Android app, the gateway URL must be updated to your actual new Worker URL plus `/v1/chat/completions`. Do not use the old gateway directly from the public app.

## Safety limits

- Only `openrouter/free` is accepted.
- 10 requests per IP per minute.
- Request body max 16 KB; at most 20 messages, 4,000 chars per message, 12,000 chars total.
- Upstream completion capped at 1,200 tokens.
- No API key or gateway token is shipped in the APK.
- If rate limiting is not configured, public chat is disabled (fail closed).

Free model availability and quotas are controlled by OpenRouter and are not guaranteed to be unlimited. IP rate limits are an abuse-reduction measure, not a guarantee against all abuse.
