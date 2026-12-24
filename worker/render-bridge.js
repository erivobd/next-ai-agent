const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

function utf8ToBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

async function putGitHubFile({ owner, repo, branch, token, filePath, base64Content, message }) {
  const url = `https://api.github.com/repos/${owner}/${repo}/contents/${filePath}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'User-Agent': 'MotionStudio-RenderBridge/1.0',
  };

  let sha;
  const getRes = await fetch(`${url}?ref=${encodeURIComponent(branch)}`, { headers });
  if (getRes.ok) sha = (await getRes.json()).sha;

  const putRes = await fetch(url, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      message,
      content: base64Content,
      branch,
      ...(sha ? { sha } : {}),
    }),
  });

  if (!putRes.ok) {
    const errText = await putRes.text();
    throw new Error(`GitHub PUT ${filePath} failed (${putRes.status}): ${errText}`);
  }
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });

    const owner = env.GH_OWNER || 'erivobd';
    const repo = env.GH_REPO || 'next-ai-agent';
    const branch = env.GH_BRANCH || 'main';
    const token = env.GH_TOKEN;

    if (!token) return jsonResponse({ ok: false, error: 'GH_TOKEN secret is not configured on Worker.' }, 500);

    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/status') {
      const headers = {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'MotionStudio-RenderBridge/1.0',
      };
      const [runsRes, releaseRes] = await Promise.all([
        fetch(`https://api.github.com/repos/${owner}/${repo}/actions/workflows/render-video.yml/runs?per_page=1`, { headers }),
        fetch(`https://api.github.com/repos/${owner}/${repo}/releases/tags/renders-latest`, { headers }),
      ]);

      if (!runsRes.ok) return jsonResponse({ ok: false, error: 'Failed to check workflow status' }, 502);
      const data = await runsRes.json();
      const latest = data.workflow_runs?.[0];

      let mp4Url = null;
      if (releaseRes.ok) {
        const release = await releaseRes.json();
        const mp4Assets = (release.assets || [])
          .filter((asset) => asset.name?.toLowerCase().endsWith('.mp4'))
          .sort((a, b) => new Date(b.updated_at || b.created_at).getTime() - new Date(a.updated_at || a.created_at).getTime());
        const requestedJob = url.searchParams.get('job');
        const selectedAsset = requestedJob
          ? mp4Assets.find((asset) => asset.name.toLowerCase().includes(requestedJob.toLowerCase()))
          : mp4Assets[0];
        mp4Url = selectedAsset?.browser_download_url || null;
      }

      return jsonResponse({
        ok: true,
        status: latest?.status || 'idle',
        conclusion: latest?.conclusion || null,
        runId: latest?.id || null,
        htmlUrl: latest?.html_url || `https://github.com/${owner}/${repo}/actions`,
        updatedAt: latest?.updated_at || null,
        mp4Url,
      });
    }

    if (request.method === 'POST' && url.pathname === '/render') {
      try {
        const body = await request.json();
        const rawJob = String(body.jobId || 'video');
        const safeJobId = rawJob.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase() || 'video';
        const aspectRatio = body.aspectRatio === '16:9' ? '16:9' : '9:16';
        const styleId = String(body.styleId || 'poster-collage');
        const loomText = String(body.loomText || '');

        if (!loomText.trim()) return jsonResponse({ ok: false, error: 'loomText is required.' }, 400);

        await putGitHubFile({
          owner, repo, branch, token,
          filePath: `jobs/${safeJobId}/loom.txt`,
          base64Content: utf8ToBase64(loomText),
          message: `chore(job): upload loom.txt for ${safeJobId}`,
        });

        await putGitHubFile({
          owner, repo, branch, token,
          filePath: `jobs/${safeJobId}/meta.json`,
          base64Content: utf8ToBase64(JSON.stringify({ styleId, aspectRatio, updatedAt: new Date().toISOString() }, null, 2)),
          message: `chore(job): upload meta.json for ${safeJobId}`,
        });

        if (body.audioBase64) {
          const ext = ['mp3', 'wav', 'm4a', 'ogg'].includes(body.audioExt) ? body.audioExt : 'mp3';
          await putGitHubFile({
            owner, repo, branch, token,
            filePath: `jobs/${safeJobId}/audio.${ext}`,
            base64Content: String(body.audioBase64),
            message: `chore(job): upload audio.${ext} for ${safeJobId}`,
          });
        }

        const dispatchRes = await fetch(
          `https://api.github.com/repos/${owner}/${repo}/actions/workflows/render-video.yml/dispatches`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: 'application/vnd.github+json',
              'Content-Type': 'application/json',
              'User-Agent': 'MotionStudio-RenderBridge/1.0',
            },
            body: JSON.stringify({ ref: branch, inputs: { job_id: safeJobId, aspect_ratio: aspectRatio } }),
          }
        );

        if (!dispatchRes.ok) {
          const errText = await dispatchRes.text();
          throw new Error(`Dispatch failed (${dispatchRes.status}): ${errText}`);
        }

        return jsonResponse({
          ok: true,
          jobId: safeJobId,
          actionsUrl: `https://github.com/${owner}/${repo}/actions/workflows/render-video.yml`,
        });
      } catch (err) {
        return jsonResponse({ ok: false, error: err instanceof Error ? err.message : 'Render request failed' }, 500);
      }
    }

    return jsonResponse({ ok: false, error: 'Not found' }, 404);
  },
};
