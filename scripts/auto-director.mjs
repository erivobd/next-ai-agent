import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { sanitizeBengaliHeadline } from './lib/bengali-text.mjs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { collectPublicDomainMedia, downloadCandidate } from './lib/public-domain-media.mjs';
import { callGemini, callGeminiVisionOnce } from './lib/gemini-client.mjs';
import { runMandatoryVisualQc } from './visual-qc.mjs';
import { OPENROUTER_CHAT_URL, OPENROUTER_MODELS_URL, openRouterHeaders, sanitizeOpenRouterKey } from './lib/openrouter-auth.mjs';

const UA='MotionStudio-AutoDirector/1.0 (https://github.com/erivobd/next-ai-agent)';
const root=path.resolve(process.env.JOB_DIR||process.argv[2]||'jobs/auto-direct');
const mediaDir=path.join(root,'media');
const scriptDir=path.dirname(fileURLToPath(import.meta.url));
const templates=['editorial','parallax-depth','globe-map','newspaper-highlight','detective-board','timeline-counter','before-after','dot-matrix','comparison-bars','stamp-debunk','split-3','typewriter-card'];
const dataTemplates=['globe-map','newspaper-highlight','comparison-bars','timeline-counter','dot-matrix'];
const tones=['white','gold','crimson'];

const key=sanitizeOpenRouterKey(process.env.OPENROUTER_API_KEY);
const geminiKey=String(process.env.GEMINI_API_KEY||'').replace(/[\\r\\n]/g,'').trim().replace(/^['\"]|['\"]$/g,'').trim();
const log=(...v)=>console.log('[auto-director]',...v);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const BLOCKED_MEDIA=/\b(logo|icon|watermark|promo|commercial|interview|talk[\s-]?show|talking[\s-]?head|face[\s-]?cam|selfie|vlog|presenter|title[\s-]?card)\b/i;
const MUSIC_STUDIO_NEGATIVE=/\b(?:music|midi|piano|synth|synthesizer|audio\s+mixer|recording\s+studio|producer|dj|guitar|microphone|concert|podcast|headphones)\b/i;
const OPENROUTER_BASE_URL='https://openrouter.ai/api/v1';

let currentVideoContext='';
const PANORAMA_ASSET=/\b(?:360|equirectangular|panorama|pano|vr|spherical|projection)\b/i;
const WAR_ASSET=/\b(?:zweiter\s+weltkrieg|wwii|world\s+war)\b/i;
const WWII_VIDEO=/(?:world\s+war\s*(?:ii|2|two)|wwii|দ্বিতীয়\s+বিশ্বযুদ্ধ|দ্বিতীয়\s+বিশ্বযুদ্ধ)/i;
function metadataQc(candidate){
 const title=String(candidate.title||''),tags=Array.isArray(candidate.tags)?candidate.tags.join(' '):String(candidate.tags||''),descriptor=[title,candidate.description||'',candidate.alt_description||'',candidate.url||'',tags].join(' ');
 const context=String(candidate.sceneTranscript||'')+' '+String(candidate.stockQuery||'');
 const explicitlyRequestedMusic=MUSIC_STUDIO_NEGATIVE.test(context);
 const explicitMedical=/(?:\b(?:biology|medical|hospital|doctor|blood|dna|microscope|petri|pipette|beaker|flask|chemistry)\b|জীববিজ্ঞান|চিকিৎসা|হাসপাতাল|ডাক্তার|রক্ত|ডিএনএ|মাইক্রোস্কোপ|অণুবীক্ষণ|পেট্রি|পিপেট)/i.test(context);
 const explicitLifestyle=/(?:\b(?:smiling|smile|happy|laughing|coffee|cafe|portrait|selfie|flower|nature)\b|কফি|ক্যাফে|প্রতিকৃতি|সেলফি|ফুল|প্রকৃতি|হাসি|খুশি)/i.test(context);
 const medicalStock=/\b(?:microscope|petri|pipette|beaker|flask|chemistry|biology|medical|hospital|doctor|blood|dna)\b/i;
 const lifestyleStock=/\b(?:smiling|smile|happy|laughing|coffee|cafe|portrait|selfie|flower|nature)\b/i;
 const alwaysNegative=/\b(?:abstract\s+particles|matrix|binary)\b/i;
 if((!explicitlyRequestedMusic&&MUSIC_STUDIO_NEGATIVE.test(descriptor))||(!explicitMedical&&medicalStock.test(descriptor))||(!explicitLifestyle&&lifestyleStock.test(descriptor))||alwaysNegative.test(descriptor)||BLOCKED_MEDIA.test(title)||BLOCKED_MEDIA.test(tags)||PANORAMA_ASSET.test(descriptor)||(WAR_ASSET.test(descriptor)&&!WWII_VIDEO.test(currentVideoContext))||/\.svg(?:$|\?)/i.test(candidate.url||''))return false;
 const width=Number(candidate.width||0),height=Number(candidate.height||0),ratio=width/Math.max(1,height);
 if(width<640||height<360||ratio>2.3||ratio<0.45)return false;
 if(candidate.kind==='image'&&!/\.(?:jpe?g|png|webp)(?:$|\?)/i.test(candidate.url||''))return false;
 return (candidate.kind==='image'||candidate.kind==='video')&&/^https:\/\//i.test(candidate.url||'');
}
function stockQuery(v,s){const words=String(v||'').replace(/[^A-Za-z0-9 -]/g,' ').trim().split(/\s+/).filter(Boolean),vague=new Set(['virus','science','nuclear','technology','tech','biology','medical','laboratory','lab']);if(words.length>=2&&!words.some(w=>vague.has(w.toLowerCase())))return words.slice(0,4).join(' ');const t=String(s?.transcript||'').toLowerCase();return /cyber|হ্যাক|কম্পিউটার|কোড/.test(t)?'dark hacker typing':/server|সার্ভার|ডেটা সেন্টার/.test(t)?'server room corridor':/radar|রাডার/.test(t)?'military radar screen':/city|শহর/.test(t)?'city skyline aerial':'control room monitors';}
function resolveMediaPreference(value,scene){const t=String(scene?.transcript||'').toLowerCase(),specific=/(?:natanz|iran|centrifuge|uranium|nuclear|cyber[ -]?weapon|historical event|ancient|battle|war|পারমাণবিক|ইউরেনিয়াম|সেন্ট্রিফিউজ|ঐতিহাসিক|যুদ্ধ)/i.test(t);if(specific)return 'ai_image';if(value==='stock_video'||value==='stock_photo'||value==='ai_image')return value;return /(?:hacker|typing|keyboard|server room|data center|usb|computer|pc|control room|monitor|radar|city skyline|coding|code|screen|সার্ভার|কম্পিউটার|কিবোর্ড|ইউএসবি|মনিটর|রাডার|নিয়ন্ত্রণকক্ষ|শহরের আকাশ)/i.test(t)?'stock_video':'ai_image';}
async function stockJson(url,label){const r=await fetch(url,{headers:{'User-Agent':UA},signal:AbortSignal.timeout(18000)});if(!r.ok)throw Error(label+' HTTP '+r.status);return r.json();}
async function pixabayVideos(q){const k=String(process.env.PIXABAY_API_KEY||'').trim();if(!k)return[];const j=await stockJson('https://pixabay.com/api/videos/?key='+encodeURIComponent(k)+'&q='+encodeURIComponent(q)+'&safesearch=true&per_page=8','Pixabay Videos');return(j.hits||[]).map(h=>{const v=['large','medium'].map(n=>h.videos?.[n]).filter(x=>x?.url&&x.width>=720&&x.height>=405).sort((a,b)=>b.width*b.height-a.width*a.height)[0];return v?{source:'pixabay-video',kind:'video',title:h.tags||q,url:v.url,width:v.width,height:v.height,credit:'Pixabay'}:null;}).filter(Boolean);}
async function coverrVideos(q){const k=String(process.env.COVERR_API_KEY||'').trim();if(!k)return[];const j=await stockJson('https://api.coverr.co/videos?query='+encodeURIComponent(q)+'&api_key='+encodeURIComponent(k),'Coverr');return(j.videos||[]).map(v=>{const u=v.urls?.mp4||v.video_url||v.url;return typeof u==='string'?{source:'coverr-video',kind:'video',title:v.title||q,url:u,width:Number(v.width||1920),height:Number(v.height||1080),credit:'Coverr'}:null;}).filter(Boolean);}
async function stockPhotos(q){const out=[],k=String(process.env.PIXABAY_API_KEY||'').trim(),u=String(process.env.UNSPLASH_ACCESS_KEY||'').trim();if(k)try{const j=await stockJson('https://pixabay.com/api/?key='+encodeURIComponent(k)+'&q='+encodeURIComponent(q)+'&image_type=photo&safesearch=true&per_page=8','Pixabay Photos');out.push(...(j.hits||[]).map(h=>({source:'pixabay-photo',kind:'image',title:h.tags||q,url:h.largeImageURL||h.webformatURL,width:Number(h.imageWidth||h.webformatWidth),height:Number(h.imageHeight||h.webformatHeight),credit:'Pixabay'})));}catch(e){log('Pixabay photo lookup:',e.message);}if(u)try{const j=await stockJson('https://api.unsplash.com/search/photos?client_id='+encodeURIComponent(u)+'&query='+encodeURIComponent(q)+'&per_page=8&orientation=landscape','Unsplash');out.push(...(j.results||[]).map(h=>({source:'unsplash-photo',kind:'image',title:h.alt_description||q,url:h.urls?.regular,width:Number(h.width),height:Number(h.height),credit:'Unsplash'})));}catch(e){log('Unsplash lookup:',e.message);}return out;}
async function stockMedia(q,video,sceneTranscript=''){const rs=await Promise.allSettled(video?[pixabayVideos(q),coverrVideos(q)]:[stockPhotos(q)]);return rs.flatMap(r=>r.status==='fulfilled'?r.value:[]).map(c=>({...c,sceneTranscript,stockQuery:q})).filter(metadataQc);}
function transcodeSceneVideo(input,target,sec,aspect){const w=aspect==='9:16'?1080:1920,h=aspect==='9:16'?1920:1080;const clip=duration(input);if(!(clip>sec))throw new Error('Refusing to loop/shorten media: scene duration '+sec.toFixed(3)+'s must be shorter than source clip '+clip.toFixed(3)+'s ('+input+')');run('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',input,'-t',(Math.min(clip,Math.max(1,sec)+1)).toFixed(3),'-an','-vf','scale='+w+':'+h+':force_original_aspect_ratio=increase,crop='+w+':'+h+',setsar=1','-r','30','-c:v','libx264','-preset','veryfast','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart',target]);}
function extractSceneVideoFrame(input,target,aspect){const w=aspect==='9:16'?1080:1920,h=aspect==='9:16'?1920:1080,clip=duration(input),seek=Math.max(0,Math.min(Math.max(0,clip-0.05),clip*0.5));run('ffmpeg',['-hide_banner','-loglevel','error','-y','-ss',seek.toFixed(3),'-i',input,'-frames:v','1','-vf','scale='+w+':'+h+':force_original_aspect_ratio=increase,crop='+w+':'+h+',setsar=1','-q:v','2',target]);const probe=JSON.parse(run('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','json',target]));const stream=probe.streams?.[0]||{};if(Number(stream.width||0)<640||Number(stream.height||0)<360)throw new Error('Short video frame extraction failed minimum resolution validation: '+target);}
function cuePhrase(value,transcript,min=2,max=4){const candidate=sanitizeBengaliHeadline(value),tokens=normalizedTokens(candidate),evidence=normalizedTokens(transcript);if(tokens.length<min||tokens.length>max)return '';for(let i=0;i<=evidence.length-tokens.length;i++)if(tokens.every((token,j)=>evidence[i+j]===token))return candidate;return '';}
function cueGroundedHeadline(v,t){const headline=cuePhrase(v,t,2,4);return validBengaliHeadline(headline,2,4)?headline:makeHeadline(t);}


const cfStats={generated:0,primary_flux1:0,fallback_flux2:0,failed:0,skipped_quota:0};let cfQuotaStopped=false;
const CF_PRIMARY='@cf/black-forest-labs/flux-1-schnell',CF_FALLBACK='@cf/black-forest-labs/flux-2-klein-4b';
function logCloudflareStats(){log('[Cloudflare AI] generated='+cfStats.generated+' primary_flux1='+cfStats.primary_flux1+' fallback_flux2='+cfStats.fallback_flux2+' failed='+cfStats.failed+' skipped_quota='+cfStats.skipped_quota);}
async function cloudflareRequest(model,prompt,width,height,multipart){const account=String(process.env.CLOUDFLARE_ACCOUNT_ID||'').trim(),token=String(process.env.CLOUDFLARE_API_TOKEN||'').trim();if(!account||!token)throw Error('Cloudflare credentials missing');const url='https://api.cloudflare.com/client/v4/accounts/'+encodeURIComponent(account)+'/ai/run/'+model;for(let attempt=0;attempt<2;attempt++){let response;try{const options={method:'POST',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(120000)};if(multipart){const form=new FormData();form.set('prompt',prompt);form.set('width',String(width));form.set('height',String(height));form.set('steps','4');options.body=form;}else{options.headers['Content-Type']='application/json';options.body=JSON.stringify({prompt,steps:4,width,height});}response=await fetch(url,options);}catch(e){if(attempt===0){await sleep(900);continue;}throw e;}if(response.status===402||response.status===429){const body=await response.text().catch(()=> '');if(response.status===429&&attempt===0&&!/quota|daily|limit|exceeded/i.test(body)){await sleep(1200);continue;}cfQuotaStopped=true;throw Object.assign(Error('Cloudflare quota/rate limit HTTP '+response.status+' '+body.slice(0,200)),{quota:true});}if(response.status>=500&&attempt===0){await sleep(900);continue;}if(!response.ok)throw Error('Cloudflare '+model+' HTTP '+response.status+' '+(await response.text()).slice(0,240));const type=String(response.headers.get('content-type')||'').toLowerCase();if(type.startsWith('image/'))return Buffer.from(await response.arrayBuffer());const json=await response.json(),encoded=json?.result?.image||json?.result?.data||json?.image;if(typeof encoded!=='string'||!encoded)throw Error('Cloudflare returned no image');return Buffer.from(encoded.replace(/^data:image\/[^;]+;base64,/i,''),'base64');}throw Error('Cloudflare retry exhausted');}
async function generateCloudflareImage(scene,mode,aspect){if(cfQuotaStopped){cfStats.skipped_quota++;return null;}const max=Math.max(0,Math.min(50,Number(process.env.CF_MAX_AI_IMAGES||50)||50));if(cfStats.generated>=max){cfStats.skipped_quota++;return null;}if(!process.env.CLOUDFLARE_ACCOUNT_ID||!process.env.CLOUDFLARE_API_TOKEN){cfStats.failed++;return null;}const width=aspect==='9:16'?576:1024,height=aspect==='9:16'?1024:576,subject=String(scene.aiImagePrompt||scene.imagePrompt||'').trim(),context=String(scene.videoContext||scene.transcript||'').slice(0,12000),artDirection=mode==='crimson_investigative'?'dark crimson-obsidian investigative cinematic still, deep shadows, controlled amber highlights, realistic archival documentary photography':'naturalistic high-detail documentary cinematography with grounded lighting and realistic materials',prompt='Create a '+artDirection+' for '+mode+'. Full video transcript context: '+context+'. Exact scene visual: '+(subject||'Literal scene depiction based only on: '+String(scene.transcript||''))+'. no text, no words, no letters, no watermarks, no logos';let bytes,provider='primary_flux1';try{try{bytes=await cloudflareRequest(CF_PRIMARY,prompt,width,height,true);}catch(e){if(e.quota){cfStats.skipped_quota++;log('Cloudflare quota stop:',e.message);return null;}log('Flux 1 Schnell failed; trying Flux 2 fallback:',e.message);provider='fallback_flux2';try{bytes=await cloudflareRequest(CF_FALLBACK,prompt,width,height,true);}catch(f){if(f.quota){cfStats.skipped_quota++;log('Cloudflare quota stop:',f.message);return null;}throw f;}}if(!bytes||bytes.length<=5120)throw Error('Image payload <= 5 KB');const png=bytes.length>8&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),jpg=bytes.length>3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255,ext=png?'.png':jpg?'.jpg':'.png',file=path.join(mediaDir,String(scene.id).replace(/[^A-Za-z0-9_-]/g,'_')+'-cloudflare'+ext);await fs.mkdir(mediaDir,{recursive:true});if(png||jpg)await fs.writeFile(file,bytes);else{const src=file+'.source';await fs.writeFile(src,bytes);try{run('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',src,'-frames:v','1',file]);}finally{await fs.rm(src,{force:true});}if((await fs.stat(file)).size<=5120)throw Error('Could not decode image to PNG/JPEG');const probe=JSON.parse(run('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','json',file])),stream=probe.streams?.[0]||{};if(Number(stream.width||0)<640||Number(stream.height||0)<360)throw Error('Generated image failed 640x360 validation');}cfStats.generated++;if(provider==='primary_flux1')cfStats.primary_flux1++;else cfStats.fallback_flux2++;return{id:scene.id+'-CLOUDFLARE',sceneId:scene.id,candidate:{source:'cloudflare-ai',kind:'image',title:subject,url:'https://cloudflare-ai.invalid/'+path.basename(file),width,height,localPath:file,credit:'AI-generated scene visual'},file};}catch(e){cfStats.failed++;log('Cloudflare image failed',scene.id,e.message);return null;}}
let cfStarted=0;
async function generateCloudflareSceneImages(scenes,mode,aspect){const out=[];let next=0;const max=Math.max(0,Math.min(50,Number(process.env.CF_MAX_AI_IMAGES||50)||50));const worker=async()=>{while(next<scenes.length){const scene=scenes[next++];if(cfQuotaStopped||cfStarted>=max){cfStats.skipped_quota++;continue;}cfStarted++;const item=await generateCloudflareImage(scene,mode,aspect);if(item)out.push(item);}};await Promise.all([worker(),worker()]);logCloudflareStats();return out;}
async function createGracefulFallbackImage(scene,aspect){const width=aspect==='9:16'?576:1024,height=aspect==='9:16'?1024:576,file=path.join(mediaDir,scene.id+'-fallback.png'),r=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','color=c=0x15191f:s='+width+'x'+height+':d=1','-frames:v','1',file],{encoding:'utf8'});if(r.status!==0)throw Error('Fallback image creation failed');return file;}

function run(cmd,args,options={}){const r=spawnSync(cmd,args,{encoding:'utf8',maxBuffer:64*1024*1024,...options});if(r.status!==0)throw new Error(cmd+' failed: '+(r.stderr||'').slice(-1600));return r.stdout||'';}
function walk(dir){if(!fsSync.existsSync(dir))return[];return fsSync.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);}
function find(names){return walk(root).find(f=>names.includes(path.basename(f).toLowerCase()))||null;}
function duration(file){return Number(run('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',file]).trim());}
function parseJson(text){const s=String(text||'').replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,'').trim();if(s.startsWith('[')||s.startsWith('{'))return JSON.parse(s);const a=s.indexOf('['),b=s.lastIndexOf(']');if(a>=0&&b>a)return JSON.parse(s.slice(a,b+1));const x=s.indexOf('{'),y=s.lastIndexOf('}');if(x>=0&&y>x)return JSON.parse(s.slice(x,y+1));throw new Error('Model did not return JSON');}

let modelCatalog=null,modelCatalogAvailable=false;
async function getModels(vision){
 if(modelCatalog===null){
  try{const r=await fetch(OPENROUTER_MODELS_URL,{redirect:'error',headers:openRouterHeaders(key,{'User-Agent':UA}),signal:AbortSignal.timeout(20000)});log('OpenRouter model catalog HTTP '+r.status);if(!r.ok)throw new Error('models endpoint HTTP '+r.status);const j=await r.json();modelCatalog=Array.isArray(j.data)?j.data:[];modelCatalogAvailable=true;}
  catch(e){log('OpenRouter model catalog unavailable:',e.message);modelCatalog=[];}
 }
 const free=m=>String(m.id||'').endsWith(':free')||(Number(m.pricing?.prompt)===0&&Number(m.pricing?.completion)===0);
 const fallback=vision
  ?['qwen/qwen2.5-vl-7b-instruct:free','google/gemma-3-12b-it:free','meta-llama/llama-3.2-11b-vision-instruct:free']
  :['meta-llama/llama-3.3-70b-instruct:free','qwen/qwen3-4b:free','google/gemma-3-12b-it:free'];
 const blocked=/(?:lyria|music|audio|tts|speech|whisper|embedding|embed|image|flux|stable[-_]?diffusion|dall[-_]?e|recraft|video|veo|sora|rerank|moderation|transcri|asr|toolcall|~)/i;
 if(modelCatalogAvailable){
  const eligible=modelCatalog.filter(m=>{
   const id=String(m.id||'');
   if(!id||blocked.test(id)||!free(m))return false;
   const modality=String(m.architecture?.modality||'').toLowerCase().replace(/\s/g,'');
   const inputs=(m.architecture?.input_modalities||m.input_modalities||[]).map(x=>String(x).toLowerCase());
   const outputs=(m.architecture?.output_modalities||m.output_modalities||[]).map(x=>String(x).toLowerCase());
   const textInput=inputs.includes('text')||modality.startsWith('text');
   const textOutput=outputs.includes('text')||modality.endsWith('text');
   const imageInput=inputs.includes('image')||modality.includes('image');
   return textInput&&textOutput&&(!vision||imageInput);
  }).map(m=>m.id);
  return [...fallback.filter(id=>eligible.includes(id)),...eligible.filter(id=>!fallback.includes(id))].slice(0,vision?3:12);
 }
 return fallback;
}
async function router(messages,vision=false,label='scene-planning'){
 let geminiError;
 if(geminiKey){
  try{const result=await callGemini({apiKey:geminiKey,messages,vision,log});log('AI provider success:',label,'provider=Google AI Studio','model='+result.model);return result.text;}
  catch(error){geminiError=error;log('Gemini unavailable; switching to OpenRouter backup:',label,error.message);}
 }else log('Gemini key unavailable; using OpenRouter backup:',label);
 if(!key)throw new Error('Gemini unavailable ('+(geminiError?.message||'key missing')+') and OPENROUTER_API_KEY missing');
 const models=await getModels(vision);
 if(!models.length)throw new Error('No active free OpenRouter '+(vision?'vision':'text')+' models are available');
 let last;
 for(const model of models){for(let attempt=0;attempt<3;attempt++){try{
  const r=await fetch(OPENROUTER_CHAT_URL,{method:'POST',redirect:'error',headers:openRouterHeaders(key,{'Content-Type':'application/json','HTTP-Referer':'https://github.com/erivobd/next-ai-agent','X-Title':'MotionStudio Auto-Director','User-Agent':UA}),body:JSON.stringify({model,temperature:0.2,max_tokens:7000,messages}),signal:AbortSignal.timeout(90000)});
  log('OpenRouter backup',label,'model='+model,'HTTP '+r.status);
  if(r.status===429||r.status===503||r.status>=500)throw Object.assign(new Error('OpenRouter HTTP '+r.status),{retry:true});
  if(!r.ok)throw new Error('OpenRouter HTTP '+r.status+' '+(await r.text()).slice(0,300));
  const j=await r.json(),t=j.choices?.[0]?.message?.content;if(!t)throw new Error('Empty OpenRouter response');
  log('AI provider success:',label,'provider=OpenRouter backup','model='+model);return t;
 }catch(e){last=e;if(!e.retry)break;await sleep(800*Math.pow(2,attempt));}}}
 throw last||geminiError||new Error('AI providers unavailable');
}

async function transcribe(audio){
 const raw=run('python3',[path.join(scriptDir,'transcribe-audio.py'),audio],{env:{...process.env,PYTHONIOENCODING:'utf-8',LC_ALL:'C.UTF-8'}});
 const data=JSON.parse(raw);
 if(!data.words?.length)throw new Error('No Bengali words transcribed');
 data.words=data.words.map(w=>({...w,text:String(w.text||'').replace(/\uFFFD/g,'').trim()})).filter(w=>w.text);
 const sample=String(data.transcript||data.words.map(w=>w.text).join(' ')).replace(/\uFFFD/g,'').slice(0,250);
 log('Bengali transcript preview:',sample);
 return {...data,source:'Whisper'};
}
function srtTimestamp(value){
 const match=String(value||'').trim().match(/^(\d{2,}:\d{2}:\d{2})[,.](\d{3})$/);
 if(!match)throw new Error('Invalid SRT timestamp: '+value);
 const parts=match[1].split(':').map(Number);
 return parts[0]*3600+parts[1]*60+parts[2]+Number(match[2])/1000;
}
function parseSrt(raw,dur){
 const clean=String(raw||'').replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
 const cues=[];
 for(const block of clean.split(/\n\s*\n+/)){
  const lines=block.split('\n').map(line=>line.trim()).filter(Boolean);
  const timeIndex=lines.findIndex(line=>/\d{2,}:\d{2}:\d{2}[,.]\d{3}\s*-->\s*\d{2,}:\d{2}:\d{2}[,.]\d{3}/.test(line));
  if(timeIndex<0)continue;
  const timing=lines[timeIndex].match(/(\d{2,}:\d{2}:\d{2}[,.]\d{3})\s*-->\s*(\d{2,}:\d{2}:\d{2}[,.]\d{3})/);
  if(!timing)continue;
  const start=Math.max(0,Math.min(dur,srtTimestamp(timing[1])));
  const end=Math.max(0,Math.min(dur,srtTimestamp(timing[2])));
  const cueLines=lines.slice(timeIndex+1).map(line=>line.replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim()).filter(Boolean);
  if(end<=start||!cueLines.length)continue;
  cues.push({start,end,lines:cueLines});
 }
 if(!cues.length)throw new Error('SRT file contains no valid UTF-8 subtitle cues');
 cues.sort((a,b)=>a.start-b.start);
 const words=cues.flatMap(cue=>cue.lines.map(text=>({start:cue.start,end:cue.end,text})));
 const transcript=words.map(word=>word.text).join(' ');
 log('Parsed SRT cues:',cues.length,'subtitle lines:',words.length);
 return {words,transcript,source:'SRT',cues};
}

function scenesFromSrt(cues,dur){
 const input=Array.isArray(cues)?cues:[],source=input.filter(c=>Number.isFinite(c.start)&&Number.isFinite(c.end)&&c.start>=0&&c.end>c.start&&c.end<=dur+0.001);
 if(!source.length)throw Error('SRT has no valid cues');
 if(source.length!==input.length)throw Error('SRT contains invalid/out-of-audio cues; refusing to drop cues and desynchronize the storyboard');
 const words=distributeSrtWords(source);
 if(!words.length)throw Error('SRT contains no usable words for scene planning');
 const targetCount=Math.min(Math.max(1,Math.ceil(dur/7.5)),words.length);
 const maxCut=Math.max(8,dur/targetCount);
 const scenes=sceneGroups(words,dur,Math.min(5,dur/targetCount),maxCut,false);
 for(let i=0;i<scenes.length;i++){
  const scene=scenes[i];
  if(!scene.transcript.trim()){
   const nearest=words.reduce((best,word)=>Math.abs((word.start+word.end)/2-(scene.start+scene.end)/2)<Math.abs((best.start+best.end)/2-(scene.start+scene.end)/2)?word:best,words[0]);
   scene.transcript=nearest.text;
  }
  const cueIndex=source.findIndex(cue=>cue.end>scene.start&&cue.start<scene.end);
  scene.srtCueIndex=cueIndex>=0?cueIndex+1:undefined;
  scene.id='S'+String(i+1).padStart(2,'0');
 }
 const gaps=scenes.slice(1).filter((scene,i)=>Math.abs(scenes[i].end-scene.start)>0.002);
 if(gaps.length||Math.abs(scenes[0].start)>0.002||Math.abs(scenes.at(-1).end-dur)>0.002)throw Error('SRT-derived scene timeline does not cover the complete audio without gaps');
 log('SRT scene timing: '+source.length+' cues -> '+scenes.length+' word-timed scenes; target 5–8s; full audio coverage, no subtitle overlay');
 return scenes;
}
function parseScript(raw,dur){
 const rawText=String(raw||'').replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
 if(/\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->\s*\d{2}:\d{2}:\d{2}[,.]\d{3}/.test(rawText)){
  log('script.txt contains SRT timestamps; using exact 1:1 SRT cue parser');
  return parseSrt(rawText,dur);
 }
 const text=rawText.replace(/\uFFFD/g,'').replace(/\s+/g,' ').trim();
 if(!text)throw new Error('script.txt is empty');
 const sentences=text.split(/(?<=[।.!?])\s+/u).map(x=>x.trim()).filter(Boolean);
 const tokens=sentences.flatMap(sentence=>sentence.match(/[\p{L}\p{M}\p{N}\u200C\u200D]+(?:['’][\p{L}\p{M}\p{N}\u200C\u200D]+)*/gu)||[]);
 if(!tokens.length)throw new Error('script.txt contains no Bengali/Unicode words');
 let count=Math.min(Math.max(1,Math.ceil(dur/5.5)),tokens.length);
 while(count>1&&dur/count<3.5)count--;
 const groups=Array.from({length:count},(_,index)=>tokens.slice(
  Math.floor(index*tokens.length/count),
  Math.floor((index+1)*tokens.length/count)
 )).filter(group=>group.length>0);
 const words=[],cues=[];
 groups.forEach((group,index)=>{
  const start=dur*index/groups.length;
  const end=index===groups.length-1?dur:dur*(index+1)/groups.length;
  const value=group.join(' ');
  cues.push({start,end,lines:[value]});
  words.push({start,end,text:value,phraseEnd:true});
 });
 if(cues.some(c=>c.end-c.start<3.5-0.01))throw new Error('script.txt produced a scene shorter than 3.5 seconds');
 log('Parsed script.txt:',sentences.length,'sentences,',cues.length,'timed script segments');
 return {words,transcript:text,source:'Script',cues};
}

function normalizedTokens(value){
 const normalized=String(value||'').normalize('NFKC').replace(/[০-৯]/g,d=>'০১২৩৪৫৬৭৮৯'.indexOf(d)).toLowerCase();
 return normalized.match(/[\p{L}\p{M}\p{N}%\u200C\u200D]+/gu)||[];
}
function groundedPhrase(value,transcript,minWords=1,maxWords=Infinity){
 const raw=String(value||'').replace(/\uFFFD/g,'').replace(/\s+/g,' ').trim();
 const tokens=normalizedTokens(raw),evidence=new Set(normalizedTokens(transcript));
 if(tokens.length<minWords||tokens.length>maxWords||!tokens.every(token=>evidence.has(token)))return '';
 return raw;
}
function safeSceneData(value, transcript){
 const digits=String(transcript||'').replace(/[০-৯]/g,d=>'০১২৩৪৫৬৭৮৯'.indexOf(d)).replace(/[,٬]/g,'');
 const evidence=new Set((digits.match(/\d+(?:\.\d+)?/g)||[]));
 const visit=(item)=>{
  if(typeof item==='number')return evidence.has(String(item))?item:undefined;
  if(typeof item==='string'){
   const matches=item.replace(/[০-৯]/g,d=>'০১২৩৪৫৬৭৮৯'.indexOf(d)).match(/\d+(?:\.\d+)?/g)||[];
   return matches.every(n=>evidence.has(n))&&groundedPhrase(item,transcript,1)?item:undefined;
  }
  if(Array.isArray(item))return item.map(visit).filter(v=>v!==undefined);
  if(item&&typeof item==='object'){const out={};for(const [key,child] of Object.entries(item)){const v=visit(child);if(v!==undefined)out[key]=v;}return out;}
  return item;
 };
 return visit(value)||{};
}

function sceneGroups(words,dur,minCut=3.5,maxCut=5.5,forceEven=false){
 let count=Math.max(1,Math.ceil(dur/maxCut));
 while(count>1&&dur/count<minCut)count--;
 if(forceEven&&count%2===1&&dur/(count+1)>=minCut&&dur/(count+1)<=maxCut)count++;
 const boundaries=[0];
 for(let i=1;i<count;i++){
  const previous=boundaries.at(-1),remaining=count-i,ideal=dur*i/count;
  const lower=Math.max(previous+minCut,dur-remaining*maxCut);
  const upper=Math.min(previous+maxCut,dur-remaining*minCut);
  const wordEnds=words.map(w=>Number(w.end)).filter(t=>Number.isFinite(t)&&t>lower&&t<=upper);
  const phraseEnds=words.filter(w=>w.phraseEnd).map(w=>Number(w.end)).filter(t=>Number.isFinite(t)&&t>lower&&t<=upper);
  const candidates=phraseEnds.length?phraseEnds:wordEnds;
  const boundary=candidates.length?candidates.reduce((best,t)=>Math.abs(t-ideal)<Math.abs(best-ideal)?t:best,candidates[0]):Math.min(upper,Math.max(lower,ideal));
  boundaries.push(Number(boundary.toFixed(3)));
 }
 boundaries.push(dur);
 const out=[];
 for(let i=0;i<count;i++){
  const start=i===0?0:boundaries[i],end=i===count-1?dur:boundaries[i+1];
  const spoken=words.filter(w=>((w.start+w.end)/2)>=start&&((w.start+w.end)/2)<end);
  out.push({id:'S'+String(i+1).padStart(2,'0'),start,end,transcript:spoken.map(w=>w.text).join(' ')});
 }
 if(dur>=7&&out.some(s=>(s.end-s.start)<minCut-0.002||(s.end-s.start)>maxCut+0.002))throw new Error('Could not satisfy strict '+minCut+'–'+maxCut+' second scene pacing');
 return out;
}

function validBengaliHeadline(value,min=2,max=4){const text=sanitizeBengaliHeadline(value),words=text.split(/\s+/).filter(Boolean);if(words.length<min||words.length>max||!/[\u0980-\u09FF]/.test(text)||/[A-Za-z]/.test(text))return false;const last=words.at(-1).replace(/[।!?.,;:]+$/g,'');return !/^(?:থেকে|এর|র|কে|করে|দিয়ে|দিয়ে|দিয়েছিল|দিয়েছিল|ছিল|হয়েছিল|হয়েছিল|যে|এবং|ও|কিন্তু|কারণে|জন্য|দিকে|পর|সাথে|মধ্যে)$/u.test(last);}
function defaultData(template,s,index){
 const yearMatch=s.transcript.match(/(?:19|20)\d{2}|[০-৯]{4}/);
 const year=yearMatch?Number(yearMatch[0].replace(/[০-৯]/g,d=>'০১২৩৪৫৬৭৮৯'.indexOf(d))):undefined;
 const base={headline:s.headline,excerpt:s.transcript.slice(0,180)};
 if(year!==undefined)base.year=year;
 if(template==='timeline-counter'&&year!==undefined)base.value=year;
 return base;
}
const LOCATION_TERMS=[
 ['কেপ ক্যানাভেরাল','Cape Canaveral'],['ফ্লোরিডা','Florida'],['হিউস্টন','Houston'],['যুক্তরাষ্ট্র','United States'],['আমেরিকা','United States'],['চাঁদ','Moon'],['পৃথিবী','Earth'],['লন্ডন','London'],['ঢাকা','Dhaka'],['বাংলাদেশ','Bangladesh'],['কলকাতা','Kolkata'],['ভারত','India'],['চীন','China'],['রোম','Rome'],['ইতালি','Italy'],['পম্পেই','Pompeii'],['মিশর','Egypt'],['নাইল','Nile'],['আটলান্টিক','Atlantic Ocean'],['প্রশান্ত','Pacific Ocean'],['জাপান','Japan'],['বার্লিন','Berlin'],['প্যারিস','Paris'],['মস্কো','Moscow'],['কঙ্গো','Congo'],['আফ্রিকা','Africa']
];
function extractLocations(transcript){
 const text=String(transcript||'').toLowerCase(),found=[];
 for(const [bn,en] of LOCATION_TERMS)if(text.includes(bn)&&!found.includes(en))found.push(en);
 return found.slice(0,2);
}
function sanitizeArchiveQuery(value){
 const fluff=new Set(['archival','archive','archives','footage','historic','historical','public','domain','documentary','photographs','photograph','photos','photo','film','films','video','videos','clip','clips','nasa','images','image','collection','free','hd']);
 const words=String(value||'').normalize('NFKC').replace(/[^A-Za-z0-9' -]/g,' ').split(/\s+/).map(w=>w.trim()).filter(Boolean).filter(w=>!fluff.has(w.toLowerCase()));
 const unique=[];for(const word of words)if(!unique.some(x=>x.toLowerCase()===word.toLowerCase()))unique.push(word);
 return unique.length>=2?unique.slice(0,3).join(' '):'';
}
function offlinePlan(scenes,images){return scenes.map((s,i)=>{
 const locations=extractLocations(s.transcript);
 let template=templates[i%templates.length];
 if(template==='globe-map'&&locations.length<2)template='newspaper-highlight';
 const data=defaultData(template,s,i);
 if(template==='globe-map'){data.from=locations[0];data.to=locations[1];}
 return {...s,headline:makeHeadline(s.transcript),kicker:'তথ্যচিত্র',tone:tones[i%3],template,queries:[],userImage:null,data};
});}
function makeHeadline(transcript){
 const words=sanitizeBengaliHeadline(transcript).match(/[\u0980-\u09FF\u200C\u200D]+/gu)||[];
 for(const count of [4,3,2]){
  if(words.length<count)continue;
  const candidate=words.slice(0,count).join(' ');
  if(validBengaliHeadline(candidate,2,4))return candidate;
 }
 return words.slice(0,Math.min(3,words.length)).join(' ')||'মূল ঘটনা';
}
function fallbackImagePrompt(scene,globalTopic=''){
 const narration=String(scene?.transcript||'').replace(/\s+/g,' ').trim().slice(0,900);
 return 'Create a realistic, cinematic documentary visual for this exact spoken narration: '+narration+'. Overall story context: '+String(globalTopic||currentVideoContext||'').slice(0,500)+'. Depict only locations, objects and events grounded in this narration. No text, labels, logos or watermarks.';
}

const EXPLAINER_TEMPLATES=['explainer-hero','explainer-checklist','explainer-comparison-bars','explainer-hub-spoke','explainer-layers','explainer-gauge','explainer-reviews','explainer-versus','explainer-reject','explainer-trophy'];
function explainerHeadline(value, transcript){const h=cuePhrase(value,transcript,2,4);return validBengaliHeadline(h,2,4)?h:'';}
function offlineExplainerTemplate(transcript,index,previous){
 const t=String(transcript||'').toLowerCase();
 const rules=[
  ['explainer-reject',/(ভুল|মিথ্যা|ভুয়া|ভ্রান্ত|গুজব|প্রমাণিত নয়|সত্য নয়|false|myth|debunk)/i],
  ['explainer-trophy',/(জয়|জিত|সফল|ফলাফল|সেরা|চ্যাম্পিয়ন|উপসংহার|শেষে|winner|result|success)/i],
  ['explainer-reviews',/(রিভিউ|রেটিং|মতামত|তারকা|ব্যবহারকারী|জনপ্রিয়তা|review|rating|stars?)/i],
  ['explainer-versus',/(বনাম|তুলনা|পার্থক্য|অন্যদিকে|বিপরীতে|versus|compared)/i],
  ['explainer-gauge',/(শতাংশ|পারসেন্ট|%|পরিমাণ|মাত্রা|গতি|দূরত্ব|মিটার|কিলোমিটার|কেজি|ডিগ্রি|ব্যাটারি|চার্জ|সংখ্যা)/i],
  ['explainer-comparison-bars',/(বেশি|কম|উচ্চতর|নিম্নতর|দ্বিগুণ|তিনগুণ|অনুপাত|হারের তুলনা)/i],
  ['explainer-checklist',/(ধাপ|প্রথমে|দ্বিতীয়|তৃতীয়|পর্যায়|পদ্ধতি|কারণগুলো|উপায়|নিয়ম)/i],
  ['explainer-layers',/(স্তর|ধাপে ধাপে|ভিতরে|গঠন|কাঠামো|আস্তরণ|layers?)/i],
  ['explainer-hub-spoke',/(সংযুক্ত|সম্পর্ক|যোগাযোগ|নেটওয়ার্ক|চারদিকে|কেন্দ্র|পরস্পর)/i]
 ];
 let chosen=rules.find(([,pattern])=>pattern.test(t))?.[0]||'explainer-hero';
 if(chosen===previous){
  const alternative=rules.find(([id,pattern])=>id!==previous&&pattern.test(t));
  chosen=alternative?.[0]||'explainer-hero';
  if(chosen===previous)chosen=EXPLAINER_TEMPLATES[(index+1)%EXPLAINER_TEMPLATES.length];
 }
 return chosen;
}
function offlineExplainerData(transcript,headline,template){
 const source=String(transcript||'').replace(/\uFFFD/g,'').replace(/\s+/g,' ').trim();
 const split=source.split(/[,;।!?]|(?: এবং | ও | তারপর | এছাড়া )/).map(v=>v.trim()).filter(v=>v.length>2);
 const items=split.slice(0,5);
 const labels=items.slice(0,5).map(v=>v.split(/\s+/).slice(0,3).join(' '));
 const numberMatches=source.replace(/[০-৯]/g,d=>'০১২৩৪৫৬৭৮৯'.indexOf(d)).match(/\d+(?:\.\d+)?/g)||[];
 const hasPct=/(%|শতাংশ|percent)/i.test(source);
 const percent=hasPct&&numberMatches.length?Math.max(0,Math.min(100,Number(numberMatches[0]))):undefined;
 const data={headline,sub:source.slice(0,130),kicker:headline};
 if(template==='explainer-checklist'&&items.length)data.items=items;
 if(['explainer-hub-spoke','explainer-versus','explainer-layers'].includes(template)&&labels.length)data.labels=labels;
 if(template==='explainer-gauge'&&percent!==undefined)data.percent=percent;
 if(template==='explainer-comparison-bars'&&numberMatches.length>=2)data.bars=numberMatches.slice(0,3).map((value,index)=>({label:labels[index]||('তথ্য '+(index+1)),value:Number(value)}));
 if(template==='explainer-reviews'&&labels.length)data.reviews=labels.slice(0,3).map(name=>({name}));
 if(template==='explainer-reject'){data.claim=items[0]||headline;data.reason=items[1]||headline;}
 return data;
}
async function planExplainerScenes(scenes){
 const compact=scenes.map(s=>({id:s.id,start:s.start,end:s.end,transcript:s.transcript}));
 try{
  const globalTranscript=scenes.map(s=>s.transcript).join(' ').replace(/\s+/g,' ').trim();
  const prompt='Create a pure 2D vector explainer storyboard. Return one JSON object with globalTopic and scenes; globalTopic is a concise English name for the entire story. The complete global transcript is the only factual source and defines one global topic. Map every beat to the best matching module from '+EXPLAINER_TEMPLATES.join(', ')+'. Never add unsupported facts, numbers, dates, percentages, rankings, names or causes. Return strict JSON {"globalTopic":"concise English story name","scenes":[{"id":"","headline":"complete 2-4 word Bengali headline","cardData":{},"kicker":"short Bengali section label","sub":"short grounded support line","template":"explainer-hero","data":{"labels":[],"items":[],"bars":[{"label":"","value":0}],"percent":0,"reviews":[{"name":""}],"label":"","claim":"","reason":""}}]}. Use different modules in consecutive scenes. Use percentages and bar values only if the exact numbers are stated in that scene transcript; otherwise omit them. Checklist items, labels, and review names must be concise and directly supported by the beat. Select explainer-reject only for an explicit false claim/debunk, explainer-trophy only for a clear result/finale. No photos, videos, maps, or stock assets. Full transcript: '+globalTranscript+'. Timed Bengali beats: '+JSON.stringify(compact);
  const answer=parseJson(await router([{role:'system',content:'Return valid JSON only. Do not invent facts. All Bengali strings must be valid UTF-8.'},{role:'user',content:prompt}],false,'motion-explainer-storyboard'));
  if(answer?.globalTopic)currentVideoContext=String(answer.globalTopic)+' | '+globalTranscript;
  const rows=Array.isArray(answer)?answer:answer.scenes;
  if(!Array.isArray(rows))throw new Error('No explainer scenes array');
  let previous='';
  return scenes.map((scene,index)=>{
   const row=rows.find(x=>x.id===scene.id)||rows[index]||{};
   let template=EXPLAINER_TEMPLATES.includes(row.template)?row.template:EXPLAINER_TEMPLATES[index%EXPLAINER_TEMPLATES.length];
   const hasQuantifiedContext=/[0-9০-৯]/.test(scene.transcript)&&/(%|শতাংশ|percent|পরিমাণ|মাত্রা|গতি|দূরত্ব|মিটার|কিলোমিটার|কেজি|ডিগ্রি|ব্যাটারি|চার্জ)/i.test(scene.transcript);
   const hasReviewContext=/(রিভিউ|রেটিং|মতামত|তারকা|review|rating|stars?)/i.test(scene.transcript);
   const hasDebunkContext=/(ভুল|মিথ্যা|ভুয়া|ভ্রান্ত|গুজব|false|myth|debunk)/i.test(scene.transcript);
   const hasOutcomeContext=/(জয়|জিত|সফল|ফলাফল|সেরা|চ্যাম্পিয়ন|উপসংহার|শেষে|winner|result|success)/i.test(scene.transcript);
   if((template==='explainer-gauge'||template==='explainer-comparison-bars')&&!hasQuantifiedContext)template='explainer-hero';
   if(template==='explainer-reviews'&&!hasReviewContext)template='explainer-hero';
   if(template==='explainer-reject'&&!hasDebunkContext)template='explainer-hero';
   if(template==='explainer-trophy'&&!hasOutcomeContext)template='explainer-hero';
   if(template===previous)template=EXPLAINER_TEMPLATES.find(t=>t!==previous)||'explainer-hero';
   previous=template;
   const headline=explainerHeadline(row.headline,scene.transcript)||makeHeadline(scene.transcript);
   const aiImagePrompt=String(row.aiImagePrompt||row.imagePrompt||'').trim()||fallbackImagePrompt(scene,answer?.globalTopic||'');
   const cardSource=row.cardData&&typeof row.cardData==='object'?row.cardData:row.data;
   const data=safeSceneData(cardSource&&typeof cardSource==='object'?cardSource:{},scene.transcript);
   const sub=safeSceneData(String(row.sub||''),scene.transcript)||scene.transcript.slice(0,130);
   const kicker=safeSceneData(String(row.kicker||''),scene.transcript)||headline;
   return {...scene,template,headline,aiImagePrompt,imagePrompt:aiImagePrompt,kicker,subtitle:sub,queries:[],userImage:null,cardData:data,data:{...data,headline,sub,kicker},transition:index%2?'whip-zoom':'glitch-bar',sfx:index%2?'pop':'whoosh'};
  });
 }catch(error){
  log('Motion explainer AI planning fallback:',error.message);
  let previous='';
  return scenes.map((scene,index)=>{
   const template=offlineExplainerTemplate(scene.transcript,index,previous);
   previous=template;
   const headline=makeHeadline(scene.transcript);
   const aiImagePrompt=fallbackImagePrompt(scene,globalTranscript);
   const data=offlineExplainerData(scene.transcript,headline,template);
   return {...scene,template,headline,aiImagePrompt,imagePrompt:aiImagePrompt,kicker:headline,subtitle:scene.transcript,queries:[],userImage:null,cardData:data,data,transition:index%2?'whip-zoom':'glitch-bar',sfx:index%2?'pop':'whoosh'};
  });
 }
}

function normalizePlannedEntries(plan,label='scene planner'){
 const plannedEntries=Array.isArray(plan)?plan:(Array.isArray(plan?.entries)?plan.entries:(Array.isArray(plan?.scenes)?plan.scenes:[]));
 if(plannedEntries.length===0)throw new Error(label+' returned no planned scenes (expected an array, { entries: [...] }, or { scenes: [...] })');
 return plannedEntries;
}

function formatTime(n){const ms=Math.max(0,Math.round(n*1000)),h=Math.floor(ms/3600000),m=Math.floor(ms%3600000/60000),s=Math.floor(ms%60000/1000),z=ms%1000;return[h,m,s].map(x=>String(x).padStart(2,'0')).join(':')+','+String(z).padStart(3,'0');}

async function preview(c,file,id){
 const dir=path.join(root,'.qc');await fs.mkdir(dir,{recursive:true});
 if(c.kind==='video'){
  const d=duration(file),frames=[];
  for(const [i,p] of [0.2,0.5,0.8].entries()){
   const f=path.join(dir,id+'-'+i+'.jpg');
   run('ffmpeg',['-hide_banner','-loglevel','error','-y','-ss',String(Math.max(.1,d*p)),'-i',file,'-frames:v','1','-vf','scale=480:270:force_original_aspect_ratio=decrease,pad=480:270:(ow-iw)/2:(oh-ih)/2',f]);frames.push(f);
  }
  const strip=path.join(dir,id+'-strip.jpg');
  run('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',frames[0],'-i',frames[1],'-i',frames[2],'-filter_complex','hstack=inputs=3',strip]);return strip;
 }
 const f=path.join(dir,id+'-image-strip.jpg');
 run('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',file,'-filter_complex','[0:v]scale=480:270:force_original_aspect_ratio=increase,crop=480:270,split=3[a][b][c];[a][b][c]hstack=inputs=3','-frames:v','1',f]);return f;
}

async function stockMidpointPreview(item){
 const dir=path.join(root,'.qc');await fs.mkdir(dir,{recursive:true});
 const paths=[];
 if(item.candidate.kind==='video'){
  const d=duration(item.file);
  for(const [i,p] of [0.25,0.65].entries()){
   const f=path.join(dir,item.id+'-qc-'+i+'.jpg');
   run('ffmpeg',['-hide_banner','-loglevel','error','-y','-ss',String(Math.max(.05,d*p)),'-i',item.file,'-frames:v','1','-vf','scale=480:-2:flags=lanczos',f]);
   paths.push(f);
  }
 }else{
  const f=path.join(dir,item.id+'-qc-image.jpg');
  run('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',item.file,'-frames:v','1','-vf','scale=480:-2:flags=lanczos',f]);
  paths.push(f);
 }
 return paths;
}
async function stockVisionQcBatch(items){
 if(!items.length)return [];
 if(!geminiKey)throw new Error('[vision-qc] GEMINI_API_KEY missing; mandatory visual gate cannot fail open');
 const results=[];
 for(let offset=0;offset<items.length;offset+=6){
  const batch=items.slice(offset,offset+6);
  const parts=[{type:'text',text:'MANDATORY DOCUMENTARY VISUAL QC. Inspect every attached scene independently and compare its actual image frames with the exact Bengali narration and intended subject. PASS only if the visual clearly and literally matches. REJECT for any watermark, stock logo, TV chyron, garbled/corrupted text, unrelated subject, generic filler/nature, blank/black/corrupt frame, or duplicate/reused scene. Examples: reject medical ECG for control room, wind turbine for nuclear centrifuges, music studio for cyber center, microscope for computer code. For videos inspect BOTH supplied frames. Compare all scenes in this batch for duplicates. Return strict JSON array with one row per index: {"index":0,"verdict":"PASS"|"REJECT","reason":"...","correctedQuery":"specific literal English stock search query"}. Missing, malformed or uncertain verdict MUST be REJECT.'}];
  for(let i=0;i<batch.length;i++){
   const item=batch[i],frames=await stockMidpointPreview(item);
   parts.push({type:'text',text:JSON.stringify({index:i,sceneId:item.sceneId,narration:String(item.candidate.sceneTranscript||item.sceneTranscript||item.transcript||''),intendedSubject:String(item.expectedVisualDescription||item.imagePrompt||''),candidateTitle:String(item.candidate.title||''),source:String(item.candidate.source||''),kind:item.candidate.kind,frameCount:frames.length})});
   for(const f of frames){const bytes=await fs.readFile(f);parts.push({type:'image_url',image_url:{url:'data:image/jpeg;base64,'+bytes.toString('base64'),detail:'high'}});}
  }
  const response=await callGeminiVisionOnce({apiKey:geminiKey,messages:[{role:'user',content:parts}],log});
  const parsed=parseJson(response.text),rows=Array.isArray(parsed)?parsed:[];
  for(let i=0;i<batch.length;i++){
   const item=batch[i],row=rows.find(x=>Number(x.index)===i);
   const pass=row?.verdict==='PASS'&&typeof row.reason==='string';
   const reason=String(row?.reason||'missing/invalid Gemini verdict');
   log('[vision-qc] '+item.sceneId+' '+(pass?'PASS':'REJECT')+' ('+reason.slice(0,160)+')');
   results.push({item,pass,reason,correctedQuery:String(row?.correctedQuery||'').trim()});
  }
 }
 return results;
}


async function retryRejectedStock(rows,scenes,videoPreference,downloaded,approved){
 const rejected=new Map();
 for(const row of rows||[])if(!row.pass&&row.correctedQuery&&!rejected.has(row.item.sceneId))rejected.set(row.item.sceneId,row.correctedQuery);
 if(!rejected.size)return;
 const existing=new Set(downloaded.map(x=>x.candidate.url).filter(Boolean)),retryItems=[];
 for(const [sceneId,query] of rejected){
  const scene=scenes.find(x=>x.id===sceneId);if(!scene)continue;
  const literal=String(query).replace(/[^A-Za-z0-9 -]/g,' ').trim().split(/\s+/).slice(0,6).join(' ');
  if(literal.length<4)continue;
  scene.correctedVisualQuery=literal;
  scene.imagePrompt=String(scene.imagePrompt||'')+' Corrected literal visual subject: '+literal+'.';
  log('[vision-qc] '+sceneId+' retry 1/2 with corrected literal stock query: '+literal);
  const candidates=await stockMedia(literal,Boolean(videoPreference.get(sceneId)),scene.transcript);
  let n=0;
  for(const candidate of candidates){
   if(n>=2||!candidate.url||existing.has(candidate.url))continue;
   existing.add(candidate.url);
   const ext=candidate.kind==='video'?'.mp4':'.jpg',file=path.join(root,'.qc',sceneId+'-retry-'+(++n)+ext);
   try{
    await fs.mkdir(path.dirname(file),{recursive:true});
    await downloadCandidate(candidate,file);
    if(!fsSync.existsSync(file)||fsSync.statSync(file).size<=4096)throw Error('Downloaded retry asset is empty');
    retryItems.push({id:sceneId+'-RETRY'+n,sceneId,candidate,file,expectedVisualDescription:scene.imagePrompt||''});
   }catch(error){log('[vision-qc] retry asset rejected '+sceneId+': '+error.message)}
  }
 }
 if(!retryItems.length)return;
 const retryResults=await stockVisionQcBatch(retryItems);
 for(const row of retryResults){if(row.pass){downloaded.push(row.item);approved.add(row.item.id);log('[vision-qc] '+row.item.sceneId+' retry 1/2 PASS');}else log('[vision-qc] '+row.item.sceneId+' retry 1/2 REJECT ('+row.reason+') -> FLUX retry 2/2');}
}

function officialArchiveAsset(candidate){
 try{
  const host=new URL(candidate.url).hostname.toLowerCase();
  return (candidate.source==='nasa'&&host.endsWith('nasa.gov')||candidate.source==='loc'&&host==='www.loc.gov'||candidate.source==='loc'&&host.endsWith('.loc.gov'))&&metadataQc(candidate);
 }catch{return false;}
}


const CRIMSON_CARD_TEMPLATES=['crimson-numbered-list','crimson-chapter-card','crimson-alert-popup','crimson-toggle-switches','crimson-strikethrough-warning','crimson-live-counter','crimson-scanner-card','crimson-newspaper-clipping'];
const CRIMSON_SFX={
 'crimson-footage-hook':'pop','crimson-numbered-list':'pop','crimson-chapter-card':'slam',
 'crimson-alert-popup':'click','crimson-toggle-switches':'click','crimson-strikethrough-warning':'slam',
 'crimson-live-counter':'pop','crimson-scanner-card':'glitch','crimson-newspaper-clipping':'whoosh'
};
function crimsonWordsFromSrt(cues){
 return (cues||[]).flatMap(cue=>{
  const tokens=String(cue.lines.join(' ')).split(/\s+/).filter(Boolean);
  const weights=tokens.map(t=>Math.max(1,t.replace(/[^\p{L}\p{M}\p{N}]/gu,'').length));
  const total=weights.reduce((a,b)=>a+b,0)||1;let used=0;
  return tokens.map((token,index)=>{
   const start=cue.start+(cue.end-cue.start)*used/total;used+=weights[index];
   const end=cue.start+(cue.end-cue.start)*used/total;
   return {start,end,text:token,phraseEnd:/[।!?;,.]$/.test(token)||index===tokens.length-1};
  });
 });
}
function crimsonPhrases(source){
 const clean=String(source||'').replace(/\uFFFD/g,'').replace(/\s+/g,' ').trim();
 const phrases=clean.split(/[,;।!?]|(?: এবং | ও | তারপর | এছাড়া | কিন্তু | কারণ )/).map(x=>x.trim()).filter(x=>x.length>2);
 if(phrases.length>=2)return phrases.slice(0,5);
 const words=clean.split(/\s+/).filter(Boolean),out=[];
 for(let i=0;i<words.length;i+=4)if(words.slice(i,i+4).length>=2)out.push(words.slice(i,i+4).join(' '));
 return out.slice(0,5);
}
function crimsonFallbackTemplate(source){
 const t=String(source||'');
 if(/(?:ভুল|মিথ্যা|ভুয়া|ভ্রান্ত|গুজব|সত্য নয়|প্রমাণিত নয়)/.test(t))return 'crimson-strikethrough-warning';
 if(/(?:\d|[০-৯])/.test(t)&&/(?:%|শতাংশ|কোটি|মিলিয়ন|মিলিয়ন|ডলার|\$|টাকা)/i.test(t))return 'crimson-live-counter';
 if(/(?:প্রথম|দ্বিতীয়|তৃতীয়|চতুর্থ|ধাপ|কারণ|উপায়|নম্বর)/.test(t))return 'crimson-numbered-list';
 if(/(?:সতর্ক|বিপদ|ঝুঁকি|সতর্কতা|জরুরি)/.test(t))return 'crimson-alert-popup';
 if(/(?:বনাম|তুলনা|পার্থক্য|বিপরীতে|অন্যদিকে)/.test(t))return 'crimson-toggle-switches';
 if(/(?:ইতিহাস|১৯\d\d|২০\d\d|পুরনো|সংবাদপত্র)/.test(t))return 'crimson-newspaper-clipping';
 if(/(?:স্তর|গঠন|নথি|প্রমাণ|তথ্য|রিপোর্ট)/.test(t))return 'crimson-scanner-card';
 return 'crimson-chapter-card';
}
function crimsonHook(value){const h=sanitizeBengaliHeadline(value);return validBengaliHeadline(h,2,4)?h:'';}
async function planCrimsonScenes(scenes,images){
 const compact=scenes.map(s=>({id:s.id,start:s.start,end:s.end,text:s.transcript}));
 const videoContext=scenes.map(s=>s.transcript).join(' ').replace(/\s+/g,' ').trim();
 let rows=[];
 try{
const prompt='Create a high-retention crimson investigative documentary edit plan. The ENTIRE VIDEO TRANSCRIPT defines the topic and every scene cue. Return one JSON object with globalTopic and scenes. Each scene must include id, layout, template, headline, title, mediaPreference, stockQuery, archiveQuery, imagePrompt, cardData, transition, sfx and userImage. Set mediaPreference="stock_video" for genuinely filmable moving visuals commonly found in stock video (dark hacker typing, server-room corridor, USB plugging into PC, control-room monitors, city skyline, radar screen, coding monitor); set "stock_photo" for a specific, genuinely relevant still photograph available from Pixabay/Unsplash; set "ai_image" for specific historical, geopolitical, technical, metaphorical or hard-to-film visuals (named facilities, historical events, industrial centrifuges, cyber-weapons destroying machinery). Target 40-50% stock_video and 50-60% ai_image across scenes. stockQuery must be an ultra-specific 2-4 word English visual phrase, never vague single words such as virus, science, nuclear or technology. imagePrompt must be a rich, moody, dark-cinematic documentary prompt tailored to the exact spoken cue and full story, with specific objects, setting, lighting and camera composition. Never drift to biology, microscopes or smiling office scenes. Alternate footage/card by index. Every headline/title must be a complete self-contained Bengali punchline of exactly 2-4 words grounded only in that exact cue; never truncate or borrow from neighboring cues. Return empty if invalid. Include a topic-specific archiveQuery only when useful. Never invent facts. Full video transcript: '+videoContext+'. Exact scene cues: '+JSON.stringify(compact)+'. User images: '+JSON.stringify(images);
  const answer=parseJson(await router([{role:'system',content:'Return strict JSON only. Do not invent factual content. Bengali must be valid UTF-8.'},{role:'user',content:prompt}],false,'crimson-investigative-storyboard'));
  rows=Array.isArray(answer)?answer:answer.scenes;
  if(!Array.isArray(rows))throw new Error('No crimson scene array returned');
 }catch(error){log('Crimson planner offline fallback:',error.message);}
 let previousLayout='';
 return scenes.map((scene,index)=>{
  const row=rows.find(x=>x.id===scene.id)||rows[index]||{};
  const footage=index%2===0;
  const layout=footage?'footage':'card';
  if(layout===previousLayout)throw new Error('Crimson layout alternation invariant failed at '+scene.id);
  previousLayout=layout;
  const headline=cueGroundedHeadline(row.headline,scene.transcript);
  const sceneImagePrompt=String(row.aiImagePrompt||row.imagePrompt||'').trim()||fallbackImagePrompt(scene,videoContext);
  const phrases=crimsonPhrases(scene.transcript);
  if(footage){
   const archiveQuery=sanitizeArchiveQuery(row.archiveQuery||'');
   const imagePrompt=sceneImagePrompt;
   const queries=archiveQuery?[archiveQuery]:[];
   const userImage=images.includes(row.userImage)?row.userImage:(images.length?images[Math.floor(index/2)%images.length]:null);
   return {...scene,layout,template:'crimson-footage-hook',headline,title:headline,archiveQuery,mediaPreference:resolveMediaPreference(row.mediaPreference,scene),stockQuery:stockQuery(row.stockQuery||row.stockVideoQuery,scene),stockVideoQuery:stockQuery(row.stockQuery||row.stockVideoQuery,scene),imagePrompt,aiImagePrompt:imagePrompt,videoContext,queries,userImage,data:{headline},transition:'glitch-bar',sfx:'pop'};
  }
  let template=CRIMSON_CARD_TEMPLATES.includes(row.template)?row.template:crimsonFallbackTemplate(scene.transcript);
  const cardSource=row.cardData&&typeof row.cardData==='object'?row.cardData:row.data;
  const raw=cardSource&&typeof cardSource==='object'?safeSceneData(cardSource,scene.transcript):{};
  const groundedTitle=cuePhrase(row.title,scene.transcript,2,4);const data={...raw,headline,title:validBengaliHeadline(groundedTitle,2,4)?groundedTitle:headline,caseId:String(index+1).padStart(2,'0')};
  const items=(Array.isArray(row.items)?row.items:[]).map(x=>groundedPhrase(x,scene.transcript,2,5)).filter(Boolean);
  const labels=(Array.isArray(row.labels)?row.labels:[]).map(x=>groundedPhrase(x,scene.transcript,2,5)).filter(Boolean);
  if(template==='crimson-live-counter'){
   const match=scene.transcript.match(/[০-৯0-9]+(?:[,.][০-৯0-9]+)?/);
   const unit=scene.transcript.match(/(%|শতাংশ|কোটি|মিলিয়ন|মিলিয়ন|ডলার|টাকা|টি|জন|বছর|দিন|ঘণ্টা|কিমি|মিটার|\$)/);
   if(!match||!unit)template='crimson-scanner-card';
   else{data.value=match[0];data.unit=unit[0];}
  }
  if(template==='crimson-numbered-list'||template==='crimson-scanner-card'){
   data.items=(items.length>=2?items:phrases).slice(0,4).map(x=>String(x).split(/\s+/).slice(0,5).join(' '));
   if(template==='crimson-numbered-list'&&data.items.length<3)template='crimson-chapter-card';
  }
  if(template==='crimson-toggle-switches'){data.labels=(labels.length>=2?labels:phrases).slice(0,3).map(x=>String(x).split(/\s+/).slice(0,5).join(' '));if(data.labels.length<2)template='crimson-scanner-card';}
  if(template==='crimson-strikethrough-warning'&&!/(ভুল|মিথ্যা|ভুয়া|ভ্রান্ত|গুজব|সত্য নয়|প্রমাণিত নয়|myth|false|debunk)/i.test(scene.transcript))template='crimson-scanner-card';
  if(template==='crimson-strikethrough-warning'){data.claim=groundedPhrase(row.data?.claim,scene.transcript,1,6)||phrases[0]||headline;data.takeaway=groundedPhrase(row.data?.takeaway,scene.transcript,1,8)||phrases[1]||headline;}
  if(template==='crimson-scanner-card'&&!Array.isArray(data.items))data.items=phrases.slice(0,4).map(x=>String(x).split(/\s+/).slice(0,5).join(' '));
  if(template==='crimson-alert-popup')data.body=groundedPhrase(row.data?.body,scene.transcript,1,12)||phrases[0]||headline;
  if(template==='crimson-newspaper-clipping')data.body=phrases.slice(1,4).join(' • ');
  if(template==='crimson-chapter-card')data.chapterNumber=['১','২','৩','৪','৫','৬','৭','৮','৯','১০'][Math.floor(index/2)%10];
  if(template==='crimson-alert-popup')data.cta='বিস্তারিত দেখুন';
  return {...scene,layout,template,headline,title:data.title||headline,mediaPreference:resolveMediaPreference(row.mediaPreference,scene),stockQuery:stockQuery(row.stockQuery||row.stockVideoQuery,scene),aiImagePrompt:sceneImagePrompt,imagePrompt:sceneImagePrompt,queries:[],userImage:null,cardData:data,data,transition:'glitch-bar',sfx:CRIMSON_SFX[template]||'pop'};
 });
}
async function renderCrimsonMode({scenes,transcript,dur,aspectRatio,images}){
 currentVideoContext=String(transcript.transcript||scenes.map(s=>s.transcript).join(' '));
 const plan=await planCrimsonScenes(scenes,images);
 const plannedEntries=normalizePlannedEntries(plan,'Crimson scene planner');
 const footageScenes=plannedEntries.filter(s=>s.layout==='footage');
 const candidates=[],seenAssets=new Set(),videoPreference=new Map();
  for(const scene of footageScenes){
   const wantVideo=scene.mediaPreference==='stock_video',wantStock=wantVideo||scene.mediaPreference==='stock_photo';videoPreference.set(scene.id,wantVideo);
   if(!wantStock){log('Crimson media route',scene.id,'ai_image: skip stock libraries');continue;}
   const query=stockQuery(scene.stockQuery||scene.stockVideoQuery,scene),all=[];
   try{all.push(...await stockMedia(query,wantVideo,scene.transcript));}catch(e){log('Stock '+(wantVideo?'video':'photo')+' lookup',scene.id,e.message);}
   for(const q of scene.queries.slice(0,1)){try{const archive=await collectPublicDomainMedia(q,5,currentVideoContext);all.push(...archive.filter(x=>x.kind===(wantVideo?'video':'image')));}catch(e){log('Archive media lookup',scene.id,e.message);}}
   const unique=[...new Map(all.map(x=>[x.url,x])).values()].map(c=>({...c,sceneTranscript:scene.transcript,stockQuery:query})).filter(metadataQc);
   for(const c of unique){if(!c.url||seenAssets.has(c.url))continue;seenAssets.add(c.url);const ext=c.kind==='video'?'.mp4':'.jpg';candidates.push({id:scene.id+'-'+c.source+'-'+candidates.length,sceneId:scene.id,expectedVisualDescription:scene.imagePrompt,candidate:c,file:path.join(root,'.qc','crimson-'+scene.id+'-'+candidates.length+ext)});}

   if(scene.userImage){const local=path.resolve(root,scene.userImage);if(local.startsWith(root+path.sep)&&fsSync.existsSync(local)&&!seenAssets.has(local)){seenAssets.add(local);const probe=JSON.parse(run('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','json',local])),v=probe.streams?.[0]||{},candidate={source:'user',kind:'image',title:'User supplied image',url:'https://user-upload.invalid/'+path.basename(local),width:Number(v.width||0),height:Number(v.height||0),localPath:local,credit:'User supplied image'};if(metadataQc(candidate))candidates.push({id:scene.id+'-USER',sceneId:scene.id,candidate,file:path.join(root,'.qc','crimson-'+scene.id+'-USER'+(path.extname(local)||'.jpg'))});}}}
  const downloaded=[];
 for(const item of candidates){try{await fs.mkdir(path.dirname(item.file),{recursive:true});if(item.candidate.localPath)fsSync.copyFileSync(item.candidate.localPath,item.file);else await downloadCandidate(item.candidate,item.file);item.preview=await preview(item.candidate,item.file,item.id);const p=JSON.parse(run('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','json',item.file])),v=p.streams?.[0]||{},w=Number(v.width||0),h=Number(v.height||0);if(w<640||h<360)throw Error('Below 640x360: '+w+'x'+h);downloaded.push(item);}catch(e){log('Crimson media rejected',item.id,e.message);}}
 const approved=new Set();
 const visionResults=await stockVisionQcBatch(downloaded);
 for(const row of visionResults)if(row.pass)approved.add(row.item.id);
 await retryRejectedStock(visionResults,footageScenes,videoPreference,downloaded,approved);
 const missing=footageScenes.filter(scene=>scene.mediaPreference==='ai_image'||!downloaded.some(item=>item.sceneId===scene.id&&approved.has(item.id)));
 if(missing.length){
  for(const scene of missing)log('[vision-qc] scene '+scene.id+' has no PASS stock asset -> FLUX replacement + mandatory recheck');
  const generated=await generateCloudflareSceneImages(missing,'crimson_investigative',aspectRatio);
  const generatedItems=generated.map(item=>{const scene=missing.find(x=>x.id===item.sceneId);item.candidate.sceneTranscript=scene?.transcript||'';item.expectedVisualDescription=scene?.imagePrompt||scene?.visualSubject||'';return item;});
  const generatedQc=await stockVisionQcBatch(generatedItems);
  for(const row of generatedQc){if(row.pass){downloaded.push(row.item);approved.add(row.item.id);}else throw new Error('FLUX replacement failed mandatory Gemini Vision QC for '+row.item.sceneId+': '+row.reason);}
 }else logCloudflareStats();

 const used=new Set(),output=[];
 for(const scene of plannedEntries){
  if(scene.layout!=='footage'){output.push(scene);continue;}
  const sceneCandidates=downloaded.filter(item=>item.sceneId===scene.id&&approved.has(item.id)&&!used.has(item.candidate.url||item.candidate.localPath));
  const selected=sceneCandidates.find(item=>item.candidate.kind===(videoPreference.get(scene.id)?'video':'image'))||sceneCandidates[0];
  if(!selected){throw new Error('Mandatory visual QC produced no PASS replacement for '+scene.id+'; refusing an unverified chapter card');}
  used.add(selected.candidate.url||selected.candidate.localPath);
  const sceneDuration=scene.end-scene.start;
  let finalKind=selected.candidate.kind;
  let ext=finalKind==='video'?'.mp4':(path.extname(selected.file)||'.jpg');
  let target=path.join(mediaDir,scene.id+ext);
  if(finalKind==='video'){
   const sourceDuration=duration(selected.file);
   if(sourceDuration>=sceneDuration+0.25)transcodeSceneVideo(selected.file,target,sceneDuration,aspectRatio);
   else{
    finalKind='image';ext='.jpg';target=path.join(mediaDir,scene.id+ext);
    extractSceneVideoFrame(selected.file,target,aspectRatio);
    log('[media-duration] '+scene.id+' short approved video '+sourceDuration.toFixed(3)+'s < scene '+sceneDuration.toFixed(3)+'s; extracted QC-approved still frame instead of failing or looping.');
   }
  }else fsSync.copyFileSync(selected.file,target);
  output.push({...scene,media:'media/'+scene.id+ext,kind:finalKind,startFrom:finalKind==='video'&&duration(selected.file)>=(sceneDuration+1)?15:0,credit:selected.candidate.credit||''});
 }
 await runMandatoryVisualQc({root,scenes:output,log});
 const srt=['@SRT'];
 transcript.words.forEach(w=>{const t=String(w.text||'').replace(/\uFFFD/g,'').trim();if(t)srt.push(w.start.toFixed(3)+'|'+w.end.toFixed(3)+'|'+t);});
 srt.push('@ENDSRT');
 const loom=[...srt,'@LOOM v1 #prj:AUTO-DIRECTOR-CRIMSON'];
 for(const scene of output){
  loom.push(scene.id+'|'+scene.start.toFixed(3)+'|'+scene.end.toFixed(3)+'|X401|'+scene.headline+'||0|'+(scene.media||''));
  loom.push('@TEMPLATE '+scene.template,'@TONE crimson','@KICKER '+scene.headline,'@DATA '+JSON.stringify({...scene.data,transition:scene.transition,sfx:scene.sfx}));
 }
 loom.push('@END');
 await fs.writeFile(path.join(root,'loom.txt'),loom.join('\n')+'\n','utf8');
 const meta={styleId:'bizgist-editorial',renderMode:'crimson_investigative',fps:30,enableSfx:true,showCaptions:false,aspectRatio,language:'bn',autoDirector:true,narrationUnicodeCheck:true,srtCueLocked:transcript.source==='SRT',scriptAligned:transcript.scriptAligned===true,generatedAlignment:transcript.generatedAlignment===true,durationSec:transcript.source==='SRT'?dur:(scenes.at(-1)?.end||dur),scenes:output.map(scene=>({id:scene.id,start:scene.start,end:scene.end,srtCueIndex:scene.srtCueIndex,template:scene.template,tone:'crimson',title:scene.headline,subtitle:scene.transcript,kicker:scene.headline,data:scene.data,mediaPath:scene.media,startFrom:scene.startFrom||0,transition:scene.transition,sfx:scene.sfx,credit:scene.credit||undefined}))};
 await fs.writeFile(path.join(root,'meta.json'),JSON.stringify(meta,null,2)+'\n','utf8');
 const sv=output.filter(x=>x.kind==='video').length,sp=output.filter(x=>x.kind==='image'&&x.credit!=='AI-generated scene visual').length,ai=output.filter(x=>x.credit==='AI-generated scene visual').length;
 log('[media-summary] total_scenes='+output.length+' stock_videos='+sv+' stock_photos='+sp+' cf_ai_images='+ai+' ui_cards='+(output.length-footageScenes.length));
 log('Crimson investigative render plan:',output.length,'scenes; footage:',footageScenes.length,'cards:',output.length-footageScenes.length,'unique approved assets:',used.size);
}

async function main(){
 log('AI key presence: GEMINI_API_KEY='+Boolean(geminiKey),'OPENROUTER_API_KEY='+Boolean(key),'OpenRouter key length='+key.length,'OpenRouter key starts sk-or-='+key.startsWith('sk-or-'));
 await fs.mkdir(mediaDir,{recursive:true});
 const audio=find(['vo.wav','vo.mp3','vo.m4a','audio.mp3','audio.wav','audio.m4a','audio.aac','audio.ogg']);
 if(!audio)throw new Error('ZIP needs an audio file (mp3/wav/m4a/aac/ogg)');
 const dur=duration(audio);if(!(dur>0))throw new Error('Audio duration unavailable');
 log('Audio duration:',dur.toFixed(3),'seconds');
 const srtFiles=walk(root).filter(file=>/\.srt$/i.test(file));
 const scriptFile=walk(root).find(file=>path.basename(file).toLowerCase()==='script.txt')||null;
 let srtFile=null,transcript=null;
 for(const candidate of srtFiles){
  try{
   const parsed=parseSrt(await fs.readFile(candidate,'utf8'),dur);
   if(!parsed.cues?.length)continue;
   srtFile=candidate;transcript=parsed;
   log('Transcript source: validated uploaded SRT:',path.relative(root,srtFile));
   break;
  }catch(error){log('Ignoring invalid SRT '+path.relative(root,candidate)+': '+error.message);}
 }
 if(!transcript){
  log('Transcript source: Whisper + Gemini forced alignment; script='+Boolean(scriptFile));
  const child=spawnSync('node',[path.join(scriptDir,'transcribe-audio.mjs'),'--audio',audio,'--script',scriptFile||'','--root',root],{encoding:'utf8',maxBuffer:64*1024*1024,env:{...process.env}});
  if(child.stdout)log(child.stdout.slice(-5000));
  if(child.status!==0)throw new Error('Whisper + Gemini alignment failed: '+String(child.stderr||child.stdout||'unknown error').slice(-3000));
  const generatedSrt=path.join(root,'master.srt');
  transcript=parseSrt(await fs.readFile(generatedSrt,'utf8'),dur);
  transcript.source='SRT';
  transcript.sourceSrtPath='master.srt';
 }
 transcript.scriptAligned=!srtFile&&Boolean(scriptFile);
 transcript.generatedAlignment=!srtFile;
 const subtitlePublic=path.join(root,'public');
 await fs.mkdir(path.join(subtitlePublic,'audio'),{recursive:true});
 await fs.mkdir(path.join(root,'src'),{recursive:true});
 if(srtFile&&transcript.source==='SRT'&&path.resolve(srtFile)!==path.resolve(root,'master.srt')){
  const rawSrt=await fs.readFile(srtFile,'utf8');
  for(const target of [path.join(root,'master.srt'),path.join(root,'subtitles.srt'),path.join(subtitlePublic,'subtitles.srt')])await fs.writeFile(target,rawSrt,'utf8');
  await fs.writeFile(path.join(root,'src','srt_cues.json'),JSON.stringify({durationSec:dur,cues:transcript.cues.map(c=>({startSec:c.start,endSec:c.end,text:c.lines.join(' ')}))},null,2)+'\n','utf8');
 }
 const normalizedVoice=path.join(subtitlePublic,'audio','vo.wav');
 if(!fsSync.existsSync(normalizedVoice)||path.resolve(audio)===path.resolve(normalizedVoice)){
  const tempVoice=normalizedVoice+'.tmp.wav';
  run('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',audio,'-vn','-af','loudnorm=I=-15:TP=-1.5:LRA=11','-ar','24000','-ac','1','-c:a','pcm_s16le',tempVoice]);
  await fs.rename(tempVoice,normalizedVoice);
  log('Normalized voiceover to -15 LUFS / 24000 Hz mono PCM.');
 }
 const bgmInput=find(['bgm.mp3','bgm.wav','bgm.m4a']);
 if(bgmInput){
  const bgmTarget=path.join(subtitlePublic,'audio','bgm.mp3'),tempBgm=bgmTarget+'.tmp.mp3';
  run('ffmpeg',['-hide_banner','-loglevel','error','-y','-stream_loop','-1','-i',bgmInput,'-t',(dur+1).toFixed(3),'-af','afade=t=in:d=1.2,afade=t=out:st='+Math.max(0,dur-1.5).toFixed(3)+':d=2.5','-ar','48000','-ac','2','-c:a','libmp3lame','-q:a','3',tempBgm]);
  await fs.rename(tempBgm,bgmTarget);
  log('Prepared public/audio/bgm.mp3 trimmed to voiceover + 1.0s with documentary fades.');
 }
 const metaFile=walk(root).find(file=>path.basename(file).toLowerCase()==='meta.json');
 const zipMeta=metaFile?JSON.parse(await fs.readFile(metaFile,'utf8')):{};
 const requestedMode=String(process.env.RENDER_MODE||process.env.STYLE_MODE||'').trim();
 const zipMode=String(zipMeta.renderMode||zipMeta.styleMode||'').trim();
 const normalizeMode=value=>value==='motion_explainer'?'motion-explainer':value==='motion-explainer'?'motion-explainer':value==='crimson-investigative'?'crimson_investigative':value;
 const candidateMode=normalizeMode(requestedMode||zipMode||'documentary');
 const renderMode=['documentary','motion-explainer','crimson_investigative'].includes(candidateMode)?candidateMode:'documentary';
 const aspectRatio=String(process.env.ASPECT_RATIO||zipMeta.aspectRatio||'16:9')==='9:16'?'9:16':'16:9';
 log('Selected render mode:',renderMode,'aspect:',aspectRatio,'ZIP metadata mode:',zipMode||'unset');
 const scenes=transcript.source==='SRT'&&Array.isArray(transcript.cues)
  ?scenesFromSrt(transcript.cues,dur)
  :renderMode==='motion-explainer'?sceneGroups(transcript.words,dur,3.5,5.5)
  :renderMode==='crimson_investigative'?sceneGroups(transcript.words,dur,3,5,true)
  :sceneGroups(transcript.words,dur,3.5,5.5);
 const renderDurationSec=dur;
 const images=walk(root).filter(f=>/\.(png|jpe?g|webp)$/i.test(f)&&!f.includes(path.sep+'.qc'+path.sep)).map(f=>path.relative(root,f));
 log('Words:',transcript.words.length,'scenes:',scenes.length,'user images:',images.length,'first scene:',scenes[0]?.start,'final scene end:',scenes.at(-1)?.end);

 if(renderMode==='crimson_investigative'){
  await renderCrimsonMode({scenes,transcript,dur:renderDurationSec,aspectRatio,images});
  return;
 }
 if(renderMode==='motion-explainer'){
  const plan=await planExplainerScenes(scenes);
  const plannedEntries=normalizePlannedEntries(plan,'Motion explainer planner');
  const srt=['@SRT'];
  transcript.words.forEach(w=>{const t=String(w.text||'').replace(/\uFFFD/g,'').trim();if(t)srt.push(w.start.toFixed(3)+'|'+w.end.toFixed(3)+'|'+t);});
  srt.push('@ENDSRT');
  const loom=[...srt,'@LOOM v1 #prj:AUTO-DIRECTOR-EXPLAINER'];
  for(const scene of plannedEntries){loom.push(scene.id+'|'+scene.start.toFixed(3)+'|'+scene.end.toFixed(3)+'|X401|'+scene.headline+'||0|');loom.push('@TEMPLATE '+scene.template,'@TONE white','@KICKER '+scene.kicker,'@DATA '+JSON.stringify(scene.data));}
  loom.push('@END');
  await fs.writeFile(path.join(root,'loom.txt'),loom.join('\n')+'\n','utf8');
  const meta={styleId:'bizgist-editorial',renderMode:'motion-explainer',fps:30,enableSfx:true,showCaptions:false,aspectRatio,language:'bn',autoDirector:true,narrationUnicodeCheck:true,srtCueLocked:transcript.source==='SRT',durationSec:renderDurationSec,scenes:plannedEntries.map(scene=>({id:scene.id,start:scene.start,end:scene.end,srtCueIndex:scene.srtCueIndex,template:scene.template,tone:'white',title:scene.headline,subtitle:scene.subtitle,kicker:scene.kicker,data:scene.data,transition:scene.transition,sfx:scene.sfx}))};
  await fs.writeFile(path.join(root,'meta.json'),JSON.stringify(meta,null,2)+'\n','utf8');
  log('Motion explainer generated:',plannedEntries.length,'vector scenes; zero stock media; modules:',JSON.stringify(plannedEntries.map(x=>x.template)));
  return;
 }

 let plan;
 try{
  const compact=scenes.map(s=>({id:s.id,start:s.start,end:s.end,text:s.transcript}));
  const videoContext=scenes.map(s=>s.transcript).join(' ').replace(/\s+/g,' ').trim();
  currentVideoContext=videoContext;
const prompt='You are a cinematic documentary storyboard and media-routing director. Return one JSON object with globalTopic and scenes. Every scene must include id, headline, subtitle, kicker, mediaPreference, stockQuery, archiveQuery, imagePrompt and userImage. Set mediaPreference="stock_video" for a genuinely filmable moving visual commonly found in real stock footage: dark hacker typing, server-room corridor, USB plugging into a PC, control-room monitors, city skyline, radar screen or coding monitor; set "stock_photo" for a clearly relevant still photograph likely available from Pixabay/Unsplash; set "ai_image" for specific historical, geopolitical, technical, metaphorical or hard-to-film subjects, including named facilities, historical events, industrial centrifuges and cyber-weapons damaging machinery. Target about 40-50% stock_video and 50-60% ai_image across the complete plan. stockQuery must be a specific 2-4 word English visual phrase, never vague single words such as virus, science, nuclear or technology. imagePrompt must be a rich, moody, dark-cinematic documentary prompt depicting the exact spoken cue, grounded in the full story context, and must not drift to generic biology, lab or office imagery. Every headline must be a complete self-contained Bengali phrase of exactly 2-4 words, grounded only in that exact scene cue; never invent or use a neighboring cue. Return empty if no valid phrase. Include a topic-specific 2-3 word English archiveQuery only when useful. Full video transcript: '+videoContext+'. Exact timed scene cues: '+JSON.stringify(compact)+'. User images: '+JSON.stringify(images);
  const answer=parseJson(await router([{role:'system',content:'Return valid JSON only. All Bengali text must be UTF-8 Bengali script.'},{role:'user',content:prompt}],false,'scene-planning'));
  const rows=Array.isArray(answer)?answer:answer.scenes;
  if(answer?.globalTopic)currentVideoContext=String(answer.globalTopic)+' | '+videoContext;
  if(!Array.isArray(rows))throw new Error('No scenes array');
  plan=scenes.map((s,i)=>{
   const r=rows.find(x=>x.id===s.id)||rows[i]||{};
   const headline=sanitizeBengaliHeadline(r.headline);
   const validHeadline=validBengaliHeadline(headline,2,4);
   const finalHeadline=cueGroundedHeadline(headline,s.transcript);
   const imagePrompt=String(r.aiImagePrompt||r.imagePrompt||'').trim()||fallbackImagePrompt(s,answer?.globalTopic||'');
   let template='documentary-footage';
   const evidenceDigits=s.transcript.replace(/[০-৯]/g,d=>'০১২৩৪৫৬৭৮৯'.indexOf(d)).replace(/[,٬]/g,'');
   const modelQueries=(Array.isArray(r.queries)?r.queries:[r.query]).filter(q=>typeof q==='string'&&q.trim()&&/[A-Za-z]/.test(q)&&!/[\u0980-\u09FF]/.test(q)&&((q.match(/\d+/g)||[]).every(n=>evidenceDigits.includes(n)))).map(q=>q.trim());
   const archiveQuery=sanitizeArchiveQuery(r.archiveQuery||'');
   const queries=archiveQuery?[archiveQuery]:[];
   const data={headline:validHeadline?headline:''};
   if(template==='globe-map'){const locations=extractLocations(s.transcript);if(locations.length<2)template='newspaper-highlight';else{data.from=locations[0];data.to=locations[1];}}
   if(template==='dot-matrix'&&!Number.isFinite(Number(data.total)))template='newspaper-highlight';
   const subtitleCandidate=String(r.subtitle||s.transcript).replace(/\uFFFD/g,'').replace(/[A-Za-z][A-Za-z0-9 .'-]*/g,' ').replace(/[0-9]/g,d=>'০১২৩৪৫৬৭৮৯'[Number(d)]).replace(/\s+/g,' ').trim().slice(0,240);
   const subtitle=safeSceneData(subtitleCandidate,s.transcript)||s.transcript;
   const kickerCandidate=String(r.kicker||'').replace(/[A-Za-z][A-Za-z0-9 .'-]*/g,' ').trim();
   const kicker=safeSceneData(kickerCandidate,s.transcript)||'তথ্যচিত্র';
      return{...s,headline:finalHeadline,archiveQuery,mediaPreference:resolveMediaPreference(r.mediaPreference,s),stockQuery:stockQuery(r.stockQuery||r.stockVideoQuery,s),stockVideoQuery:stockQuery(r.stockQuery||r.stockVideoQuery,s),imagePrompt,aiImagePrompt:imagePrompt,videoContext,transition:'crossfade',sfx:i%2?'whoosh':'click',subtitle:/[\u0980-\u09FF]/.test(subtitle)?subtitle:s.transcript,kicker:/[\u0980-\u09FF]/.test(kicker)?kicker:'তথ্যচিত্র',tone:'white',template,queries:queries.map(q=>q.split(/\s+/).slice(0,3).join(' ')).filter(q=>q.split(/\s+/).length>=2),userImage:images.includes(r.userImage)?r.userImage:null,data:{...data,headline:finalHeadline}};
  });
 }catch(e){log('Text director offline fallback:',e.message);plan=offlinePlan(scenes,images).map((s,i)=>({...s,template:'documentary-footage',mediaPreference:resolveMediaPreference('',s),stockQuery:stockQuery('',s),stockVideoQuery:stockQuery('',s),imagePrompt:fallbackImagePrompt(s,videoContext),userImage:images[i%Math.max(1,images.length)]||null,data:{headline:s.headline}}));}

 if(plan.length){const hook=plan[0],mapPrompt='Text-free dark navy-blue editorial documentary map, realistic geographic coastlines and terrain, subtle cyan topographic lines, cinematic satellite-map perspective, dramatic location zoom composition. The exact location and subject must be inferred only from this opening narration: '+String(hook.transcript||'')+'. No labels, no place names, no letters, no numbers, no logos, no watermark.';plan[0]={...hook,mediaPreference:'ai_image',imagePrompt:mapPrompt,aiImagePrompt:mapPrompt};}
 const plannedEntries=normalizePlannedEntries(plan,'Documentary scene planner');
 const targetMediaScenes=plannedEntries.length,candidates=[],seen=new Set(),videoPreference=new Map();
  for(const s of plannedEntries){
   const wantVideo=s.mediaPreference==='stock_video',wantStock=wantVideo||s.mediaPreference==='stock_photo';videoPreference.set(s.id,wantVideo);
   if(!wantStock){log('Media route',s.id,'ai_image: skip stock libraries');continue;}
   const query=stockQuery(s.stockQuery||s.stockVideoQuery,s),all=[];
   try{all.push(...await stockMedia(query,wantVideo,s.transcript));}catch(e){log('Stock '+(wantVideo?'video':'photo')+' lookup',s.id,e.message);}
   for(const q of s.queries.slice(0,1)){try{const archive=await collectPublicDomainMedia(q,5,currentVideoContext);all.push(...archive.filter(x=>x.kind===(wantVideo?'video':'image')));}catch(e){log('Archive media lookup',s.id,e.message);}}
   const unique=[...new Map(all.map(x=>[x.url,x])).values()].map(c=>({...c,sceneTranscript:s.transcript,stockQuery:query})).filter(metadataQc);
   let n=0;for(const c of unique){if(!c.url||seen.has(c.url))continue;seen.add(c.url);const ext=c.kind==='video'?'.mp4':'.jpg';candidates.push({id:s.id+'-C'+(++n),sceneId:s.id,expectedVisualDescription:s.imagePrompt,candidate:c,file:path.join(root,'.qc',s.id+'-'+n+ext)});if(n>=4)break;}

   if(s.userImage){const local=path.resolve(root,s.userImage);if(local.startsWith(root+path.sep)&&fsSync.existsSync(local)&&!seen.has(local)){seen.add(local);const probe=JSON.parse(run('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','json',local])),v=probe.streams?.[0]||{},candidate={source:'user',kind:'image',title:'User uploaded photo',url:'https://user-upload.invalid/'+path.basename(local),width:Number(v.width||0),height:Number(v.height||0),localPath:local,credit:'User supplied image',sceneTranscript:s.transcript,stockQuery:s.stockQuery||''};if(metadataQc(candidate))candidates.push({id:s.id+'-USER',sceneId:s.id,candidate,file:path.join(root,'.qc',s.id+'-USER'+(path.extname(local)||'.jpg'))});}}}
  const downloaded=[];
 for(const c of candidates){
  try{
   await fs.mkdir(path.dirname(c.file),{recursive:true});
   if(c.candidate.localPath)fsSync.copyFileSync(c.candidate.localPath,c.file);else await downloadCandidate(c.candidate,c.file);
   c.preview=await preview(c.candidate,c.file,c.id);
   const probe=JSON.parse(run('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','json',c.file]));
   const stream=probe.streams?.[0]||{};
   c.actualWidth=Number(stream.width||0);c.actualHeight=Number(stream.height||0);
   c.actualMetadataPass=c.actualWidth>=640&&c.actualHeight>=360;
   if(!c.actualMetadataPass)throw new Error('Downloaded asset below 640x360 '+c.actualWidth+'x'+c.actualHeight);
   downloaded.push(c);
  }catch(e){log('Candidate download rejected',c.id,e.message);}
 }

 const approved=new Set();
 const visionResults=await stockVisionQcBatch(downloaded);
 for(const row of visionResults)if(row.pass)approved.add(row.item.id);
 await retryRejectedStock(visionResults,plannedEntries,videoPreference,downloaded,approved);
 const visionPass=downloaded.filter(item=>approved.has(item.id)).length;
 const visionReject=downloaded.length-visionPass;
 log('[vision-qc] totals: PASS='+visionPass+' REJECT='+visionReject+' fail-open=false');
 const missing=plannedEntries.filter(scene=>scene.mediaPreference==='ai_image'||!downloaded.some(item=>item.sceneId===scene.id&&approved.has(item.id)));
 if(missing.length){
  for(const scene of missing)log('[vision-qc] scene '+scene.id+' has no PASS stock asset -> FLUX replacement + mandatory recheck');
  const generated=await generateCloudflareSceneImages(missing,'documentary',aspectRatio);
  const generatedItems=generated.map(item=>{const scene=missing.find(x=>x.id===item.sceneId);item.candidate.sceneTranscript=scene?.transcript||'';item.expectedVisualDescription=scene?.imagePrompt||'';return item;});
  const generatedQc=await stockVisionQcBatch(generatedItems);
  for(const row of generatedQc){if(row.pass){downloaded.push(row.item);approved.add(row.item.id);}else throw new Error('FLUX replacement failed mandatory Gemini Vision QC for '+row.item.sceneId+': '+row.reason);}
 }else logCloudflareStats();

 let output=[];
 for(let i=0;i<plannedEntries.length;i++){
  const s=plannedEntries[i];
  const sceneApproved=downloaded.filter(x=>x.sceneId===s.id&&approved.has(x.id));
  const selected=sceneApproved.find(x=>x.candidate.kind===(videoPreference.get(s.id)?'video':'image'))||sceneApproved[0];
  if(!selected){
   throw new Error('No verified archive, user, or generated visual for '+s.id+' ('+s.transcript.slice(0,140)+'). Refusing to publish a blank/placeholder scene. Check the scene-specific archive query and available media providers.');
  }
  const sceneDuration=s.end-s.start;
  let finalKind=selected.candidate.kind;
  let ext=finalKind==='video'?'.mp4':(selected.candidate.localPath?(path.extname(selected.candidate.localPath)||'.jpg'):(path.extname(selected.file)||'.jpg'));
  let target=path.join(mediaDir,s.id+ext);
  if(finalKind==='video'){
   const sourceDuration=duration(selected.file);
   if(sourceDuration>=sceneDuration+0.25)transcodeSceneVideo(selected.file,target,sceneDuration,aspectRatio);
   else{
    finalKind='image';ext='.jpg';target=path.join(mediaDir,s.id+ext);
    extractSceneVideoFrame(selected.file,target,aspectRatio);
    log('[media-duration] '+s.id+' short approved video '+sourceDuration.toFixed(3)+'s < scene '+sceneDuration.toFixed(3)+'s; extracted QC-approved still frame instead of failing or looping.');
   }
  }else fsSync.copyFileSync(selected.file,target);
  const media='media/'+s.id+ext;
  const data={headline:s.headline,subtitle:s.subtitle,kicker:s.kicker,credit:selected.candidate.credit||''};
  const documentaryTemplate=s.id==='S01'?'documentary-map-hook':/(?:x-?ray|cross[ -]?section|এক্স-রে|ভেতরের গঠন|অভ্যন্তরীণ গঠন)/i.test(s.transcript)?'documentary-xray':/(?:historical|ancient|archival|report|document|newspaper|letter|নথি|প্রতিবেদন|সংবাদপত্র|চিঠি|ঐতিহাসিক|পুরনো দলিল)/i.test(s.transcript)?'documentary-archive-paper':'documentary-footage';
  const documentarySfx=documentaryTemplate==='documentary-map-hook'?'whoosh':documentaryTemplate==='documentary-archive-paper'?'stamp':documentaryTemplate==='documentary-xray'?'tick':/(?:explosion|crash|impact|বিস্ফোরণ|ধাক্কা|আঘাত)/i.test(s.transcript)?'slap':/(?:\d|শতাংশ|মিলিয়ন|কোটি|কিলোমিটার|মিটার)/i.test(s.transcript)?'highlight':'whoosh';
  data.sfx=documentarySfx;
  output.push({...s,template:documentaryTemplate,sfx:documentarySfx,media,credit:selected.candidate.credit||'',kind:finalKind,startFrom:finalKind==='video'&&duration(selected.file)>=(sceneDuration+1)?15:0,data});
 }
 await runMandatoryVisualQc({root,scenes:output,log});
 const srt=['@SRT'];
 transcript.words.forEach(w=>{const t=String(w.text||'').replace(/\uFFFD/g,'').trim();if(t)srt.push(w.start.toFixed(3)+'|'+w.end.toFixed(3)+'|'+t);});
 srt.push('@ENDSRT');
 const loom=[...srt,'@LOOM v1 #prj:AUTO-DIRECTOR'];
 for(const s of output){
  loom.push(s.id+'|'+s.start.toFixed(3)+'|'+s.end.toFixed(3)+'|X401|'+s.headline+'||0|'+s.media);
  loom.push('@TEMPLATE '+s.template,'@TONE '+s.tone,'@KICKER '+s.kicker);
  if(s.credit)loom.push('@CREDIT '+s.credit);
  loom.push('@DATA '+JSON.stringify(s.data));
 }
 loom.push('@END');
 await fs.writeFile(path.join(root,'loom.txt'),loom.join('\n')+'\n','utf8');
 const meta={styleId:'ki-keno-kivabe',renderMode:'documentary',fps:30,enableSfx:true,showCaptions:false,aspectRatio,language:'bn',autoDirector:true,narrationUnicodeCheck:true,srtCueLocked:transcript.source==='SRT',scriptAligned:transcript.scriptAligned===true,durationSec:transcript.source==='SRT'?dur:(scenes.at(-1)?.end||dur),scenes:output.map(s=>({id:s.id,start:s.start,end:s.end,srtCueIndex:s.srtCueIndex,template:s.template,tone:s.tone,title:s.headline,subtitle:s.subtitle,kicker:s.kicker,data:s.data,mediaPath:s.media,startFrom:s.startFrom||0,transition:s.transition,sfx:s.sfx,credit:s.credit||undefined}))};
 await fs.writeFile(path.join(root,'meta.json'),JSON.stringify(meta,null,2)+'\n','utf8');
 const archival=output.filter(s=>s.media&&s.credit).length,graphics=output.filter(s=>!s.media).length;
 const sv=output.filter(x=>x.kind==='video').length,sp=output.filter(x=>x.kind==='image'&&x.credit!=='AI-generated scene visual').length,ai=output.filter(x=>x.credit==='AI-generated scene visual').length;
 log('[media-summary] total_scenes='+output.length+' stock_videos='+sv+' stock_photos='+sp+' cf_ai_images='+ai+' ui_cards=0');
 log('Documentary footage complete:',archival,'archive/user visuals; motion-graphics cards: 0; scenes:',output.length);
 log('Generated loom.txt + meta.json.');
}
main().catch(e=>{console.error('[auto-director] fatal:',e.stack||e.message);process.exitCode=1;});
