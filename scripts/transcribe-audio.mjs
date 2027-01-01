import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { callGemini } from './lib/gemini-client.mjs';
const args=process.argv.slice(2),arg=(n,d)=>{const i=args.indexOf(n);return i<0?d:args[i+1]};
const root=path.resolve(arg('--root',process.env.JOB_DIR||'jobs/auto-direct'));
const audio=path.resolve(arg('--audio',''));
const scriptFile=arg('--script','');
const run=(cmd,a)=>{const r=spawnSync(cmd,a,{encoding:'utf8',maxBuffer:64*1024*1024});if(r.status!==0)throw Error(cmd+' failed: '+String(r.stderr||'').slice(-1600));return String(r.stdout||'').trim()};
const log=(...x)=>console.log('[transcribe-audio]',...x);
const duration=Number(run('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',audio]));
if(!(duration>0))throw Error('Audio duration unavailable');
const account=String(process.env.CLOUDFLARE_ACCOUNT_ID||'').trim(),token=String(process.env.CLOUDFLARE_API_TOKEN||'').trim();
if(!account||!token)throw Error('Cloudflare credentials missing');
const temp=path.join(root,'.whisper-chunks');await fs.rm(temp,{recursive:true,force:true});await fs.mkdir(temp,{recursive:true});
const whisper=[],chunkSec=27,total=Math.ceil(duration/chunkSec);
for(let i=0;i<total;i++){
 const offset=i*chunkSec,len=Math.min(chunkSec,duration-offset),file=path.join(temp,'chunk-'+String(i).padStart(3,'0')+'.wav');
 run('ffmpeg',['-hide_banner','-loglevel','error','-y','-ss',String(offset),'-i',audio,'-t',String(len),'-vn','-ac','1','-ar','16000','-c:a','pcm_s16le',file]);
 const bytes=await fs.readFile(file);
 const response=await fetch('https://api.cloudflare.com/client/v4/accounts/'+encodeURIComponent(account)+'/ai/run/@cf/openai/whisper-large-v3-turbo',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({audio:bytes.toString('base64'),task:'transcribe',language:'bn'}),signal:AbortSignal.timeout(120000)});
 if(!response.ok)throw Error('Whisper HTTP '+response.status+' '+(await response.text()).slice(0,400));
 const payload=await response.json();if(payload.success===false)throw Error('Whisper error '+JSON.stringify(payload.errors||payload));
 const result=payload.result||payload,items=Array.isArray(result.words)&&result.words.length?result.words:(result.segments||[]);
 for(const w of items){const text=String(w.text||w.word||'').trim(),start=Number(w.start),end=Number(w.end);if(text&&Number.isFinite(start)&&Number.isFinite(end)&&end>start)whisper.push({startSec:+(offset+start).toFixed(3),endSec:+(offset+end).toFixed(3),text})}
 log('Whisper '+(i+1)+'/'+total+' offset '+offset.toFixed(3)+'s');
}
if(!whisper.length)throw Error('Whisper returned no timed speech');
whisper.sort((a,b)=>a.startSec-b.startSec);
const script=scriptFile?(await fs.readFile(path.resolve(scriptFile),'utf8')).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim():'';
let cues=[];
if(script){
 const key=String(process.env.GEMINI_API_KEY||'').trim();if(!key)throw Error('GEMINI_API_KEY required for script alignment');
 const prompt='You are a precise Bengali forced-alignment engine. Align the EXACT user Bengali script to the supplied Whisper timestamp evidence. Preserve every script character, spelling, proper noun and punctuation exactly. Do not rewrite, translate, omit, add, reorder, or correct text. Use only Whisper times as acoustic anchors. Return JSON only: {"cues":[{"startSec":0.000,"endSec":1.234,"text":"exact script substring"}]}. Use documentary phrase cues of 3.5 to 7.5 seconds whenever speech permits; merge adjacent clauses as needed and split longer passages without changing text. Chronological, non-overlapping, millisecond precision; cover timeline 0 to '+duration.toFixed(3)+' seconds. Concatenating cue text with whitespace normalized must exactly equal the supplied script. If any text cannot be aligned, do not silently alter it.\nWHISPER:\n'+JSON.stringify(whisper)+'\nEXACT SCRIPT:\n'+script;
 const result=await callGemini({apiKey:key,messages:[{role:'user',content:prompt}],log});
 let parsed;try{parsed=JSON.parse(result.text.replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/,'').trim())}catch{throw Error('Gemini returned invalid alignment JSON')}
 cues=Array.isArray(parsed.cues)?parsed.cues:[];
 const norm=s=>String(s||'').replace(/\s+/g,' ').trim();
 if(norm(cues.map(c=>c.text).join(' '))!==norm(script))throw Error('Gemini alignment changed or omitted script text; refusing output');
}else{
 const grouped=[];let current=[];
 for(const word of whisper){if(current.length&&word.endSec-current[0].startSec>=4.5){grouped.push(current);current=[]}current.push(word)}
 if(current.length)grouped.push(current);
 cues=grouped.map(group=>({startSec:group[0].startSec,endSec:group[group.length-1].endSec,text:group.map(w=>w.text).join(' ').replace(/\s+([।,!?;:])/g,'$1')}));
}
cues=cues.map(c=>({startSec:+Number(c.startSec).toFixed(3),endSec:+Number(c.endSec).toFixed(3),text:String(c.text||'').trim()})).filter(c=>c.text).sort((a,b)=>a.startSec-b.startSec);
if(!cues.length)throw Error('No subtitle cues after alignment');
cues[0].startSec=0;
for(let i=1;i<cues.length;i++){if(cues[i].startSec>cues[i-1].endSec)cues[i-1].endSec=cues[i].startSec;if(cues[i].startSec<cues[i-1].endSec)cues[i].startSec=cues[i-1].endSec}
cues[cues.length-1].endSec=duration;
for(let i=0;i<cues.length;i++){const c=cues[i];if(!Number.isFinite(c.startSec)||!Number.isFinite(c.endSec)||c.startSec<0||c.endSec<=c.startSec||c.endSec>duration+.001)throw Error('Invalid cue '+(i+1));if(i&&Math.abs(c.startSec-cues[i-1].endSec)>.001)throw Error('Timeline gap/overlap at cue '+(i+1))}
const ts=n=>{const ms=Math.max(0,Math.round(n*1000)),h=Math.floor(ms/3600000),m=Math.floor(ms%3600000/60000),s=Math.floor(ms%60000/1000),z=ms%1000;return [h,m,s].map(x=>String(x).padStart(2,'0')).join(':')+','+String(z).padStart(3,'0')};
const srt=cues.map((c,i)=>(i+1)+'\n'+ts(c.startSec)+' --> '+ts(c.endSec)+'\n'+c.text).join('\n\n')+'\n';
const pub=path.join(root,'public');await fs.mkdir(path.join(pub,'audio'),{recursive:true});await fs.mkdir(path.join(root,'src'),{recursive:true});
for(const f of ['master.srt','subtitles.srt',path.join('public','subtitles.srt')]){const p=path.join(root,f);await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p,srt,'utf8')}
await fs.writeFile(path.join(root,'src','srt_cues.json'),JSON.stringify({durationSec:duration,cues},null,2)+'\n');
const normalizedTemp=path.join(pub,'audio','vo.tmp.wav');
run('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',audio,'-vn','-af','loudnorm=I=-15:TP=-1.5:LRA=11','-ar','24000','-ac','1','-c:a','pcm_s16le',normalizedTemp]);
await fs.rename(normalizedTemp,path.join(pub,'audio','vo.wav'));
log('Whisper + Gemini SRT summary: whisper_timed_segments='+whisper.length+', final_cues='+cues.length+', audio_duration_sec='+duration.toFixed(3)+', script_alignment='+(script?'EXACT_SCRIPT':'WHISPER_TRANSCRIPT')+', timeline=0.000-'+duration.toFixed(3)+'s, gaps=0, overlaps=0.');\nlog('Saved master.srt, subtitles.srt, public/subtitles.srt and src/srt_cues.json; VO normalized to -15 LUFS, 24 kHz mono PCM.');
