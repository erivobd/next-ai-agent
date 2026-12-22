#!/usr/bin/env python3
"""Download optional public media assets safely for the disposable render runner."""
import ipaddress
import json
import mimetypes
import os
import socket
import subprocess
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

try:
    from .visual_quality_gate import inspect_frames, inspect_image
except ImportError:
    from visual_quality_gate import inspect_frames, inspect_image

ROOT = Path(__file__).resolve().parent
ASSET_DIR = ROOT / "public" / "assets"
MAX_BYTES = {"voiceover": 150 * 1024 * 1024, "music": 100 * 1024 * 1024,
             "footage": 500 * 1024 * 1024, "image": 25 * 1024 * 1024}
MIME_EXT = {
    "audio/mpeg": ".mp3", "audio/mp3": ".mp3", "audio/wav": ".wav",
    "audio/x-wav": ".wav", "audio/mp4": ".m4a", "audio/aac": ".aac",
    "audio/ogg": ".ogg", "audio/webm": ".webm",
    "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov",
    "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp",
}
ALLOWED_EXT = {
    "voiceover": {".mp3", ".wav", ".m4a", ".aac", ".ogg", ".webm"},
    "music": {".mp3", ".wav", ".m4a", ".aac", ".ogg", ".webm"},
    "footage": {".mp4", ".webm", ".mov"},
    "image": {".jpg", ".jpeg", ".png", ".webp"},
}

def validate_url(value):
    parsed = urllib.parse.urlparse(value)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
        raise ValueError("Media links must be public HTTPS URLs.")
    if parsed.port not in (None, 443):
        raise ValueError("Only standard HTTPS links are accepted.")
    addresses = socket.getaddrinfo(parsed.hostname, 443, type=socket.SOCK_STREAM)
    if not addresses:
        raise ValueError("Could not resolve media host.")
    for item in addresses:
        ip = ipaddress.ip_address(item[4][0])
        if not ip.is_global:
            raise ValueError("Private or local media hosts are blocked.")
    return value

class SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        validate_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)

OPENER = urllib.request.build_opener(SafeRedirect())

def download(kind, url):
    if not url:
        return None
    validate_url(url)
    request = urllib.request.Request(url, headers={"User-Agent": "NextAI-Renderer/0.2"})
    with OPENER.open(request, timeout=30) as response:
        content_type = response.headers.get_content_type().lower()
        suffix = MIME_EXT.get(content_type)
        if not suffix:
            suffix = Path(urllib.parse.urlparse(response.geturl()).path).suffix.lower()
        if suffix not in ALLOWED_EXT[kind]:
            raise ValueError(f"Unsupported {kind} media type: {content_type or suffix}")
        length = response.headers.get("Content-Length")
        if length and int(length) > MAX_BYTES[kind]:
            raise ValueError(f"{kind} file exceeds the size limit.")
        ASSET_DIR.mkdir(parents=True, exist_ok=True)
        filename = f"{kind}{suffix}"
        target = ASSET_DIR / filename
        total = 0
        with target.open("wb") as output:
            while True:
                chunk = response.read(1024 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > MAX_BYTES[kind]:
                    raise ValueError(f"{kind} file exceeds the size limit.")
                output.write(chunk)
    return f"assets/{filename}"

def main():
    topic = os.environ.get("TOPIC", "").strip()
    narration = os.environ.get("SCRIPT", "").strip()
    channel = os.environ.get("CHANNEL_NAME", "").strip() or "Next AI Documentary"
    if not topic or len(topic) > 200:
        raise SystemExit("Topic is required and must be 200 characters or fewer.")
    if not narration or len(narration) > 12000:
        raise SystemExit("Script is required and must not exceed 12,000 characters.")
    if len(channel) > 100:
        raise SystemExit("Channel name must be 100 characters or fewer.")

    props = {"topic": topic, "script": narration, "channelName": channel, "mediaScans": []}
    for kind in ("voiceover", "music", "footage", "image"):
        filename = download(kind, os.environ.get(kind.upper() + "_URL", "").strip())
        if filename and kind in ("footage", "image"):
            local_path = ASSET_DIR / Path(filename).name
            scan = inspect_frames(local_path, topic, topic) if kind == "footage" else inspect_image(local_path, topic, topic)
            props["mediaScans"].append({"kind": kind, "file": filename, "visual_scan": scan})
            if not scan.get("accepted"):
                local_path.unlink(missing_ok=True)
                print(f"Rejected supplied {kind} after visual scan: {scan.get('reason', 'quality gate')}")
                filename = None
        if filename:
            props[{"voiceover": "voiceoverFile", "music": "musicFile",
                   "footage": "footageFile", "image": "imageFile"}[kind]] = filename

    voiceover = ASSET_DIR / props["voiceoverFile"] if props.get("voiceoverFile") else None
    if voiceover:
        result = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration",
             "-of", "default=noprint_wrappers=1:nokey=1", str(voiceover)],
            check=True, capture_output=True, text=True,
        )
        duration = float(result.stdout.strip())
        if duration <= 0 or duration > 3600:
            raise SystemExit("Voice-over duration must be between 1 second and 60 minutes.")
        props["audioDurationSeconds"] = duration

    output = Path("/tmp/next-ai-video-props.json")
    output.write_text(json.dumps(props, ensure_ascii=False), encoding="utf-8")
    print("Render inputs validated; optional media downloaded.")
    print(json.dumps({key: value for key, value in props.items() if key.endswith("File")}, ensure_ascii=False))

if __name__ == "__main__":
    main()
