import importlib.util
from pathlib import Path

MODULE_PATH = Path(__file__).with_name("transcribe.py")
SPEC = importlib.util.spec_from_file_location("next_ai_transcribe", MODULE_PATH)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


def test_srt_timestamp_rounds_milliseconds():
    assert MODULE.format_srt_timestamp(3661.2346) == "01:01:01,235"


def test_build_srt_formats_multiple_bengali_cues():
    value = MODULE.build_srt([
        {"start": 0.0, "end": 2.4, "text": "প্রথম বাক্য।"},
        {"start": 2.5, "end": 5.0, "text": "দ্বিতীয় বাক্য।"},
    ])
    assert "1\n00:00:00,000 --> 00:00:02,400\nপ্রথম বাক্য।" in value
    assert "2\n00:00:02,500 --> 00:00:05,000\nদ্বিতীয় বাক্য।" in value


def test_build_srt_skips_empty_text_and_clamps_invalid_duration():
    value = MODULE.build_srt([
        {"start": -1, "end": -2, "text": "  ঠিক আছে  "},
        {"start": 2, "end": 3, "text": " "},
    ])
    assert value == "1\n00:00:00,000 --> 00:00:00,050\nঠিক আছে\n"
