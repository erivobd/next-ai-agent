export interface Env {
  FIREBASE_PROJECT_ID: string;
  GITHUB_TOKEN: string;
  GITHUB_OWNER: string;
  GITHUB_REPO: string;
  GITHUB_REF?: string;
  RENDER_WORKFLOW?: string;
  R2_PUBLIC_BASE_URL?: string;
  MEDIA: R2Bucket;
}

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,OPTIONS",
  "access-control-allow-headers": "authorization,content-type",
  "cache-control": "no-store",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...cors, "content-type": "application/json; charset=utf-8" } });
}
function safeId(value: string) { return /^[a-z0-9]{8,16}_[a-f0-9]{16}$/.test(value); }
let firebaseJwksCache: { expiresAt: number; keys: JsonWebKey[] } | null = null;

function decodeBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const raw = atob(padded);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

async function firebaseSigningKey(kid: string): Promise<JsonWebKey | null> {
  if (!firebaseJwksCache || firebaseJwksCache.expiresAt <= Date.now()) {
    const response = await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
    if (!response.ok) throw new Error("Firebase signing keys are temporarily unavailable");
    const data = await response.json<{ keys?: JsonWebKey[] }>();
    firebaseJwksCache = { keys: data.keys || [], expiresAt: Date.now() + 60 * 60 * 1000 };
  }
  return firebaseJwksCache.keys.find((key: any) => key.kid === kid) || null;
}

async function authorized(request: Request, env: Env): Promise<boolean> {
  const header = request.headers.get("authorization") || "";
  const match = /^Bearer ([A-Za-z0-9._-]+)$/.exec(header);
  if (!match || !env.FIREBASE_PROJECT_ID) return false;
  try {
    const parts = match[1].split(".");
    if (parts.length !== 3) return false;
    const headerData = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[0])));
    const claims = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[1])));
    if (headerData.alg !== "RS256" || typeof headerData.kid !== "string") return false;
    const now = Math.floor(Date.now() / 1000);
    if (claims.aud !== env.FIREBASE_PROJECT_ID ||
        claims.iss !== `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}` ||
        typeof claims.sub !== "string" || claims.sub.length < 1 || claims.sub.length > 128 ||
        typeof claims.exp !== "number" || claims.exp <= now ||
        typeof claims.iat !== "number" || claims.iat > now + 60) return false;
    const jwk = await firebaseSigningKey(headerData.kid);
    if (!jwk) return false;
    const publicKey = await crypto.subtle.importKey(
      "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]
    );
    return await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5", publicKey, decodeBase64Url(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
    );
  } catch {
    return false;
  }
}
async function github(env: Env, path: string, init: RequestInit = {}) {
  const response = await fetch(`https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/${path}`, {
    ...init,
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${env.GITHUB_TOKEN}`,
      "x-github-api-version": "2022-11-28",
      "user-agent": "Next-AI-Agent",
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...init.headers,
    },
  });
  if (!response.ok) throw new Error(`GitHub API ${response.status}: ${(await response.text()).slice(0, 500)}`);
  return response.status === 204 ? null : response.json<any>();
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") return json({ ok: true, service: "next-ai-master-worker" });
    if (!(await authorized(request, env))) return json({ error: "Unauthorized" }, 401);

    try {
      if (url.pathname === "/upload" && request.method === "POST") {
        const kind = url.searchParams.get("kind") || "media";
        if (!["voiceover", "music", "footage", "image"].includes(kind)) return json({ error: "Invalid media kind" }, 400);
        const type = request.headers.get("content-type") || "application/octet-stream";
        const allowed = kind === "voiceover" || kind === "music" ? type.startsWith("audio/") :
          kind === "footage" ? type.startsWith("video/") : type.startsWith("image/");
        if (!allowed) return json({ error: "Unsupported media type" }, 415);
        if (!env.R2_PUBLIC_BASE_URL) return json({ error: "R2_PUBLIC_BASE_URL is not configured" }, 503);
        const size = Number(request.headers.get("content-length") || 0);
        const max = kind === "footage" ? 500 : kind === "voiceover" ? 150 : kind === "music" ? 100 : 25;
        if (!request.body || !size || size > max * 1024 * 1024) return json({ error: `File must be 1-${max} MB and include Content-Length` }, 413);
        const key = `uploads/${crypto.randomUUID()}/${kind}`;
        await env.MEDIA.put(key, request.body, { httpMetadata: { contentType: type } });
        return json({ media_url: `${env.R2_PUBLIC_BASE_URL.replace(/\/$/, "")}/${key}` });
      }

      if (url.pathname === "/render" && request.method === "POST") {
        const input = await request.json<any>();
        if (typeof input.topic !== "string" || !input.topic.trim() || typeof input.script !== "string" || !input.script.trim()) {
          return json({ error: "Topic and script are required" }, 400);
        }
        if (input.script.length > 12000) return json({ error: "Script exceeds 12,000 characters" }, 413);
        const jobId = `${Date.now().toString(36)}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
        const createdAt = new Date().toISOString();
        const workflow = env.RENDER_WORKFLOW || "documentary-render.yml";
        try {
          await github(env, `actions/workflows/${workflow}/dispatches`, {
            method: "POST",
            body: JSON.stringify({
              ref: env.GITHUB_REF || "main",
              inputs: {
                job_id: jobId,
                topic: input.topic.slice(0, 180),
                script: input.script,
                channel_name: String(input.channel_name || "Next AI Documentary").slice(0, 100),
                voiceover_url: String(input.voiceover_url || ""),
                music_url: String(input.music_url || ""),
                footage_url: String(input.footage_url || ""),
                image_url: String(input.image_url || ""),
                subtitle_language: String(input.subtitle_language || "bn"),
                auto_stock_footage: String(input.auto_stock_footage !== false),
                ai_image_prompts: String(input.ai_image_prompts || ""),
              },
            }),
          });
        } catch (error) {
          throw error;
        }
        return json({ job_id: jobId, status: "queued" }, 202);
      }

      if (url.pathname === "/status" && request.method === "GET") {
        const id = url.searchParams.get("id") || "";
        if (!safeId(id)) return json({ error: "Invalid job id" }, 400);
        const createdMs = Number.parseInt(id.split("_")[0], 36);
        if (!Number.isFinite(createdMs) || createdMs < Date.now() - 86400000) return json({ error: "Job not found or expired" }, 404);
        const createdAt = new Date(createdMs).toISOString();
        const runs = await github(env, `actions/workflows/${env.RENDER_WORKFLOW || "documentary-render.yml"}/runs?branch=${encodeURIComponent(env.GITHUB_REF || "main")}&per_page=20`);
        const run = (runs.workflow_runs || []).find((item: any) => item.created_at >= createdAt && item.display_title?.includes(id));
        if (!run) return json({ job_id: id, status: "queued", progress_url: "" });
        const state = run.status === "completed" ? (run.conclusion === "success" ? "completed" : "failed") : run.status;
        const output = {
          job_id: id, status: state, conclusion: run.conclusion || "",
          progress_url: run.html_url,
          video_url: state === "completed" && env.R2_PUBLIC_BASE_URL
            ? `${env.R2_PUBLIC_BASE_URL.replace(/\/$/, "")}/renders/${id}/documentary.mp4` : "",
        };
        return json(output);
      }
      return json({ error: "Not found" }, 404);
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Internal error" }, 500);
    }
  },
};
