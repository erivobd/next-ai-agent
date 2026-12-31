import assert from 'node:assert/strict';
import { sanitizeBengaliHeadline } from './lib/bengali-text.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const jobDir=path.resolve(process.argv[2]||process.env.JOB_DIR||'jobs/auto-direct');
if(process.argv.includes('--self-test')){
 const samples=['স্টাক্সনেট ভাইরাস — ২০১০ সাল','যুক্তরাষ্ট্রের সাইবার-অস্ত্র: ধ্বংসযজ্ঞ!','বাংলাদেশের প্রযুক্তি ও গবেষণা'];
 for(const sample of samples)assert.equal(sanitizeBengaliHeadline(sample),sample,'Bengali sanitizer must preserve matras, hasant, juktakkhor, joiners, punctuation and digits exactly');
 if(!/[\u09BE-\u09CD]/u.test(samples[0]))throw Error('Unicode self-test fixture is missing Bengali combining marks');
 console.log('[preflight] PASS: Bengali Unicode sanitizer preserves matras, juktakkhor, joiners and punctuation');
 process.exit(0);
}
const preparedDir=path.resolve(process.argv[3]||'prepared-project');
const fail=message=>{console.error('[preflight] FAIL: '+message);process.exitCode=1;};
const file=(base,relative)=>path.resolve(base,String(relative||'').replace(/^\/+/,''));
const inside=(base,target)=>target.startsWith(path.resolve(base)+path.sep);
const checkLarge=(target,label)=>{
 if(!inside(path.dirname(target),target)||!fs.existsSync(target)||!fs.statSync(target).isFile())throw Error(label+' missing: '+target);
 const size=fs.statSync(target).size;
 if(size<=4096)throw Error(label+' is <= 4 KB: '+target+' ('+size+' bytes)');
 return size;
};
try{
 const loomPath=path.join(jobDir,'loom.txt'),metaPath=path.join(jobDir,'meta.json');
 for(const p of [loomPath,metaPath])if(!fs.existsSync(p)||!fs.statSync(p).isFile()||fs.statSync(p).size===0)throw Error('Required non-empty file missing: '+p);
 const meta=JSON.parse(fs.readFileSync(metaPath,'utf8'));
 const duration=Number(meta.durationSec||meta.audioDuration||0);
 const scenes=Array.isArray(meta.scenes)?meta.scenes:[];
 if(!(duration>0)||!scenes.length)throw Error('meta.json must contain durationSec and a non-empty scenes array');
 scenes.sort((a,b)=>Number(a.start)-Number(b.start));
 const srtLocked=meta.srtCueLocked===true;
 let srtCues=[];
 if(srtLocked){
  const walk=dir=>fs.existsSync(dir)?fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]):[];
  const files=walk(jobDir);
  const srtPath=files.find(file=>path.basename(file).toLowerCase()==='master.srt')||files.find(file=>/\.srt$/i.test(file));
  const scriptPath=files.find(file=>path.basename(file).toLowerCase()==='script.txt');
  const scriptRaw=scriptPath?fs.readFileSync(scriptPath,'utf8').replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n'):'';
  const hasSrtTimestamps=/\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->\s*\d{2}:\d{2}:\d{2}[,.]\d{3}/.test(scriptRaw);
  const sourcePath=srtPath||(hasSrtTimestamps?scriptPath:null);
  if(!sourcePath)throw Error('srtCueLocked is true but neither a source *.srt file nor a script.txt with SRT timestamp blocks exists');
  const raw=srtPath?fs.readFileSync(srtPath,'utf8').replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n'):scriptRaw;
  const timestamp=value=>{const m=value.match(/^(\d{2,}):(\d{2}):(\d{2})[,.](\d{3})$/);if(!m)throw Error('Invalid SRT timestamp '+value);return Number(m[1])*3600+Number(m[2])*60+Number(m[3])+Number(m[4])/1000;};
  for(const block of raw.split(/\n\s*\n+/)){const m=block.match(/(\d{2,}:\d{2}:\d{2}[,.]\d{3})\s*-->\s*(\d{2,}:\d{2}:\d{2}[,.]\d{3})/);if(!m)continue;const text=block.slice(block.indexOf(m[0])+m[0].length).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();if(text)srtCues.push({start:timestamp(m[1]),end:timestamp(m[2]),text});}
  if(!srtCues.length)throw Error('Source SRT has no valid cues');
  if(meta.generatedAlignment===true){
   if(Math.abs(srtCues[0].start)>0.001)throw Error('Generated SRT timeline must start at 0.000s');
   for(let i=1;i<srtCues.length;i++)if(Math.abs(srtCues[i-1].end-srtCues[i].start)>0.001)throw Error('Generated SRT timeline gap/overlap at cue '+(i+1));
   if(Math.abs(srtCues.at(-1).end-duration)>0.001)throw Error('Generated SRT timeline must end at audioDuration');
  }
  if(meta.scriptAligned===true&&scriptPath){
   const normalizeText=value=>String(value||'').replace(/\s+/g,' ').trim();
   if(normalizeText(srtCues.map(c=>c.text).join(' '))!==normalizeText(scriptRaw))throw Error('Generated SRT text does not exactly preserve script.txt spelling and punctuation');
  }
  const groups=new Map();
  for(const scene of scenes){const cueIndex=Number(scene.srtCueIndex);if(!Number.isInteger(cueIndex)||cueIndex<1||cueIndex>srtCues.length)throw Error('Scene '+scene.id+' is missing a valid srtCueIndex');const group=groups.get(cueIndex)||[];group.push(scene);groups.set(cueIndex,group);}
  if(groups.size!==srtCues.length)throw Error('Scene/SRT cue count mismatch: '+groups.size+' mapped cues vs '+srtCues.length+' source cues');
  for(let cueIndex=1;cueIndex<=srtCues.length;cueIndex++){const cue=srtCues[cueIndex-1],group=groups.get(cueIndex)||[];if(!group.length)throw Error('SRT cue '+cueIndex+' has no scene');group.sort((a,b)=>Number(a.start)-Number(b.start));if(Math.abs(Number(group[0].start)-cue.start)>0.001||Math.abs(Number(group.at(-1).end)-cue.end)>0.001)throw Error('SRT cue '+cueIndex+' boundary drift: expected '+cue.start+'..'+cue.end);for(let j=0;j<group.length;j++){if(Number(group[j].start)<cue.start-0.001||Number(group[j].end)>cue.end+0.001||Number(group[j].end)<=Number(group[j].start))throw Error('Scene escaped SRT cue '+cueIndex);if(j&&Math.abs(Number(group[j-1].end)-Number(group[j].start))>0.001)throw Error('Split SRT cue '+cueIndex+' has a gap/overlap');}}
 }else if(Math.abs(Number(scenes[0].start))>0.002)throw Error('Storyboard must start at exactly 0.000s');
 const seen=new Set();
 for(let i=0;i<scenes.length;i++){
  const scene=scenes[i],start=Number(scene.start),end=Number(scene.end);
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)throw Error('Invalid scene timing: '+scene.id);
  if(!srtLocked&&i&&Math.abs(Number(scenes[i-1].end)-start)>0.002)throw Error('Storyboard gap/overlap between '+scenes[i-1].id+' and '+scene.id);
  const headline=String(scene.title||scene.headline||scene.data?.headline||''),sceneNarration=String(scene.subtitle||scene.transcript||'');
  if(meta.narrationUnicodeCheck&&/[\u09BE-\u09CD]/u.test(sceneNarration)&&!/[\u09BE-\u09CD]/u.test(headline))throw Error('Bengali headline lost combining marks in '+scene.id);
  if(srtLocked){const cue=srtCues[Number(scene.srtCueIndex)-1];if(/[\u09BE-\u09CD]/u.test(cue.text)&&!/[\u09BE-\u09CD]/u.test(headline))throw Error('Bengali headline lost combining marks in '+scene.id+' for SRT cue '+scene.srtCueIndex);}
  if(scene.mediaPath){
   const rel=String(scene.mediaPath).replace(/^media\//i,'');
   const target=file(path.join(jobDir,'media'),rel);
   if(!inside(path.join(jobDir,'media'),target))throw Error('Media path escapes media directory: '+scene.mediaPath);
   checkLarge(target,'Scene media '+scene.id);
   if(meta.autoDirector===true&&path.extname(target).toLowerCase()==='.mp4'){
    const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height,r_frame_rate,duration','-of','json',target],{encoding:'utf8'}));
    const stream=probe.streams?.[0]||{},rate=String(stream.r_frame_rate||'').split('/').map(Number),fps=rate[0]/Math.max(1,rate[1]);
    const portrait=String(meta.aspectRatio||'16:9')==='9:16';
    if(Number(stream.width)!==(portrait?1080:1920)||Number(stream.height)!==(portrait?1920:1080)||fps!==30)throw Error('MP4 must be '+(portrait?'1080x1920':'1920x1080')+' @ 30fps: '+target);
    if(!(Number(stream.duration)>end-start))throw Error('Scene duration must be shorter than source clip: '+target);
   }
   if(meta.autoDirector===true&&seen.has(target))throw Error('Duplicate media asset across scenes: '+target);
   seen.add(target);
  }
  const sfx=String(scene.sfx||'').toLowerCase();
  if(sfx){
   if(!['glitch','click','pop','slam','whoosh','highlight','stamp','slap','tick'].includes(sfx))throw Error('Unsupported SFX cue: '+sfx);
   checkLarge(path.join(preparedDir,'sfx',sfx+'.wav'),'Scene SFX '+sfx);
  }
 }
 if(!srtLocked&&Math.abs(Number(scenes.at(-1).end)-duration)>0.002)throw Error('Storyboard does not end at exact audioDuration: '+scenes.at(-1).end+' != '+duration);
 const mainPath=path.resolve('src/remotion/MainVideo.tsx');
 if(!fs.existsSync(mainPath))throw Error('Remotion MainVideo.tsx is missing');
 const mainSource=fs.readFileSync(mainPath,'utf8');
 if(/<Loop\b|\bendAt\s*=/.test(mainSource))throw Error('Forbidden <Loop> or endAt= found in MainVideo.tsx');
 if(meta.autoDirector===true){
  const qcPath=path.join(jobDir,'visual-qc-report.json');
  if(!fs.existsSync(qcPath))throw Error('Mandatory visual-qc-report.json is missing');
  const qc=JSON.parse(fs.readFileSync(qcPath,'utf8'));
  const expectedMedia=scenes.filter(scene=>scene.mediaPath||scene.media).length;
  if(qc.failOpen!==false||qc.total!==expectedMedia||qc.passed!==expectedMedia)throw Error('Visual QC is not 100% PASS: '+JSON.stringify({expectedMedia,report:qc}));
  const voicePath=path.join(jobDir,'public','audio','vo.wav');
  checkLarge(voicePath,'Normalized -15 LUFS voiceover public/audio/vo.wav');
  const voiceProbe=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','a:0','-show_entries','stream=sample_rate,channels,codec_name','-of','json',voicePath],{encoding:'utf8'}));
  const voiceStream=voiceProbe.streams?.[0]||{};
  if(Number(voiceStream.sample_rate)!==24000||Number(voiceStream.channels)!==1||voiceStream.codec_name!=='pcm_s16le')throw Error('Normalized voiceover must be 24000 Hz mono pcm_s16le');
  const bgmPath=path.join(jobDir,'public','audio','bgm.mp3');
  if(fs.existsSync(bgmPath)){const bgmDuration=Number(execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',bgmPath],{encoding:'utf8'}).trim());if(bgmDuration<duration+.9||bgmDuration>duration+1.1)throw Error('BGM must be trimmed to voiceover duration + 1 second');}
  for(const name of ['whoosh','highlight','stamp','slap','tick'])checkLarge(path.join(preparedDir,'sfx',name+'.wav'),'Documentary SFX '+name);
  for(const rel of ['master.srt','subtitles.srt','public/subtitles.srt','src/srt_cues.json']){const sidecar=path.join(jobDir,rel);if(!fs.existsSync(sidecar)||!fs.statSync(sidecar).isFile()||fs.statSync(sidecar).size===0)throw Error('Required subtitle sidecar missing: '+rel);}
 }
 const fonts=fs.existsSync(path.join(preparedDir,'fonts'))?fs.readdirSync(path.join(preparedDir,'fonts')).filter(n=>n.toLowerCase().endsWith('.ttf')):[];
 if(!fonts.length)throw Error('No bundled Bengali TTF fonts found in prepared-project/fonts');
 for(const name of fonts)checkLarge(path.join(preparedDir,'fonts',name),'Bengali font '+name);
 for(const required of ['NotoSansBengali-Regular.ttf','NotoSansBengali-Bold.ttf'])checkLarge(path.join(preparedDir,'fonts',required),'Required Bengali font '+required);
 console.log('[preflight] PASS: '+scenes.length+' '+(srtLocked?'SRT cue-locked':'contiguous')+' scenes, '+seen.size+' unique media assets, '+fonts.length+' fonts, duration '+duration.toFixed(3)+'s');
}catch(error){fail(error.message);}
