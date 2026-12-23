export interface Env {
  APP_ACCESS_TOKEN: string;
  GITHUB_TOKEN: string;
  GITHUB_OWNER: string;
  GITHUB_REPO: string;
  GITHUB_REF?: string;
  RENDER_WORKFLOW?: string;
  R2_PUBLIC_BASE_URL?: string;
  MEDIA: R2Bucket;
  JOBS: KVNamespace;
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
function safeId(value: string) { return /^[a-zA-Z0-9_-]{8,80}$/.test(value); }
function authorized(request: Request, env: Env) {
  return request.headers.get("authorization") === `Bearer ${env.APP_ACCESS_TOKEN}`;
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
    if (!authorized(request, env)) return json({ error: "Unauthorized" }, 401);

    try {
      if (url.pathname === "/upload" && request.method === "POST") {
        const kind = url.searchParams.get("kind") || "media";
        if (!["voiceover", "music", "footage", "image"].includes(kind)) return json({ error: "Invalid media kind" }, 400);
        const type = request.headers.get("content-type") || "application/octet-stream";
        const allowed = kind === "voiceover" || kind === "music" ? type.startsWith("audio/") :
          kind === "footage" ? type.startsWith("video/") : type.startsWith("image/");
        if (!allowed) return json({ error: "Unsupported media type" }, 415);
        const body = await request.arrayBuffer();
        const max = kind === "footage" ? 500 : kind === "voiceover" ? 150 : kind === "music" ? 100 : 25;
        if (!body.byteLength || body.byteLength > max * 1024 * 1024) return json({ error: `File must be 1-${max} MB` }, 413);
        const key = `uploads/${crypto.randomUUID()}/${kind}`;
        await env.MEDIA.put(key, body, { httpMetadata: { contentType: type } });
        if (!env.R2_PUBLIC_BASE_URL) return json({ error: "R2_PUBLIC_BASE_URL is not configured" }, 503);
        return json({ media_url: `${env.R2_PUBLIC_BASE_URL.replace(/\/$/, "")}/${key}` });
      }

      if (url.pathname === "/render" && request.method === "POST") {
        const input = await request.json<any>();
        if (typeof input.topic !== "string" || !input.topic.trim() || typeof input.script !== "string" || !input.script.trim()) {
          return json({ error: "Topic and script are required" }, 400);
        }
        if (input.script.length > 12000) return json({ error: "Script exceeds 12,000 characters" }, 413);
        const jobId = crypto.randomUUID().replace(/-/g, "");
        const createdAt = new Date().toISOString();
        const workflow = env.RENDER_WORKFLOW || "documentary-render.yml";
        await env.JOBS.put(jobId, JSON.stringify({ createdAt, status: "queued", topic: input.topic }), { expirationTtl: 86400 });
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
          await env.JOBS.put(jobId, JSON.stringify({ createdAt, status: "failed", error: String(error) }), { expirationTtl: 86400 });
          throw error;
        }
        return json({ job_id: jobId, status: "queued" }, 202);
      }

      if (url.pathname === "/status" && request.method === "GET") {
        const id = url.searchParams.get("id") || "";
        if (!safeId(id)) return json({ error: "Invalid job id" }, 400);
        const stored = await env.JOBS.get(id, "json<any>");
        if (!stored) return json({ error: "Job not found or expired" }, 404);
        if (stored.status === "failed") return json({ job_id: id, ...stored });
        const runs = await github(env, `actions/workflows/${env.RENDER_WORKFLOW || "documentary-render.yml"}/runs?branch=${encodeURIComponent(env.GITHUB_REF || "main")}&per_page=20`);
        const run = (runs.workflow_runs || []).find((item: any) => item.created_at >= stored.createdAt && item.display_title?.includes(id));
        if (!run) return json({ job_id: id, status: stored.status, progress_url: "" });
        const state = run.status === "completed" ? (run.conclusion === "success" ? "completed" : "failed") : run.status;
        const output = {
          job_id: id, status: state, conclusion: run.conclusion || "",
          progress_url: run.html_url,
          video_url: state === "completed" && env.R2_PUBLIC_BASE_URL
            ? `${env.R2_PUBLIC_BASE_URL.replace(/\/$/, "")}/renders/${id}/documentary.mp4` : "",
        };
        await env.JOBS.put(id, JSON.stringify({ ...stored, ...output }), { expirationTtl: 86400 });
        return json(output);
      }
      return json({ error: "Not found" }, 404);
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Internal error" }, 500);
    }
  },
};
