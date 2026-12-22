from video.fetch_stock_footage import PEXELS_API, fallback_queries, parse_queries, safe_pexels_url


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


def test_pexels_video_url_requires_https_and_trusted_host():
    assert safe_pexels_url("https://videos.pexels.com/video-files/123/clip.mp4")
    assert not safe_pexels_url("http://videos.pexels.com/video-files/123/clip.mp4")
    assert not safe_pexels_url("https://example.com/clip.mp4")
    assert not safe_pexels_url("https://videos.pexels.com.evil.test/clip.mp4")


def test_uses_current_pexels_video_search_endpoint():
    assert PEXELS_API == "https://api.pexels.com/v1/videos/search"
