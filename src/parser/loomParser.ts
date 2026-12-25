import type {
  LoomScene,
  NeedAsset,
  ParamValue,
  ParsedListItem,
  ParsedLoomProject,
  RichTextSegment,
  SrtWord,
} from './types';

export function parseTimeToSec(raw: string): number {
  const cleaned = raw.trim();
  if (cleaned.includes(':')) {
    const parts = cleaned.split(':').map(Number);
    if (parts.length === 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
      return parts[0] * 60 + parts[1];
    }
    if (parts.length === 3 && parts.every((n) => !Number.isNaN(n))) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
  }
  const num = Number(cleaned);
  return Number.isNaN(num) ? 0 : num;
}

export function parseRichText(input: string): RichTextSegment[] {
  const segments: RichTextSegment[] = [];
  const regex = /\*([^*]+)\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: input.slice(lastIndex, match.index), highlight: false });
    }
    segments.push({ text: match[1], highlight: true });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({ text: input.slice(lastIndex), highlight: false });
  }

  return segments.length > 0 ? segments : [{ text: input, highlight: false }];
}

export function parseListItem(raw: string): ParsedListItem {
  let working = raw.trim();
  let atSec: number | undefined;

  const atMatch = working.match(/@(\d+(?:\.\d+)?)$/);
  if (atMatch) {
    atSec = Number(atMatch[1]);
    working = working.slice(0, atMatch.index).trim();
  }

  const colonIdx = working.indexOf(':');
  if (colonIdx > 0 && colonIdx < 24 && !working.slice(0, colonIdx).includes(' ')) {
    const icon = working.slice(0, colonIdx).trim();
    const label = working.slice(colonIdx + 1).trim();
    return { icon, label, atSec };
  }

  return { label: working, atSec };
}

function parseParams(paramStr: string): Record<string, ParamValue> {
  const params: Record<string, ParamValue> = {};
  const regex =
    /([a-zA-Z0-9_]+)\s*=\s*(\[(?:[^\]"\\]|"(?:\.|[^"\\])*")*\]|"(?:\.|[^"\\])*"|\S+)/g;

  let match: RegExpExecArray | null;
  while ((match = regex.exec(paramStr)) !== null) {
    const key = match[1];
    const rawVal = match[2];

    if (rawVal.startsWith('[')) {
      try {
        const parsed = JSON.parse(rawVal);
        if (Array.isArray(parsed)) {
          params[key] = parsed.map((v) => String(v));
          continue;
        }
      } catch {
        const items: string[] = [];
        const itemRegex = /"((?:\.|[^"\\])*)"/g;
        let m: RegExpExecArray | null;
        while ((m = itemRegex.exec(rawVal)) !== null) {
          items.push(m[1].replace(/\\"/g, '"'));
        }
        params[key] = items;
        continue;
      }
    } else if (rawVal.startsWith('"') && rawVal.endsWith('"')) {
      params[key] = rawVal.slice(1, -1).replace(/\\"/g, '"');
    } else if (rawVal === 'true' || rawVal === 'false') {
      params[key] = rawVal === 'true';
    } else if (!Number.isNaN(Number(rawVal))) {
      params[key] = Number(rawVal);
    } else {
      params[key] = rawVal;
    }
  }

  return params;
}

export function parseLoomBundle(rawInput: string): ParsedLoomProject {
  const cleaned = rawInput
    .replace(/^\x60\x60\x60[a-zA-Z]*\n?/gm, '')
    .replace(/\x60\x60\x60$/gm, '')
    .trim();

  const lines = cleaned.split(/\r?\n/).map((l) => l.trim());
  const words: SrtWord[] = [];
  const scenes: LoomScene[] = [];
  const needs: NeedAsset[] = [];
  const errors: string[] = [];
  let projectId = 'DEMO';
  let pendingEditorial: Record<string, ParamValue> = {};

  let mode: 'none' | 'srt' | 'loom' = 'none';

  for (const line of lines) {
    if (!line || line.startsWith('#')) continue;

    if (line === '@SRT') {
      mode = 'srt';
      continue;
    }
    if (line === '@ENDSRT') {
      mode = 'none';
      continue;
    }
    if (line.startsWith('@LOOM')) {
      mode = 'loom';
      const prjMatch = line.match(/#prj:([A-Za-z0-9_-]+)/);
      if (prjMatch) projectId = prjMatch[1];
      continue;
    }
    if (line === '@END' || line === '@MORE') {
      mode = 'none';
      continue;
    }

    if (mode === 'srt') {
      const pipe = line.split('|');
      if (pipe.length >= 3) {
        words.push({ index: words.length, start: parseTimeToSec(pipe[0]), end: parseTimeToSec(pipe[1]), text: pipe.slice(2).join('|').trim() });
      } else {
        const m = line.match(/^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(.+)$/);
        if (m) words.push({ index: words.length, start: parseTimeToSec(m[1]), end: parseTimeToSec(m[2]), text: m[3].trim() });
      }
      continue;
    }

    if (mode === 'loom') {
      const directive = line.match(/^@(TEMPLATE|TONE|KICKER|ARCHIVE_LABEL|CREDIT|DATA)\s+(.+)$/i);
      if (directive) {
        const key = ({ TEMPLATE:'template', TONE:'tone', KICKER:'kicker', ARCHIVE_LABEL:'archiveLabel', CREDIT:'credit', DATA:'data' } as Record<string,string>)[directive[1].toUpperCase()];
        const raw = directive[2].trim();
        let value: ParamValue = raw.replace(/^"|"$/g, '');
        if (key === 'data') { try { value = JSON.parse(raw); } catch { value = raw; } }
        const last = scenes[scenes.length - 1];
        if (last) last.params[key] = value; else pendingEditorial[key] = value;
        continue;
      }
      if (line.startsWith('@STYLE')) continue;

      if (line.startsWith('@NEED')) {
        const m = line.match(/^@NEED\s+(logo|image)\s+(\S+)\s+"([^"]*)"/);
        if (m) {
          needs.push({
            kind: m[1] as 'logo' | 'image',
            target: m[2],
            description: m[3],
          });
        }
        continue;
      }

      if (line.startsWith('@ALT')) {
        const pipeLine = line.replace(/^@ALT\s*/, '').replace(/^\|/, '');
        const pipe = pipeLine.split('|');
        if (pipe.length >= 6) {
          const [sceneIdRaw, templateRaw, headline, subtext, extra, mediaPathRaw] = pipe;
          const sceneId = sceneIdRaw.trim();
          const templateId = templateRaw.trim();
          const mediaPath = mediaPathRaw.trim() || undefined;
          const parent = scenes.find((s) => s.id.toLowerCase() === sceneId.toLowerCase());
          if (parent) parent.alt = {
            templateId,
            mediaPath,
            params: { ...pendingEditorial, title: headline.trim(), sub: subtext.trim(), extra: extra.trim(), ...(mediaPath ? { mediaPath } : {}) },
          };
        } else {
          const m = line.match(/^@ALT\s+(S\d+)\s+([A-Z]\d+)\s*(.*)$/);
          if (m) {
            const [, sceneId, templateId, rest] = m;
            const parent = scenes.find((s) => s.id === sceneId);
            if (parent) parent.alt = { templateId, params: parseParams(rest) };
          }
        }
        continue;
      }

      const pipe = line.split('|');
      if (pipe.length >= 8) {
        const [idRaw, startStr, endStr, templateRaw, headline, subtext, extra, ...pathParts] = pipe;
        const id = idRaw.trim();
        const templateId = templateRaw.trim();
        const startSec = parseTimeToSec(startStr);
        const endSec = parseTimeToSec(endStr);
        const mediaPath = pathParts.join('|').trim() || undefined;
        if (endSec <= startSec) {
          errors.push(`Scene ${id} has invalid timing (${startStr}-${endStr})`);
          continue;
        }
        scenes.push({
          id, startSec, endSec, templateId, mediaPath,
          params: { ...pendingEditorial, title: headline.trim(), sub: subtext.trim(), extra: extra.trim(), ...(mediaPath ? { mediaPath } : {}) },
          useAlt: false,
        });
        pendingEditorial = {};
      } else {
        const sceneMatch = line.match(/^(S\d+)\s+([0-9:.]+)-([0-9:.]+)\s+([A-Z]\d+)\s*(.*)$/);
        if (sceneMatch) {
          const [, id, startStr, endStr, templateId, rest] = sceneMatch;
          const startSec = parseTimeToSec(startStr);
          const endSec = parseTimeToSec(endStr);
          if (endSec <= startSec) {
            errors.push(`Scene ${id} has invalid timing (${startStr}-${endStr})`);
            continue;
          }
          scenes.push({ id, startSec, endSec, templateId, params: { ...pendingEditorial, ...parseParams(rest) }, useAlt: false });
          pendingEditorial = {};
        }
      }
    }
  }

  const maxSceneEnd = scenes.reduce((acc, s) => Math.max(acc, s.endSec), 0);
  const maxWordEnd = words.reduce((acc, w) => Math.max(acc, w.end), 0);
  const durationSec = Math.max(maxSceneEnd, maxWordEnd, 5);

  if (scenes.length === 0) {
    errors.push('No valid scenes found in @LOOM block.');
  }

  return {
    projectId,
    words,
    scenes,
    needs,
    durationSec,
    errors,
  };
}