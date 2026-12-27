#!/usr/bin/env python3
"""Transcribe audio to Bengali word timestamps without invoking PyAV."""
import json
import subprocess
import sys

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
        print(
            f"Audio decode failed: ffmpeg exited {decoded.returncode}: {detail}",
            file=sys.stderr,
        )
        return 1
    if not decoded.stdout:
        print(
            "Audio decode failed: ffmpeg produced empty 16 kHz mono PCM audio",
            file=sys.stderr,
        )
        return 1

    audio_np = np.frombuffer(decoded.stdout, dtype=np.float32).copy()
    if audio_np.size == 0:
        print("Audio decode failed: decoded PCM contains no samples", file=sys.stderr)
        return 1

    model = WhisperModel("small", device="cpu", compute_type="int8")
    segments, info = model.transcribe(
        audio_np,
        language="bn",
        word_timestamps=True,
        vad_filter=True,
        beam_size=3,
    )

    words = []
    for segment in segments:
        for word in segment.words or []:
            text = (word.word or "").strip()
            if text:
                words.append(
                    {
                        "start": round(float(word.start), 3),
                        "end": round(float(word.end), 3),
                        "text": text,
                    }
                )

    if not words:
        print("No Bengali words transcribed", file=sys.stderr)
        return 1

    print(
        json.dumps(
            {"words": words, "duration": info.duration},
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
