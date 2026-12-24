import React, { useEffect, useState } from 'react';
import { CloudUpload, ExternalLink, Loader2 } from 'lucide-react';
import { triggerCloudRender, type GitHubConfig } from './githubRender';

interface RenderPanelProps {
  projectId: string;
  styleId: string;
  aspectRatio: '9:16' | '16:9';
  loomText: string;
  audioFile?: File | null;
}

const STORAGE_KEY = 'motion-studio-gh-config';

export const RenderPanel: React.FC<RenderPanelProps> = ({
  projectId,
  styleId,
  aspectRatio,
  loomText,
  audioFile,
}) => {
  const [owner, setOwner] = useState('');
  const [repo, setRepo] = useState('');
  const [branch, setBranch] = useState('main');
  const [token, setToken] = useState('');
  const [jobId, setJobId] = useState(projectId.toLowerCase() || 'demo');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [actionsUrl, setActionsUrl] = useState('');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<GitHubConfig>;
        if (parsed.owner) setOwner(parsed.owner);
        if (parsed.repo) setRepo(parsed.repo);
        if (parsed.branch) setBranch(parsed.branch);
      }
    } catch {
      // ignore corrupted storage
    }
  }, []);

  const handleRender = async () => {
    if (!owner.trim() || !repo.trim() || !token.trim()) {
      setStatus('error');
      setMessage('Owner, Repo এবং GitHub Token দিতে হবে।');
      return;
    }

    const config: GitHubConfig = {
      owner: owner.trim(),
      repo: repo.trim(),
      branch: branch.trim() || 'main',
      token: token.trim(),
    };
    // Persist repository details only. Never store a GitHub token in browser storage.
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      owner: config.owner,
      repo: config.repo,
      branch: config.branch,
    }));

    setStatus('loading');
    setMessage('GitHub-এ ফাইল আপলোড ও MP4 রেন্ডার শুরু হচ্ছে...');
    setActionsUrl('');

    try {
      const url = await triggerCloudRender({
        config,
        jobId: jobId.trim() || 'demo',
        aspectRatio,
        styleId,
        loomText,
        audioFile,
      });
      setStatus('success');
      setMessage('রেন্ডার শুরু হয়েছে! GitHub Actions থেকে রান ও artifact দেখতে পারবে।');
      setActionsUrl(url);
    } catch (err) {
      setStatus('error');
      setMessage(err instanceof Error ? err.message : 'Unknown error');
    }
  };

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2.5">
      <h3 className="text-sm font-bold text-yellow-400 flex items-center gap-1.5">
        <CloudUpload className="w-4 h-4" /> ৪. ক্লাউড MP4 রেন্ডার (GitHub Actions)
      </h3>

      <div className="grid grid-cols-2 gap-2">
        <input
          value={owner}
          onChange={(e) => setOwner(e.target.value)}
          placeholder="GitHub username"
          className="bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs focus:outline-none focus:border-yellow-400"
        />
        <input
          value={repo}
          onChange={(e) => setRepo(e.target.value)}
          placeholder="Repo name"
          className="bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs focus:outline-none focus:border-yellow-400"
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <input
          value={jobId}
          onChange={(e) => setJobId(e.target.value)}
          placeholder="Job ID (e.g. demo)"
          className="bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs focus:outline-none focus:border-yellow-400"
        />
        <input
          value={branch}
          onChange={(e) => setBranch(e.target.value)}
          placeholder="main"
          className="bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs focus:outline-none focus:border-yellow-400"
        />
      </div>

      <input
        type="password"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        placeholder="GitHub Token (repo + workflow scope)"
        autoComplete="off"
        className="w-full bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs focus:outline-none focus:border-yellow-400"
      />

      <button
        onClick={handleRender}
        disabled={status === 'loading'}
        className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-bold"
      >
        {status === 'loading' ? <Loader2 className="w-4 h-4 animate-spin" /> : <CloudUpload className="w-4 h-4" />}
        {status === 'loading' ? 'রেন্ডার পাঠানো হচ্ছে...' : `Render MP4 (${aspectRatio})`}
      </button>

      {message && (
        <p className={`text-[11px] leading-snug ${status === 'error' ? 'text-red-300' : 'text-emerald-300'}`}>
          {message}
        </p>
      )}

      {actionsUrl && (
        <a
          href={actionsUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-xs font-semibold text-yellow-400 hover:underline"
        >
          GitHub Actions ওপেন করো <ExternalLink className="w-3.5 h-3.5" />
        </a>
      )}
    </div>
  );
};
