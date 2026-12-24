import React,{useMemo,useState} from 'react';
import {Player} from '@remotion/player';
import {AlertCircle,ArrowLeft,ArrowRight,Check,ClipboardPaste,Copy,ExternalLink,Film,Monitor,Shuffle,Smartphone,Sparkles,Trash2,Upload} from 'lucide-react';
import {parseLoomBundle} from '../parser/loomParser';
import {buildDirectorPrompt} from '../prompt/directorPrompt';
import {MainVideo} from '../remotion/MainVideo';
import {EDITING_STYLES} from '../remotion/styles/registry';
import {RenderPanel} from './RenderPanel';
import {UpdateBanner} from './UpdateBanner';
import {StyleGallery} from './StyleGallery';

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
type WizardStep=1|2|3|4;
type AiTarget='aistudio'|'gemini'|'claude'|'chatgpt';
const AI_TARGETS:{id:AiTarget;name:string;sub:string;url:string}[]=[
{id:'aistudio',name:'AI Studio',sub:'নির্ভুল, লিমিট বেশি',url:'https://aistudio.google.com/'},
{id:'gemini',name:'Gemini',sub:'দ্রুত আর সহজ',url:'https://gemini.google.com/'},
{id:'claude',name:'Claude',sub:'স্ক্রিপ্টে দারুণ',url:'https://claude.ai/'},
{id:'chatgpt',name:'ChatGPT',sub:'স্ক্রিপ্ট থাকলে চলে',url:'https://chatgpt.com/'}];
export const App:React.FC=()=>{
const [step,setStep]=useState<WizardStep>(1);
const [loomText,setLoomText]=useState(INITIAL_DEMO_LOOM);
const [scriptHint,setScriptHint]=useState('');
const [styleId,setStyleId]=useState(EDITING_STYLES[0].id);
const [showStylePicker,setShowStylePicker]=useState(true);
const [aspect,setAspect]=useState<'9:16'|'16:9'>('9:16');
const [aiTarget,setAiTarget]=useState<AiTarget>('aistudio');
const [altMap,setAltMap]=useState<Record<string,boolean>>({});
const [audioUrl,setAudioUrl]=useState('');
const [audioFile,setAudioFile]=useState<File|null>(null);
const [audioName,setAudioName]=useState('');
const [audioDuration,setAudioDuration]=useState(15);
const [copiedPrompt,setCopiedPrompt]=useState(false);
const selectedStyle=useMemo(()=>EDITING_STYLES.find(s=>s.id===styleId)||EDITING_STYLES[0],[styleId]);
const parsed=useMemo(()=>parseLoomBundle(loomText),[loomText]);
const activeProject=useMemo(()=>({...parsed,scenes:parsed.scenes.map(s=>({...s,useAlt:Boolean(altMap[s.id])}))}),[parsed,altMap]);
const fps=30;
const durationInFrames=Math.max(30,Math.ceil(activeProject.durationSec*fps));
const compWidth=aspect==='16:9'?1920:1080,compHeight=aspect==='16:9'?1080:1920;
const handleAudioUpload=(e:React.ChangeEvent<HTMLInputElement>)=>{const file=e.target.files?.[0];if(!file)return;if(audioUrl)URL.revokeObjectURL(audioUrl);const url=URL.createObjectURL(file);setAudioUrl(url);setAudioFile(file);setAudioName(file.name);const probe=new Audio(url);probe.addEventListener('loadedmetadata',()=>{if(Number.isFinite(probe.duration)&&probe.duration>0)setAudioDuration(probe.duration)})};
const getFullPrompt=()=>buildDirectorPrompt(audioDuration,parsed.projectId||'MS01',selectedStyle.name)+(scriptHint.trim()?'\n\nUSER SCRIPT REFERENCE:\n'+scriptHint.trim():'');
const handleCopyPrompt=async(openAi=false)=>{try{await navigator.clipboard.writeText(getFullPrompt());setCopiedPrompt(true);window.setTimeout(()=>setCopiedPrompt(false),2200);if(openAi){const target=AI_TARGETS.find(a=>a.id===aiTarget);if(target)window.open(target.url,'_blank','noopener,noreferrer')}}catch{setCopiedPrompt(false)}};
const handlePasteFromClipboard=async()=>{try{const value=await navigator.clipboard.readText();if(value)setLoomText(value)}catch{/* Clipboard permission may require manual paste */}};
const toggleSceneAlt=(id:string)=>setAltMap(prev=>({...prev,[id]:!prev[id]}));
const steps:{id:WizardStep;label:string}[]=[{id:1,label:'ভয়েস'},{id:2,label:'অ্যানিমেশন'},{id:3,label:'AI-এর উত্তর'},{id:4,label:'এডিট'}];
const button='glow-lime inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#D9F91A] hover:bg-[#c8e816] text-[#061A14] font-black text-sm disabled:opacity-40';
const panel='rounded-2xl bg-[#0A241C] border border-[#163D31] p-5';
return <div className="min-h-screen bg-[#061A14] text-white flex flex-col">
<header className="sticky top-0 z-30 border-b border-[#14392E] bg-[#061A14]/95 backdrop-blur px-4 py-3"><div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3"><button type="button" onClick={()=>setStep(1)} className="flex items-center gap-2"><span className="w-8 h-8 rounded-lg bg-[#D9F91A] text-[#061A14] flex items-center justify-center"><Film className="w-4 h-4"/></span><span className="font-black">Motion<span className="text-[#D9F91A]">Studio</span></span></button><nav className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">{steps.map(s=><button key={s.id} type="button" onClick={()=>setStep(s.id)} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 ${step===s.id?'bg-white text-[#061A14]':step>s.id?'bg-[#0E3126] text-[#D9F91A] border border-[#1E5342]':'bg-[#09221B] text-[#7DA094] border border-[#14392E]'}`}><span className="w-4 h-4 rounded-full bg-[#14392E] flex items-center justify-center text-[10px]">{step>s.id?'✓':s.id}</span>{s.label}</button>)}</nav></div></header>
<UpdateBanner />
<main className="flex-1 w-full max-w-5xl mx-auto px-4 py-6">
{step===1&&<div key={step} className="space-y-5 animate-step"><div className="flex flex-wrap items-end justify-between"><div><h1 className="text-2xl font-black">নতুন ভিডিও</h1><p className="text-sm text-[#8BA89E]">ভয়েস দাও, সাইজ আর স্টাইল বাছো। বাকিটা AI সাজিয়ে দেবে।</p></div><button onClick={()=>setStep(4)} className="text-xs font-bold text-[#D9F91A]">ডেমো দিয়ে সরাসরি এডিটর দেখো →</button></div>
<section className={panel}><div className="flex justify-between"><div><h2 className="font-bold">ভয়েস-ওভার</h2><p className="text-xs text-[#8BA89E]">MP3, WAV, M4A</p></div><span className="text-xs text-[#D9F91A]">{audioDuration.toFixed(1)} সেকেন্ড</span></div><label className="mt-4 cursor-pointer flex flex-col items-center gap-2 rounded-xl border border-dashed border-[#245A49] bg-[#071D16] py-7"><Upload/><b className="text-sm">{audioName||'অডিও ফাইল আপলোড করো'}</b><span className="text-xs text-[#8BA89E]">ফাইল বাছাই করতে ট্যাপ করো</span><input type="file" accept="audio/*" onChange={handleAudioUpload} className="hidden"/></label></section>
<section className={panel}><h2 className="font-bold mb-2">স্ক্রিপ্ট রেফারেন্স <span className="text-xs text-[#8BA89E]">ঐচ্ছিক</span></h2><textarea value={scriptHint} onChange={e=>setScriptHint(e.target.value)} rows={3} placeholder="ভয়েসে যা বলা হয়েছে এখানে পেস্ট করো..." className="w-full rounded-xl bg-[#061A14] border border-[#163D31] p-3 text-sm focus:outline-none focus:border-[#D9F91A]"/></section>
<section className={panel}><h2 className="font-bold mb-3">ভিডিও ফরম্যাট</h2><div className="grid grid-cols-2 gap-3">{([{v:'9:16',label:'Reels / Shorts',sub:'Vertical',Icon:Smartphone},{v:'16:9',label:'YouTube',sub:'Landscape',Icon:Monitor}] as const).map(x=><button key={x.v} onClick={()=>setAspect(x.v)} className={`rounded-xl p-4 border text-left ${aspect===x.v?'border-[#D9F91A] bg-[#0F2F25]':'border-[#163D31] bg-[#071D16]'}`}><x.Icon className="text-[#D9F91A] mb-2"/><b className="block text-sm">{x.label}</b><span className="text-xs text-[#8BA89E]">{x.sub} · {x.v}</span></button>)}</div></section>
<section className={panel}><div className="flex items-center justify-between"><div><h2 className="font-bold flex gap-2"><Sparkles className="text-[#D9F91A]"/> ভিডিওর ভিজ্যুয়াল স্টাইল</h2><p className="text-xs text-[#8BA89E]">{selectedStyle.name} · ১০টি প্রো স্টাইল</p></div><button onClick={()=>setShowStylePicker(v=>!v)} className="text-xs text-[#D9F91A] font-bold">{showStylePicker?'বন্ধ করো':'সব স্টাইল দেখো'}</button></div>{showStylePicker&&<StyleGallery layout="grid" selectedId={styleId} onSelect={setStyleId}/>}</section>
<div className="flex justify-end"><button className={button} onClick={()=>setStep(2)}>পরের ধাপ <ArrowRight size={16}/></button></div></div>}
{step===2&&<div key={step} className="space-y-5 animate-step"><div><h1 className="text-2xl font-black">AI দিয়ে অ্যানিমেশন তৈরি</h1><p className="text-sm text-[#8BA89E]">AI বেছে নাও, প্রম্পট কপি করো, তারপর উত্তর নিয়ে ফিরে এসো।</p></div><div className="grid grid-cols-2 sm:grid-cols-4 gap-3">{AI_TARGETS.map(ai=><button key={ai.id} onClick={()=>setAiTarget(ai.id)} className={`rounded-2xl p-4 border text-left ${aiTarget===ai.id?'border-[#D9F91A] bg-[#0E2E24]':'border-[#163D31] bg-[#0A241C]'}`}><b>{ai.name}</b><p className="text-[11px] text-[#8BA89E] mt-1">{ai.sub}</p></button>)}</div><section className={panel}><div className="flex items-center gap-3"><span className="w-7 h-7 rounded-full bg-[#D9F91A] text-[#061A14] font-black flex items-center justify-center">1</span><div><b className="text-sm">প্রম্পট কপি করে {AI_TARGETS.find(a=>a.id===aiTarget)?.name} খোলো</b><p className="text-xs text-[#8BA89E]">স্টাইল: {selectedStyle.name}</p></div></div><div className="flex flex-wrap gap-3 mt-4"><button onClick={()=>handleCopyPrompt(true)} className={button}>{copiedPrompt?<Check size={16}/>:<Copy size={16}/>} {copiedPrompt?'কপি হয়েছে!':`কপি করো ও ${AI_TARGETS.find(a=>a.id===aiTarget)?.name} খোলো`}<ExternalLink size={14}/></button><button onClick={()=>handleCopyPrompt(false)} className="text-xs text-[#9BBAB0]">শুধু কপি</button></div><div className="border-t border-[#14392E] mt-5 pt-4 text-sm"><b>2. AI-তে প্রম্পট পেস্ট করো</b><p className="text-xs text-[#9BBAB0] mt-1">তোমার অডিও ফাইল যুক্ত করে পাঠাও।</p></div><div className="border-t border-[#14392E] mt-4 pt-4 text-sm"><b>3. AI-এর @SRT + @LOOM কোড কপি করো</b><p className="text-xs text-[#9BBAB0] mt-1">উত্তর শেষ হলে সম্পূর্ণ কোড ব্লকটি কপি করে পরের ধাপে পেস্ট করো।</p></div></section><div className="flex justify-between"><button onClick={()=>setStep(1)} className="text-xs text-[#9BBAB0] flex items-center gap-1"><ArrowLeft size={16}/> পেছনে</button><button onClick={()=>setStep(3)} className={button}>উত্তর পেয়েছি <ArrowRight size={16}/></button></div></div>}
{step===3&&<div key={step} className="space-y-5 animate-step"><div><h1 className="text-2xl font-black">AI-এর উত্তর পেস্ট করো</h1><p className="text-sm text-[#8BA89E]">কোড যাচাই করে ঠিক থাকলে ভিডিও এডিটরে যাবে।</p></div>{parsed.errors.length>0?<div className="rounded-2xl bg-[#241315] border border-red-800/70 p-4 flex gap-3"><AlertCircle className="text-red-400 shrink-0"/><div><b className="text-sm text-red-200">সঠিক @LOOM কোড পাওয়া যায়নি</b><p className="text-xs text-red-300 mt-1">{parsed.errors.join(' · ')}. AI-এর সম্পূর্ণ কোড পেস্ট করো।</p></div></div>:<div className="rounded-2xl bg-[#0D2E22] border border-[#1F6348] p-4 flex justify-between"><b className="text-sm text-[#D9F91A] flex items-center gap-2"><Check/> কোড যাচাই হয়েছে · {activeProject.scenes.length} সিন · {activeProject.words.length} শব্দ</b><span className="text-xs">{activeProject.durationSec.toFixed(1)}s</span></div>}<section className={panel}><div className="flex justify-between mb-3"><b className="text-xs text-[#8BA89E]">AI-এর উত্তর</b><div className="flex gap-4 text-xs"><button onClick={handlePasteFromClipboard} className="text-[#D9F91A] flex gap-1"><ClipboardPaste size={14}/> পেস্ট</button><button onClick={()=>setLoomText('')} className="text-[#8BA89E] flex gap-1"><Trash2 size={14}/> মুছো</button></div></div><textarea value={loomText} onChange={e=>setLoomText(e.target.value)} spellCheck={false} rows={14} placeholder="@SRT ... @LOOM ... @END কোড এখানে পেস্ট করো" className="w-full rounded-xl bg-[#061A14] border border-[#245A49] focus:border-[#D9F91A] p-3.5 font-mono text-xs focus:outline-none"/></section><div className="flex justify-between"><button onClick={()=>setStep(2)} className="text-xs text-[#9BBAB0] flex items-center gap-1"><ArrowLeft size={16}/> পেছনে</button><button disabled={parsed.errors.length>0} onClick={()=>setStep(4)} className={button}>ভিডিও এডিট করো <ArrowRight size={16}/></button></div></div>}
{step===4&&<div key={step} className="grid grid-cols-1 lg:grid-cols-12 gap-5 animate-step"><section className="lg:col-span-7 space-y-4"><div className={panel+' flex flex-col items-center gap-3'}><div className="w-full flex flex-wrap justify-between gap-2"><div className="flex rounded-lg overflow-hidden border border-[#1E5342] text-xs">{(['9:16','16:9'] as const).map(v=><button key={v} onClick={()=>setAspect(v)} className={`px-3 py-2 ${aspect===v?'bg-[#D9F91A] text-[#061A14]':'bg-[#061A14] text-[#8BA89E]'}`}>{v}</button>)}</div></div><StyleGallery layout="strip" selectedId={styleId} onSelect={setStyleId}/><div style={{width:'100%',maxWidth:aspect==='9:16'?320:640,aspectRatio:aspect==='9:16'?'9 / 16':'16 / 9',borderRadius:14,overflow:'hidden',border:'2px solid #1E5342'}}><Player component={MainVideo} inputProps={{project:activeProject,styleId,audioSrc:audioUrl||undefined}} durationInFrames={durationInFrames} compositionWidth={compWidth} compositionHeight={compHeight} fps={fps} controls style={{width:'100%',height:'100%'}}/></div></div><button onClick={()=>setStep(1)} className="text-xs text-[#9BBAB0] flex gap-1 items-center"><ArrowLeft size={15}/> প্রজেক্ট সেটিংস বদলাও</button></section><aside className="lg:col-span-5 space-y-4"><section className={panel}><div className="flex justify-between mb-3"><h2 className="font-bold text-sm text-[#D9F91A]">সিন ও Randomize</h2><span className="text-xs text-[#8BA89E]">{activeProject.scenes.length} সিন</span></div><div className="space-y-2 max-h-[300px] overflow-y-auto">{activeProject.scenes.map(scene=>{const activeId=scene.useAlt&&scene.alt?scene.alt.templateId:scene.templateId;return <div key={scene.id} className="rounded-xl bg-[#061A14] border border-[#14392E] p-3 flex items-center justify-between gap-2"><div><b className="text-xs">{scene.id} · <span className="text-[#D9F91A]">{activeId}</span></b><p className="text-[11px] text-[#8BA89E]">{scene.startSec.toFixed(1)}s – {scene.endSec.toFixed(1)}s</p></div>{scene.alt&&<button onClick={()=>toggleSceneAlt(scene.id)} className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border ${scene.useAlt?'bg-[#D9F91A] text-[#061A14] border-[#D9F91A]':'bg-[#0A241C] text-[#9BBAB0] border-[#1E5342]'}`}><Shuffle size={12}/>{scene.useAlt?'ALT চালু':`Random → ${scene.alt.templateId}`}</button>}</div>})}</div></section><RenderPanel projectId={activeProject.projectId} styleId={styleId} aspectRatio={aspect} loomText={loomText} audioFile={audioFile}/></aside></div>}
</main></div>};
