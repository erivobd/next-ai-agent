from video.fetch_stock_footage import PIXABAY_API, fallback_queries, parse_queries, safe_pixabay_url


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
