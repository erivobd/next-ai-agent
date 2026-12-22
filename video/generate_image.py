#!/usr/bin/env python3
"""Generate up to four documentary backgrounds with Cloudflare Workers AI."""
import base64,json,os,uuid,urllib.error,urllib.request
from pathlib import Path

try:
    from .visual_quality_gate import inspect_image
except ImportError:
    from visual_quality_gate import inspect_image
ROOT=Path(__file__).resolve().parent
PROPS=Path("/tmp/next-ai-video-props.json")
MODEL="@cf/black-forest-labs/flux-2-klein-4b"
LIMIT=20*1024*1024

def parse_prompts(raw):
    values=[x.strip() for x in (raw or "").splitlines() if x.strip()]
    if len(values)>4: raise ValueError("Provide no more than four image prompts, one per line.")
    if any(len(x)>1800 for x in values): raise ValueError("Each image prompt must be 1,800 characters or fewer.")
    return values

def decode_image_response(payload):
    result=payload.get("result",payload) if isinstance(payload,dict) else {}
    encoded=result.get("image") if isinstance(result,dict) else None
    if not isinstance(encoded,str) or not encoded: raise ValueError("Cloudflare returned no generated image.")
    if encoded.startswith("data:") and "," in encoded: encoded=encoded.split(",",1)[1]
    try: data=base64.b64decode(encoded,validate=True)
    except Exception as exc: raise ValueError("Cloudflare returned invalid image data.") from exc
    if not data or len(data)>LIMIT: raise ValueError("Generated image is empty or exceeds the 20 MB safety limit.")
    if data.startswith(b"\xff\xd8\xff"): ext=".jpg"
    elif data.startswith(b"\x89PNG\r\n\x1a\n"): ext=".png"
    elif data.startswith(b"RIFF") and data[8:12]==b"WEBP": ext=".webp"
    else: raise ValueError("Cloudflare returned an unsupported image format.")
    return ext,data

def multipart(fields,boundary):
    parts=[]
    for key,value in fields.items():
        parts += [f"--{boundary}\r\n".encode(),f'Content-Disposition: form-data; name="{key}"\r\n\r\n'.encode(),str(value).encode(),b"\r\n"]
    parts.append(f"--{boundary}--\r\n".encode())
    return b"".join(parts)

def generate(prompt,account,token):
    boundary="----NextAI"+uuid.uuid4().hex
    data=multipart({"prompt":prompt,"width":1920,"height":1080},boundary)
    url=f"https://api.cloudflare.com/client/v4/accounts/{account}/ai/run/{MODEL}"
    req=urllib.request.Request(url,data=data,headers={"Authorization":f"Bearer {token}","Content-Type":f"multipart/form-data; boundary={boundary}","Accept":"application/json"},method="POST")
    try:
        with urllib.request.urlopen(req,timeout=240) as res: payload=json.loads(res.read().decode())
    except urllib.error.HTTPError as exc:
        detail=exc.read(1000).decode("utf-8",errors="replace")
        raise RuntimeError(f"Cloudflare image request failed (HTTP {exc.code}): {detail}") from None
    except urllib.error.URLError as exc: raise RuntimeError(f"Cloudflare image request could not connect: {exc.reason}") from None
    if payload.get("success") is False:
        errors=payload.get("errors") or []
        msg="; ".join(str(e.get("message","API error")) for e in errors[:2])
        raise RuntimeError(f"Cloudflare image generation failed: {msg or 'unknown API error'}")
    return decode_image_response(payload)

def main():
    prompts=parse_prompts(os.environ.get("AI_IMAGE_PROMPTS",""))
    if not prompts:
        print("No AI image prompts supplied; generation skipped."); return
    account=os.environ.get("CLOUDFLARE_ACCOUNT_ID","").strip()
    token=os.environ.get("CLOUDFLARE_API_TOKEN","").strip()
    if not account or not token: raise SystemExit("Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN to GitHub Actions secrets.")
    if not account.isalnum(): raise SystemExit("CLOUDFLARE_ACCOUNT_ID has an invalid format.")
    if not PROPS.is_file(): raise SystemExit("Render props were not prepared.")
    props=json.loads(PROPS.read_text(encoding="utf-8"))
    if props.get("footageFile") or props.get("imageFile"):
        print("Accepted supplied media already exists; AI image generation skipped.")
        return
    public=ROOT/"public"/"assets"; output=ROOT/"out"/"ai-images"
    public.mkdir(parents=True,exist_ok=True); output.mkdir(parents=True,exist_ok=True)
    paths=[]
    for i,raw in enumerate(prompts,1):
        prompt=(raw+". Wide cinematic 16:9 documentary still, photorealistic, detailed, natural lighting, no text, no captions, no logos, no watermark.")[:2048]
        ext,binary=generate(prompt,account,token)
        name=f"ai_scene_{i:02d}{ext}"
        (public/name).write_bytes(binary); (output/name).write_bytes(binary)
        scan=inspect_image(public/name, props.get("topic", ""), raw)
        props.setdefault("mediaScans", []).append({"kind":"ai_image","file":f"assets/{name}","visual_scan":scan})
        if not scan.get("accepted"):
            (public/name).unlink(missing_ok=True); (output/name).unlink(missing_ok=True)
            print(f"Rejected generated image {i}: {scan.get('reason', 'quality gate')}")
            continue
        paths.append(f"assets/{name}")
        print(f"Generated and visually verified documentary image {i}/{len(prompts)}.")
    props["imageFiles"]=paths
    PROPS.write_text(json.dumps(props,ensure_ascii=False),encoding="utf-8")

if __name__=="__main__": main()
