export interface GitHubConfig {
  owner: string;
  repo: string;
  branch: string;
  token: string;
}

export interface TriggerRenderInput {
  config: GitHubConfig;
  jobId: string;
  aspectRatio: '9:16' | '16:9';
  styleId: string;
  loomText: string;
  audioFile?: File | null;
}

function toBase64Text(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function toBase64File(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read audio file'));
    reader.readAsDataURL(file);
  });
}

async function putRepoFile(
  config: GitHubConfig,
  filePath: string,
  base64Content: string,
  message: string
): Promise<void> {
  const url = `https://api.github.com/repos/${config.owner}/${config.repo}/contents/${filePath}`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
  };

  let sha: string | undefined;
  const getRes = await fetch(`${url}?ref=${encodeURIComponent(config.branch)}`, { headers });
  if (getRes.ok) {
    const existing = (await getRes.json()) as { sha?: string };
    sha = existing.sha;
  } else if (getRes.status !== 404) {
    throw new Error(`Could not check existing file (${filePath}): ${getRes.status} ${await getRes.text()}`);
  }

  const putRes = await fetch(url, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      message,
      content: base64Content,
      branch: config.branch,
      ...(sha ? { sha } : {}),
    }),
  });

  if (!putRes.ok) {
    const errText = await putRes.text();
    throw new Error(`Upload failed (${filePath}): ${putRes.status} ${errText}`);
  }
}

export async function triggerCloudRender(input: TriggerRenderInput): Promise<string> {
  const { config, jobId, aspectRatio, styleId, loomText, audioFile } = input;
  const safeJobId = jobId.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase() || 'job';

  await putRepoFile(
    config,
    `jobs/${safeJobId}/loom.txt`,
    toBase64Text(loomText),
    `chore(job): upload loom.txt for ${safeJobId}`
  );

  const meta = JSON.stringify({ styleId, aspectRatio, updatedAt: new Date().toISOString() }, null, 2);
  await putRepoFile(
    config,
    `jobs/${safeJobId}/meta.json`,
    toBase64Text(meta),
    `chore(job): upload meta.json for ${safeJobId}`
  );

  if (audioFile) {
    const extMatch = audioFile.name.toLowerCase().match(/\.(mp3|wav|m4a|ogg)$/);
    const ext = extMatch ? extMatch[1] : 'mp3';
    const audioBase64 = await toBase64File(audioFile);
    await putRepoFile(
      config,
      `jobs/${safeJobId}/audio.${ext}`,
      audioBase64,
      `chore(job): upload audio.${ext} for ${safeJobId}`
    );
  }

  const dispatchUrl = `https://api.github.com/repos/${config.owner}/${config.repo}/actions/workflows/render-video.yml/dispatches`;
  const dispatchRes = await fetch(dispatchUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ref: config.branch,
      inputs: {
        job_id: safeJobId,
        aspect_ratio: aspectRatio,
      },
    }),
  });

  if (!dispatchRes.ok) {
    const errText = await dispatchRes.text();
    throw new Error(`Workflow dispatch failed: ${dispatchRes.status} ${errText}`);
  }

  return `https://github.com/${config.owner}/${config.repo}/actions/workflows/render-video.yml`;
}
