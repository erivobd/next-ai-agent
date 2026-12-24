import React, { useEffect, useState } from 'react';
import { Download, Sparkles, X } from 'lucide-react';
import { STUDIO_CONFIG } from '../config/studioConfig';

interface ReleaseInfo {
  version: string;
  apkUrl: string;
}

function isNewerVersion(latest: string, current: string): boolean {
  const a = latest.replace(/^v/i, '').split('.').map(Number);
  const b = current.replace(/^v/i, '').split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  return false;
}

export const UpdateBanner: React.FC = () => {
  const [update, setUpdate] = useState<ReleaseInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(STUDIO_CONFIG.releasesApiUrl, {
      headers: { Accept: 'application/vnd.github+json' },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { tag_name?: string; html_url?: string; assets?: { name: string; browser_download_url: string }[] } | null) => {
        if (cancelled || !data?.tag_name) return;
        const latest = data.tag_name.replace(/^v/i, '');
        if (!isNewerVersion(latest, STUDIO_CONFIG.appVersion)) return;
        const apk = data.assets?.find((a) => a.name.toLowerCase().endsWith('.apk'));
        setUpdate({
          version: latest,
          apkUrl: apk?.browser_download_url || data.html_url || '',
        });
      })
      .catch(() => {
        // Silent offline fallback
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!update || dismissed || !update.apkUrl) return null;

  return (
    <div className="bg-[#113429] border-b border-[#D9F91A]/40 px-4 py-2.5 animate-step">
      <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-white">
          <Sparkles className="w-4 h-4 text-[#D9F91A] shrink-0" />
          <span>নতুন আপডেট এসেছে (v{update.version})</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <a
            href={update.apkUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#D9F91A] text-[#061A14] text-[11px] font-black"
          >
            <Download className="w-3 h-3" /> আপডেট করো
          </a>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Close"
            className="text-[#8BA89E] hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
