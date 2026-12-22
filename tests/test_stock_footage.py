from video.fetch_stock_footage import PIXABAY_API, fallback_queries, parse_queries, safe_pixabay_url, choose_video


def test_parse_queries_limits_and_sanitizes_results():
    result = parse_queries(
        '{"queries":["deep ocean creatures","  volcano eruption!!! ","deep ocean creatures",""]}',
        "Ocean mystery",
    )
    assert result == ["deep ocean creatures", "volcano eruption"]


def test_parse_queries_falls_back_when_model_output_is_invalid():
    assert parse_queries("not json", "Roman Empire") == ["Roman Empire"]


def test_fallback_uses_only_english_searchable_words():
    assert fallback_queries("গভীর সমুদ্র mystery") == ["mystery"]


def test_pixabay_video_url_requires_https_and_trusted_host():
    assert safe_pixabay_url("https://cdn.pixabay.com/video/2024/01/01/clip.mp4")
    assert not safe_pixabay_url("http://cdn.pixabay.com/video/clip.mp4")
    assert not safe_pixabay_url("https://example.com/clip.mp4")
    assert not safe_pixabay_url("https://pixabay.com.evil.test/clip.mp4")


def test_uses_pixabay_video_search_endpoint():
    assert PIXABAY_API == "https://pixabay.com/api/videos/"



def test_choose_video_uses_medium_or_large_landscape_and_keeps_creator():
    hit = {
        "pageURL": "https://pixabay.com/videos/ocean-123/",
        "user": "samplecreator",
        "user_id": 42,
        "videos": {
            "large": {"url": "https://cdn.pixabay.com/video/ocean-large.mp4", "width": 3840, "height": 2160, "size": 40 * 1024 * 1024},
            "medium": {"url": "https://cdn.pixabay.com/video/ocean-medium.mp4", "width": 1920, "height": 1080, "size": 10 * 1024 * 1024},
        },
    }
    result = choose_video({"hits": [hit]})
    assert result[2].endswith("ocean-medium.mp4")
    assert result[3] == hit["pageURL"]
    assert result[4] == "samplecreator"
