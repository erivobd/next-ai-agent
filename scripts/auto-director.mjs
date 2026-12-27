import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { collectPublicDomainMedia, downloadCandidate } from './lib/public-domain-media.mjs';
const UA='MotionStudio-AutoDirector/1.0 (https://github.com/erivobd/next-ai-agent)',root=path.resolve(process.env.JOB_DIR||process.argv[2]||'jobs/auto-direct'),mediaDir=path.join(root,'media');
const templates=['editorial','parallax-depth','globe-map','newspaper-highlight','detective-board','timeline-counter','before-after','dot-matrix','comparison-bars','stamp-debunk'],safeTemplates=['globe-map','newspaper-highlight','comparison-bars','timeline-counter','dot-matrix'],tones=['white','gold','crimson'],key=process.env.OPENROUTER_API_KEY||'';
const log=(...v)=>console.log('[auto-director]',...v),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const BLOCKED_MEDIA=/\b(logo|icon|watermark|promo|commercial|interview|talk[\s-]?show|title[\s-]?card)\b/i;
// Stage 1: independently enforce metadata/title/tag filters before any public asset is downloaded.
function metadataQc(candidate){
 const title=String(candidate.title||''),tags=Array.isArray(candidate.tags)?candidate.tags.join(' '):String(candidate.tags||'');
 if(BLOCKED_MEDIA.test(title)||BLOCKED_MEDIA.test(tags)||/\.svg(?:$|\?)/i.test(candidate.url||''))return false;
 const width=Number(candidate.width||0),height=Number(candidate.height||0);
 if(width< (candidate.kind==='video'?1280:1200)||height<(candidate.kind==='video'?720:675)||width<height)return false;
 if(candidate.kind==='image'&&!/\.(?:jpe?g|png|webp)(?:$|\?)/i.test(candidate.url||''))return false;
 return candidate.kind==='image'||candidate.kind==='video';
}
function run(cmd,args){const r=spawnSync(cmd,args,{encoding:'utf8',maxBuffer:64*1024*1024});if(r.status!==0)throw new Error(cmd+' failed: '+(r.stderr||'').slice(-1200));return r.stdout||'';}
function walk(dir){if(!fsSync.existsSync(dir))return[];return fsSync.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);}
function find(names){return walk(root).find(f=>names.includes(path.basename(f).toLowerCase()))||null;}
function duration(file){return Number(run('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',file]).trim());}
function parseJson(text){const s=String(text||'').replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,'').trim();if(s.startsWith('[')||s.startsWith('{'))return JSON.parse(s);const a=s.indexOf('['),b=s.lastIndexOf(']');if(a>=0&&b>a)return JSON.parse(s.slice(a,b+1));const x=s.indexOf('{'),y=s.lastIndexOf('}');if(x>=0&&y>x)return JSON.parse(s.slice(x,y+1));throw new Error('Model did not return JSON');}
let modelCatalog=null,modelCatalogAvailable=false;
async function getModels(vision){
 if(modelCatalog===null){
  try{const r=await fetch('https://openrouter.ai/api/v1/models',{headers:{Authorization:'Bearer '+key,'User-Agent':UA},signal:AbortSignal.timeout(20000)});if(!r.ok)throw new Error('models endpoint HTTP '+r.status);const j=await r.json();modelCatalog=Array.isArray(j.data)?j.data:[];modelCatalogAvailable=true;}catch(e){log('Model catalog unavailable; using prioritized fallbacks:',e.message);modelCatalog=[];}
 }
 const preferred=vision?['openai/gpt-4o-mini','google/gemini-2.0-flash-001','qwen/qwen2.5-vl-7b-instruct']:['openai/gpt-4o-mini','google/gemini-2.0-flash-001','qwen/qwen2.5-7b-instruct'];
 if(modelCatalogAvailable){
  const eligible=modelCatalog.filter(m=>{const modality=String(m.architecture?.modality||'').toLowerCase(),inputs=m.architecture?.input_modalities||m.input_modalities||[];return vision?(modality.includes('image')||inputs.includes('image')):(!modality||modality.includes('text')||inputs.includes('text'));}).map(m=>m.id);
  const ordered=[...preferred.filter(id=>eligible.includes(id)),...eligible.filter(id=>!preferred.includes(id))].slice(0,12);
  return ordered;
 }
 return preferred;
}
async function router(messages,vision=false){
 if(!key)throw new Error('OPENROUTER_API_KEY missing');
 const models=await getModels(vision);if(!models.length)throw new Error('No active OpenRouter '+(vision?'vision':'text')+' models are available');let last;
 for(const model of models)for(let n=0;n<3;n++)try{
  const r=await fetch('https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','HTTP-Referer':'https://github.com/erivobd/next-ai-agent','X-Title':'MotionStudio Auto-Director','User-Agent':UA},body:JSON.stringify({model,temperature:0.2,max_tokens:6000,messages}),signal:AbortSignal.timeout(90000)});
  if(r.status===429||r.status===503||r.status>=500)throw Object.assign(new Error('OpenRouter HTTP '+r.status),{retry:true});
  if(!r.ok)throw new Error('OpenRouter HTTP '+r.status+' '+(await r.text()).slice(0,300));
  const j=await r.json(),t=j.choices?.[0]?.message?.content;if(!t)throw new Error('Empty OpenRouter response');return t;
 }catch(e){last=e;if(!e.retry)break;await sleep(900*Math.pow(2,n));}throw last||new Error('OpenRouter unavailable');
}
async function transcribe(audio){
 const decoded=spawnSync('ffmpeg',['-v','error','-i',audio,'-ar','16000','-ac','1','-f','f32le','-'],{encoding:null,maxBuffer:1024*1024*1024});
 if(decoded.error)throw new Error('Audio decode failed: ffmpeg could not start: '+decoded.error.message);
 if(decoded.status!==0)throw new Error('Audio decode failed: ffmpeg exited '+decoded.status+': '+String(decoded.stderr||'').toString('utf8').slice(-1600));
 if(!decoded.stdout||decoded.stdout.length===0)throw new Error('Audio decode failed: ffmpeg produced empty 16 kHz mono PCM audio');
 const py=['import json,sys,numpy as np','from faster_whisper import WhisperModel','pcm=sys.stdin.buffer.read()','if not pcm: raise SystemExit("Transcription input PCM is empty")','audio_np=np.frombuffer(pcm,dtype=np.float32).copy()','if audio_np.size == 0: raise SystemExit("Transcription input PCM contains no samples")','m=WhisperModel("small",device="cpu",compute_type="int8")','segs,info=m.transcribe(audio_np,language="bn",word_timestamps=True,vad_filter=True,beam_size=3)','words=[]','for s in segs:','  for w in (s.words or []):','    t=(w.word or "").strip()','    if t: words.append({"start":round(float(w.start),3),"end":round(float(w.end),3),"text":t})','print(json.dumps({"words":words,"duration":info.duration},ensure_ascii=False))'].join('\\n');
 const result=spawnSync('python3',['-c',py],{input:decoded.stdout,encoding:'utf8',maxBuffer:64*1024*1024});
 if(result.error)throw new Error('Bengali transcription failed: '+result.error.message);
 if(result.status!==0)throw new Error('Bengali transcription failed: '+String(result.stderr||'').slice(-2000));
 const data=JSON.parse(result.stdout||'{}');if(!data.words?.length)throw new Error('No Bengali words transcribed');return data;
}
function sceneGroups(words,dur){const out=[];let group=[],start=words[0]?.start||0;for(const w of words){group.push(w);if(w.end-start>=6.3&&group.length>=4){out.push({start,end:w.end,words:group});group=[];start=w.end;}}if(group.length)out.push({start,end:dur,words:group});return out.map((g,i)=>({id:'S'+String(i+1).padStart(2,'0'),start:g.start,end:Math.min(dur,Math.max(g.end,g.start+2)),transcript:g.words.map(w=>w.text).join(' ')}));}
function offlinePlan(scenes,images){return scenes.map((s,i)=>{const pairs=[[/সমুদ্র|সাগর|মহাসাগর|জাহাজ/,'ocean documentary archival footage'],[/মহাকাশ|পৃথিবী|গ্রহ|চাঁদ/,'NASA Earth space satellite'],[/যুদ্ধ|সেনা|সাম্রাজ্য|রাজা|ইতিহাস/,'historical archival documentary'],[/জঙ্গল|বন|প্রাণী|বাঘ/,'wildlife rainforest documentary'],[/নদী|পাহাড়|দ্বীপ|শহর/,'geography landscape aerial']],q=pairs.find(p=>p[0].test(s.transcript))?.[1]||'historical documentary archival photograph';return{...s,headline:s.transcript.split(/\s+/).slice(0,5).join(' '),kicker:'তথ্যচিত্র',tone:tones[i%3],template:templates[i%10],query:q,userImage:images[i%Math.max(1,images.length)]||null,data:{excerpt:s.transcript.slice(0,150)}};});}
function formatTime(n){const ms=Math.max(0,Math.round(n*1000)),h=Math.floor(ms/3600000),m=Math.floor(ms%3600000/60000),s=Math.floor(ms%60000/1000),z=ms%1000;return[h,m,s].map(x=>String(x).padStart(2,'0')).join(':')+','+String(z).padStart(3,'0');}
// Stage 2: three temporally separated video frames are tiled into one strip; stills are inspected directly.
async function preview(c,file,id){const dir=path.join(root,'.qc');await fs.mkdir(dir,{recursive:true});if(c.kind==='video'){const d=duration(file),frames=[];for(const [i,p] of [0.2,0.5,0.8].entries()){const f=path.join(dir,id+'-'+i+'.jpg');run('ffmpeg',['-hide_banner','-loglevel','error','-y','-ss',String(Math.max(.1,d*p)),'-i',file,'-frames:v','1','-vf','scale=480:270:force_original_aspect_ratio=decrease,pad=480:270:(ow-iw)/2:(oh-ih)/2',f]);frames.push(f);}const strip=path.join(dir,id+'-strip.jpg');run('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',frames[0],'-i',frames[1],'-i',frames[2],'-filter_complex','hstack=inputs=3',strip]);return strip;}const f=path.join(dir,id+'-image.jpg');run('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',file,'-vf','scale=900:600:force_original_aspect_ratio=decrease,pad=900:600:(ow-iw)/2:(oh-ih)/2','-frames:v','1',f]);return f;}
// Stage 3: one numbered contact-sheet request; only strict per-candidate JSON scores can approve media.
async function qcBatch(items,index){const dir=path.join(root,'.qc'),list=path.join(dir,'list-'+index+'.txt'),sheet=path.join(dir,'sheet-'+index+'.jpg');await fs.writeFile(list,items.map(x=>"file '"+path.resolve(x.preview).replace(/'/g,"'\\''")+"'").join('\n')+'\n');run('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','concat','-safe','0','-i',list,'-vf','scale=420:260:force_original_aspect_ratio=decrease,pad=420:260:(ow-iw)/2:(oh-ih)/2,tile=3x3:padding=8:margin=8:color=white,drawtext=text=1:x=12:y=12:fontsize=34:fontcolor=yellow:box=1:boxcolor=black@0.8,drawtext=text=2:x=436:y=12:fontsize=34:fontcolor=yellow:box=1:boxcolor=black@0.8,drawtext=text=3:x=860:y=12:fontsize=34:fontcolor=yellow:box=1:boxcolor=black@0.8,drawtext=text=4:x=12:y=280:fontsize=34:fontcolor=yellow:box=1:boxcolor=black@0.8,drawtext=text=5:x=436:y=280:fontsize=34:fontcolor=yellow:box=1:boxcolor=black@0.8,drawtext=text=6:x=860:y=280:fontsize=34:fontcolor=yellow:box=1:boxcolor=black@0.8,drawtext=text=7:x=12:y=548:fontsize=34:fontcolor=yellow:box=1:boxcolor=black@0.8,drawtext=text=8:x=436:y=548:fontsize=34:fontcolor=yellow:box=1:boxcolor=black@0.8','-frames:v','1',sheet]);const image=(await fs.readFile(sheet)).toString('base64'),mapping=items.map((x,i)=>({id:x.id,slot:i+1,title:x.candidate.title,source:x.candidate.source}));const prompt='Return ONLY a JSON array of { "id": string, "hasLogoOrText": boolean, "relevanceScore": 0-10, "qualityScore": 0-10, "reason": string }. Reject logos, watermarks, text, title cards, mismatch, blur, low quality. IDs and slots: '+JSON.stringify(mapping);const answer=parseJson(await router([{role:'user',content:[{type:'text',text:prompt},{type:'image_url',image_url:{url:'data:image/jpeg;base64,'+image,detail:'high'}}]}],true));return Array.isArray(answer)?answer:(answer.candidates||[]);}
async function main(){
 await fs.mkdir(mediaDir,{recursive:true});const audio=find(['audio.mp3','audio.wav','audio.m4a','audio.ogg']);if(!audio)throw new Error('ZIP needs audio.mp3');const dur=duration(audio);if(!(dur>0))throw new Error('Audio duration unavailable');
 log('Running offline Bengali faster-whisper transcription');const transcript=await transcribe(audio),scenes=sceneGroups(transcript.words,dur),images=walk(root).filter(f=>/\.(png|jpe?g|webp)$/i.test(f)&&!f.includes(path.sep+'.qc'+path.sep)).map(f=>path.relative(root,f));log('Words:',transcript.words.length,'scenes:',scenes.length,'user images:',images.length);
 let plan;
 try{const compact=scenes.map(s=>({id:s.id,start:s.start,end:s.end,text:s.transcript})),prompt='Bengali documentary director. Return JSON {"scenes":[{"id":"","headline":"3-6 Bengali words","kicker":"","tone":"white|gold|crimson","template":"one from '+templates.join(', ')+'","query":"targeted English archival search","mediaType":"wikimedia|archive|loc|nasa","userImage":null,"data":{}}]}. Keep ids/order. No invented facts. Rotate templates. User image filenames: '+JSON.stringify(images)+' Transcript: '+JSON.stringify(compact),answer=parseJson(await router([{role:'system',content:'Return strict JSON only.'},{role:'user',content:prompt}])),rows=Array.isArray(answer)?answer:answer.scenes;if(!Array.isArray(rows))throw new Error('No scenes array');plan=scenes.map((s,i)=>{const r=rows.find(x=>x.id===s.id)||rows[i]||{};let t=templates.includes(r.template)?r.template:templates[i%10];if(i&&t===plan?.[i-1]?.template)t=templates.find(x=>x!==t)||'editorial';return{...s,headline:(()=>{const h=String(r.headline||'').trim().split(/\s+/);return (h.length>=3?h:s.transcript.split(/\s+/)).slice(0,6).join(' ');})(),kicker:String(r.kicker||'তথ্যচিত্র'),tone:tones.includes(r.tone)?r.tone:'white',template:t,query:String(r.query||'historical archival documentary'),userImage:images.includes(r.userImage)?r.userImage:null,data:r.data&&typeof r.data==='object'?r.data:{excerpt:s.transcript.slice(0,150)}};});}
 catch(e){log('Text director offline fallback:',e.message);plan=offlinePlan(scenes,images);}
 const candidates=[];for(const s of plan){if(s.userImage)continue;try{const found=(await collectPublicDomainMedia(s.query,3)).filter(metadataQc);for(const [i,c] of found.slice(0,3).entries()){const ext=c.kind==='video'?'.mp4':(path.extname(new URL(c.url).pathname)||'.jpg');candidates.push({id:s.id+'-C'+(i+1),sceneId:s.id,candidate:c,file:path.join(root,'.qc',s.id+'-'+i+ext)});}}catch(e){log('Search error',s.id,e.message);}}
 const downloaded=[];for(const c of candidates){try{await fs.mkdir(path.dirname(c.file),{recursive:true});await downloadCandidate(c.candidate,c.file);c.preview=await preview(c.candidate,c.file,c.id);downloaded.push(c);}catch(e){log('Candidate download rejected',c.id,e.message);}}
 const approved=new Set();if(key){for(let i=0,b=0;i<downloaded.length;i+=8,b++){const group=downloaded.slice(i,i+8);try{const results=await qcBatch(group,b);for(const r of results){if(r.hasLogoOrText===false&&Number(r.relevanceScore)>=7&&Number(r.qualityScore)>=7)approved.add(r.id);else log('Hard reject',r.id,r.reason||'visual QC');}}catch(e){log('Vision QC unavailable; reject batch',e.message);}}}else if(downloaded.length)log('No vision key; strict QC prevents accepting public-domain candidates.');
 // Stage 4: no unapproved archival asset is ever forced; use a user image or a data/editorial template instead.
 let prev='',output=[];for(let i=0;i<plan.length;i++){const s=plan[i];let template=s.template,media='',credit='',kind='';
  if(s.userImage){const src=path.resolve(root,s.userImage);if(src.startsWith(root+path.sep)&&fsSync.existsSync(src)){const ext=path.extname(src)||'.jpg';await fs.copyFile(src,path.join(mediaDir,s.id+ext));media='media/'+s.id+ext;kind='image';}}
  if(!media){const c=downloaded.find(x=>x.sceneId===s.id&&approved.has(x.id));if(c){const ext=c.candidate.kind==='video'?'.mp4':(path.extname(c.file)||'.jpg');await fs.copyFile(c.file,path.join(mediaDir,s.id+ext));media='media/'+s.id+ext;credit=c.candidate.credit;kind=c.candidate.kind;}}
  const data={...(s.data||{}),headline:s.headline,excerpt:s.transcript.slice(0,180)};
  if(media&&kind==='video'){template='editorial';data.video=media;}
  else if(media&&kind==='image'){if(template==='parallax-depth')data.backgroundImage=media;else if(template==='detective-board')data.nodes=[{label:s.headline,image:media}];else template='editorial';data.image=media;}
  if(!media){const usable=template==='newspaper-highlight'||template==='dot-matrix'||(template==='globe-map'&&data.from&&data.to)||(template==='comparison-bars'&&data.topValue!==undefined&&data.bottomValue!==undefined)||(template==='timeline-counter'&&(data.value!==undefined||(Array.isArray(data.events)&&data.events.length>0)));if(!usable)template=i%2===0?'newspaper-highlight':'dot-matrix';}
  if(template===prev){
   if(kind==='image'){template=template==='parallax-depth'?'editorial':'parallax-depth';if(template==='parallax-depth')data.backgroundImage=media;}
   else if(kind==='video')template='stamp-debunk';
   else template=template==='newspaper-highlight'?'dot-matrix':'newspaper-highlight';
  }
  prev=template;output.push({...s,template,media,credit,data});
 }
 const srt=['@SRT'];transcript.words.forEach(w=>srt.push(w.start.toFixed(3)+'|'+w.end.toFixed(3)+'|'+w.text));srt.push('@ENDSRT');const loom=[...srt,'@LOOM v1 #prj:AUTO-DIRECTOR'];
 for(const s of output){loom.push(s.id+'|'+s.start.toFixed(3)+'|'+s.end.toFixed(3)+'|X401|'+s.headline+'||0|'+s.media);loom.push('@TEMPLATE '+s.template,'@TONE '+s.tone,'@KICKER '+s.kicker);if(s.credit)loom.push('@CREDIT '+s.credit);loom.push('@DATA '+JSON.stringify(s.data));}loom.push('@END');await fs.writeFile(path.join(root,'loom.txt'),loom.join('\n')+'\n','utf8');
 const meta={styleId:'bizgist-editorial',fps:24,enableSfx:true,aspectRatio:'16:9',language:'bn',autoDirector:true,durationSec:dur,scenes:output.map(s=>({id:s.id,start:s.start,end:s.end,template:s.template,tone:s.tone,title:s.headline,kicker:s.kicker,data:s.data,mediaPath:s.media,credit:s.credit||undefined}))};await fs.writeFile(path.join(root,'meta.json'),JSON.stringify(meta,null,2)+'\n','utf8');log('Generated loom.txt + meta.json. Approved archival:',output.filter(s=>s.credit).length,'fallback/user image:',output.filter(s=>!s.credit).length);
}
main().catch(e=>{console.error('[auto-director] fatal:',e.stack||e.message);process.exitCode=1;});
