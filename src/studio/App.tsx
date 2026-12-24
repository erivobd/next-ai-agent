import React, { useMemo, useState } from 'react';
import { Player } from '@remotion/player';
import {
  AlertCircle, ArrowRight, Check, ClipboardPaste, Copy, ExternalLink, Film,
  Home, Monitor, Palette, PlayCircle, Shuffle, Smartphone, Sparkles, Trash2, Upload,
} from 'lucide-react';
import { STUDIO_CONFIG } from '../config/studioConfig';
import { parseLoomBundle } from '../parser/loomParser';
import { buildDirectorPrompt } from '../prompt/directorPrompt';
import { MainVideo } from '../remotion/MainVideo';
import { EDITING_STYLES } from '../remotion/styles/registry';
import { RenderPanel } from './RenderPanel';
import { StyleGallery } from './StyleGallery';
import { UpdateBanner } from './UpdateBanner';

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

type AppTab = 'home' | 'styles' | 'create' | 'editor';
type CreateSubTab = 'prompt' | 'paste';
type AiTarget = 'aistudio' | 'gemini' | 'claude' | 'chatgpt';

const AI_TARGETS: { id: AiTarget; name: string; sub: string; url: string }[] = [
  { id: 'aistudio', name: 'AI Studio', sub: 'নির্ভুল, লিমিট বেশি', url: 'https://aistudio.google.com/' },
  { id: 'gemini', name: 'Gemini', sub: 'দ্রুত আর সহজ', url: 'https://gemini.google.com/' },
  { id: 'claude', name: 'Claude', sub: 'স্ক্রিপ্টে দারুণ', url: 'https://claude.ai/' },
  { id: 'chatgpt', name: 'ChatGPT', sub: 'স্ক্রিপ্ট থাকলে চলে', url: 'https://chatgpt.com/' },
];

export const App: React.FC = () => {
  const [tab, setTab] = useState<AppTab>('home');
  const [createSubTab, setCreateSubTab] = useState<CreateSubTab>('prompt');
  const [loomText, setLoomText] = useState(INITIAL_DEMO_LOOM);
  const [scriptHint, setScriptHint] = useState('');
  const [styleId, setStyleId] = useState<string>(EDITING_STYLES[0].id);
  const [aspect, setAspect] = useState<'9:16' | '16:9'>('9:16');
  const [pacing, setPacing] = useState<'normal' | 'fast' | 'caption'>('normal');
  const [aiTarget, setAiTarget] = useState<AiTarget>('aistudio');
  const [altMap, setAltMap] = useState<Record<string, boolean>>({});
  const [audioUrl, setAudioUrl] = useState('');
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioName, setAudioName] = useState('');
  const [audioDuration, setAudioDuration] = useState(15);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const selectedStyle = useMemo(
    () => EDITING_STYLES.find((style) => style.id === styleId) || EDITING_STYLES[0],
    [styleId],
  );
  const parsed = useMemo(() => parseLoomBundle(loomText), [loomText]);
  const activeProject = useMemo(
    () => ({ ...parsed, scenes: parsed.scenes.map((scene) => ({ ...scene, useAlt: Boolean(altMap[scene.id]) })) }),
    [parsed, altMap],
  );
  const fps = 30;
  const durationInFrames = Math.max(30, Math.ceil(activeProject.durationSec * fps));
  const compWidth = aspect === '16:9' ? 1920 : 1080;
  const compHeight = aspect === '16:9' ? 1080 : 1920;

  const handleAudioUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    const url = URL.createObjectURL(file);
    setAudioUrl(url);
    setAudioFile(file);
    setAudioName(file.name);
    const probe = new Audio(url);
    probe.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(probe.duration) && probe.duration > 0) setAudioDuration(probe.duration);
    });
  };

  const getFullPrompt = () => {
    const base = buildDirectorPrompt(audioDuration, parsed.projectId || 'MS01', selectedStyle.name);
    return base + (scriptHint.trim() ? `\n\nUSER SCRIPT REFERENCE:\n${scriptHint.trim()}` : '');
  };

  const handleCopyPrompt = async (openAi = false) => {
    try {
      await navigator.clipboard.writeText(getFullPrompt());
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 2200);
      if (openAi) {
        const target = AI_TARGETS.find((item) => item.id === aiTarget);
        if (target) window.open(target.url, '_blank', 'noopener,noreferrer');
      }
    } catch {
      setCopiedPrompt(false);
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      const value = await navigator.clipboard.readText();
      if (value) setLoomText(value);
    } catch {
      // Clipboard permission may require manual paste.
    }
  };

  const toggleSceneAlt = (sceneId: string) => {
    setAltMap((previous) => ({ ...previous, [sceneId]: !previous[sceneId] }));
  };

  const navItems = [
    { id: 'home' as const, label: 'হোম', icon: Home },
    { id: 'styles' as const, label: 'স্টাইল', icon: Palette },
    { id: 'create' as const, label: 'ক্রিয়েট', icon: Sparkles },
    { id: 'editor' as const, label: 'এডিটর', icon: PlayCircle },
  ];
  const panel = 'rounded-2xl bg-[#0A241C] border border-[#163D31] p-4 space-y-3';
  const primary = 'glow-lime tap-scale inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[#D9F91A] text-[#061A14] text-sm font-black';

  return (
    <div className="min-h-screen bg-[#061A14] text-white flex flex-col">
      <header
        className="sticky top-0 z-30 border-b border-[#14392E] bg-[#061A14]/95 backdrop-blur px-4"
        style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))', paddingBottom: '0.75rem' }}
      >
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#D9F91A] text-[#061A14] flex items-center justify-center shadow">
              <Film className="w-4 h-4 stroke-[2.6]" />
            </div>
            <div>
              <div className="font-black text-base leading-none tracking-tight">
                Motion<span className="text-[#D9F91A]">Studio</span>
              </div>
              <div className="text-[10px] text-[#7DA094] font-semibold mt-0.5">
                v{STUDIO_CONFIG.appVersion} · {selectedStyle.name}
              </div>
            </div>
          </div>
          <div className="flex rounded-full overflow-hidden border border-[#1B4A3B] bg-[#0A241C] p-0.5 text-[11px] font-bold">
            <button type="button" onClick={() => setAspect('9:16')} className={`px-2.5 py-1 rounded-full transition ${aspect === '9:16' ? 'bg-[#D9F91A] text-[#061A14]' : 'text-[#8BA89E]'}`}>9:16</button>
            <button type="button" onClick={() => setAspect('16:9')} className={`px-2.5 py-1 rounded-full transition ${aspect === '16:9' ? 'bg-[#D9F91A] text-[#061A14]' : 'text-[#8BA89E]'}`}>16:9</button>
          </div>
        </div>
      </header>

      <UpdateBanner />

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 pt-4 pb-28">
        {tab === 'home' && (
          <div key="home" className="space-y-4 animate-step">
            <section className="rounded-3xl bg-gradient-to-br from-[#0E3529] via-[#0A241C] to-[#071C15] border border-[#1B4C3C] p-5 space-y-4 shadow-lg">
              <div>
                <div className="text-xs font-bold text-[#D9F91A]">স্বাগতম স্টুডিওতে</div>
                <h1 className="text-2xl font-black mt-1">নতুন ভিডিও বানাও</h1>
                <p className="text-xs text-[#9BBAB0] mt-1 leading-relaxed">ভয়েস-ওভার দাও, স্টাইল বাছো, আর AI দিয়ে প্রফেশনাল অ্যানিমেটেড ভিডিও তৈরি করো।</p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button type="button" onClick={() => setTab('create')} className={primary}>শুরু করো <ArrowRight className="w-4 h-4" /></button>
                <button type="button" onClick={() => setTab('editor')} className="tap-scale inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[#061A14]/80 border border-[#1E5342] text-xs font-bold"><PlayCircle className="w-4 h-4 text-[#D9F91A]" /> লাইভ ডেমো দেখো</button>
              </div>
            </section>
            <section className={panel}>
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">ভয়েস-ওভার অডিও</h2>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#113429] text-[#D9F91A]">{audioDuration.toFixed(1)}s</span>
              </div>
              <label className="tap-scale cursor-pointer flex items-center gap-3.5 rounded-2xl border border-dashed border-[#245A49] bg-[#071D16] p-4">
                <span className="w-11 h-11 rounded-2xl bg-[#D9F91A] text-[#061A14] flex items-center justify-center shrink-0"><Upload className="w-5 h-5" /></span>
                <span className="min-w-0"><span className="block text-sm font-bold truncate">{audioName || 'অডিও ফাইল সিলেক্ট করো'}</span><span className="text-[11px] text-[#8BA89E]">MP3, WAV, M4A সাপোর্টেড</span></span>
                <input type="file" accept="audio/*" onChange={handleAudioUpload} className="hidden" />
              </label>
            </section>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setAspect(aspect === '9:16' ? '16:9' : '9:16')} className="tap-scale rounded-2xl bg-[#0A241C] border border-[#163D31] p-4 text-left space-y-1.5">
                {aspect === '9:16' ? <Smartphone className="w-5 h-5 text-[#D9F91A]" /> : <Monitor className="w-5 h-5 text-[#D9F91A]" />}
                <div className="text-xs font-bold">{aspect === '9:16' ? 'Reels / Shorts' : 'YouTube'}</div><div className="text-[11px] text-[#8BA89E]">{aspect} ফরম্যাট</div>
              </button>
              <button type="button" onClick={() => setTab('styles')} className="tap-scale rounded-2xl bg-[#0A241C] border border-[#163D31] p-4 text-left space-y-1.5">
                <Palette className="w-5 h-5 text-[#D9F91A]" /><div className="text-xs font-bold truncate">{selectedStyle.name}</div><div className="text-[11px] text-[#D9F91A]">{EDITING_STYLES.length}টি স্টাইল বদলাও →</div>
              </button>
            </div>
            <section className={panel}>
              <div className="flex items-center justify-between"><h2 className="text-sm font-bold">স্ক্রিপ্ট (ঐচ্ছিক)</h2><span className="text-[10px] px-2 py-0.5 rounded-full bg-[#12352A] text-[#9BBAB0]">AI-এর সুবিধার জন্য</span></div>
              <textarea value={scriptHint} onChange={(event) => setScriptHint(event.target.value)} rows={3} placeholder="ভয়েসে যা বলা হয়েছে এখানে পেস্ট করতে পারো..." className="w-full rounded-xl bg-[#061A14] border border-[#163D31] p-3 text-xs text-white placeholder-[#5C7C72] focus:outline-none focus:border-[#D9F91A]" />
            </section>
          </div>
        )}

        {tab === 'styles' && (
          <div key="styles" className="space-y-4 animate-step">
            <div className="flex items-end justify-between"><div><h1 className="text-xl font-black">এডিটিং স্টাইল বাছো</h1><p className="text-xs text-[#8BA89E] mt-0.5">ভিজ্যুয়াল দেখে ট্যাপ করো, সাথে সাথে প্রিভিউ বদলে যাবে</p></div><span className="text-[11px] font-bold text-[#D9F91A]">{EDITING_STYLES.length}টি প্রো লুক</span></div>
            <StyleGallery selectedId={styleId} onSelect={setStyleId} layout="grid" />
            <section className={panel}>
              <div className="text-xs font-bold text-[#9BBAB0]">অ্যানিমেশনের গতি</div>
              <div className="grid grid-cols-3 gap-2">
                {[{ id: 'normal', label: 'সাধারণ' }, { id: 'fast', label: 'বেশি অ্যানিমেটেড' }, { id: 'caption', label: 'ক্যাপশন ফোকাস' }].map((item) => (
                  <button key={item.id} type="button" onClick={() => setPacing(item.id as typeof pacing)} className={`tap-scale rounded-xl py-2.5 px-2 text-xs font-bold border ${pacing === item.id ? 'border-[#D9F91A] bg-[#0F2F25] text-[#D9F91A]' : 'border-[#163D31] bg-[#061A14] text-[#8BA89E]'}`}>{item.label}</button>
                ))}
              </div>
            </section>
          </div>
        )}

        {tab === 'create' && (
          <div key="create" className="space-y-4 animate-step">
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#0A241C] border border-[#163D31] p-1.5">
              <button type="button" onClick={() => setCreateSubTab('prompt')} className={`py-2 rounded-xl text-xs font-black transition ${createSubTab === 'prompt' ? 'bg-[#D9F91A] text-[#061A14]' : 'text-[#8BA89E]'}`}>১. AI প্রম্পট কপি</button>
              <button type="button" onClick={() => setCreateSubTab('paste')} className={`py-2 rounded-xl text-xs font-black transition ${createSubTab === 'paste' ? 'bg-[#D9F91A] text-[#061A14]' : 'text-[#8BA89E]'}`}>২. AI উত্তর পেস্ট</button>
            </div>
            {createSubTab === 'prompt' ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2.5">{AI_TARGETS.map((ai) => <button key={ai.id} type="button" onClick={() => setAiTarget(ai.id)} className={`tap-scale rounded-2xl p-3.5 border text-left ${aiTarget === ai.id ? 'border-[#D9F91A] bg-[#0F2F25]' : 'border-[#163D31] bg-[#0A241C]'}`}><div className="text-sm font-black">{ai.name}</div><div className="text-[11px] text-[#8BA89E] mt-0.5">{ai.sub}</div></button>)}</div>
                <section className={panel}>
                  <p className="text-xs text-[#9BBAB0] leading-relaxed">বাটনে চাপলে প্রম্পট কপি হয়ে <strong className="text-white">{AI_TARGETS.find((item) => item.id === aiTarget)?.name}</strong> খুলবে। সেখানে প্রম্পট ও অডিও পাঠিয়ে উত্তরটা কপি করে আনো।</p>
                  <button type="button" onClick={() => handleCopyPrompt(true)} className={primary + ' w-full'}>{copiedPrompt ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}{copiedPrompt ? 'প্রম্পট কপি হয়েছে!' : `কপি করো ও ${AI_TARGETS.find((item) => item.id === aiTarget)?.name} খোলো`}<ExternalLink className="w-4 h-4" /></button>
                  <div className="flex items-center justify-between pt-1"><button type="button" onClick={() => handleCopyPrompt(false)} className="text-xs font-bold text-[#8BA89E]">শুধু প্রম্পট কপি করো</button><button type="button" onClick={() => setCreateSubTab('paste')} className="text-xs font-bold text-[#D9F91A]">উত্তর পেয়েছি →</button></div>
                </section>
              </div>
            ) : (
              <div className="space-y-3">
                {parsed.errors.length > 0 ? <div className="rounded-2xl bg-[#241315] border border-red-800/70 p-3.5 flex items-start gap-2.5 text-xs text-red-200"><AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" /><span>সঠিক @LOOM কোড পাওয়া যায়নি। AI-এর পুরো কোড ব্লকটা পেস্ট করো।</span></div> : <div className="rounded-2xl bg-[#0D2E22] border border-[#1F6348] p-3.5 flex items-center justify-between text-xs font-bold text-[#D9F91A]"><span className="inline-flex items-center gap-1.5"><Check className="w-4 h-4" /> {activeProject.scenes.length} সিন · {activeProject.words.length} শব্দ রেডি</span><button type="button" onClick={() => setTab('editor')} className="px-3 py-1 rounded-full bg-[#D9F91A] text-[#061A14] font-black">ভিডিও দেখো →</button></div>}
                <section className={panel}>
                  <div className="flex items-center justify-between text-xs font-bold"><span className="text-[#8BA89E]">AI কোড বক্স</span><div className="flex items-center gap-3"><button type="button" onClick={handlePasteFromClipboard} className="inline-flex items-center gap-1 text-[#D9F91A]"><ClipboardPaste className="w-3.5 h-3.5" /> পেস্ট</button><button type="button" onClick={() => setLoomText('')} className="inline-flex items-center gap-1 text-[#8BA89E]"><Trash2 className="w-3.5 h-3.5" /> মুছো</button></div></div>
                  <textarea value={loomText} onChange={(event) => setLoomText(event.target.value)} spellCheck={false} rows={10} placeholder="@SRT ... @LOOM ... @END কোড এখানে পেস্ট করো" className="w-full rounded-xl bg-[#061A14] border border-[#1E5342] focus:border-[#D9F91A] p-3 font-mono text-xs text-white focus:outline-none" />
                </section>
              </div>
            )}
          </div>
        )}

        {tab === 'editor' && (
          <div key="editor" className="space-y-4 animate-step">
            <section className="rounded-3xl bg-[#0A241C] border border-[#163D31] p-3.5 flex flex-col items-center gap-3">
              <div style={{ width: '100%', maxWidth: aspect === '9:16' ? 280 : 640, aspectRatio: aspect === '9:16' ? '9 / 16' : '16 / 9', borderRadius: 16, overflow: 'hidden', border: '2px solid #1E5342' }}>
                <Player component={MainVideo} inputProps={{ project: activeProject, styleId, audioSrc: audioUrl || undefined }} durationInFrames={durationInFrames} compositionWidth={compWidth} compositionHeight={compHeight} fps={fps} controls style={{ width: '100%', height: '100%' }} />
              </div>
              <StyleGallery layout="strip" selectedId={styleId} onSelect={setStyleId} />
            </section>
            <section className={panel}>
              <div className="flex items-center justify-between"><h2 className="text-sm font-bold text-[#D9F91A]">সিন টাইমলাইন ও Randomize</h2><span className="text-xs text-[#8BA89E]">{activeProject.scenes.length} সিন</span></div>
              <div className="space-y-2">{activeProject.scenes.map((scene) => {
                const activeId = scene.useAlt && scene.alt ? scene.alt.templateId : scene.templateId;
                return <div key={scene.id} className="rounded-xl bg-[#061A14] border border-[#14392E] p-3 flex items-center justify-between gap-2"><div><div className="text-xs font-bold text-white">{scene.id} · <span className="text-[#D9F91A]">{activeId}</span></div><div className="text-[11px] text-[#8BA89E]">{scene.startSec.toFixed(1)}s – {scene.endSec.toFixed(1)}s</div></div>{scene.alt && <button type="button" onClick={() => toggleSceneAlt(scene.id)} className={`tap-scale inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-bold border ${scene.useAlt ? 'bg-[#D9F91A] text-[#061A14] border-[#D9F91A]' : 'bg-[#0A241C] text-[#9BBAB0] border-[#1E5342]'}`}><Shuffle className="w-3 h-3" />{scene.useAlt ? 'ALT চালু' : `Random → ${scene.alt.templateId}`}</button>}</div>;
              })}</div>
            </section>
            <RenderPanel projectId={activeProject.projectId} styleId={styleId} aspectRatio={aspect} loomText={loomText} audioFile={audioFile} />
          </div>
        )}
      </main>

      <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#163D31] bg-[#061A14]/95 backdrop-blur-md" style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}>
        <div className="max-w-3xl mx-auto grid grid-cols-4 pt-2 px-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return <button key={item.id} type="button" onClick={() => setTab(item.id)} className="tap-scale flex flex-col items-center justify-center gap-1 py-1">
              <span className={`px-4 py-1 rounded-full transition-all ${active ? 'bg-[#D9F91A]/20 text-[#D9F91A]' : 'text-[#7DA094]'}`}><Icon className="w-5 h-5" /></span>
              <span className={`text-[11px] font-bold ${active ? 'text-[#D9F91A]' : 'text-[#7DA094]'}`}>{item.label}</span>
            </button>;
          })}
        </div>
      </nav>
    </div>
  );
};
