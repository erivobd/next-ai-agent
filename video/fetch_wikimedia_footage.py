#!/usr/bin/env python3
"""Find openly licensed Wikimedia Commons videos and visually screen them."""
import json
import os
import re
import subprocess
import urllib.parse
import urllib.request
from pathlib import Path

try:
    from .fetch_stock_footage import make_queries
    from .visual_quality_gate import inspect_frames
except ImportError:  # direct script execution from the video/ directory
    from fetch_stock_footage import make_queries
    from visual_quality_gate import inspect_frames

ROOT = Path(__file__).resolve().parent
PROPS_PATH = Path("/tmp/next-ai-video-props.json")
OUT_DIR = ROOT / "public" / "assets" / "stock"
API = "https://commons.wikimedia.org/w/api.php"
MAX_CLIPS = 6
MAX_BYTES = 25 * 1024 * 1024
ALLOWED_LICENSES = ("public domain", "cc0", "cc by", "cc-by", "cc by-sa", "cc-by-sa")


def commons_json(params):
    url = API + "?" + urllib.parse.urlencode(params)
    request = urllib.request.Request(url, headers={"User-Agent": "NextAI-Documentary/1.0 (stock-footage research)"})
    with urllib.request.urlopen(request, timeout=35) as response:
        return json.loads(response.read(5 * 1024 * 1024).decode("utf-8"))


def license_allowed(ext):
    name = re.sub(r"<[^>]+>", " ", str(ext.get("LicenseShortName", ""))).lower()
    url = str(ext.get("LicenseUrl", "")).lower()
    text = name + " " + url
    if any(term in text for term in ("noncommercial", "nc-", "/nc/", "no derivatives", "nd-")):
        return False
    return any(term in text for term in ALLOWED_LICENSES)


def search_videos(query):
    data = commons_json({
        "action": "query", "format": "json", "generator": "search",
        "gsrsearch": "filetype:video " + query, "gsrnamespace": 6,
        "gsrlimit": 10, "prop": "imageinfo", "iiprop": "url|extmetadata",
        "iiurlwidth": 1280,
    })
    pages = (data.get("query", {}).get("pages", {}) or {}).values()
    results = []
    for page in pages:
        info = (page.get("imageinfo") or [{}])[0]
        ext = info.get("extmetadata") or {}
        url = info.get("url", "")
        if not url.startswith("https://upload.wikimedia.org/") or not license_allowed(ext):
            continue
        mime = str(ext.get("MIMEType", {}).get("value", "")).lower()
        if not (mime.startswith("video/") or url.lower().endswith((".ogv", ".webm", ".mp4"))):
            continue
        results.append({
            "url": url, "title": page.get("title", "Wikimedia Commons video"),
            "page": "https://commons.wikimedia.org/wiki/" + urllib.parse.quote(page.get("title", "").replace(" ", "_")),
            "license": re.sub(r"<[^>]+>", " ", str(ext.get("LicenseShortName", {}).get("value", "Open license"))).strip(),
            "license_url": str(ext.get("LicenseUrl", {}).get("value", "")),
            "artist": re.sub(r"<[^>]+>", " ", str(ext.get("Artist", {}).get("value", "Wikimedia Commons contributor"))).strip()[:180],
        })
    return results


def fetch_and_convert(url, target):
    request = urllib.request.Request(url, headers={"User-Agent": "NextAI-Documentary/1.0"})
    raw = target.with_suffix(".source")
    total = 0
    with urllib.request.urlopen(request, timeout=60) as response, raw.open("wb") as output:
        if not response.geturl().startswith("https://upload.wikimedia.org/"):
            raise ValueError("Wikimedia redirected to an unexpected host.")
        while True:
            chunk = response.read(1024 * 1024)
            if not chunk:
                break
            total += len(chunk)
            if total > MAX_BYTES:
                raise ValueError("Commons source exceeds 25 MB.")
            output.write(chunk)
    if not total:
        raise ValueError("Empty Commons video.")
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(raw), "-t", "90",
         "-vf", "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2",
         "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "25", "-movflags", "+faststart", str(target)],
        check=True, capture_output=True,
    )
    raw.unlink(missing_ok=True)
    if not target.exists() or target.stat().st_size == 0:
        raise ValueError("Could not convert Commons video to MP4.")


def main():
    props = json.loads(PROPS_PATH.read_text(encoding="utf-8"))
    if props.get("footageFile") or props.get("imageFile"):
        return
    files = list(props.get("videoFiles", []))
    credits = list(props.get("videoCredits", []))
    if len(files) >= MAX_CLIPS:
        return
    manifest = OUT_DIR / "sources.json"
    try:
        sources = json.loads(manifest.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        sources = []
    seen = {item.get("source") for item in sources}
    total_bytes = sum((ROOT / "public" / Path(name)).stat().st_size for name in files if (ROOT / "public" / Path(name)).exists())
    for query in make_queries(props.get("topic", ""), props.get("script", "")):
        if len(files) >= MAX_CLIPS:
            break
        try:
            candidates = search_videos(query)
            print("Wikimedia query %r returned %d openly licensed video candidates." % (query, len(candidates)))
        except (OSError, ValueError, KeyError, TypeError) as exc:
            print("Wikimedia search failed for %r: %s" % (query, exc))
            continue
        for candidate in candidates:
            if candidate["page"] in seen:
                continue
            target = OUT_DIR / ("commons_%02d.mp4" % (len(files) + 1))
            try:
                fetch_and_convert(candidate["url"], target)
                size = target.stat().st_size
                if total_bytes + size > 120 * 1024 * 1024:
                    target.unlink(missing_ok=True)
                    break
                scan = inspect_frames(target, props.get("topic", ""), query)
                if not scan.get("accepted"):
                    target.unlink(missing_ok=True)
                    print("Rejected Wikimedia clip after visual scan: " + str(scan.get("reason", "")))
                    continue
                files.append("assets/stock/" + target.name)
                credits.append("Wikimedia Commons • " + (candidate["artist"] or "Commons contributor"))
                sources.append({
                    "provider": "Wikimedia Commons", "query": query, "source": candidate["page"],
                    "creator": candidate["artist"], "license": candidate["license"],
                    "license_url": candidate["license_url"], "visual_scan": scan,
                })
                seen.add(candidate["page"])
                total_bytes += size
                break
            except (OSError, ValueError, subprocess.SubprocessError, KeyError, TypeError) as exc:
                target.unlink(missing_ok=True)
                print("Skipping Wikimedia candidate %r: %s" % (candidate.get("title", "unknown"), exc))
    props["videoFiles"] = files
    props["videoCredits"] = credits
    PROPS_PATH.write_text(json.dumps(props, ensure_ascii=False), encoding="utf-8")
    manifest.write_text(json.dumps(sources, ensure_ascii=False, indent=2), encoding="utf-8")
    print("Prepared %d visually verified clips including Wikimedia Commons." % len(files))


if __name__ == "__main__":
    main()
