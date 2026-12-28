import assert from 'node:assert/strict';
import { sanitizeBengaliHeadline } from './lib/bengali-text.mjs';
import fs from 'node:fs';
import path from 'node:path';

const jobDir=path.resolve(process.argv[2]||process.env.JOB_DIR||'jobs/auto-direct');
if(process.argv.includes('--self-test')){
 const sample='স্টাক্সনেট ভাইরাস — ২০১০ সাল';
 assert.equal(sanitizeBengaliHeadline(sample),sample,'Bengali headline sanitizer must preserve dependent vowel signs, virama, punctuation and digits exactly');
 console.log('[preflight] PASS: Bengali Unicode headline sanitizer preserves exact sample');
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
 if(Math.abs(Number(scenes[0].start))>0.002)throw Error('Storyboard must start at exactly 0.000s');
 const seen=new Set();
 for(let i=0;i<scenes.length;i++){
  const scene=scenes[i],start=Number(scene.start),end=Number(scene.end);
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)throw Error('Invalid scene timing: '+scene.id);
  if(i&&Math.abs(Number(scenes[i-1].end)-start)>0.002)throw Error('Storyboard gap/overlap between '+scenes[i-1].id+' and '+scene.id);
  if(scene.mediaPath){
   const rel=String(scene.mediaPath).replace(/^media\//i,'');
   const target=file(path.join(jobDir,'media'),rel);
   if(!inside(path.join(jobDir,'media'),target))throw Error('Media path escapes media directory: '+scene.mediaPath);
   checkLarge(target,'Scene media '+scene.id);
   if(seen.has(target))throw Error('Duplicate media asset across scenes: '+target);
   seen.add(target);
  }
  const sfx=String(scene.sfx||'').toLowerCase();
  if(sfx){
   if(!['glitch','click','pop','slam','whoosh'].includes(sfx))throw Error('Unsupported SFX cue: '+sfx);
   checkLarge(path.join(preparedDir,'sfx',sfx+'.wav'),'Scene SFX '+sfx);
  }
 }
 if(Math.abs(Number(scenes.at(-1).end)-duration)>0.002)throw Error('Storyboard does not end at exact audioDuration: '+scenes.at(-1).end+' != '+duration);
 const fonts=fs.existsSync(path.join(preparedDir,'fonts'))?fs.readdirSync(path.join(preparedDir,'fonts')).filter(n=>n.toLowerCase().endsWith('.ttf')):[];
 if(!fonts.length)throw Error('No bundled Bengali TTF fonts found in prepared-project/fonts');
 for(const name of fonts)checkLarge(path.join(preparedDir,'fonts',name),'Bengali font '+name);
 console.log('[preflight] PASS: '+scenes.length+' contiguous scenes, '+seen.size+' unique media assets, '+fonts.length+' fonts, duration '+duration.toFixed(3)+'s');
}catch(error){fail(error.message);}
