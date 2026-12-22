import base64
import pytest
from video.generate_image import decode_image_response, multipart, parse_prompts

def test_prompt_limits_and_blank_lines():
    assert parse_prompts("sea\n\nancient city") == ["sea", "ancient city"]
    with pytest.raises(ValueError): parse_prompts("1\n2\n3\n4\n5")
    with pytest.raises(ValueError): parse_prompts("x"*1801)

def test_image_payload_validation():
    raw=b"\xff\xd8\xffsample"
    ext,data=decode_image_response({"result":{"image":base64.b64encode(raw).decode()}})
    assert ext==".jpg" and data==raw
    with pytest.raises(ValueError):
        decode_image_response({"result":{"image":base64.b64encode(b"not-image").decode()}})

def test_multipart_body():
    body=multipart({"prompt":"বাংলা দৃশ্য","width":1920},"test-boundary")
    assert b'name="prompt"' in body and "বাংলা দৃশ্য".encode() in body
    assert body.endswith(b"--test-boundary--\r\n")
