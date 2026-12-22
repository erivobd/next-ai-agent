#!/usr/bin/env python3
"""Frame-sampled visual quality gate for documentary stock footage.

Uses FFmpeg to sample multiple frames and an OpenAI-compatible vision model to
check topic relevance and reject visible watermarks, channel logos, ads, and
clearly unrelated content. If the vision service is unavailable, the clip is
rejected rather than silently treated as verified.
"""
import base64
import json
import os
import re
import subprocess
import tempfile
import urllib.request
from pathlib import Path


def sample_frames(video_path, count=4):
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=noprint_wrappers=1:nokey=1", str(video_path)],
        check=True, capture_output=True, text=True,
    )
    duration = float(probe.stdout.strip())
    if duration <= 0:
        raise ValueError("Video duration is invalid.")
    # Avoid only scanning the opening slate: sample across the whole clip.
    points = [duration * fraction for fraction in (0.12, 0.38, 0.64, 0.88)][:count]
    frames = []
    with tempfile.TemporaryDirectory(prefix="next-ai-visual-scan-") as tmp:
        for index, timestamp in enumerate(points):
            target = Path(tmp) / f"frame-{index}.jpg"
            subprocess.run(
                ["ffmpeg", "-v", "error", "-ss", f"{timestamp:.3f}", "-i",
                 str(video_path), "-frames:v", "1", "-vf", "scale=640:-2",
                 "-q:v", "7", str(target)],
                check=True, capture_output=True,
            )
            frames.append(base64.b64encode(target.read_bytes()).decode("ascii"))
    return frames


def inspect_frames(video_path, topic, query):
    base = os.environ.get("OPENROUTER_BASE_URL", "").rstrip("/")
    token = os.environ.get("OPENROUTER_API_KEY", "")
    if not base or not token:
        return {"accepted": False, "reason": "Vision scan unavailable: gateway credentials missing."}
    try:
        frames = sample_frames(video_path)
        content = [{
            "type": "text",
            "text": (
                "You are a strict documentary stock-footage quality inspector. "
                "The documentary topic is: " + topic[:300] + ". Search intent: " + query[:200] + ". "
                "Inspect ALL sampled frames as one clip. Accept only if the visible subject/action "
                "is genuinely relevant to the search intent and topic. Reject if any sampled frame "
                "contains a prominent watermark, stock-site logo, channel/broadcaster logo, creator "
                "branding, promotional slate, advertisement, unrelated scene, or mostly blank/irrelevant "
                "content. Ordinary real-world signs or labels are not automatically a rejection. "
                "Return ONLY JSON: {\"accepted\":true|false,\"relevance\":0-1,"
                "\"watermark_or_logo\":true|false,\"unrelated_content\":true|false,"
                "\"reason\":\"short explanation\"}. Be conservative."
            ),
        }]
        for frame in frames:
            content.append({"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + frame}})
        payload = {
            "model": os.environ.get("STOCK_VISION_MODEL", "openrouter/free"),
            "temperature": 0,
            "max_tokens": 220,
            "messages": [{"role": "user", "content": content}],
        }
        request = urllib.request.Request(
            base + "/chat/completions", data=json.dumps(payload).encode("utf-8"),
            headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=90) as response:
            result = json.loads(response.read(1024 * 1024).decode("utf-8"))
        answer = result["choices"][0]["message"]["content"]
        match = re.search(r"\{.*\}", answer, re.S)
        if not match:
            raise ValueError("Vision model did not return structured JSON.")
        verdict = json.loads(match.group(0))
        accepted = (
            verdict.get("accepted") is True
            and float(verdict.get("relevance", 0)) >= 0.72
            and verdict.get("watermark_or_logo") is False
            and verdict.get("unrelated_content") is False
        )
        return {
            "accepted": accepted,
            "relevance": verdict.get("relevance", 0),
            "watermark_or_logo": verdict.get("watermark_or_logo"),
            "unrelated_content": verdict.get("unrelated_content"),
            "reason": str(verdict.get("reason", ""))[:300],
            "frames_sampled": len(frames),
            "model": payload["model"],
        }
    except (OSError, ValueError, KeyError, TypeError, IndexError, subprocess.SubprocessError) as exc:
        return {"accepted": False, "reason": "Visual scan failed closed: " + str(exc)[:240]}

def inspect_image(image_path, topic, query=""):
    """Run the same strict relevance/logo check on a still image."""
    import mimetypes
    base = os.environ.get("OPENROUTER_BASE_URL", "").rstrip("/")
    token = os.environ.get("OPENROUTER_API_KEY", "")
    if not base or not token:
        return {"accepted": False, "reason": "Vision scan unavailable: gateway credentials missing."}
    try:
        path = Path(image_path)
        raw = path.read_bytes()
        if not raw or len(raw) > 12 * 1024 * 1024:
            raise ValueError("Image is empty or exceeds the scan size limit.")
        mime = mimetypes.guess_type(path.name)[0] or "image/jpeg"
        encoded = base64.b64encode(raw).decode("ascii")
        prompt = (
            "Strict documentary visual quality check. Topic: " + topic[:300] +
            ". Intended visual: " + query[:200] +
            ". Accept only if the visible image genuinely matches. Reject prominent watermarks, "
            "stock-site/channel logos, creator branding, promotional slates, advertisements, "
            "unrelated scenes, or mostly blank images. Ordinary real-world signs are okay. "
            "Return ONLY JSON: {\"accepted\":true|false,\"relevance\":0-1,"
            "\"watermark_or_logo\":true|false,\"unrelated_content\":true|false,\"reason\":\"short\"}."
        )
        payload = {
            "model": os.environ.get("STOCK_VISION_MODEL", "openrouter/free"),
            "temperature": 0, "max_tokens": 180,
            "messages": [{"role": "user", "content": [
                {"type": "text", "text": prompt},
                {"type": "image_url", "image_url": {"url": "data:" + mime + ";base64," + encoded}},
            ]}],
        }
        request = urllib.request.Request(
            base + "/chat/completions", data=json.dumps(payload).encode("utf-8"),
            headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=90) as response:
            result = json.loads(response.read(1024 * 1024).decode("utf-8"))
        answer = result["choices"][0]["message"]["content"]
        match = re.search(r"\{.*\}", answer, re.S)
        if not match:
            raise ValueError("Vision model did not return structured JSON.")
        verdict = json.loads(match.group(0))
        accepted = (
            verdict.get("accepted") is True
            and float(verdict.get("relevance", 0)) >= 0.72
            and verdict.get("watermark_or_logo") is False
            and verdict.get("unrelated_content") is False
        )
        return {"accepted": accepted, "relevance": verdict.get("relevance", 0),
                "watermark_or_logo": verdict.get("watermark_or_logo"),
                "unrelated_content": verdict.get("unrelated_content"),
                "reason": str(verdict.get("reason", ""))[:300],
                "frames_sampled": 1, "model": payload["model"]}
    except (OSError, ValueError, KeyError, TypeError, IndexError) as exc:
        return {"accepted": False, "reason": "Visual scan failed closed: " + str(exc)[:240]}


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("video")
    parser.add_argument("--topic", required=True)
    parser.add_argument("--query", default="")
    args = parser.parse_args()
    print(json.dumps(inspect_frames(args.video, args.topic, args.query), ensure_ascii=False))
