import React from 'react';
import { CloudUpload, Download, ExternalLink } from 'lucide-react';

interface RenderPanelProps {
  projectId: string;
  styleId: string;
  aspectRatio: '9:16' | '16:9';
  loomText: string;
  audioFile?: File | null;
}

const RENDER_WORKFLOW_URL =
  'https://github.com/erivobd/next-ai-agent/actions/workflows/render-video.yml';

export const RenderPanel: React.FC<RenderPanelProps> = ({
  aspectRatio,
  loomText,
}) => {
  const handleDownloadLoom = () => {
    const blob = new Blob([loomText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'loom.txt';
    a.click();
    URL.revokeObjectURL(url);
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

      <p className="text-xs text-[#8BA89E] leading-relaxed">
        GitHub Actions workflow খুলবে। স্বয়ংক্রিয় ফাইল আপলোড ও রেন্ডার ব্রিজ Phase 2-তে যুক্ত হবে।
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <a
          href={RENDER_WORKFLOW_URL}
          target="_blank"
          rel="noreferrer"
          className="glow-lime inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#D9F91A] text-[#061A14] text-xs font-black"
        >
          <ExternalLink className="w-3.5 h-3.5" /> GitHub-এ MP4 রেন্ডার
        </a>
        <button
          type="button"
          onClick={handleDownloadLoom}
          className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#061A14] hover:bg-[#0F2F25] border border-[#1E5342] text-white text-xs font-bold transition"
        >
          <Download className="w-3.5 h-3.5 text-[#D9F91A]" /> loom.txt ডাউনলোড
        </button>
      </div>
    </div>
  );
};
