import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const USER_AGENT = 'MotionStudio-AutoDirector/1.0 (https://github.com/erivobd/next-ai-agent)';
const BLOCKED = /\b(logo|icon|watermark|promo|commercial|interview|talk[\s-]?show|title[\s-]?card)\b/i;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getJson(url, attempts = 3) {
  let wait = 900;
  for (let i = 0; i < attempts; i++) {
    try {
      const response = await fetch(url, { headers: cleanUserAgentHeaders(), signal: AbortSignal.timeout(25000) });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return await response.json();
    } catch (error) {
      if (i === attempts - 1) throw error;
      await sleep(wait); wait *= 2;
    }
  }
}

function cleanTitle(value) { return String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); }
function eligible(candidate, kind) {
  const title = cleanTitle(candidate.title);
  if (BLOCKED.test(title) || BLOCKED.test((candidate.tags || []).join(' ')) || /\.svg(?:$|\?)/i.test(candidate.url || '')) return false;
  if (kind === 'image' && !/\.(?:jpe?g|png|webp)(?:$|\?)/i.test(candidate.url || '')) return false;
  const width = Number(candidate.width || 0), height = Number(candidate.height || 0);
  if (kind === 'video') return Math.min(width, height) >= 720 && Math.max(width, height) >= 1280;
  return Math.min(width, height) >= 675 && Math.max(width, height) >= 1200;
}
const QUERY_FLUFF = new Set(['archival','archive','archives','footage','historic','historical','public','domain','documentary','photographs','photograph','photos','photo','film','films','video','videos','clip','clips','nasa','images','image','collection','free','hd']);
export function sanitizeArchiveQuery(value) {
  const words = String(value || '').normalize('NFKC').replace(/[^A-Za-z0-9' -]/g, ' ').split(/\s+/)
    .map((word) => word.trim()).filter(Boolean).filter((word) => !QUERY_FLUFF.has(word.toLowerCase()));
  const unique = [];
  for (const word of words) if (!unique.some((existing) => existing.toLowerCase() === word.toLowerCase())) unique.push(word);
  return unique.length >= 2 ? unique.slice(0, 3).join(' ') : '';
}
function encodeQuery(value) { return encodeURIComponent(sanitizeArchiveQuery(value)); }
function cleanUserAgentHeaders() { return { 'User-Agent': USER_AGENT, Accept: 'application/json' }; }

export async function searchWikimedia(query, limit = 8) {
  query = sanitizeArchiveQuery(query);
  if (!query) return [];
  const out = [];
  for (const filetype of ['bitmap', 'video']) {
    const url = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=' + limit + '&gsrsearch=' + encodeQuery('filetype:' + filetype + ' ' + query) + '&prop=imageinfo&iiprop=url|size|extmetadata';
    try {
      const data = await getJson(url);
      for (const page of Object.values(data.query?.pages || {})) {
        const info = page.imageinfo?.[0]; if (!info) continue;
        const title = cleanTitle(page.title);
        const isVideo = /\.(mp4|webm|ogv|mov)$/i.test(info.url || '');
        const candidate = {
          source: 'wikimedia', title, url: info.url, kind: isVideo ? 'video' : 'image',
          width: Number(info.width || 0), height: Number(info.height || 0),
          credit: 'আর্কাইভ: Wikimedia Commons',
          license: cleanTitle(info.extmetadata?.LicenseShortName?.value || ''),
          pageUrl: 'https://commons.wikimedia.org/wiki/' + encodeURIComponent(page.title.replace(/ /g, '_')),
        };
        const license = candidate.license.toLowerCase();
        if (eligible(candidate, candidate.kind) && (license.includes('public domain') || license.includes('cc0') || license.includes('cc-zero'))) out.push(candidate);
      }
    } catch (error) { console.warn('[wikimedia] ' + error.message); }
    await sleep(500);
  }
  return out;
}

export async function searchInternetArchive(query, limit = 8) {
  query = sanitizeArchiveQuery(query);
  if (!query) return [];
  const terms = query.split(/\s+/).filter(Boolean).slice(0, 4).map((term) => '"' + term.replace(/["\\]/g, '') + '"').join(' OR ');
  const q = 'mediatype:movies AND (collection:prelinger OR collection:newsandpublicaffairs OR collection:opensource_movies) AND (' + terms + ')';
  const url = 'https://archive.org/advancedsearch.php?q=' + encodeURIComponent(q) + '&fl[]=identifier&fl[]=title&fl[]=description&fl[]=subject&rows=' + limit + '&page=1&output=json';
  const out = [];
  try {
    const data = await getJson(url);
    for (const doc of data.response?.docs || []) {
      try {
        const metadata = await getJson('https://archive.org/metadata/' + encodeURIComponent(doc.identifier));
        const archiveMeta = metadata.metadata || {};
        const rights = [archiveMeta.license, archiveMeta.rights].flat().filter(Boolean).join(' ').toLowerCase();
        const verifiedRights = /(public[ _-]?domain|no known copyright|cc0|creativecommons\\.org\\/publicdomain\\/zero)/i.test(rights);
        const contradictoryRights = /\\bnot\\s+(?:in\\s+)?public[ _-]?domain\\b|\\ball\\s+rights\\s+reserved\\b|\\bcopyrighted\\b/i.test(rights);
        if (!verifiedRights || contradictoryRights) continue;
        const files = metadata.files || [];
        const playable = files.filter((f) => /\.(?:mp4|webm|ogv|mov)$/i.test(f.name || '') && !/thumb|preview|sample/i.test(f.name || '') && Number(f.size || 0) > 2_000_000)
          .sort((a, b) => Number(/\.mp4$/i.test(b.name) - /\.mp4$/i.test(a.name)) || Number(b.size || 0) - Number(a.size || 0))[0];
        if (!playable) continue;
        out.push({
          source: 'archive', title: cleanTitle(doc.title), url: 'https://archive.org/download/' + encodeURIComponent(doc.identifier) + '/' + playable.name.split('/').map(encodeURIComponent).join('/'),
          kind: 'video', width: 1280, height: 720, tags: Array.isArray(doc.subject) ? doc.subject : [], credit: 'ফুটেজ: Internet Archive',
          pageUrl: 'https://archive.org/details/' + encodeURIComponent(doc.identifier), identifier: doc.identifier,
        });
      } catch (error) { console.warn('[archive item] ' + error.message); }
      await sleep(350);
    }
  } catch (error) { console.warn('[archive] ' + error.message); }
  return out;
}

export async function searchLibraryOfCongress(query, limit = 8) {
  query = sanitizeArchiveQuery(query);
  if (!query) return [];
  const out = [];
  for (const endpoint of ['photos', 'film-and-videos']) {
    try {
      const url = 'https://www.loc.gov/' + endpoint + '/?fo=json&c=' + limit + '&q=' + encodeQuery(query);
      const data = await getJson(url);
      for (const item of data.results || []) {
        const title = cleanTitle(item.title);
        const rights = String(item.rights || item.rights_advisory || '').toLowerCase();
        if (!rights || !/(public domain|no known copyright)/i.test(rights)) continue;
        const isVideo = endpoint === 'film-and-videos';
        const resources = item.resources || [];
        const image = (item.image_url || []).find((value) => /^https:/.test(value));
        const resource = resources.flatMap((r) => r.files || []).find((f) => /\.(?:mp4|webm|ogv|mov)$/i.test(f.url || ''));
        const mediaUrl = isVideo ? resource?.url : image;
        if (!mediaUrl) continue;
        const candidate = { source: 'loc', title, url: mediaUrl, kind: isVideo ? 'video' : 'image',
          width: Number(item.width || resource?.width || 1600), height: Number(item.height || resource?.height || 900), tags: item.subjects || [],
          credit: 'ফুটেজ: Library of Congress', pageUrl: item.url };
        if (eligible(candidate, candidate.kind)) out.push(candidate);
      }
    } catch (error) { console.warn('[loc] ' + error.message); }
    await sleep(400);
  }
  return out;
}

export async function searchNasa(query, limit = 8) {
  query = sanitizeArchiveQuery(query);
  if (!query) return [];
  const out = [];
  for (const mediaType of ['video', 'image']) {
    try {
      const url = 'https://images-api.nasa.gov/search?media_type=' + mediaType + '&q=' + encodeQuery(query) + '&page_size=' + limit;
      const data = await getJson(url);
      for (const item of data.collection?.items || []) {
        const meta = item.data?.[0] || {};
        if (meta.media_type !== mediaType) continue;
        let mediaUrl = '';
        try {
          const assets = await getJson(item.href);
          const hrefs = (assets.collection?.items || []).map((entry) => entry.href).filter((href) => typeof href === 'string');
          const extensions = mediaType === 'video' ? /\.(?:mp4|webm|ogv|mov)(?:$|\?)/i : /\.(?:jpg|jpeg|png|webp)(?:$|\?)/i;
          const matching = hrefs.filter((href) => extensions.test(href));
          const preferred = mediaType === 'video' ? ['~medium.mp4','~small.mp4','~orig.mp4','.mp4'] : ['~large.jpg','~medium.jpg','~orig.jpg','.jpg','.jpeg','.png'];
          const rank = (href) => { const lower=href.toLowerCase(); const index=preferred.findIndex(token=>lower.endsWith(token)); return index<0?preferred.length:index; };
          mediaUrl = matching.sort((left,right)=>rank(left)-rank(right))[0] || '';
        } catch (error) { console.warn('[nasa assets] ' + error.message); }
        if (!mediaUrl) continue;
        // NASA credits may name an individual astronaut or photographer; that is not a copyright signal. The official NASA API + explicit rights metadata are the gate.
        const copyright = String(meta.copyright || meta.rights || '').toLowerCase();
        if (copyright && !/(public domain|no copyright)/i.test(copyright)) continue;
        const candidate = { source:'nasa', title:cleanTitle(meta.title), url:mediaUrl, kind:mediaType,
          width:Number(meta.width||1600), height:Number(meta.height||900),
          tags:(meta.keywords||[]).map(v=>v.name||v), credit:'আর্কাইভ: NASA', pageUrl:item.href };
        if (eligible(candidate,candidate.kind)) out.push(candidate);
        await sleep(200);
      }
    } catch (error) { console.warn('[nasa ' + mediaType + '] ' + error.message); }
  }
  return out;
}

export async function collectPublicDomainMedia(query, limit = 8) {
  query = sanitizeArchiveQuery(query);
  if (!query) { console.warn('[archive] skipped query with fewer than two subject words'); return []; }
  console.log('[archive] sanitized short query:', JSON.stringify(query));
  const sources = [
    ['wikimedia', () => searchWikimedia(query, limit)],
    ['archive', () => searchInternetArchive(query, limit)],
    ['loc', () => searchLibraryOfCongress(query, limit)],
    ['nasa', () => searchNasa(query, limit)],
  ];
  const settled = await Promise.all(sources.map(async ([name, search]) => {
    try { return [name, await search()]; }
    catch (error) { console.warn('[' + name + '] ' + error.message); return [name, []]; }
  }));
  const buckets = new Map(settled.map(([name, items]) => [name, items]));
  const seen = new Set(), results = [];
  const maxPerSource = Math.max(1, Number(limit) || 1);
  for (let index = 0; index < maxPerSource * 2; index++) {
    for (const [name] of sources) {
      const item = (buckets.get(name) || [])[index];
      if (!item || !item.url || seen.has(item.url)) continue;
      seen.add(item.url);
      results.push(item);
    }
  }
  return results.slice(0, Math.max(4, maxPerSource * 4));
}

export async function downloadCandidate(candidate, outputFile, { trimVideo = true } = {}) {
  await fs.mkdir(path.dirname(outputFile), { recursive: true });
  const response = await fetch(candidate.url, { headers: { 'User-Agent': USER_AGENT, Accept: '*/*' }, redirect: 'follow', signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(candidate.source + ' download HTTP ' + response.status);
  const rawFile = candidate.kind === 'video' && trimVideo ? outputFile + '.source' : outputFile;
  await fs.writeFile(rawFile, Buffer.from(await response.arrayBuffer()));
  const rawStat = await fs.stat(rawFile);
  if (rawStat.size <= 15 * 1024) { await fs.rm(rawFile, { force: true }); throw new Error('Downloaded media is too small (' + rawStat.size + ' bytes)'); }
  const probe = spawnSync('ffprobe', ['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','json',rawFile], { encoding:'utf8' });
  if (probe.status !== 0) { await fs.rm(rawFile,{force:true}); throw new Error('Could not inspect downloaded media metadata'); }
  const stream = JSON.parse(probe.stdout || '{}').streams?.[0] || {};
  const width = Number(stream.width || 0), height = Number(stream.height || 0);
  if (width < (candidate.kind === 'video' ? 1280 : 1200) || height < (candidate.kind === 'video' ? 720 : 675) || width < height) {
    await fs.rm(rawFile,{force:true});
    throw new Error('Downloaded asset failed 16:9 HD metadata pre-filter ('+width+'x'+height+')');
  }
  if (candidate.kind === 'video' && (trimVideo || !/\.mp4$/i.test(outputFile))) {
    const seconds = Number(spawnSync('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',rawFile],{encoding:'utf8'}).stdout || 0);
    if (seconds < 2) { await fs.rm(rawFile,{force:true}); throw new Error('Video is too short for a usable documentary clip'); }
    const clipSeconds = Math.min(7, Math.max(1, seconds - 0.25));
    const result = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', '0.25', '-i', rawFile, '-t', String(clipSeconds), '-vf', 'scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2', '-r', '24', '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outputFile], { encoding: 'utf8' });
    await fs.rm(rawFile, { force: true });
    if (result.status !== 0) throw new Error('ffmpeg H.264 normalization failed: ' + (result.stderr || '').slice(-800));
    const normalized = await fs.stat(outputFile);
    if (normalized.size <= 15 * 1024) throw new Error('Normalized MP4 is unexpectedly small (' + normalized.size + ' bytes)');
  }
  return outputFile;
}
