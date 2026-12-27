#!/usr/bin/env python3
"""UTF-8 Bengali word-level transcription using ffmpeg PCM (no PyAV)."""
import json
import subprocess
import sys

sys.stdout.reconfigure(encoding="utf-8")
sys.stderr.reconfigure(encoding="utf-8")

import numpy as np
from faster_whisper import WhisperModel


def main() -> int:
    if len(sys.argv) != 2:
        print("Usage: transcribe-audio.py <audio_path>", file=sys.stderr)
        return 2

    audio_path = sys.argv[1]
    try:
        decoded = subprocess.run(
            [
                "ffmpeg", "-v", "error", "-i", audio_path,
                "-ar", "16000", "-ac", "1", "-f", "f32le", "-",
            ],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            check=False,
        )
    except OSError as exc:
        print(f"Audio decode failed: unable to start ffmpeg: {exc}", file=sys.stderr)
        return 1

    if decoded.returncode != 0:
        detail = decoded.stderr.decode("utf-8", errors="replace")[-1600:]
        print(f"Audio decode failed: ffmpeg exited {decoded.returncode}: {detail}", file=sys.stderr)
        return 1
    if not decoded.stdout:
        print("Audio decode failed: ffmpeg produced empty 16 kHz mono PCM audio", file=sys.stderr)
        return 1
    if len(decoded.stdout) % 4:
        print("Audio decode failed: PCM byte length is not aligned to float32 samples", file=sys.stderr)
        return 1

    audio_np = np.frombuffer(decoded.stdout, dtype=np.float32).copy()
    if audio_np.size == 0:
        print("Audio decode failed: decoded PCM contains no samples", file=sys.stderr)
        return 1

    model = WhisperModel("medium", device="cpu", compute_type="int8", cpu_threads=4)
    segments, info = model.transcribe(
        audio_np,
        language="bn",
        task="transcribe",
        beam_size=5,
        word_timestamps=True,
        vad_filter=False,
        initial_prompt="বাংলা তথ্যচিত্রের বর্ণনা।",
    )

    words = []
    transcript_parts = []
    for segment in segments:
        for word in segment.words or []:
            text = (word.word or "").replace("\\ufffd", "").strip()
            if text:
                words.append({
                    "start": round(float(word.start), 3),
                    "end": round(float(word.end), 3),
                    "text": text,
                })
                transcript_parts.append(text)

    if not words:
        print("No Bengali words transcribed", file=sys.stderr)
        return 1

    result = {"words": words, "duration": float(info.duration),
              "transcript": " ".join(transcript_parts).replace("\\ufffd", "")}
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
