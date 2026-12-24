import fs from 'node:fs';
import path from 'node:path';
import { bundle } from '@remotion/bundler';
import { getCompositions, renderMedia } from '@remotion/renderer';

const args = process.argv.slice(2);
const value = (flag, fallback) => {
  const index = args.indexOf(flag);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const jobId = value('--job', 'demo').replace(/[^a-zA-Z0-9_-]/g, '');
const aspect = value('--aspect', '9:16');
const entryPoint = path.resolve('src/remotion/index.ts');
const outputDir = path.resolve('out');
fs.mkdirSync(outputDir, { recursive: true });

const serveUrl = await bundle({ entryPoint });
const compositions = await getCompositions(serveUrl);
const composition = compositions.find((item) => item.id === 'MotionStudioDemo');
if (!composition) throw new Error('Remotion composition "MotionStudioDemo" was not found.');

const dimensions = aspect === '16:9'
  ? { width: 1920, height: 1080 }
  : { width: 1080, height: 1920 };
const outputLocation = path.join(outputDir, `${jobId}-${aspect.replace(':', 'x')}.mp4`);

await renderMedia({
  composition: { ...composition, ...dimensions },
  serveUrl,
  codec: 'h264',
  outputLocation,
  pixelFormat: 'yuv420p',
});
console.log(`Rendered MP4: ${outputLocation}`);