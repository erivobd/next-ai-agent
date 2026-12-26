import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';

function getArg(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

const jobId = getArg('--job', 'demo');
const aspect = getArg('--aspect', '9:16');
const requestedStyleId = getArg('--style', process.env.INPUT_STYLE_ID || process.env.STYLE_ID || '');
const requestedOutputName = getArg('--output-name', process.env.OUTPUT_NAME || 'MotionStudio');
const safeOutputName = path.basename(requestedOutputName).replace(/\.mp4$/i, '').replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^[-._]+|[-._]+$/g, '').slice(0, 72) || 'MotionStudio';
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
let rawLoom = fs.existsSync(loomPath) ? fs.readFileSync(loomPath, 'utf8') : '';
let inSrt = false;
let srtWords = 0;
const scenes = [];
let styleId = requestedStyleId || 'bizgist-editorial';
let showCaptions = true;
if (fs.existsSync(metaPath)) {
  try {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (meta.styleId && !requestedStyleId) styleId = meta.styleId;
    if (!rawLoom && typeof (meta.loomText ?? meta.loom) === 'string') rawLoom = meta.loomText ?? meta.loom;
    if (typeof meta.showCaptions === 'boolean') showCaptions = meta.showCaptions;
    const metaScenes = Array.isArray(meta.scenes)
      ? meta.scenes
      : Object.entries(meta.scenes || {}).map(([id, value]) => ({ id, ...(value && typeof value === 'object' ? value : {}) }));
    if (!rawLoom && metaScenes.length) {
      rawLoom = metaScenes.map((scene, index) => {
        const id = String(scene.id || scene.sceneId || ('S' + String(index + 1).padStart(2, '0')));
        const start = Number(scene.start ?? scene.startSec ?? index * 5);
        const end = Number(scene.end ?? scene.endSec ?? start + 5);
        const media = String(scene.mediaPath || scene.media || '');
        return id + '|' + start + '|' + end + '|0|0|0|0|' + media;
      }).join('\n');
    }
    if (metaScenes.length) {
      const directives = new Map(metaScenes.map((scene) => [String(scene.id || scene.sceneId || ''), scene]));
      const rebuilt = [];
      for (const line of rawLoom.split(/\r?\n/)) {
        rebuilt.push(line);
        const match = line.trim().match(/^(S\d+)\s+/i) || line.trim().match(/^(S\d+)\|/i);
        const scene = match ? directives.get(match[1]) : undefined;
        if (!scene) continue;
        for (const [field, directive] of [['template','TEMPLATE'],['tone','TONE'],['kicker','KICKER'],['archiveLabel','ARCHIVE_LABEL'],['credit','CREDIT']]) {
          if (scene[field] !== undefined) rebuilt.push('@' + directive + ' ' + String(scene[field]));
        }
        if (scene.data !== undefined) rebuilt.push('@DATA ' + (typeof scene.data === 'string' ? scene.data : JSON.stringify(scene.data)));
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
  if (line.startsWith('@') || line.startsWith('#')) continue;
  const fields = line.split('|');
  if (fields.length >= 8 && /^S\d+$/i.test(fields[0].trim())) {
    const start = Number(fields[1]);
    const end = Number(fields[2]);
    if (Number.isFinite(end)) scenes.push({ id: fields[0].trim(), start, end, mediaPath: fields.slice(7).join('|').trim() });
  } else {
    const match = line.match(/^(S\d+)\s+([0-9:.]+)-([0-9:.]+)\s+([A-Z]\d+)/i);
    if (match) {
      const toSec = (value) => value.includes(':') ? value.split(':').reduce((sum, part) => sum * 60 + Number(part), 0) : Number(value);
      scenes.push({ id: match[1], start: toSec(match[2]), end: toSec(match[3]), mediaPath: '' });
    }
  }
}
const maxSceneEndSec = scenes.reduce((max, scene) => Math.max(max, scene.end || 0), 0);

const publicDir = path.resolve('public');
fs.mkdirSync(publicDir, { recursive: true });
const mediaManifest = {};
const mediaDir = path.join(projectRoot, 'media');
const targetMediaDir = path.join(publicDir, 'job-media');
fs.rmSync(targetMediaDir, { recursive: true, force: true });
fs.mkdirSync(targetMediaDir, { recursive: true });
const mediaFiles = [];
const walkFiles = (dir) => {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full);
    else if (entry.isFile()) mediaFiles.push(full);
  }
};
walkFiles(mediaDir);
for (const source of mediaFiles) {
  const relative = path.relative(mediaDir, source);
  const target = path.join(targetMediaDir, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
}
for (const scene of scenes) {
  if (!scene.mediaPath) continue;
  const normalized = scene.mediaPath.replace(/^media\//i, '').replace(/^\/+/, '');
  const source = path.resolve(mediaDir, normalized);
  if (!source.startsWith(path.resolve(mediaDir) + path.sep) || !fs.existsSync(source)) continue;
  const relative = path.relative(mediaDir, source).split(path.sep).join('/');
  const ext = path.extname(source).toLowerCase();
  mediaManifest[scene.id] = {
    type: ['.mp4', '.webm'].includes(ext) ? 'video' : 'image',
    file: `job-media/${relative}`,
  };
}
for (const source of mediaFiles) {
  const ext = path.extname(source).toLowerCase();
  if (!['.jpg', '.jpeg', '.png', '.webp', '.mp4', '.webm'].includes(ext)) continue;
  const base = path.basename(source, ext).toUpperCase();
  if (/^S\d+$/.test(base) && !mediaManifest[base]) {
    mediaManifest[base] = { type: ['.mp4', '.webm'].includes(ext) ? 'video' : 'image', file: `job-media/${path.relative(mediaDir, source).split(path.sep).join('/')}` };
  }
}

function convertToMp3(source, target) {
  if (path.extname(source).toLowerCase() === '.mp3') fs.copyFileSync(source, target);
  else execFileSync('ffmpeg', ['-y', '-i', source, '-vn', '-codec:a', 'libmp3lame', '-q:a', '2', target], { stdio: 'inherit' });
}
let audioSrc;
const audioFile = findNamedFile(projectRoot, (name) => /^audio\./i.test(name));
if (audioFile) {
  audioSrc = 'job-audio.mp3';
  convertToMp3(audioFile, path.join(publicDir, audioSrc));
}
let bgmSrc;
const bgmFile = findNamedFile(projectRoot, (name) => /^bgm\./i.test(name));
if (bgmFile) {
  bgmSrc = 'job-bgm.mp3';
  convertToMp3(bgmFile, path.join(publicDir, bgmSrc));
}

let realDurationSec = 0;
if (audioFile) {
  try {
    realDurationSec = Number(execFileSync('ffprobe', [
      '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', audioFile,
    ], { encoding: 'utf8' }).trim());
  } catch (error) {
    console.warn(`ffprobe could not read audio duration: ${error.message}`);
  }
}
if (!Number.isFinite(realDurationSec) || realDurationSec <= 0) realDurationSec = maxSceneEndSec;
if (!Number.isFinite(realDurationSec) || realDurationSec <= 0) realDurationSec = 5;
const durationInFrames = Math.max(150, Math.ceil(realDurationSec * 30));
scenes.sort((a, b) => a.start - b.start);
scenes.forEach((scene, index) => {
  scene.end = index < scenes.length - 1 ? scenes[index + 1].start : realDurationSec;
});

console.log(`Parsed scenes: ${scenes.length}, SRT words: ${srtWords}, Media files: ${mediaFiles.length}, Audio duration: ${realDurationSec.toFixed(2)}s`);

const outDir = path.resolve('out');
fs.mkdirSync(outDir, { recursive: true });
const outputLocation = path.join(outDir, safeOutputName + '.mp4');
const enableSfx = fs.existsSync(path.join(publicDir, 'sfx', 'whoosh.wav'));
console.log(`Bundling Remotion project for job="${jobId}" (${compositionId}, style="${styleId}", sfx=${enableSfx})...`);

const bundleLocation = await bundle({ entryPoint: path.resolve('src/remotion/index.ts') });
const inputProps = { rawLoom, styleId, audioSrc, bgmSrc, mediaManifest, enableSfx, showCaptions, totalDurationSec: realDurationSec };
const composition = await selectComposition({ serveUrl: bundleLocation, id: compositionId, inputProps });
const renderComposition = { ...composition, durationInFrames };
console.log(`Rendering ${durationInFrames} frames (${realDurationSec.toFixed(2)}s) to ${outputLocation}...`);

await renderMedia({
  composition: renderComposition,
  serveUrl: bundleLocation,
  codec: 'h264',
  pixelFormat: 'yuv420p',
  outputLocation,
  inputProps,
});

console.log(`Done! Video saved to ${outputLocation}`);
