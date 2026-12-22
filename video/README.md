# Next AI Documentary Renderer (MVP)

This folder contains a minimal Remotion renderer used by the on-demand GitHub Actions workflow.

## Input

- `topic`: documentary title
- `script`: narration text; paragraphs and sentence boundaries are converted into visual cards
- `channel_name`: optional channel label

## Output

- 1920x1080 (Full HD)
- 30 FPS
- H.264 MP4
- 5 seconds for the title card and 5 seconds per script card

## Run locally

Requires Node.js 20+.

```bash
cd video
npm install
mkdir -p out
npm run compositions
npm run render -- --props=props.json --codec=h264 --crf=18
```

Example `props.json`:

```json
{
  "topic": "সমুদ্রের অজানা রহস্য",
  "channelName": "তথ্য দিগন্ত",
  "script": "সমুদ্রের গভীরে এখনো অনেক রহস্য লুকিয়ে আছে।\nবিজ্ঞানীরা প্রতিনিয়ত নতুন তথ্য আবিষ্কার করছেন।"
}
```

This MVP creates animated typography cards. It does not yet add narration audio, stock footage, AI images, subtitles from audio timing, or music. Those are separate pipeline stages and must not be represented as completed features.
