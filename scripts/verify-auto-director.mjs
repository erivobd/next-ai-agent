import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { collectPublicDomainMedia, downloadCandidate, sanitizeArchiveQuery } from './lib/public-domain-media.mjs';

const queryCases = [
  ['Apollo 11 lunar mission NASA archival footage', 'Apollo 11 lunar'],
  ['Saturn V rocket launch historic NASA film', 'Saturn V rocket'],
  ['Lunar Module Eagle public domain photographs', 'Lunar Module Eagle'],
  ['Neil Armstrong moon surface footprint documentary video', 'Neil Armstrong moon'],
];
for (const [input, expected] of queryCases) {
  const actual = sanitizeArchiveQuery(input);
  if (actual !== expected || actual.split(/\\s+/).length < 2 || actual.split(/\\s+/).length > 3) {
    throw new Error('Archive query sanitizer failed: ' + JSON.stringify({input, expected, actual}));
  }
  console.log('Short archive query passed:', JSON.stringify(actual));
}
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'auto-director-media-check-'));
let server;
try {
  const source = path.join(temp, 'source-test.mp4');
  const normalized = path.join(temp, 'normalized-test.mp4');
  execFileSync('ffmpeg', ['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','testsrc2=size=1280x720:rate=24:duration=3','-an','-c:v','libx264','-pix_fmt','yuv420p',source]);
  server = http.createServer((req,res) => { res.writeHead(200, {'content-type':'video/mp4'}); createReadStream(source).pipe(res); });
  await new Promise((resolve,reject) => { server.once('error',reject); server.listen(0,'127.0.0.1',resolve); });
  const address = server.address();
  const candidate = {source:'verification-fixture',title:'Synthetic HD archive clip',url:'http://127.0.0.1:'+address.port+'/source-test.mp4',kind:'video',width:1280,height:720,credit:'Local verification fixture'};
  await downloadCandidate(candidate, normalized);
  const probe = JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=codec_name,pix_fmt,width,height','-of','json',normalized],{encoding:'utf8'}));
  const stream = probe.streams?.[0], stat = await fs.stat(normalized);
  if (!stream || stream.codec_name !== 'h264' || stream.pix_fmt !== 'yuv420p' || stream.width !== 1920 || stream.height !== 1080 || stat.size <= 15*1024) throw new Error('Normalized media validation failed: '+JSON.stringify({stream,size:stat.size}));
  console.log('FFmpeg normalization passed:',JSON.stringify({codec:stream.codec_name,pix_fmt:stream.pix_fmt,width:stream.width,height:stream.height,bytes:stat.size}));
  const results = await collectPublicDomainMedia('Apollo 11 lunar mission NASA archival footage',1);
  const counts = results.reduce((out,item) => { out[item.source]=(out[item.source]||0)+1; return out; },{});
  console.log('Public-domain collector dry-run completed:',JSON.stringify({total:results.length,bySource:counts}));
  console.log('Auto-Director media verification passed.');
} finally {
  if(server) await new Promise(resolve => server.close(resolve));
  await fs.rm(temp,{recursive:true,force:true});
}
