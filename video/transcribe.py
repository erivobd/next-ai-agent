#!/usr/bin/env python3
"""Create Bengali-first, timestamped SRT subtitles from an optional voice-over."""
import json
import os
from pathlib import Path

VIDEO_ROOT = Path(__file__).resolve().parent
PROPS_PATH = Path("/tmp/next-ai-video-props.json")
OUT_DIR = VIDEO_ROOT / "out"


def format_srt_timestamp(seconds: float) -> str:
    milliseconds = max(0, round(float(seconds) * 1000))
    hours, remainder = divmod(milliseconds, 3_600_000)
    minutes, remainder = divmod(remainder, 60_000)
    whole_seconds, millis = divmod(remainder, 1000)
    return f"{hours:02d}:{minutes:02d}:{whole_seconds:02d},{millis:03d}"


def build_srt(cues):
    blocks = []
    for index, cue in enumerate(cues, start=1):
        text = str(cue.get("text", "")).strip()
        start = max(0.0, float(cue.get("start", 0)))
        end = max(start + 0.05, float(cue.get("end", start + 0.05)))
        if text:
            blocks.append(
                f"{index}\n{format_srt_timestamp(start)} --> "
                f"{format_srt_timestamp(end)}\n{text}"
            )
    return "\n\n".join(blocks) + ("\n" if blocks else "")


def transcribe_audio(audio_path: Path, language: str, model_name: str):
    # Import lazily so no-audio runs and unit tests do not need model dependencies.
    from faster_whisper import WhisperModel

    model = WhisperModel(model_name, device="cpu", compute_type="int8")
    language_arg = None if language.lower() in {"auto", ""} else language.lower()
    segments, info = model.transcribe(
        str(audio_path),
        language=language_arg,
        vad_filter=True,
        beam_size=5,
        condition_on_previous_text=False,
    )
    cues = []
    for segment in segments:
        text = (segment.text or "").strip()
        if not text:
            continue
        start = max(0.0, float(segment.start))
        end = max(start + 0.05, float(segment.end))
        cues.append({"start": start, "end": end, "text": text})
    return cues, getattr(info, "language", language_arg)


def main():
    if not PROPS_PATH.is_file():
        raise SystemExit("Render props were not prepared.")
    props = json.loads(PROPS_PATH.read_text(encoding="utf-8"))
    voiceover_file = props.get("voiceoverFile")
    if not voiceover_file:
        print("No voice-over supplied; subtitle generation skipped.")
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        return

    audio_path = VIDEO_ROOT / "public" / voiceover_file
    if not audio_path.is_file():
        raise SystemExit("The supplied voice-over file is missing.")
    language = os.environ.get("SUBTITLE_LANGUAGE", "bn").strip() or "bn"
    model_name = os.environ.get("WHISPER_MODEL", "base").strip() or "base"
    cues, detected_language = transcribe_audio(audio_path, language, model_name)
    if not cues:
        raise SystemExit("Speech recognition returned no subtitle segments.")

    props["subtitles"] = cues
    props["subtitleLanguage"] = detected_language
    PROPS_PATH.write_text(json.dumps(props, ensure_ascii=False), encoding="utf-8")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    srt_path = OUT_DIR / "documentary.srt"
    srt_path.write_text(build_srt(cues), encoding="utf-8")
    print(f"Generated {len(cues)} timed subtitle segments ({detected_language}).")


if __name__ == "__main__":
    main()
