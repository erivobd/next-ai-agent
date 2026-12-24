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
const requestedStyleId = getArg('--style', '');
const compositionId = aspect === '16:9' ? 'Main-16x9' : 'Main-9x16';

const jobDir = path.resolve('jobs', jobId);
const loomPath = path.join(jobDir, 'loom.txt');
const metaPath = path.join(jobDir, 'meta.json');
fs.mkdirSync(jobDir, { recursive: true });
const zipCandidates = fs.readdirSync(jobDir).filter((name) => name.toLowerCase().endsWith('.zip')).map((name) => path.join(jobDir, name));
const zipPath = zipCandidates.find((candidate) => path.basename(candidate).toLowerCase() === 'project.zip') ?? zipCandidates[0];
if (zipPath) {
  console.log(`Extracting project ZIP: ${path.basename(zipPath)}`);
  execFileSync('unzip', ['-o', zipPath, '-d', jobDir], { stdio: 'inherit' });
}


if (!fs.existsSync(loomPath)) {
  console.error(`Missing loom file: ${loomPath}`);
  process.exit(1);
}

const rawLoom = fs.readFileSync(loomPath, 'utf8');
let styleId = requestedStyleId || 'poster-collage';
if (fs.existsSync(metaPath)) {
  try {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (meta.styleId && !requestedStyleId) styleId = meta.styleId;
  } catch {
    // ignore malformed meta.json
  }
}

const publicDir = path.resolve('public');
fs.mkdirSync(publicDir, { recursive: true });
const mediaManifest = {};
fs.mkdirSync(path.join(publicDir, 'media'), { recursive: true });
const mediaDir = path.join(jobDir, 'media');
if (fs.existsSync(mediaDir)) {
  const targetMediaDir = path.join(publicDir, 'media');
  fs.mkdirSync(targetMediaDir, { recursive: true });
  const allowedExtensions = new Set(['.jpg', '.jpeg', '.png', '.webp', '.mp4']);
  for (const entry of fs.readdirSync(mediaDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!allowedExtensions.has(ext)) continue;
    fs.copyFileSync(path.join(mediaDir, entry.name), path.join(targetMediaDir, entry.name));
    const sceneId = path.basename(entry.name, ext).toUpperCase();
    if (/^S\d+$/.test(sceneId)) {
      mediaManifest[sceneId] = { type: ext === '.mp4' ? 'video' : 'image', file: `media/${entry.name}` };
    }
  }
}
fs.writeFileSync(path.join(publicDir, 'media', 'manifest.json'), JSON.stringify(mediaManifest, null, 2));
let bgmSrc;
for (const ext of ['mp3', 'wav']) {
  const candidate = path.join(jobDir, `bgm.${ext}`);
  if (fs.existsSync(candidate)) {
    bgmSrc = `job-bgm.${ext}`;
    fs.copyFileSync(candidate, path.join(publicDir, bgmSrc));
    break;
  }
}
let audioSrc;
for (const ext of ['mp3', 'wav', 'm4a', 'ogg']) {
  const candidate = path.join(jobDir, `audio.${ext}`);
  if (fs.existsSync(candidate)) {
    const targetName = `job-audio.${ext}`;
    fs.copyFileSync(candidate, path.join(publicDir, targetName));
    audioSrc = targetName;
    break;
  }
}

const outDir = path.resolve('out');
fs.mkdirSync(outDir, { recursive: true });
const outputLocation = path.join(outDir, jobId + '.mp4');

const enableSfx = fs.existsSync(path.join(publicDir, 'sfx', 'whoosh.wav'));
console.log(`Bundling Remotion project for job="${jobId}" (${compositionId}, style="${styleId}", sfx=${enableSfx})...`);

const bundleLocation = await bundle({
  entryPoint: path.resolve('src/remotion/index.ts'),
});

const inputProps = { rawLoom, styleId, audioSrc, bgmSrc, mediaManifest, enableSfx };

const composition = await selectComposition({
  serveUrl: bundleLocation,
  id: compositionId,
  inputProps,
});

console.log(`Rendering ${composition.durationInFrames} frames to ${outputLocation}...`);

await renderMedia({
  composition,
  serveUrl: bundleLocation,
  codec: 'h264',
  pixelFormat: 'yuv420p',
  outputLocation,
  inputProps,
});

console.log(`Done! Video saved to ${outputLocation}`);
