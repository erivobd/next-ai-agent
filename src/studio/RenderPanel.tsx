import React, { useEffect, useState } from 'react';
import { CheckCircle2, CloudUpload, Download, ExternalLink, Loader2 } from 'lucide-react';
import { STUDIO_CONFIG } from '../config/studioConfig';

interface RenderPanelProps {
  projectId: string;
  styleId: string;
  aspectRatio: '9:16' | '16:9';
  loomText: string;
  audioFile?: File | null;
}

type RenderState = 'idle' | 'rendering' | 'done' | 'error';

interface BridgeStatus {
  ok?: boolean;
  status?: string;
  conclusion?: string | null;
  htmlUrl?: string;
  updatedAt?: string | null;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Audio read failed'));
    reader.readAsDataURL(file);
  });
}

export const RenderPanel: React.FC<RenderPanelProps> = ({
  projectId,
  styleId,
  aspectRatio,
  loomText,
  audioFile,
}) => {
  const [state, setState] = useState<RenderState>('idle');
  const [statusText, setStatusText] = useState('');
  const [actionsUrl, setActionsUrl] = useState('');
  const [mp4Url, setMp4Url] = useState('');

  const hasBridge = Boolean(STUDIO_CONFIG.renderBridgeUrl);

  useEffect(() => {
    if (!hasBridge || state !== 'rendering') return;

    let cancelled = false;
    const checkStatus = async () => {
      try {
        const response = await fetch(`${STUDIO_CONFIG.renderBridgeUrl}/status`);
        const data = (await response.json()) as BridgeStatus;
        if (!response.ok || !data.ok || cancelled) return;

        if (data.htmlUrl) setActionsUrl(data.htmlUrl);
        if (data.status === 'completed') {
          if (data.conclusion === 'success') {
            setState('done');
            setStatusText('MP4 রেন্ডার সম্পন্ন হয়েছে! ডাউনলোড লিংক খোঁজা হচ্ছে...');
            try {
              const releaseResponse = await fetch(STUDIO_CONFIG.releasesApiUrl, {
                headers: { Accept: 'application/vnd.github+json' },
              });
              if (releaseResponse.ok) {
                const release = (await releaseResponse.json()) as {
                  assets?: Array<{ name?: string; browser_download_url?: string }>;
                };
                const mp4 = release.assets?.find((asset) => asset.name?.toLowerCase().endsWith('.mp4'));
                if (!cancelled && mp4?.browser_download_url) {
                  setMp4Url(mp4.browser_download_url);
                  setStatusText('MP4 রেন্ডার সম্পন্ন হয়েছে! নিচের লিংক থেকে ডাউনলোড করো।');
                  return;
                }
              }
            } catch {
              // The current workflow publishes an Actions artifact, not a Release asset.
            }
            if (!cancelled) {
              setStatusText('রেন্ডার সম্পন্ন হয়েছে। GitHub Actions-এ গিয়ে rendered-video artifact ডাউনলোড করো।');
            }
          } else {
            setState('error');
            setStatusText(`রেন্ডার ব্যর্থ হয়েছে: ${data.conclusion || 'unknown'}`);
          }
        } else if (data.status === 'queued' || data.status === 'in_progress' || data.status === 'waiting') {
          setStatusText(data.status === 'queued' ? 'রেন্ডার কিউতে অপেক্ষা করছে...' : 'ক্লাউডে MP4 তৈরি হচ্ছে...');
        }
      } catch {
        if (!cancelled) setStatusText('রেন্ডার চলছে। স্ট্যাটাস আপডেট পেতে আবার চেষ্টা করছি...');
      }
    };

    void checkStatus();
    const timer = window.setInterval(() => void checkStatus(), 8000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [hasBridge, state]);

  const handleDownloadLoom = () => {
    const blob = new Blob([loomText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(projectId || 'video').toLowerCase()}-${styleId}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleOneTapRender = async () => {
    if (!hasBridge) {
      window.open(STUDIO_CONFIG.renderWorkflowUrl, '_blank', 'noopener,noreferrer');
      setStatusText('Bridge URL সেট করা নেই। GitHub Actions খুলে ম্যানুয়ালি রেন্ডার চালাও।');
      return;
    }

    setState('rendering');
    setStatusText('অডিও ও সিন ক্লাউডে পাঠানো হচ্ছে...');
    setActionsUrl(STUDIO_CONFIG.renderWorkflowUrl);
    setMp4Url('');

    try {
      let audioBase64: string | undefined;
      let audioExt: string | undefined;
      if (audioFile) {
        const match = audioFile.name.toLowerCase().match(/\.(mp3|wav|m4a|ogg)$/);
        audioExt = match ? match[1] : 'mp3';
        audioBase64 = await readFileAsBase64(audioFile);
      }

      const res = await fetch(`${STUDIO_CONFIG.renderBridgeUrl}/render`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId: projectId || 'video',
          aspectRatio,
          styleId,
          loomText,
          audioBase64,
          audioExt,
        }),
      });

      const data = (await res.json()) as { ok?: boolean; error?: string; actionsUrl?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'রেন্ডার শুরু করা যায়নি');
      }

      setActionsUrl(data.actionsUrl || STUDIO_CONFIG.renderWorkflowUrl);
      setStatusText('ক্লাউডে রেন্ডার পাঠানো হয়েছে। এখন লাইভ স্ট্যাটাস দেখা হচ্ছে...');
    } catch (err) {
      setState('error');
      setStatusText(err instanceof Error ? err.message : 'রেন্ডার ব্যর্থ হয়েছে');
    }
  };

  return (
    <div className="rounded-2xl bg-[#0A241C] border border-[#163D31] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-[#D9F91A] flex items-center gap-1.5">
          <CloudUpload className="w-4 h-4" /> এক্সপোর্ট ও MP4 রেন্ডার
        </h3>
        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#113429] text-[#9BBAB0]">
          {aspectRatio}
        </span>
      </div>

      {!hasBridge && (
        <p className="text-xs text-[#8BA89E] leading-relaxed">
          Cloudflare Bridge এখনো কনফিগার করা হয়নি। বাটনে চাপলে GitHub Actions খুলবে।
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={handleOneTapRender}
          disabled={state === 'rendering'}
          className="glow-lime inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#D9F91A] disabled:opacity-60 text-[#061A14] text-xs font-black"
        >
          {state === 'rendering' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <CloudUpload className="w-3.5 h-3.5" />
          )}
          {state === 'rendering' ? 'রেন্ডার পাঠানো হচ্ছে...' : 'এক ক্লিকে MP4 রেন্ডার'}
        </button>

        <button
          type="button"
          onClick={handleDownloadLoom}
          className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#061A14] hover:bg-[#0F2F25] border border-[#1E5342] text-white text-xs font-bold transition"
        >
          <Download className="w-3.5 h-3.5 text-[#D9F91A]" /> প্রজেক্ট ডাউনলোড
        </button>
      </div>

      {statusText && (
        <div
          className={`rounded-xl p-2.5 text-xs flex items-start gap-2 ${
            state === 'error'
              ? 'bg-red-950/60 border border-red-800 text-red-200'
              : 'bg-[#0D2E22] border border-[#1F6348] text-emerald-200'
          }`}
        >
          {state === 'done' && <CheckCircle2 className="w-4 h-4 text-[#D9F91A] shrink-0 mt-0.5" />}
          <div className="space-y-1">
            <div>{statusText}</div>
            {mp4Url && (
              <a
                href={mp4Url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-bold text-[#D9F91A] hover:underline"
              >
                MP4 সরাসরি ডাউনলোড <Download className="w-3 h-3" />
              </a>
            )}
            {actionsUrl && (
              <a
                href={actionsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-bold text-[#D9F91A] hover:underline"
              >
                GitHub Actions ও Artifact দেখো <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
