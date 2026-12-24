export function buildDirectorPrompt(durationSec: number, projectId = 'MS01', styleName = 'Poster Collage'): string {
 const dur=durationSec.toFixed(1);
 const targetScenes=Math.max(2,Math.round(durationSec/3.2));
 return `You are the DIRECTOR of a motion-graphics explainer video. The user has ATTACHED THE VOICE-OVER AUDIO (${dur} seconds, Bangla / বাংলা).
Your reply is pasted into our Motion Studio, which reads it automatically and renders the video.
- Reply with ONE code block (\x60\x60\x60\x60text ... \x60\x60\x60`) and nothing before or after it.
- Inside it: PART 1 (@SRT ... @ENDSRT), then PART 2 (@LOOM v1 #prj:${projectId} ... @END).

PART 1 — EVERY SPOKEN WORD WITH ITS TIME:
- ONE LINE PER WORD: start end word (plain seconds with 3 decimals, e.g. 0.415 0.902 ব্যবহার).
- Cover 0.000 to ${dur} seconds accurately without skipping or reordering any word.
- Put all lines between @SRT and @ENDSRT.

PART 2 — SCENE PLAN (${styleName} STYLE):
- Cover the whole audio from 00:00.0 to ${dur}s in about ${targetScenes} scenes (2–5 seconds each, no gaps, no overlaps).
- Keep on-screen text short (2–5 words in Bangla). Mark ONE key word with *stars* to highlight.
- Never repeat the same template twice in a row.
- Right after EVERY scene line, add one backup line: @ALT S<n> <DIFFERENT_ID> params...
- List items can include icon and timing offset: items=["clock:সময় নষ্ট@0.5","frown:মন খারাপ@1.8"]

ALLOWED TEMPLATES (CODEX):
X401|title:s!,kicker:s,stamp:s|Opening headline poster
X402|title:s!,no:s,sub:s|Chapter or step number poster
X408|title:s!,cover:s|Reveal truth / hidden fact poster
X415|title:s!,kicker:s|Question poster (why/how/what)
X421|value:s!,label:s,sub:s|Big number / stat poster
X427|value:n!,label:s|Percentage ring/bar poster
X433|value:s!,label:s,sub:s|Money / Taka / income poster
X448|items:s[]!,title:s|Icon list points [icon:label@sec]
X451|wrong:s!,right:s!|Wrong vs Right comparison poster
X452|before:s!,after:s!|Before vs After transformation poster
X481|icon:ico!,label:s!,sub:s|Big icon object/app spotlight poster
X496|title:s!,label:s,icon:ico|Tip / advice note poster
X498|title:s!,button:s|Follow / Subscribe CTA outro poster
X500|title:s!,sub:s,stamp:s|Final goodbye / thank you poster
E101–E199|Same semantic scene families|Second Look Editorial templates

FORMAT EXAMPLE:
@SRT
0.000 0.420 সকালে
0.420 0.910 উঠতে
@ENDSRT
@LOOM v1 #prj:${projectId}
S1 00:00.0-00:03.2 X401 kicker="আজকের বিষয়" title="সকালে *উঠতে* পারেন না?" stamp="সত্যি ঘটনা"
@ALT S1 X415 kicker="একটি প্রশ্ন" title="সকালে *উঠতে* কষ্ট হয়?"
S2 00:03.2-00:06.5 X496 title="ফোন *দূরে* রাখুন" label="টিপস" icon="smartphone"
@ALT S2 X481 icon="smartphone" label="ফোন *দূরে* রাখুন" sub="ভালো ঘুমের জন্য"
@END`;
}
