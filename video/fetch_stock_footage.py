#!/usr/bin/env python3
"""Find and download licensed stock clips from Pexels for documentary scenes.

Requires PEXELS_API_KEY. Search terms are generated through the configured
OpenAI-compatible gateway when available; a title-based fallback is used otherwise.
"""
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PROPS_PATH = Path("/tmp/next-ai-video-props.json")
OUT_DIR = ROOT / "public" / "assets" / "stock"
MAX_CLIPS = 6
MAX_CLIP_BYTES = 25 * 1024 * 1024
MAX_TOTAL_BYTES = 120 * 1024 * 1024
PEXELS_API = "https://api.pexels.com/v1/videos/search"


def safe_pexels_url(url):
    parsed = urllib.parse.urlparse(url or "")
    host = (parsed.hostname or "").lower()
    return parsed.scheme == "https" and (host == "videos.pexels.com" or host.endswith(".videos.pexels.com"))


def fallback_queries(topic):
    words = re.findall(r"[A-Za-z][A-Za-z0-9'-]{2,}", topic or "")
    query = " ".join(words[:6]).strip()
    return [query] if query else ["documentary nature landscape"]


def parse_queries(text, topic):
    try:
        data = json.loads(text)
        values = data.get("queries", []) if isinstance(data, dict) else data
        if isinstance(values, list):
            clean = []
            for value in values:
                if isinstance(value, str):
                    value = re.sub(r"[^A-Za-z0-9 ,'-]", " ", value).strip()
                    if value and value.lower() not in {x.lower() for x in clean}:
                        clean.append(value[:90])
                if len(clean) >= MAX_CLIPS:
                    break
            if clean:
                return clean
    except (ValueError, TypeError):
        pass
    return fallback_queries(topic)


def make_queries(topic, script):
    base = os.environ.get("OPENROUTER_BASE_URL", "").rstrip("/")
    token = os.environ.get("OPENROUTER_API_KEY", "")
    if not base or not token:
        return fallback_queries(topic)
    payload = {
        "model": os.environ.get("STOCK_QUERY_MODEL", "openrouter/free"),
        "temperature": 0.2,
        "messages": [
            {"role": "system", "content": "Create up to six short English stock-video search queries for a documentary. Return only JSON: {\"queries\":[...]}. Prefer concrete visible subjects, locations, actions and environments. Do not invent specific historical footage; use representative visuals."},
            {"role": "user", "content": "Title: " + topic[:200] + "\nNarration: " + script[:9000]},
        ],
    }
    request = urllib.request.Request(
        base + "/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=45) as response:
            result = json.loads(response.read(2 * 1024 * 1024).decode("utf-8"))
        answer = result["choices"][0]["message"]["content"]
        match = re.search(r"\{.*\}", answer, re.S)
        return parse_queries(match.group(0) if match else answer, topic)
    except (OSError, KeyError, ValueError, TypeError, IndexError):
        print("AI search-term generation unavailable; using title fallback.")
        return fallback_queries(topic)


def search_pexels(query, api_key):
    url = PEXELS_API + "?" + urllib.parse.urlencode({
        "query": query, "per_page": 8, "orientation": "landscape", "size": "medium"
    })
    request = urllib.request.Request(url, headers={"Authorization": api_key, "User-Agent": "NextAI-Documentary/1.0"})
    with urllib.request.urlopen(request, timeout=30) as response:
        data = json.loads(response.read(4 * 1024 * 1024).decode("utf-8"))
    videos = data.get("videos", [])
    candidates = []
    for video in videos:
        duration = video.get("duration", 0)
        for item in video.get("video_files", []):
            link = item.get("link", "")
            if item.get("file_type") != "video/mp4" or not safe_pexels_url(link):
                continue
            width, height = item.get("width", 0), item.get("height", 0)
            if width >= 1280 and height >= 720:
                user = video.get("user", {})
                candidates.append((width * height, duration, link, video.get("url", ""), user.get("name", ""), user.get("url", "")))
    candidates.sort(key=lambda x: (x[0], -abs((x[1] or 12) - 15)), reverse=True)
    return candidates[0] if candidates else None


def download_clip(url, target):
    if not safe_pexels_url(url):
        raise ValueError("Pexels returned an untrusted video URL.")
    request = urllib.request.Request(url, headers={"User-Agent": "NextAI-Documentary/1.0"})
    total = 0
    with urllib.request.urlopen(request, timeout=60) as response, target.open("wb") as output:
        final_url = response.geturl()
        if not safe_pexels_url(final_url):
            raise ValueError("Pexels video redirected to an untrusted host.")
        while True:
            chunk = response.read(1024 * 1024)
            if not chunk:
                break
            total += len(chunk)
            if total > MAX_CLIP_BYTES:
                raise ValueError("Stock clip exceeded the 25 MB limit.")
            output.write(chunk)
    if total == 0:
        target.unlink(missing_ok=True)
        raise ValueError("Pexels returned an empty video.")
    return total


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    manifest = OUT_DIR / "sources.json"
    manifest.write_text("[]", encoding="utf-8")
    api_key = os.environ.get("PEXELS_API_KEY", "").strip()
    if not api_key:
        print("PEXELS_API_KEY is not configured; automatic stock footage skipped.")
        return
    props = json.loads(PROPS_PATH.read_text(encoding="utf-8"))
    if props.get("footageFile") or props.get("imageFile"):
        print("Manual footage/image takes priority; automatic stock footage skipped.")
        return
    queries = make_queries(props.get("topic", ""), props.get("script", ""))
    files, sources, credits, total = [], [], [], 0
    seen = set()
    for query in queries:
        if len(files) >= MAX_CLIPS or total >= MAX_TOTAL_BYTES:
            break
        try:
            result = search_pexels(query, api_key)
            if not result or result[2] in seen:
                continue
            seen.add(result[2])
            target = OUT_DIR / ("stock_%02d.mp4" % (len(files) + 1))
            size = download_clip(result[2], target)
            if total + size > MAX_TOTAL_BYTES:
                target.unlink(missing_ok=True)
                break
            total += size
            files.append("assets/stock/" + target.name)
            sources.append({"query": query, "source": result[3], "photographer": result[4], "photographer_url": result[5]})
            credits.append(result[4] or "Pexels contributor")
            print("Downloaded stock clip for query: " + query)
        except (OSError, ValueError, KeyError, TypeError) as exc:
            print("Skipping stock query %r: %s" % (query, exc))
    if files:
        props["videoFiles"] = files
        props["videoCredits"] = credits
        PROPS_PATH.write_text(json.dumps(props, ensure_ascii=False), encoding="utf-8")
        manifest.write_text(json.dumps(sources, ensure_ascii=False, indent=2), encoding="utf-8")
        print("Prepared %d stock clips (%d MB)." % (len(files), total // (1024 * 1024)))
    else:
        print("No suitable stock clips found; renderer will use available AI images/backgrounds.")


if __name__ == "__main__":
    main()
