import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const sfxDir = path.resolve('public', 'sfx');
fs.mkdirSync(sfxDir, { recursive: true });

const specs = [
  ['whoosh.wav', 'anoisesrc=d=0.22:c=pink:a=0.18,afade=t=in:st=0:d=0.06,afade=t=out:st=0.12:d=0.10'],
  ['pop.wav', 'sine=f=520:d=0.09,afade=t=out:st=0.02:d=0.07,volume=0.35'],
  ['click.wav', 'sine=f=1100:d=0.04,afade=t=out:st=0.01:d=0.03,volume=0.3'],
  ['ding.wav', 'sine=f=880:d=0.28,afade=t=out:st=0.05:d=0.23,volume=0.3'],
  ['impact.wav', 'sine=f=110:d=0.25,afade=t=out:st=0.03:d=0.22,volume=0.45'],
];

for (const [filename, filter] of specs) {
  const outPath = path.join(sfxDir, filename);
  if (fs.existsSync(outPath)) continue;
  try {
    execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', filter, '-ar', '44100', '-ac', '1', outPath], {
      stdio: 'ignore',
    });
    console.log(`Generated ${filename}`);
  } catch (err) {
    console.warn(`Skipped ${filename} (ffmpeg unavailable):`, err instanceof Error ? err.message : err);
  }
}
