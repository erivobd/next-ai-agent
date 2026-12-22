#!/usr/bin/env python3
"""Reject technically valid MP4s whose sampled frames are visually blank."""
import json
import statistics
import subprocess
import sys
from pathlib import Path


def inspect_frame(video: Path, seconds: float) -> dict:
    result = subprocess.run(
        ["ffmpeg", "-v", "error", "-ss", f"{seconds:.3f}", "-i", str(video),
         "-frames:v", "1", "-vf", "scale=64:36", "-f", "rawvideo",
         "-pix_fmt", "rgb24", "pipe:1"],
        check=True, capture_output=True,
    )
    raw = result.stdout
    if len(raw) != 64 * 36 * 3:
        raise ValueError("Could not decode a complete sample frame.")
    pixels = [sum(raw[i:i+3]) / 3 for i in range(0, len(raw), 3)]
    return {
        "time_seconds": round(seconds, 3),
        "mean_luminance": round(statistics.fmean(pixels), 2),
        "luminance_stddev": round(statistics.pstdev(pixels), 2),
    }


def main():
    if len(sys.argv) != 2:
        raise SystemExit("Usage: verify_render.py <video.mp4>")
    video = Path(sys.argv[1])
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=noprint_wrappers=1:nokey=1", str(video)],
        check=True, capture_output=True, text=True,
    )
    duration = float(probe.stdout.strip())
    if duration < 1:
        raise SystemExit("Rendered video is too short.")
    # Sample away from the 5-second scene boundaries, where cross-fades can be dark.
    points = []
    t = 2.5
    while t < duration - 0.25 and len(points) < 24:
        points.append(t)
        t += 5
    if not points:
        points = [duration / 2]
    frames = [inspect_frame(video, point) for point in points]
    visible = [frame for frame in frames
               if frame["mean_luminance"] > 3 and frame["luminance_stddev"] > 5]
    report = {"duration_seconds": round(duration, 3), "frames_sampled": frames,
              "visibly_nonblank_frames": len(visible)}
    report_path = video.parent / "render-visual-check.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False))
    if len(visible) < min(2, len(frames)):
        raise SystemExit("Render rejected: sampled frames appear blank or nearly uniform.")


if __name__ == "__main__":
    main()
