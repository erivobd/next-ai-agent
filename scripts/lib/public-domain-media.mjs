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
      const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(25000) });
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
  if (BLOCKED.test(title) || BLOCKED.test((candidate.tags || []).join(' '))) return false;
  if (kind === 'video') return Number(candidate.width || 0) >= 1280 && Number(candidate.height || 0) >= 720 && candidate.width >= candidate.height;
  return Number(candidate.width || 0) >= 1200 && Number(candidate.height || 0) >= 675 && candidate.width >= candidate.height;
}
function encodeQuery(value) { return encodeURIComponent(value); }

export async function searchWikimedia(query, limit = 8) {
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
        if (eligible(candidate, candidate.kind)) out.push(candidate);
      }
    } catch (error) { console.warn('[wikimedia] ' + error.message); }
    await sleep(500);
  }
  return out;
}

export async function searchInternetArchive(query, limit = 8) {
  const q = 'mediatype:movies AND (collection:prelinger OR collection:newsandpublicaffairs OR collection:opensource_movies) AND (' + query.split(/\s+/).filter(Boolean).slice(0, 5).map(encodeQuery).join(' AND ') + ')';
  const url = 'https://archive.org/advancedsearch.php?q=' + encodeURIComponent(q) + '&fl[]=identifier&fl[]=title&fl[]=description&rows=' + limit + '&page=1&output=json';
  const out = [];
  try {
    const data = await getJson(url);
    for (const doc of data.response?.docs || []) {
      try {
        const metadata = await getJson('https://archive.org/metadata/' + encodeURIComponent(doc.identifier));
        const files = metadata.files || [];
        const mp4 = files.filter((f) => /\.mp4$/i.test(f.name || '') && !/thumb|preview|sample/i.test(f.name || '') && Number(f.size || 0) > 2_000_000)
          .sort((a, b) => Number(b.size || 0) - Number(a.size || 0))[0];
        if (!mp4) continue;
        out.push({
          source: 'archive', title: cleanTitle(doc.title), url: 'https://archive.org/download/' + encodeURIComponent(doc.identifier) + '/' + mp4.name.split('/').map(encodeURIComponent).join('/'),
          kind: 'video', width: 1280, height: 720, credit: 'ফুটেজ: Internet Archive',
          pageUrl: 'https://archive.org/details/' + encodeURIComponent(doc.identifier), identifier: doc.identifier,
        });
      } catch (error) { console.warn('[archive item] ' + error.message); }
      await sleep(350);
    }
  } catch (error) { console.warn('[archive] ' + error.message); }
  return out;
}

export async function searchLibraryOfCongress(query, limit = 8) {
  const out = [];
  for (const endpoint of ['photos', 'film-and-videos']) {
    try {
      const url = 'https://www.loc.gov/' + endpoint + '/?fo=json&c=' + limit + '&q=' + encodeQuery(query);
      const data = await getJson(url);
      for (const item of data.results || []) {
        const title = cleanTitle(item.title);
        const isVideo = endpoint === 'film-and-videos';
        const resources = item.resources || [];
        const image = (item.image_url || []).find((value) => /^https:/.test(value));
        const resource = resources.flatMap((r) => r.files || []).find((f) => /\.(mp4|mov)$/i.test(f.url || ''));
        const mediaUrl = isVideo ? resource?.url : image;
        if (!mediaUrl) continue;
        const candidate = { source: 'loc', title, url: mediaUrl, kind: isVideo ? 'video' : 'image',
          width: Number(item.width || resource?.width || 1600), height: Number(item.height || resource?.height || 900),
          credit: 'ফুটেজ: Library of Congress', pageUrl: item.url };
        if (eligible(candidate, candidate.kind)) out.push(candidate);
      }
    } catch (error) { console.warn('[loc] ' + error.message); }
    await sleep(400);
  }
  return out;
}

export async function searchNasa(query, limit = 8) {
  const out = [];
  try {
    const data = await getJson('https://images-api.nasa.gov/search?media_type=image,video&q=' + encodeQuery(query) + '&page_size=' + limit);
    for (const item of data.collection?.items || []) {
      const meta = item.data?.[0] || {};
      const links = item.links || [];
      const thumb = links.find((link) => link.rel === 'preview' && /^https:/.test(link.href || ''));
      if (!thumb) continue;
      let mediaUrl = thumb.href, kind = meta.media_type === 'video' ? 'video' : 'image', width = 1600, height = 900;
      if (kind === 'video') {
        try {
          const assets = await (await fetch(meta.nasa_id ? 'https://images-api.nasa.gov/asset/' + encodeURIComponent(meta.nasa_id) : thumb.href, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(20000) })).json();
          const hrefs = (assets.collection?.items || []).map((entry) => entry.href).filter((href) => /\.mp4(?:$|\?)/i.test(href));
          mediaUrl = hrefs.find((href) => /~orig|~large|~medium/i.test(href)) || hrefs[0] || '';
        } catch { mediaUrl = ''; }
      }
      const candidate = { source: 'nasa', title: cleanTitle(meta.title), url: mediaUrl, kind, width, height, credit: 'ফুটেজ: NASA', pageUrl: item.href };
      if (mediaUrl && eligible(candidate, kind)) out.push(candidate);
      await sleep(300);
    }
  } catch (error) { console.warn('[nasa] ' + error.message); }
  return out;
}

export async function collectPublicDomainMedia(query, limit = 8) {
  const groups = await Promise.allSettled([
    searchWikimedia(query, limit), searchInternetArchive(query, limit),
    searchLibraryOfCongress(query, limit), searchNasa(query, limit),
  ]);
  const results = groups.flatMap((group) => group.status === 'fulfilled' ? group.value : []);
  const seen = new Set();
  return results.filter((item) => {
    const key = item.url; if (!key || seen.has(key)) return false; seen.add(key); return true;
  }).slice(0, limit * 4);
}

export async function downloadCandidate(candidate, outputFile, { trimVideo = true } = {}) {
  await fs.mkdir(path.dirname(outputFile), { recursive: true });
  const response = await fetch(candidate.url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(candidate.source + ' download HTTP ' + response.status);
  const rawFile = candidate.kind === 'video' && trimVideo ? outputFile + '.source' : outputFile;
  await fs.writeFile(rawFile, Buffer.from(await response.arrayBuffer()));
  if (candidate.kind === 'video' && trimVideo) {
    const result = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', '12', '-i', rawFile, '-t', '7', '-vf', 'scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2', '-r', '24', '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', outputFile], { encoding: 'utf8' });
    await fs.rm(rawFile, { force: true });
    if (result.status !== 0) throw new Error('ffmpeg trim failed: ' + (result.stderr || '').slice(-800));
  }
  return outputFile;
}
