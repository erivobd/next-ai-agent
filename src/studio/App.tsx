import React, { useMemo, useState } from 'react';
import { Player } from '@remotion/player';
import {
  AlertCircle,
  Check,
  Copy,
  Film,
  Shuffle,
  Sparkles,
  Upload,
} from 'lucide-react';
import { parseLoomBundle } from '../parser/loomParser';
import { buildDirectorPrompt } from '../prompt/directorPrompt';
import { MainVideo } from '../remotion/MainVideo';
import { EDITING_STYLES } from '../remotion/styles/registry';
import { RenderPanel } from './RenderPanel';

const INITIAL_DEMO_LOOM = `@SRT
0.000 0.450 সকালে
0.450 0.920 ঘুম
0.920 1.380 থেকে
1.380 1.850 উঠতে
1.850 2.350 পারেন
2.350 2.900 না?
3.200 3.700 এর
3.700 4.200 ফলে
4.200 4.800 সময়
4.800 5.300 নষ্ট
5.300 5.750 হয়,
5.900 6.500 শরীর
6.500 7.100 ক্লান্ত
7.100 7.600 লাগে।
7.900 8.500 ৭০
8.500 9.100 শতাংশ
9.100 9.650 মানুষ
9.650 10.200 ফোন
10.200 10.700 হাতে
10.700 11.400 ঘুমান।
11.700 12.250 তাই
12.250 12.800 রাতে
12.800 13.400 ফোন
13.400 14.000 দূরে
14.000 14.700 রাখুন।
@ENDSRT
@LOOM v1 #prj:DEMO
S1 00:00.0-00:03.1 X401 kicker="আজকের বিষয়" title="সকালে *উঠতে* পারেন না?" stamp="সত্যি ঘটনা"
@ALT S1 X415 kicker="সত্যি কথা" title="সকালে *উঠতে* কষ্ট হয়?"
S2 00:03.1-00:07.7 X448 title="এতে *কী হয়*?" items=["clock:সময় নষ্ট@0.9","battery-low:শরীর ক্লান্ত@2.8"]
@ALT S2 X451 wrong="রাত জাগা" right="আগে ঘুম"
S3 00:07.7-00:11.6 X427 value=70 label="মানুষ ফোন হাতে ঘুমান"
@ALT S3 X421 value="৭০%" label="মানুষ ফোন হাতে ঘুমান" sub="গবেষণার তথ্য"
S4 00:11.6-00:15.0 X496 title="ফোন *দূরে* রাখুন" label="টিপস" icon="smartphone"
@ALT S4 X498 title="আরও *টিপস* পেতে" button="ফলো করুন"
@END`;

export const App: React.FC = () => {
  const [loomText, setLoomText] = useState<string>(INITIAL_DEMO_LOOM);
  const [styleId, setStyleId] = useState<string>(EDITING_STYLES[0].id);
  const [aspect, setAspect] = useState<'9:16' | '16:9'>('9:16');
  const [altMap, setAltMap] = useState<Record<string, boolean>>({});
  const [audioUrl, setAudioUrl] = useState<string>('');
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioName, setAudioName] = useState<string>('');
  const [audioDuration, setAudioDuration] = useState<number>(15.0);
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);

  const parsed = useMemo(() => parseLoomBundle(loomText), [loomText]);

  const activeProject = useMemo(
    () => ({
      ...parsed,
      scenes: parsed.scenes.map((s) => ({
        ...s,
        useAlt: Boolean(altMap[s.id]),
      })),
    }),
    [parsed, altMap]
  );

  const fps = 30;
  const durationInFrames = Math.max(30, Math.ceil(activeProject.durationSec * fps));
  const compWidth = aspect === '16:9' ? 1920 : 1080;
  const compHeight = aspect === '16:9' ? 1080 : 1920;

  const handleAudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAudioFile(file);
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    const url = URL.createObjectURL(file);
    setAudioUrl(url);
    setAudioName(file.name);

    const probe = new Audio(url);
    probe.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(probe.duration) && probe.duration > 0) {
        setAudioDuration(probe.duration);
      }
    });
  };

  const handleCopyPrompt = async () => {
    const selectedStyleName = EDITING_STYLES.find((s) => s.id === styleId)?.name || 'Poster Collage';
    const prompt = buildDirectorPrompt(audioDuration, parsed.projectId || 'MS01', selectedStyleName);
    await navigator.clipboard.writeText(prompt);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 2000);
  };

  const toggleSceneAlt = (sceneId: string) => {
    setAltMap((prev) => ({ ...prev, [sceneId]: !prev[sceneId] }));
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      {/* Header */}
      <header className="border-b border-zinc-800 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-zinc-900/70">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-red-600 flex items-center justify-center shadow">
            <Film className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight">Motion Studio</h1>
            <p className="text-xs text-zinc-400">GitHub-Powered AI Motion Graphics Engine</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Style Selector */}
          <select
            value={styleId}
            onChange={(e) => setStyleId(e.target.value)}
            className="bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-1.5 text-sm font-medium focus:outline-none focus:border-yellow-400"
          >
            {EDITING_STYLES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.badge})
              </option>
            ))}
          </select>

          {/* Aspect Toggle */}
          <div className="flex rounded-lg overflow-hidden border border-zinc-700 text-xs font-bold">
            <button
              onClick={() => setAspect('9:16')}
              className={`px-3 py-1.5 ${aspect === '9:16' ? 'bg-yellow-400 text-zinc-950' : 'bg-zinc-900 text-zinc-300'}`}
            >
              9:16 Shorts
            </button>
            <button
              onClick={() => setAspect('16:9')}
              className={`px-3 py-1.5 ${aspect === '16:9' ? 'bg-yellow-400 text-zinc-950' : 'bg-zinc-900 text-zinc-300'}`}
            >
              16:9 YouTube
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 p-5 max-w-[1600px] w-full mx-auto">
        {/* Left Panel: Audio + Prompt + LOOM Code */}
        <section className="lg:col-span-5 flex flex-col gap-4">
          {/* Step A: Audio & Prompt */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-yellow-400 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" /> ১. অডিও ও AI প্রম্পট
              </h2>
              <span className="text-xs text-zinc-400">
                দৈর্ঘ্য: {audioDuration.toFixed(1)}s
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="cursor-pointer inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold border border-zinc-700">
                <Upload className="w-4 h-4" />
                {audioName ? audioName : 'ভয়েস-ওভার আপলোড (MP3/WAV)'}
                <input type="file" accept="audio/*" onChange={handleAudioUpload} className="hidden" />
              </label>

              <button
                onClick={handleCopyPrompt}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-zinc-950 text-xs font-bold"
              >
                {copiedPrompt ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedPrompt ? 'কপি হয়েছে!' : 'AI ডিরেক্টর প্রম্পট কপি'}
              </button>
            </div>
          </div>

          {/* Step B: Paste LOOM Code */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex-1 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-zinc-200">২. @SRT + @LOOM কোড পেস্ট করো</h2>
              <span className="text-xs text-zinc-400">
                {activeProject.scenes.length} সিন • {activeProject.words.length} শব্দ
              </span>
            </div>

            <textarea
              value={loomText}
              onChange={(e) => setLoomText(e.target.value)}
              spellCheck={false}
              className="w-full flex-1 min-h-[280px] bg-zinc-950 border border-zinc-800 rounded-lg p-3 font-mono text-xs text-zinc-200 focus:outline-none focus:border-yellow-400 resize-y"
              placeholder="AI থেকে পাওয়া @SRT ... @LOOM ... @END কোড এখানে পেস্ট করো"
            />

            {parsed.errors.length > 0 && (
              <div className="bg-red-950/60 border border-red-800 rounded-lg p-2.5 text-xs text-red-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>{parsed.errors.join(' | ')}</div>
              </div>
            )}

            {parsed.needs.length > 0 && (
              <div className="bg-amber-950/50 border border-amber-700 rounded-lg p-2.5 text-xs text-amber-200">
                <div className="font-bold mb-1">প্রয়োজনীয় অ্যাসেট (@NEED):</div>
                <ul className="list-disc pl-4 space-y-0.5">
                  {parsed.needs.map((n, i) => (
                    <li key={i}>
                      [{n.kind}] {n.target} — {n.description}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>

        {/* Center Panel: Live Remotion Player */}
        <section className="lg:col-span-4 flex flex-col items-center justify-start gap-3">
          <div
            className="w-full bg-zinc-900 border border-zinc-800 rounded-xl p-3 flex items-center justify-center"
            style={{ minHeight: aspect === '9:16' ? 540 : 340 }}
          >
            <div
              style={{
                width: '100%',
                maxWidth: aspect === '9:16' ? 320 : 640,
                aspectRatio: aspect === '9:16' ? '9 / 16' : '16 / 9',
                borderRadius: 12,
                overflow: 'hidden',
                border: '2px solid #27272a',
              }}
            >
              <Player
                component={MainVideo}
                inputProps={{
                  project: activeProject,
                  styleId,
                  audioSrc: audioUrl || undefined,
                }}
                durationInFrames={durationInFrames}
                compositionWidth={compWidth}
                compositionHeight={compHeight}
                fps={fps}
                controls
                style={{ width: '100%', height: '100%' }}
              />
            </div>
          </div>
        </section>

        {/* Right Panel: Scene List + Randomize (@ALT) */}
        <section className="lg:col-span-3 bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col gap-3">
          <h2 className="text-sm font-bold text-zinc-200">৩. সিন কন্ট্রোল ও Randomize</h2>
          <div className="space-y-2.5 overflow-y-auto max-h-[560px] pr-1">
            {activeProject.scenes.map((scene) => {
              const activeId = scene.useAlt && scene.alt ? scene.alt.templateId : scene.templateId;
              return (
                <div
                  key={scene.id}
                  className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-yellow-400">
                      {scene.id} • {activeId}
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      {scene.startSec.toFixed(1)}s – {scene.endSec.toFixed(1)}s
                    </span>
                  </div>

                  {scene.alt && (
                    <button
                      onClick={() => toggleSceneAlt(scene.id)}
                      className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-bold border transition ${scene.useAlt ? 'bg-red-600 border-red-500 text-white' : 'bg-zinc-900 border-zinc-700 text-zinc-200 hover:bg-zinc-800'}`}
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      {scene.useAlt
                        ? `ALT চালু (${scene.alt.templateId})`
                        : `Randomize → ${scene.alt.templateId}`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <RenderPanel
            projectId={activeProject.projectId}
            styleId={styleId}
            aspectRatio={aspect}
            loomText={loomText}
            audioFile={audioFile}
          />
        </section>
      </main>
    </div>
  );
};
