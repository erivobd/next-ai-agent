import fs from 'node:fs';
import path from 'node:path';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';

function getArg(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

const jobId = getArg('--job', 'demo');
const aspect = getArg('--aspect', '9:16');
const compositionId = aspect === '16:9' ? 'Main-16x9' : 'Main-9x16';

const jobDir = path.resolve('jobs', jobId);
const loomPath = path.join(jobDir, 'loom.txt');
const metaPath = path.join(jobDir, 'meta.json');

if (!fs.existsSync(loomPath)) {
  console.error(`Missing loom file: ${loomPath}`);
  process.exit(1);
}

const rawLoom = fs.readFileSync(loomPath, 'utf8');
let styleId = 'poster-collage';
if (fs.existsSync(metaPath)) {
  try {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (meta.styleId) styleId = meta.styleId;
  } catch {
    // ignore malformed meta.json
  }
}

let audioSrc;
const publicDir = path.resolve('public');
fs.mkdirSync(publicDir, { recursive: true });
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
const outputLocation = path.join(outDir, `${jobId}-${aspect.replace(':', 'x')}.mp4`);

const enableSfx = fs.existsSync(path.join(publicDir, 'sfx', 'whoosh.wav'));
console.log(`Bundling Remotion project for job="${jobId}" (${compositionId}, style="${styleId}", sfx=${enableSfx})...`);

const bundleLocation = await bundle({
  entryPoint: path.resolve('src/remotion/index.ts'),
});

const inputProps = { rawLoom, styleId, audioSrc, enableSfx };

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
