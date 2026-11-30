import base64
import io
import unittest
from unittest.mock import patch
from PIL import Image
from handler import handler

def fixture():
    out = io.BytesIO()
    Image.new("RGB", (32, 48), "blue").save(out, "PNG")
    return {"input": {"image_base64": base64.b64encode(out.getvalue()).decode()}}

class WorkerTests(unittest.TestCase):
    def test_preserves_canvas_and_alpha(self):
        image = Image.new("RGBA", (32, 48), (0, 0, 0, 0))
        image.paste((255, 0, 0, 255), (8, 8, 24, 40))
        with patch("handler.segment", return_value=image):
            result = handler(fixture())
        self.assertEqual(result["mime_type"], "image/webp")
        with Image.open(io.BytesIO(base64.b64decode(result["image_base64"]))) as decoded:
            self.assertEqual(decoded.size, (32, 48))
            self.assertEqual(decoded.getchannel("A").getextrema(), (0, 255))

    def test_rejects_opaque_and_wrong_size(self):
        for image in [Image.new("RGBA", (32,48), (0,0,0,255)), Image.new("RGBA", (12,12))]:
            with patch("handler.segment", return_value=image):
                self.assertIn("error", handler(fixture()))

    def test_rejects_invalid_inputs(self):
        for value in [None, {}, {"image_base64":"https://example.com"}, {"image_base64":"!!!!"}]:
            self.assertIn("error", handler({"input":value}))

if __name__ == "__main__":
    unittest.main()
