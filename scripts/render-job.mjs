import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

function getArg(flag, fallback) {
  const inline = process.argv.find((value) => value.startsWith(flag + '='));
  if (inline) return inline.slice(flag.length + 1);
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

const mode = getArg('--mode', 'single');
const preparedPropsPath = path.resolve('prepared-project', 'render-props.json');
const preloadedProps = ['chunk', 'merge'].includes(mode) && fs.existsSync(preparedPropsPath)
  ? JSON.parse(fs.readFileSync(preparedPropsPath, 'utf8'))
  : null;
const jobId = getArg('--job', process.env.INPUT_JOB_ID || 'demo');
const aspect = getArg('--aspect', '9:16');
const requestedStyleId = getArg('--style', process.env.INPUT_STYLE_ID || process.env.STYLE_ID || '');
const requestedOutputName = getArg('--output-name', process.env.OUTPUT_NAME || 'MotionStudio');
const safeOutputName = path.basename(requestedOutputName).replace(/\.mp4$/i, '').replace(/[^\p{L}\p{M}\p{N}._-]+/gu, '-').replace(/^[-._]+|[-._]+$/g, '').slice(0, 72) || 'MotionStudio';
const compositionId = aspect === '16:9' ? 'Main-16x9' : 'Main-9x16';
const jobDir = path.resolve('jobs', jobId);
fs.mkdirSync(jobDir, { recursive: true });

const zipCandidates = fs.readdirSync(jobDir).filter((name) => name.toLowerCase().endsWith('.zip')).map((name) => path.join(jobDir, name));
const zipPath = zipCandidates.find((candidate) => path.basename(candidate).toLowerCase() === 'project.zip') ?? zipCandidates[0];
if (zipPath) {
  console.log(`Extracting project ZIP: ${path.basename(zipPath)}`);
  execFileSync('unzip', ['-o', zipPath, '-d', jobDir], { stdio: 'inherit' });
}

const findNamedFile = (root, predicate) => {
  if (!fs.existsSync(root)) return null;
  const stack = [root];
  while (stack.length) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile() && predicate(entry.name)) return full;
    }
  }
  return null;
};
const locatedLoom = findNamedFile(jobDir, (name) => name.toLowerCase() === 'loom.txt');
const locatedMeta = findNamedFile(jobDir, (name) => name.toLowerCase() === 'meta.json');
const projectRoot = locatedLoom || locatedMeta ? path.dirname(locatedLoom || locatedMeta) : jobDir;
const loomPath = locatedLoom || path.join(projectRoot, 'loom.txt');
const metaPath = locatedMeta && path.dirname(locatedMeta) === projectRoot
  ? locatedMeta
  : findNamedFile(projectRoot, (name) => name.toLowerCase() === 'meta.json');
let rawLoom = fs.existsSync(loomPath) ? fs.readFileSync(loomPath, 'utf8') : (preloadedProps?.rawLoom || '');
let inSrt = false;
let srtWords = 0;
const scenes = [];
let pendingTemplateId = '';
let metaConfig = {};
let styleId = requestedStyleId || preloadedProps?.styleId || 'bizgist-editorial';
let showCaptions = preloadedProps?.showCaptions !== false;
if (metaPath && fs.existsSync(metaPath)) {
  try {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    metaConfig = meta && typeof meta === 'object' ? meta : {};
    if (meta.autoDirector === true && meta.renderMode === 'documentary') styleId = 'ki-keno-kivabe';
    else if (meta.styleId && !requestedStyleId) styleId = meta.styleId;
    if (!rawLoom && typeof (meta.loomText ?? meta.loom) === 'string') rawLoom = meta.loomText ?? meta.loom;
    if (typeof meta.showCaptions === 'boolean') showCaptions = meta.showCaptions;
    if (meta.autoDirector === true) showCaptions = false;
    const metaScenes = Array.isArray(meta.scenes)
      ? meta.scenes
      : Object.entries(meta.scenes || {}).map(([id, value]) => ({ id, ...(value && typeof value === 'object' ? value : {}) }));
    if (!rawLoom && metaScenes.length) {
      rawLoom = '@LOOM v1 #prj:META\n' + metaScenes.map((scene, index) => {
        const id = String(scene.id || scene.sceneId || ('S' + String(index + 1).padStart(2, '0')));
        const start = Number(scene.start ?? scene.startSec ?? index * 5);
        const end = Number(scene.end ?? scene.endSec ?? start + 5);
        const media = String(scene.mediaPath || scene.media || '');
        return id + '|' + start + '|' + end + '|' + String(scene.template || scene.templateId || 'X401') + '|' + String(scene.title || '') + '|' + String(scene.sub || '') + '|' + String(scene.extra || '') + '|' + media;
      }).join('\n') + '\n@END';
    }
    if (metaScenes.length) {
      const directives = new Map(metaScenes.map((scene) => [String(scene.id || scene.sceneId || ''), scene]));
      const rebuilt = [];
      for (const line of rawLoom.split(/\r?\n/)) {
        rebuilt.push(line);
        const match = line.trim().match(/^(S\d+)\s+/i) || line.trim().match(/^(S\d+)\|/i);
        const scene = match ? directives.get(match[1]) : undefined;
        if (!scene) continue;
        for (const [field, value, directive] of [
          ['template', scene.template ?? scene.templateId, 'TEMPLATE'],
          ['tone', scene.tone, 'TONE'],
          ['kicker', scene.kicker, 'KICKER'],
          ['archiveLabel', scene.archiveLabel, 'ARCHIVE_LABEL'],
          ['credit', scene.credit, 'CREDIT'],
        ]) {
          if (value !== undefined) rebuilt.push('@' + directive + ' ' + String(value));
        }
        if (scene.data !== undefined) { const sceneData = typeof scene.data === 'object' && scene.data ? { ...scene.data } : scene.data; if (sceneData && typeof sceneData === 'object') { if (scene.transition !== undefined) sceneData.transition = scene.transition; if (scene.sfx !== undefined) sceneData.sfx = scene.sfx; } rebuilt.push('@DATA ' + (typeof sceneData === 'string' ? sceneData : JSON.stringify(sceneData))); }
      }
      rawLoom = rebuilt.join('\n');
    }
  } catch {
    // Ignore malformed meta.json and continue with the requested/default style.
  }
}
if (!rawLoom.trim()) {
  console.error('Project ZIP must contain loom.txt or meta.json with loomText/loom/scenes: ' + jobDir);
  process.exit(1);
}
const lines = rawLoom.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
for (const line of lines) {
  if (line === '@SRT') { inSrt = true; continue; }
  if (line === '@ENDSRT') { inSrt = false; continue; }
  if (inSrt && !line.startsWith('#')) {
    if (/^\d+(?:\.\d+)?\|\d+(?:\.\d+)?\|.+/.test(line) ||
        /^\d+(?:\.\d+)?\s+\d+(?:\.\d+)?\s+.+/.test(line)) srtWords += 1;
  }
  if (/^@TEMPLATE\s+/i.test(line)) {
    const value = line.replace(/^@TEMPLATE\s+/i, '').trim().replace(/^["']|["']$/g, '');
    if (scenes.length) scenes[scenes.length - 1].templateId = value;
    else pendingTemplateId = value;
    continue;
  }
  if (line.startsWith('@') || line.startsWith('#')) continue;
  const fields = line.split('|');
  if (fields.length >= 8 && /^S\d+$/i.test(fields[0].trim())) {
    const start = Number(fields[1]);
    const end = Number(fields[2]);
    if (Number.isFinite(end)) scenes.push({ id: fields[0].trim(), start, end, templateId: pendingTemplateId || fields[3].trim(), mediaPath: fields.slice(7).join('|').trim() });
    pendingTemplateId = '';
  } else {
    const match = line.match(/^(S\d+)\s+([0-9:.]+)-([0-9:.]+)\s+([A-Z]\d+)/i);
    if (match) {
      const toSec = (value) => value.includes(':') ? value.split(':').reduce((sum, part) => sum * 60 + Number(part), 0) : Number(value);
      scenes.push({ id: match[1], start: toSec(match[2]), end: toSec(match[3]), templateId: pendingTemplateId || match[4], mediaPath: '' });
      pendingTemplateId = '';
    }
  }
}
const maxSceneEndSec = scenes.reduce((max, scene) => Math.max(max, scene.end || 0), 0);

const requestedRenderMode = String(process.env.RENDER_MODE || process.env.STYLE_MODE || metaConfig.renderMode || metaConfig.styleMode || 'standard').trim();
const renderMode = requestedRenderMode === 'motion_explainer' ? 'motion-explainer' : requestedRenderMode === 'crimson-investigative' ? 'crimson_investigative' : ['documentary','motion-explainer','crimson_investigative'].includes(requestedRenderMode) ? requestedRenderMode : 'standard';
const fps = metaConfig.fps === 24 ? 24 : 30;
const enableSfx = metaConfig.enableSfx !== false;
const publicDir = path.resolve('public');
const preparedDir = path.resolve('prepared-project');
const outDir = path.resolve('out');
const chunkDir = path.resolve('chunks');
fs.mkdirSync(publicDir,{recursive:true});
fs.mkdirSync(outDir,{recursive:true});
function convertToMp3(source,target) {
  if(path.extname(source).toLowerCase()==='.mp3') fs.copyFileSync(source,target);
  else execFileSync('ffmpeg',['-y','-i',source,'-vn','-codec:a','libmp3lame','-q:a','2',target],{stdio:'inherit'});
}
function probeDuration(file) {
  try { return Number(execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',file],{encoding:'utf8'}).trim()); }
  catch(error) { console.warn('ffprobe duration: '+error.message); return 0; }
}
function walkFiles(dir) {
  const found=[];
  if(!fs.existsSync(dir)) return found;
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})) {
    const full=path.join(dir,entry.name);
    if(entry.isDirectory()) found.push(...walkFiles(full));
    else if(entry.isFile()) found.push(full);
  }
  return found;
}
function emitOutput(key,value) {
  const line=key+'='+String(value).replace(/\r?\n/g,'');
  if(process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT,line+'\n');
  else console.log(line);
}

function generateCrimsonSfx() {
  const sfxDir = path.join(preparedDir, 'sfx');
  fs.rmSync(sfxDir, { recursive: true, force: true });
  fs.mkdirSync(sfxDir, { recursive: true });
  const generate = (name, sources, graph) => {
    const output = path.join(sfxDir, name + '.wav');
    const args = ['-hide_banner','-loglevel','error','-y'];
    for (const source of sources) args.push('-f','lavfi','-i',source);
    args.push('-filter_complex',graph,'-map','[out]','-ac','2','-ar','48000','-c:a','pcm_s16le',output);
    execFileSync('ffmpeg', args, { stdio: 'inherit' });
    if (!fs.existsSync(output) || fs.statSync(output).size < 1024) throw new Error('Crimson SFX generation failed: ' + name);
  };
  generate('glitch',['anoisesrc=color=white:sample_rate=48000:amplitude=0.55:duration=0.18:seed=41','sine=frequency=72:sample_rate=48000:duration=0.18'],'[0:a]highpass=f=900,lowpass=f=7800,afade=t=in:d=0.004,afade=t=out:st=0.105:d=0.075[n];[1:a]lowpass=f=150,volume=0.8,afade=t=out:st=0.07:d=0.11[t];[n][t]amix=inputs=2:normalize=0,alimiter=limit=0.92[out]');
  generate('click',['sine=frequency=1850:sample_rate=48000:duration=0.06','sine=frequency=420:sample_rate=48000:duration=0.06'],'[0:a]volume=0.65,afade=t=in:d=0.001,afade=t=out:st=0.018:d=0.042[a];[1:a]volume=0.35,afade=t=out:st=0.012:d=0.048[b];[a][b]amix=inputs=2:normalize=0,alimiter=limit=0.9[out]');
  generate('pop',['sine=frequency=620:sample_rate=48000:duration=0.09','sine=frequency=1180:sample_rate=48000:duration=0.09'],'[0:a]volume=0.7,afade=t=in:d=0.004,afade=t=out:st=0.025:d=0.065[a];[1:a]volume=0.24,afade=t=in:d=0.006,afade=t=out:st=0.018:d=0.072[b];[a][b]amix=inputs=2:normalize=0,alimiter=limit=0.9[out]');
  generate('slam',['sine=frequency=54:sample_rate=48000:duration=0.26','anoisesrc=color=pink:sample_rate=48000:amplitude=0.45:duration=0.26:seed=73'],'[0:a]lowpass=f=125,volume=0.9,afade=t=in:d=0.006,afade=t=out:st=0.10:d=0.16[a];[1:a]lowpass=f=1400,volume=0.55,afade=t=in:d=0.002,afade=t=out:st=0.045:d=0.215[b];[a][b]amix=inputs=2:normalize=0,alimiter=limit=0.92[out]');
  generate('whoosh',['anoisesrc=color=white:sample_rate=48000:amplitude=0.5:duration=0.22:seed=97'],'[0:a]highpass=f=350,lowpass=f=7200,volume=0.8,afade=t=in:d=0.045,afade=t=out:st=0.13:d=0.09,alimiter=limit=0.9[out]');
  generate('highlight',['anoisesrc=color=pink:sample_rate=48000:amplitude=0.28:duration=0.42:seed=111'],'[0:a]bandpass=f=2200:width_type=h:w=2600,volume=0.5,afade=t=in:d=0.02,afade=t=out:st=0.24:d=0.18,alimiter=limit=0.88[out]');
  generate('stamp',['sine=frequency=58:sample_rate=48000:duration=0.3','anoisesrc=color=pink:sample_rate=48000:amplitude=0.35:duration=0.3:seed=113'],'[0:a]lowpass=f=110,volume=0.9,afade=t=out:st=0.12:d=0.18[a];[1:a]lowpass=f=950,volume=0.55,afade=t=out:st=0.04:d=0.26[b];[a][b]amix=inputs=2:normalize=0,alimiter=limit=0.9[out]');
  generate('slap',['anoisesrc=color=white:sample_rate=48000:amplitude=0.5:duration=0.18:seed=127'],'[0:a]highpass=f=180,lowpass=f=4800,volume=0.75,afade=t=in:d=0.002,afade=t=out:st=0.045:d=0.135,alimiter=limit=0.9[out]');
  generate('tick',['sine=frequency=1450:sample_rate=48000:duration=0.09'],'[0:a]volume=0.35,afade=t=in:d=0.002,afade=t=out:st=0.02:d=0.07,alimiter=limit=0.9[out]');
  const publicSfxDir=path.join(publicDir,'sfx'); fs.rmSync(publicSfxDir,{recursive:true,force:true}); fs.cpSync(sfxDir,publicSfxDir,{recursive:true});
  console.log('Generated deterministic zero-dependency Crimson WAV SFX in public/sfx:', fs.readdirSync(sfxDir).join(', '));
}
function normalizeScenes(durationSec) {
  scenes.sort((a,b)=>a.start-b.start);
  const metaScenes=Array.isArray(metaConfig.scenes)?metaConfig.scenes:Object.entries(metaConfig.scenes||{}).map(([id,value])=>({id,...(value&&typeof value==='object'?value:{})}));
  const metaById=new Map(metaScenes.map(scene=>[String(scene.id||scene.sceneId||''),scene]));
  return scenes.map((scene,index)=>{const meta=metaById.get(String(scene.id))||{};const sourceData=meta.data&&typeof meta.data==='object'?meta.data:{};const transition=String(meta.transition||sourceData.transition||((index-1)%3));const sfx=String(meta.sfx||sourceData.sfx||'');const data={...sourceData,transition,sfx};const lockedEnd=Number(meta.end??scene.end);return {...scene,templateId:String(meta.template||meta.templateId||scene.templateId||''),title:String(meta.title||data.headline||data.title||''),data,transition,sfx,startFrom:Math.max(0,Math.min(120,Number(meta.startFrom)||0)),end:metaConfig.srtCueLocked&&Number.isFinite(lockedEnd)?lockedEnd:(index<scenes.length-1?scenes[index+1].start:durationSec)};});
}
function prepareProject() {
  const normalizedVoice=findNamedFile(projectRoot,name=>/^vo\.wav$/i.test(name));
  const audioFile=normalizedVoice||findNamedFile(projectRoot,name=>/^audio\./i.test(name));
  const normalizedBgm=path.join(projectRoot,'public','audio','bgm.mp3');
  const bgmFile=fs.existsSync(normalizedBgm)?normalizedBgm:findNamedFile(projectRoot,name=>/^bgm\./i.test(name));
  let durationSec=audioFile?probeDuration(audioFile):0;
  if(!Number.isFinite(durationSec)||durationSec<=0) durationSec=maxSceneEndSec;
  if(!Number.isFinite(durationSec)||durationSec<=0) durationSec=5;
  const totalFrames=Math.max(1,Math.ceil(durationSec*fps));
  const normalizedScenes=normalizeScenes(durationSec);
  fs.rmSync(preparedDir,{recursive:true,force:true});
  fs.mkdirSync(path.join(preparedDir,'media'),{recursive:true});
  generateCrimsonSfx();
  const subtitleDir=path.join(preparedDir,'subtitles');fs.mkdirSync(subtitleDir,{recursive:true});
  const masterSubtitle=findNamedFile(projectRoot,name=>/^master\.srt$/i.test(name))||findNamedFile(projectRoot,name=>/\.srt$/i.test(name));
  if(masterSubtitle){fs.copyFileSync(masterSubtitle,path.join(preparedDir,'master.srt'));fs.copyFileSync(masterSubtitle,path.join(preparedDir,'subtitles.srt'));fs.copyFileSync(masterSubtitle,path.join(subtitleDir,'master.srt'));const publicSubtitleDir=path.join(preparedDir,'public');fs.mkdirSync(publicSubtitleDir,{recursive:true});fs.copyFileSync(masterSubtitle,path.join(publicSubtitleDir,'subtitles.srt'));}
  const cueJson=findNamedFile(projectRoot,name=>/^srt_cues\.json$/i.test(name));
  if(cueJson){fs.copyFileSync(cueJson,path.join(preparedDir,'srt_cues.json'));const preparedSourceDir=path.join(preparedDir,'src');fs.mkdirSync(preparedSourceDir,{recursive:true});fs.copyFileSync(cueJson,path.join(preparedSourceDir,'srt_cues.json'));}
  const mediaDir=path.join(projectRoot,'media');
  const mediaFiles=walkFiles(mediaDir);
  const mediaManifest={};
  for(const source of mediaFiles) {
    const relative=path.relative(mediaDir,source);
    const target=path.join(preparedDir,'media',relative);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.copyFileSync(source,target);
  }
  for(const scene of normalizedScenes) {
    if(!scene.mediaPath) { if(renderMode==='documentary'||(renderMode==='crimson_investigative'&&String(scene.templateId||'')==='crimson-footage-hook')) throw new Error('Required footage scene '+scene.id+' has no media path; refusing to render a blank scene.'); continue; }
    const relativeName=scene.mediaPath.replace(/^media\//i,'').replace(/^\/+/,'');
    const source=path.resolve(mediaDir,relativeName);
    if(!source.startsWith(path.resolve(mediaDir)+path.sep)||!fs.existsSync(source)||fs.statSync(source).size<=15*1024) { if(renderMode==='documentary') throw new Error('Documentary scene '+scene.id+' footage/photo is missing or invalid: '+source); console.warn('Skipping missing/tiny scene media:',scene.id,source); continue; }
    const relative=path.relative(mediaDir,source).split(path.sep).join('/');
    const ext=path.extname(source).toLowerCase();
    const isVideo=['.mp4','.webm','.ogv','.mov'].includes(ext);
    mediaManifest[scene.id]={type:isVideo?'video':'image',file:'job-media/'+relative,startFrom:isVideo?Math.max(0,Math.min(120,Number(scene.startFrom)||0)):0};
  }
  for(const source of mediaFiles) {
    const ext=path.extname(source).toLowerCase();
    if(!['.jpg','.jpeg','.png','.webp','.mp4','.webm','.ogv','.mov'].includes(ext)||fs.statSync(source).size<=15*1024) continue;
    const base=path.basename(source,ext).toUpperCase();
    if(/^S\d+$/.test(base)&&!mediaManifest[base]) {
      mediaManifest[base]={type:['.mp4','.webm'].includes(ext)?'video':'image',file:'job-media/'+path.relative(mediaDir,source).split(path.sep).join('/')};
    }
  }
  let audioSrc;
  if(audioFile) { convertToMp3(audioFile,path.join(preparedDir,'audio.mp3')); audioSrc='job-audio.mp3'; }
  let bgmSrc;
  if(bgmFile) { convertToMp3(bgmFile,path.join(preparedDir,'bgm.mp3')); bgmSrc='job-bgm.mp3'; }
  const preparedPublicAudio=path.join(preparedDir,'public','audio');fs.mkdirSync(preparedPublicAudio,{recursive:true});
  const voiceSidecar=path.join(projectRoot,'public','audio','vo.wav');
  const bgmSidecar=path.join(projectRoot,'public','audio','bgm.mp3');
  if(fs.existsSync(voiceSidecar))fs.copyFileSync(voiceSidecar,path.join(preparedPublicAudio,'vo.wav'));
  if(fs.existsSync(bgmSidecar))fs.copyFileSync(bgmSidecar,path.join(preparedPublicAudio,'bgm.mp3'));
  const workerCount = durationSec <= 45 ? 2 : durationSec <= 120 ? 5 : 10;
  const totalChunks = Math.min(workerCount, totalFrames);
  const chunkRanges=Array.from({length:totalChunks},(_,index)=>({
    index,padded:String(index).padStart(2,'0'),
    startFrame:Math.floor(totalFrames*index/totalChunks),
    endFrame:Math.floor(totalFrames*(index+1)/totalChunks)-1,
  }));
  let nextExpectedFrame=0;
  for(const range of chunkRanges){
    if(range.startFrame!==nextExpectedFrame||range.endFrame<range.startFrame) throw new Error('Invalid/non-contiguous worker frame range at chunk '+range.index+': '+range.startFrame+'..'+range.endFrame+' expected '+nextExpectedFrame);
    nextExpectedFrame=range.endFrame+1;
  }
  if(nextExpectedFrame!==totalFrames) throw new Error('Worker matrix covers '+nextExpectedFrame+' frames, expected '+totalFrames);
  const props={
    rawLoom,styleId,audioSrc,bgmSrc,bgmNormalized:Boolean(fs.existsSync(normalizedBgm)),mediaManifest,enableSfx,showCaptions,renderMode,srtCueLocked:Boolean(metaConfig.srtCueLocked),
    totalDurationSec:durationSec,aspectRatio:aspect,compositionId:aspect==='16:9'?'Main-16x9':'Main-9x16',
    fps,totalFrames,durationSec,normalizedScenes,totalChunks,chunkRanges,outputName:safeOutputName+'.mp4',
  };
  fs.writeFileSync(path.join(preparedDir,'render-props.json'),JSON.stringify(props,null,2));
  const matrix=chunkRanges;
  emitOutput('matrix_json',JSON.stringify(matrix));
  emitOutput('total_chunks',totalChunks);
  emitOutput('total_frames',totalFrames);
  emitOutput('fps',fps);
  emitOutput('output_name',props.outputName);
  console.log('Prepared '+totalFrames+' frames in '+totalChunks+' contiguous chunks; '+normalizedScenes.length+' scenes; '+Object.keys(mediaManifest).length+' verified scene media files (source files: '+mediaFiles.length+').');
  return props;
}
function loadPrepared() {
  const propsPath=path.join(preparedDir,'render-props.json');
  if(!fs.existsSync(propsPath)) throw new Error('prepared-project/render-props.json is missing');
  const props=JSON.parse(fs.readFileSync(propsPath,'utf8'));
  const sourceMedia=path.join(preparedDir,'media');
  const targetMedia=path.join(publicDir,'job-media');
  fs.rmSync(targetMedia,{recursive:true,force:true});
  if(fs.existsSync(sourceMedia)) fs.cpSync(sourceMedia,targetMedia,{recursive:true});
  for (const [sceneId, asset] of Object.entries(props.mediaManifest || {})) {
    const copied = path.resolve(publicDir, asset.file);
    if (!copied.startsWith(path.resolve(targetMedia) + path.sep) || !fs.existsSync(copied) || fs.statSync(copied).size <= 15 * 1024) {
      if(props.renderMode==='documentary'||(props.renderMode==='crimson_investigative'&&String((props.normalizedScenes||[]).find(s=>s.id===sceneId)?.templateId||'')==='crimson-footage-hook')) throw new Error('Required footage media failed bundle verification: '+sceneId+' '+copied);
      console.warn('Removing unavailable/tiny bundled scene media:', sceneId, copied);
      delete props.mediaManifest[sceneId];
    } else console.log('Verified Remotion public media:', sceneId, asset.type, fs.statSync(copied).size + ' bytes', asset.file);
  }
  const preparedSfx=path.join(preparedDir,'sfx');
  if(fs.existsSync(preparedSfx)) { const publicSfx=path.join(publicDir,'sfx'); fs.rmSync(publicSfx,{recursive:true,force:true}); fs.cpSync(preparedSfx,publicSfx,{recursive:true}); }
  const preparedFonts=path.join(preparedDir,'fonts');
  if(fs.existsSync(preparedFonts)) { const publicFonts=path.join(publicDir,'fonts'); fs.rmSync(publicFonts,{recursive:true,force:true}); fs.cpSync(preparedFonts,publicFonts,{recursive:true}); }
  for(const [sourceName,targetName] of [['audio.mp3','job-audio.mp3'],['bgm.mp3','job-bgm.mp3']]) {
    const source=path.join(preparedDir,sourceName);
    if(fs.existsSync(source)) fs.copyFileSync(source,path.join(publicDir,targetName));
  }
  return props;
}
async function renderFrames(props,startFrame,endFrame,outputLocation,muted) {
  // Load Remotion only in render workers; prepare/merge use Node built-ins only.
  const { bundle } = await import('@remotion/bundler');
  const { renderMedia, selectComposition } = await import('@remotion/renderer');
  const inputProps={
    rawLoom:props.rawLoom,styleId:props.styleId,audioSrc:props.audioSrc,bgmSrc:props.bgmSrc,fps:props.fps,
    mediaManifest:props.mediaManifest||{},enableSfx:props.enableSfx!==false,
    showCaptions:props.showCaptions!==false,renderMode:props.renderMode||'standard',totalDurationSec:props.totalDurationSec,srtCueLocked:Boolean(props.srtCueLocked),
  };
  const serveUrl=await bundle({entryPoint:path.resolve('src/remotion/index.ts')});
  const selected=await selectComposition({serveUrl,id:props.compositionId,inputProps});
  const composition={...selected,durationInFrames:props.totalFrames};
  fs.mkdirSync(path.dirname(path.resolve(outputLocation)),{recursive:true});
  await renderMedia({
    composition,serveUrl,codec:'h264',pixelFormat:'yuv420p',
    imageFormat:'jpeg',jpegQuality:85,x264Preset:'veryfast',concurrency:'100%',
    outputLocation:path.resolve(outputLocation),inputProps,frameRange:[startFrame,endFrame],muted,
  });
}
function mergeChunks(props) {
  const chunks=walkFiles(chunkDir).filter(file=>/^chunk-\d+\.mp4$/i.test(path.basename(file)))
    .sort((a,b)=>Number(path.basename(a).match(/\d+/)[0])-Number(path.basename(b).match(/\d+/)[0]));
  const ranges=Array.isArray(props.chunkRanges)?props.chunkRanges:[];
  if(chunks.length!==props.totalChunks) throw new Error('Expected '+props.totalChunks+' chunks but found '+chunks.length);
  if(ranges.length!==props.totalChunks) throw new Error('Prepared worker frame ranges are missing or incomplete');
  let expectedStart=0,totalChunkFrames=0;
  for(let i=0;i<ranges.length;i++){
    const range=ranges[i];
    if(range.index!==i||range.startFrame!==expectedStart||!Number.isInteger(range.endFrame)||range.endFrame<range.startFrame) throw new Error('Non-contiguous/duplicate prepared chunk range at index '+i+': '+JSON.stringify(range));
    const filename=path.basename(chunks[i]);
    if(filename!==('chunk-'+String(i).padStart(2,'0')+'.mp4')) throw new Error('Unexpected chunk order/name: '+filename);
    const expectedFrames=range.endFrame-range.startFrame+1;
    const probe=execFileSync('ffprobe',['-v','error','-select_streams','v:0','-count_frames','-show_entries','stream=nb_read_frames','-of','default=noprint_wrappers=1:nokey=1',chunks[i]],{encoding:'utf8'}).trim();
    const actualFrames=Number(probe);
    if(!Number.isInteger(actualFrames)||actualFrames!==expectedFrames) throw new Error('Chunk '+i+' frame-count mismatch: expected '+expectedFrames+' ('+range.startFrame+'..'+range.endFrame+'), got '+probe);
    totalChunkFrames+=actualFrames;
    expectedStart=range.endFrame+1;
  }
  if(expectedStart!==props.totalFrames||totalChunkFrames!==props.totalFrames) throw new Error('Merged chunk frame assertion failed: chunks='+totalChunkFrames+', coverage='+expectedStart+', totalFrames='+props.totalFrames);
  const concatPath=path.resolve('chunks.txt');
  fs.writeFileSync(concatPath,chunks.map(file=>"file '"+path.resolve(file).replace(/'/g,"'\\''")+"'").join('\n')+'\n');
  const silentVideo=path.resolve('merged-video-only.mp4');
  execFileSync('ffmpeg',['-y','-f','concat','-safe','0','-i',concatPath,'-c','copy',silentVideo],{stdio:'inherit'});

  const finalPath=path.join(outDir,props.outputName||'MotionStudio.mp4');
  const voice=path.join(preparedDir,'audio.mp3');
  const bgm=path.join(preparedDir,'bgm.mp3');
  const args=['-y','-i',silentVideo];
  let nextInput=1,voiceIndex=-1,bgmIndex=-1;
  if(fs.existsSync(voice)){voiceIndex=nextInput++;args.push('-i',voice);}
  if(fs.existsSync(bgm)){bgmIndex=nextInput++;args.push('-i',bgm);}

  const events=[];
  if(props.enableSfx!==false){
    const ordered=(props.normalizedScenes||[]).slice().sort((a,b)=>a.start-b.start);
    for(let i=0;i<ordered.length;i++){
      const scene=ordered[i],template=String(scene.templateId||'').toLowerCase();
      if(i>0&&scene.start>0){
        if(props.renderMode==='crimson_investigative') events.push({time:scene.start,kind:scene.transition==='glitch-bar'?'glitch':'whoosh',level:-12});
        else { const transition=(i-1)%3; events.push({time:props.renderMode==='documentary'?Math.max(0,scene.start-2/(props.fps||30)):scene.start,kind:'whoosh',level:-16}); if(props.renderMode==='documentary'&&transition===1)events.push({time:scene.start+.06,kind:'light-leak',level:-18}); }
      }
      if(props.renderMode==='crimson_investigative'&&['glitch','click','pop','slam','whoosh','highlight','stamp','slap','tick'].includes(scene.sfx)) events.push({time:scene.start+.12,kind:scene.sfx,level:-12});
      if(props.renderMode==='documentary'&&['highlight','stamp','slap','tick'].includes(scene.sfx))events.push({time:Math.max(0,scene.start-2/(props.fps||30)),kind:scene.sfx,level:-14});
      if(props.renderMode==='documentary'&&i===0&&scene.sfx==='whoosh')events.push({time:0,kind:'whoosh',level:-14});
      if(props.renderMode==='motion-explainer'){
        events.push({time:scene.start+.08,kind:'pop',level:-15});
        const headline=String(scene.title||scene.headline||'');
        events.push({time:scene.start+.16,kind:'typing',level:-18,duration:Math.min(1.8,Math.max(.45,headline.length*.065))});
        if(template==='explainer-checklist'){
          const tickCount=Math.max(3,Math.min(5,Array.isArray(scene.data?.items)?scene.data.items.length:4));
          for(let tick=0;tick<tickCount;tick++)events.push({time:scene.start+.34+tick*.16,kind:'ding',level:-17});
        }
        if(template==='explainer-reviews'){
          for(let star=0;star<5;star++)events.push({time:scene.start+.38+star*.12,kind:'ding',level:-18});
        }
        if(template==='explainer-reject')events.push({time:scene.start+.25,kind:'thud',level:-14});
        if(template==='explainer-trophy')events.push({time:scene.start+.52,kind:'chime',level:-16});
      } else if(template==='split-3'){
        events.push({time:scene.start,kind:'whoosh',level:-16});
        events.push({time:scene.start+.27,kind:'whoosh',level:-16});
        events.push({time:scene.start+.53,kind:'whoosh',level:-16});
      } else if(template==='typewriter-card'||template==='newspaper-highlight'){
        const headline=String(scene.title||scene.headline||'');
        events.push({time:scene.start+.12,kind:'typing',level:-18,duration:Math.min(2.4,Math.max(1.1,headline.length*.075))});
      }
      if(props.renderMode!=='motion-explainer'&&['stamp-debunk','timeline-counter','comparison-bars'].includes(template))events.push({time:scene.start+.18,kind:'thud',level:-14});
    }
  }
  const filters=[],mixInputs=[];
  if(voiceIndex>=0&&bgmIndex>=0) filters.push('['+voiceIndex+':a]aresample=48000,volume=1.0,asplit=2[voiceMix][voiceSide]');
  else if(voiceIndex>=0) filters.push('['+voiceIndex+':a]aresample=48000,volume=1.0[voice]');
  if(bgmIndex>=0) filters.push('['+bgmIndex+':a]aresample=48000,atrim=0:'+((Number(props.durationSec)||5)+1).toFixed(3)+(props.bgmNormalized?'':',afade=t=in:d=1.2,afade=t=out:st='+Math.max(0,(Number(props.durationSec)||5)-1.5).toFixed(3)+':d=2.5')+',volume=0.055[bgmbase]');
  if(voiceIndex>=0&&bgmIndex>=0) filters.push('[bgmbase][voiceSide]sidechaincompress=threshold=0.035:ratio=5:attack=25:release=350[ducked]');
  if(voiceIndex>=0) mixInputs.push(bgmIndex>=0?'[voiceMix]':'[voice]');
  if(bgmIndex>=0) mixInputs.push(voiceIndex>=0?'[ducked]':'[bgmbase]');

  for(let i=0;i<events.length;i++){
    const ev=events[i],duration=ev.kind==='thud'?0.62:ev.kind==='typing'?(ev.duration||2.1):ev.kind==='light-leak'?0.72:ev.kind==='chime'?0.9:ev.kind==='ding'?0.42:ev.kind==='pop'?0.24:ev.kind==='glitch'?0.18:ev.kind==='click'?0.06:ev.kind==='slam'?0.26:ev.kind==='whoosh'?0.22:0.48;
    const level=Number(ev.level??(ev.kind==='thud'?-14:ev.kind==='light-leak'?-18:ev.kind==='key'?-18:-16));
    const amplitude=Math.pow(10,level/20);
    const delay=Math.max(0,Math.round(Number(ev.time)*1000));
    if(!Number.isFinite(level)||!Number.isFinite(amplitude)||amplitude<=0||!Number.isFinite(delay)) throw new Error('Invalid SFX event parameters at index '+i+': '+JSON.stringify(ev));
    let source;
    if(['glitch','click','pop','slam','whoosh','highlight','stamp','slap','tick'].includes(ev.kind)&&fs.existsSync(path.join(preparedDir,'sfx',ev.kind+'.wav'))){
      const sfxPath=path.join(preparedDir,'sfx',ev.kind+'.wav');
      const sfxInput=nextInput++;
      if(!Number.isInteger(sfxInput)||sfxInput<1||!fs.existsSync(sfxPath)) throw new Error('Invalid SFX input for event '+i+': '+sfxPath);
      args.push('-i',sfxPath);
      filters.push('['+sfxInput+':a]adelay='+delay+'|'+delay+',volume='+amplitude.toFixed(5)+'[fx'+i+']');
      mixInputs.push('[fx'+i+']');
      continue;
    }
    if(ev.kind==='thud')source='sine=frequency=68:sample_rate=48000:duration='+duration+',volume='+amplitude.toFixed(5)+',afade=t=out:st=0.12:d=0.5';
    else if(ev.kind==='typing')source='anoisesrc=color=white:sample_rate=48000:amplitude=1:duration='+duration+',highpass=f=1800,lowpass=f=7200,volume=\'if(lt(mod(t*13,1),0.035),'+amplitude.toFixed(5)+',0)\',afade=t=out:st='+Math.max(0,duration-.18).toFixed(3)+':d=0.18';
    else if(ev.kind==='light-leak')source='anoisesrc=color=pink:sample_rate=48000:amplitude='+amplitude.toFixed(5)+':duration='+duration+',lowpass=f=1200,afade=t=in:d=0.16,afade=t=out:st=0.28:d=0.42';
    else if(ev.kind==='pop')source='sine=frequency=520:sample_rate=48000:duration='+duration+',volume='+amplitude.toFixed(5)+',afade=t=in:d=0.008,afade=t=out:st=0.08:d=0.16';
    else if(ev.kind==='ding')source='sine=frequency=1320:sample_rate=48000:duration='+duration+',volume='+amplitude.toFixed(5)+',afade=t=in:d=0.008,afade=t=out:st=0.18:d=0.24';
    else if(ev.kind==='chime')source='sine=frequency=880:sample_rate=48000:duration='+duration+',volume='+amplitude.toFixed(5)+',afade=t=in:d=0.02,afade=t=out:st=0.45:d=0.45';
    else source='anoisesrc=color=pink:sample_rate=48000:amplitude='+amplitude.toFixed(5)+':duration='+duration+',highpass=f=260,lowpass=f=4800,afade=t=in:d=0.035,afade=t=out:st=0.14:d=0.34';
    args.push('-f','lavfi','-i',source);
    const inputIndex=nextInput++;
    if(!Number.isInteger(inputIndex)||inputIndex<1) throw new Error('Invalid generated audio input for event '+i);
    filters.push('['+inputIndex+':a]adelay='+delay+'|'+delay+',volume=1[fx'+i+']');
    mixInputs.push('[fx'+i+']');
  }

  if(events.length){
    const silenceIndex=nextInput++;
    args.push('-f','lavfi','-t',String(props.durationSec||5),'-i','anullsrc=channel_layout=stereo:sample_rate=48000');
    filters.push('['+silenceIndex+':a]anull[silence]');
    mixInputs.push('[silence]');
  }
  const hasAudio=mixInputs.length>0;
  if(hasAudio){
    filters.push(mixInputs.join('')+'amix=inputs='+mixInputs.length+':duration=longest:dropout_transition=0,loudnorm=I=-14:TP=-1.5:LRA=11[aout]');
    args.push('-filter_complex',filters.join(';'),'-map','0:v:0','-map','[aout]');
  }else args.push('-map','0:v:0','-an');
  args.push('-c:v','copy');
  if(hasAudio) args.push('-c:a','aac','-b:a','192k','-ar','48000','-ac','2');
  args.push('-movflags','+faststart','-t',String(props.durationSec||0),'-shortest',finalPath);
  execFileSync('ffmpeg',args,{stdio:'inherit'});
  console.log('Final MP4: '+finalPath+' ('+(props.fps||30)+' fps, '+(hasAudio?'audio mastered':'silent')+')');
}
if(mode==='prepare') {
  prepareProject();
} else if(mode==='chunk') {
  const props=loadPrepared();
  const chunkIndex=Number(getArg('--chunk-index','-1'));
  const startFrame=Number(getArg('--start-frame','0'));
  const endFrame=Number(getArg('--end-frame',String(props.totalFrames-1)));
  const output=getArg('--output','chunk-00.mp4');
  const expectedRange=props.chunkRanges?.[chunkIndex];
  if(!Number.isInteger(chunkIndex)||!expectedRange||expectedRange.index!==chunkIndex||expectedRange.startFrame!==startFrame||expectedRange.endFrame!==endFrame) throw new Error('Worker chunk '+chunkIndex+' received frame range '+startFrame+'..'+endFrame+' but prepared matrix expects '+JSON.stringify(expectedRange));
  if(!Number.isInteger(startFrame)||!Number.isInteger(endFrame)||startFrame<0||endFrame<startFrame||endFrame>=props.totalFrames) throw new Error('Invalid frame range '+startFrame+'..'+endFrame);
  await renderFrames(props,startFrame,endFrame,output,true);
} else if(mode==='merge') {
  mergeChunks(loadPrepared());
} else if(mode==='single') {
  const props=prepareProject();
  loadPrepared();
  await renderFrames(props,0,props.totalFrames-1,path.join(outDir,props.outputName),false);
} else {
  throw new Error('Unknown render mode: '+mode);
}
