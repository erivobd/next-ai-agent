from dataclasses import dataclass

@dataclass(frozen=True)
class ModelRoute:
    role: str
    reason: str

CODING_TERMS = (
    "code", "coding", "program", "python", "javascript", "typescript", "kotlin",
    "java", "android", "react", "remotion", "ffmpeg", "bug", "debug", "error",
    "fix", "refactor", "build", "compile", "api", "function", "class", "script",
    "কোড", "প্রোগ্রাম", "অ্যাপ", "অ্যান্ড্রয়েড", "এরর", "বাগ", "রিমোশন", "ভিডিও কোড",
)
FAST_TERMS = (
    "explain briefly", "quick question", "summarize", "সংক্ষেপে", "ছোট করে",
    "সহজ করে বুঝাও", "মানে কী",
)

def route_task(instruction: str) -> ModelRoute:
    text = instruction.casefold()
    if any(term in text for term in CODING_TERMS):
        return ModelRoute("coding", "The request involves code, debugging, software, or video-render code.")
    if any(term in text for term in FAST_TERMS):
        return ModelRoute("fast", "The request appears to be a short explanation or summary.")
    return ModelRoute("reasoning", "The request needs general planning or multi-step reasoning.")
