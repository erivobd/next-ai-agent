import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { callGeminiVisionOnce } from './lib/gemini-client.mjs';

const run=(cmd,args)=>{const r=spawnSync(cmd,args,{encoding:'utf8',maxBuffer:32*1024*1024});if(r.status!==0)throw Error(cmd+' failed: '+String(r.stderr||'').slice(-1200));return String(r.stdout||'').trim()};
const parse=value=>{const s=String(value||'').replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/,'').trim();return JSON.parse(s)};
async function framesFor(scene,file,root){
 const dir=path.join(root,'.visual-qc');await fs.mkdir(dir,{recursive:true});
 const ext=path.extname(file).toLowerCase(),isVideo=['.mp4','.mov','.webm','.m4v'].includes(ext),paths=[];
 if(isVideo){
  const d=Number(run('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',file]));
  if(!(d>0))throw Error('Invalid video duration '+scene.id);
  for(const [i,p] of [0.25,0.65].entries()){const f=path.join(dir,scene.id+'-'+i+'.jpg');run('ffmpeg',['-hide_banner','-loglevel','error','-y','-ss',String(Math.max(.05,d*p)),'-i',file,'-frames:v','1','-vf','scale=480:-2:flags=lanczos',f]);paths.push(f)}
 }else{const f=path.join(dir,scene.id+'-image.jpg');run('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',file,'-frames:v','1','-vf','scale=480:-2:flags=lanczos',f]);paths.push(f)}
 return paths;
}
async function inspectBatch(batch,apiKey,root,log){
 const parts=[{type:'text',text:'Mandatory final visual QC for a Bengali journalistic documentary. Inspect every attached frame against its exact spoken narration and intended subject. REJECT any watermark, stock logo, TV chyron, garbled/corrupt text, mismatch, unrelated filler/nature, blank/black/corrupt frame, or duplicate/reused visual. For videos inspect both representative frames. Compare all scenes for near-duplicates. Only PASS when the visual clearly depicts the narrated subject. Return strict JSON array: [{"index":0,"verdict":"PASS"|"REJECT","reason":"..."}]. Missing or uncertain verdict means REJECT.'}];
 for(let i=0;i<batch.length;i++){
  const s=batch[i],file=path.resolve(root,s.media),frames=await framesFor(s,file,root);
  parts.push({type:'text',text:JSON.stringify({index:i,sceneId:s.id,narration:String(s.transcript||s.subtitle||s.title||''),intendedSubject:String(s.imagePrompt||s.visualSubject||s.title||''),file:path.basename(file),frames:frames.length})});
  for(const f of frames){const b=await fs.readFile(f);parts.push({type:'image_url',image_url:{url:'data:image/jpeg;base64,'+b.toString('base64'),detail:'high'}})}
 }
 const result=await callGeminiVisionOnce({apiKey,messages:[{role:'user',content:parts}],log});
 const rows=parse(result.text);if(!Array.isArray(rows))throw Error('Gemini QC response is not an array');
 return batch.map((scene,i)=>{const row=rows.find(x=>Number(x.index)===i);return{scene,pass:row?.verdict==='PASS'&&typeof row.reason==='string',reason:String(row?.reason||'missing or invalid verdict')}});
}
async function fluxReplacement(scene,root){
 const account=String(process.env.CLOUDFLARE_ACCOUNT_ID||'').trim(),token=String(process.env.CLOUDFLARE_API_TOKEN||'').trim();
 if(!account||!token)throw Error('Cloudflare credentials required for rejected-scene replacement');
 const prompt='Text-free 16:9 cinematic editorial documentary photograph, literal visual depiction of this exact Bengali narration: '+String(scene.transcript||scene.subtitle||'')+'. Intended subject: '+String(scene.imagePrompt||scene.visualSubject||scene.title||'').slice(0,700)+'. Accurate real-world details, natural cinematic lighting, no words, no letters, no numbers, no labels, no logos, no watermark, no UI text.';
 const url='https://api.cloudflare.com/client/v4/accounts/'+encodeURIComponent(account)+'/ai/run/@cf/black-forest-labs/flux-1-schnell';
 const response=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({prompt,width:1024,height:576,steps:4}),signal:AbortSignal.timeout(120000)});
 if(!response.ok)throw Error('FLUX replacement HTTP '+response.status+' '+(await response.text()).slice(0,300));
 const type=String(response.headers.get('content-type')||'');
 let bytes;
 if(type.startsWith('image/'))bytes=Buffer.from(await response.arrayBuffer());
 else{const j=await response.json(),encoded=j?.result?.image||j?.result?.data||j?.image;if(!encoded)throw Error('FLUX returned no image bytes');bytes=Buffer.from(String(encoded).replace(/^data:image\/[^;]+;base64,/i,''),'base64')}
 if(bytes.length<4096)throw Error('FLUX image payload too small');
 const file=path.join(root,'media',String(scene.id).replace(/[^A-Za-z0-9_-]/g,'_')+'-qc-replacement.jpg');
 await fs.mkdir(path.dirname(file),{recursive:true});
 await fs.writeFile(file,bytes);
 run('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',file,'-frames:v','1','-vf','scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,setsar=1','-q:v','2',file+'.tmp.jpg']);
 await fs.rename(file+'.tmp.jpg',file);
 scene.media=path.relative(root,file).split(path.sep).join('/');
 scene.kind='image';scene.credit='Cloudflare FLUX AI visual replacement';
 return file;
}
export async function runMandatoryVisualQc({root,scenes,log=console.log}){
 const apiKey=String(process.env.GEMINI_API_KEY||'').trim();
 if(!apiKey)throw Error('GEMINI_API_KEY missing: mandatory visual QC cannot fail open');
 const mediaScenes=scenes.filter(s=>s&&s.media);
 const hashes=new Map(),duplicateOf=new Map();
 for(const scene of mediaScenes){const file=path.resolve(root,scene.media),bytes=await fs.readFile(file),hash=createHash('sha256').update(bytes).digest('hex');if(hashes.has(hash))duplicateOf.set(scene.id,hashes.get(hash));else hashes.set(hash,scene.id)}
 let report=[];
 for(let offset=0;offset<mediaScenes.length;offset+=6){
  const batch=mediaScenes.slice(offset,offset+6),rows=await inspectBatch(batch,apiKey,root,log);
  for(const row of rows){
   const duplicate=duplicateOf.get(row.scene.id),passed=row.pass&&!duplicate,reason=duplicate?'exact duplicate of '+duplicate:row.reason;
   if(passed){log('[visual-qc-final] '+row.scene.id+' PASS');report.push({sceneId:row.scene.id,verdict:'PASS',reason:row.reason});continue}
   log('[visual-qc-final] '+row.scene.id+' REJECT ('+reason+') -> FLUX replacement');
   await fluxReplacement(row.scene,root);
   const retry=await inspectBatch([row.scene],apiKey,root,log);
   if(!retry[0]?.pass)throw Error('Final FLUX replacement did not pass Gemini Vision for '+row.scene.id+': '+(retry[0]?.reason||'no verdict'));
   log('[visual-qc-final] '+row.scene.id+' REPLACED -> PASS');
   report.push({sceneId:row.scene.id,verdict:'PASS',replaced:true,reason});
  }
 }
 const finalHashes=new Set();
 for(const scene of mediaScenes){const bytes=await fs.readFile(path.resolve(root,scene.media)),hash=createHash('sha256').update(bytes).digest('hex');if(finalHashes.has(hash))throw Error('Duplicate media remains after replacement: '+scene.id);finalHashes.add(hash)}
 await fs.writeFile(path.join(root,'visual-qc-report.json'),JSON.stringify({passed:report.length,total:mediaScenes.length,failOpen:false,scenes:report},null,2)+'\n');
 if(report.length!==mediaScenes.length)throw Error('Visual QC coverage mismatch');
 log('[visual-qc-final] '+report.length+'/'+mediaScenes.length+' media scenes passed; fail-open=false');
 return report;
}
