#!/usr/bin/env python3
"""Find, visually verify, and download relevant licensed Pixabay stock clips."""
import hashlib
import json
import os
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

try:
    from .visual_quality_gate import inspect_frames
except ImportError:  # direct script execution from the video/ directory
    from visual_quality_gate import inspect_frames

ROOT = Path(__file__).resolve().parent
PROPS_PATH = Path("/tmp/next-ai-video-props.json")
OUT_DIR = ROOT / "public" / "assets" / "stock"
CACHE_DIR = Path(os.environ.get("PIXABAY_CACHE_DIR", "/tmp/next-ai-pixabay-cache"))
MAX_CLIPS = 6
MAX_CLIP_BYTES = 25 * 1024 * 1024
MAX_TOTAL_BYTES = 120 * 1024 * 1024
PIXABAY_API = "https://pixabay.com/api/videos/"
CACHE_SECONDS = 24 * 60 * 60


def safe_pixabay_url(url):
    parsed = urllib.parse.urlparse(url or "")
    host = (parsed.hostname or "").lower()
    return parsed.scheme == "https" and (host == "pixabay.com" or host.endswith(".pixabay.com"))


def fallback_queries(topic):
    """Create useful English search terms even when the title is Bengali."""
    text = (topic or "").lower()
    # Preserve an existing English title/keyword when the topic is mixed-language.
    words = re.findall(r"[A-Za-z][A-Za-z0-9'-]{2,}", topic or "")
    if words:
        return [" ".join(words[:6])]
    groups = [
        (("সমুদ্র", "মহাসাগর", "প্রশান্ত", "সাগর", "জল", "তিমি", "ডুবো"), [
            "ocean underwater", "deep sea marine life", "underwater ocean documentary",
            "waves aerial coastline", "submarine ocean exploration",
        ]),
        (("জঙ্গল", "বন", "অরণ্য", "বাঘ", "হাতি", "কঙ্গো"), [
            "tropical rainforest aerial", "dense jungle wildlife", "river rainforest",
            "wildlife forest documentary",
        ]),
        (("ইতিহাস", "রোমান", "সাম্রাজ্য", "যুদ্ধ", "রাজা", "প্রাচীন"), [
            "ancient ruins archaeology", "historic city aerial", "ancient architecture",
            "museum historical artifacts",
        ]),
        (("মহাকাশ", "গ্রহ", "নক্ষত্র", "চাঁদ", "সূর্য"), [
            "outer space planet stars", "NASA space exploration", "earth from space",
        ]),
        (("আগুন", "আগ্নেয়", "ভূমিকম্প", "ঝড়", "বন্যা"), [
            "natural disaster documentary", "volcano eruption", "storm aerial footage",
        ]),
    ]
    for keywords, queries in groups:
        if any(word in text for word in keywords):
            return queries[:MAX_CLIPS]
    return [
        "documentary nature landscape", "ocean underwater", "tropical rainforest wildlife",
        "historic architecture aerial",
    ]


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
    # Keep the parser's established contract: invalid model output falls back
    # to the literal topic. Bengali-aware expansion is handled by make_queries.
    return [topic] if isinstance(topic, str) and topic.strip() else []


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
        base + "/chat/completions", data=json.dumps(payload).encode("utf-8"),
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


def search_pixabay(query, api_key):
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_file = CACHE_DIR / (hashlib.sha256(query.lower().encode("utf-8")).hexdigest() + ".json")
    if cache_file.exists():
        try:
            cached = json.loads(cache_file.read_text(encoding="utf-8"))
            if time.time() - cached.get("cached_at", 0) < CACHE_SECONDS:
                print("Using cached Pixabay search result for: " + query)
                return cached.get("data", {})
        except (OSError, ValueError, TypeError):
            pass
    url = PIXABAY_API + "?" + urllib.parse.urlencode({
        "key": api_key, "q": query, "per_page": 12, "min_width": 1280,
        "min_height": 720, "safesearch": "true", "order": "popular"
    })
    request = urllib.request.Request(url, headers={"User-Agent": "NextAI-Documentary/1.0"})
    with urllib.request.urlopen(request, timeout=30) as response:
        data = json.loads(response.read(4 * 1024 * 1024).decode("utf-8"))
    cache_file.write_text(json.dumps({"cached_at": time.time(), "data": data}), encoding="utf-8")
    return data


def choose_videos(data):
    candidates, seen = [], set()
    for video in data.get("hits", []):
        variants = video.get("videos", {})
        for size in ("medium", "large", "small"):
            item = variants.get(size) or {}
            link = item.get("url", "")
            width, height = item.get("width", 0), item.get("height", 0)
            if link and link not in seen and safe_pixabay_url(link) and width >= 1280 and height >= 720 and 0 < item.get("size", 0) <= MAX_CLIP_BYTES:
                seen.add(link)
                candidates.append({
                    "url": link, "size": item.get("size", 0), "width": width, "height": height,
                    "source": video.get("pageURL", ""),
                    "creator": video.get("user", "Pixabay contributor"),
                    "creator_url": "https://pixabay.com/users/" + str(video.get("user", "")) + "-" + str(video.get("user_id", "")) + "/",
                })
    candidates.sort(key=lambda x: (x["width"] * x["height"], -x["size"]), reverse=True)
    return candidates


def choose_video(data):
    """Backward-compatible best-candidate helper used by the unit tests."""
    candidates = choose_videos(data)
    if not candidates:
        return None
    item = candidates[0]
    return (item["width"] * item["height"], item["size"], item["url"],
            item["source"], item["creator"], item["creator_url"])


def download_clip(url, target):
    if not safe_pixabay_url(url):
        raise ValueError("Pixabay returned an untrusted video URL.")
    request = urllib.request.Request(url, headers={"User-Agent": "NextAI-Documentary/1.0"})
    total = 0
    with urllib.request.urlopen(request, timeout=60) as response, target.open("wb") as output:
        if not safe_pixabay_url(response.geturl()):
            raise ValueError("Pixabay video redirected to an untrusted host.")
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
        raise ValueError("Pixabay returned an empty video.")
    return total


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    manifest = OUT_DIR / "sources.json"
    try:
        sources = json.loads(manifest.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        sources = []
    api_key = os.environ.get("PIXABAY_API_KEY", "").strip()
    if not api_key:
        print("PIXABAY_API_KEY is not configured; Pixabay search skipped.")
        return
    props = json.loads(PROPS_PATH.read_text(encoding="utf-8"))
    if props.get("footageFile") or props.get("imageFile"):
        print("Manual footage/image takes priority; automatic stock search skipped.")
        return
    topic = props.get("topic", "")
    queries = make_queries(topic, props.get("script", ""))
    files = list(props.get("videoFiles", []))
    credits = list(props.get("videoCredits", []))
    total = 0
    seen = {item.get("source") for item in sources}
    for query in queries:
        if len(files) >= MAX_CLIPS:
            break
        try:
            candidates = choose_videos(search_pixabay(query, api_key))
            accepted = False
            for candidate in candidates:
                if candidate["source"] in seen:
                    continue
                target = OUT_DIR / ("stock_%02d.mp4" % (len(files) + 1))
                try:
                    size = download_clip(candidate["url"], target)
                    if total + size > MAX_TOTAL_BYTES:
                        target.unlink(missing_ok=True)
                        break
                    scan = inspect_frames(target, topic, query)
                    if not scan.get("accepted"):
                        print("Rejected visually unsuitable Pixabay clip: " + str(scan.get("reason", "quality gate")))
                        target.unlink(missing_ok=True)
                        continue
                    total += size
                    files.append("assets/stock/" + target.name)
                    credits.append("Pixabay • " + (candidate["creator"] or "Pixabay contributor"))
                    sources.append({
                        "provider": "Pixabay", "query": query, "source": candidate["source"],
                        "creator": candidate["creator"], "creator_url": candidate["creator_url"],
                        "license": "Pixabay Content License", "visual_scan": scan,
                    })
                    seen.add(candidate["source"])
                    accepted = True
                    print("Accepted visually verified Pixabay clip for query: " + query)
                    break
                except (OSError, ValueError, KeyError, TypeError) as exc:
                    target.unlink(missing_ok=True)
                    print("Skipping Pixabay candidate: " + str(exc))
            if not accepted:
                print("No visually acceptable Pixabay clip for query: " + query)
        except (OSError, ValueError, KeyError, TypeError) as exc:
            print("Skipping Pixabay query %r: %s" % (query, exc))
    if files:
        props["videoFiles"] = files
        props["videoCredits"] = credits
        PROPS_PATH.write_text(json.dumps(props, ensure_ascii=False), encoding="utf-8")
    manifest.write_text(json.dumps(sources, ensure_ascii=False, indent=2), encoding="utf-8")
    print("Prepared %d visually verified Pixabay clips." % len(files))


if __name__ == "__main__":
    main()
