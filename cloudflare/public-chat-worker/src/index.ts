export interface Env {
  NEXT_AI_GATEWAY_URL: string;
  NEXT_AI_API_TOKEN: string;
  CHAT_LIMITER: { limit(input: { key: string }): Promise<{ success: boolean }> };
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
    if (request.method === "GET" && url.pathname === "/health") {
      return json({ ok: true, service: "next-ai-public-chat", auth: "anonymous", limits: "enabled" });
    }
    if (request.method !== "POST" || url.pathname !== "/v1/chat/completions") {
      return json({ error: { message: "Not found" } }, 404);
    }

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    try {
      const allowed = await env.CHAT_LIMITER.limit({ key: ip });
      if (!allowed.success) {
        return json({ error: { message: "Too many requests. Please wait a minute and try again." } }, 429);
      }
    } catch {
      // Fail closed: never expose an unmetered public proxy if the limiter is unavailable.
      return json({ error: { message: "Chat is temporarily unavailable. Please try again shortly." } }, 503);
    }

    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > 16_384) return json({ error: { message: "Request is too large." } }, 413);

    let body: any;
    try { body = await request.json(); }
    catch { return json({ error: { message: "Invalid JSON body." } }, 400); }

    if (body?.model !== "openrouter/free" || !Array.isArray(body?.messages) ||
        body.messages.length < 1 || body.messages.length > 20) {
      return json({ error: { message: "Unsupported model or message count." } }, 400);
    }
    let totalChars = 0;
    for (const message of body.messages) {
      if (!message || !["user", "assistant", "system"].includes(message.role) ||
          typeof message.content !== "string" || message.content.length > 4_000) {
        return json({ error: { message: "Invalid message format or message too long." } }, 400);
      }
      totalChars += message.content.length;
    }
    if (totalChars > 12_000) return json({ error: { message: "Conversation is too long. Start a new chat." } }, 400);

    const gateway = (env.NEXT_AI_GATEWAY_URL || "").replace(/\/$/, "");
    if (!gateway || !env.NEXT_AI_API_TOKEN) {
      return json({ error: { message: "Chat gateway is not configured." } }, 503);
    }

    const upstream = await fetch(gateway + "/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + env.NEXT_AI_API_TOKEN,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "openrouter/free",
        messages: body.messages,
        temperature: 0.7,
        stream: false,
        max_tokens: 1200,
      }),
    });
    const responseText = await upstream.text();
    return new Response(responseText, {
      status: upstream.status,
      headers: {
        ...corsHeaders,
        "Content-Type": upstream.headers.get("Content-Type") || "application/json",
      },
    });
  },
};
