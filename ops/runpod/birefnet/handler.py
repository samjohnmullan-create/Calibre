"""Isolated background removal for Spark; no remote URLs or arbitrary model execution."""
import base64
import binascii
import io
from functools import lru_cache
from PIL import Image, ImageOps

MAX_BYTES = 5 * 1024 * 1024
MAX_PIXELS = 4_194_304
MAX_SIDE = 2048
Image.MAX_IMAGE_PIXELS = MAX_PIXELS

@lru_cache(maxsize=1)
def model():
    from rembg import new_session
    return new_session("birefnet-general", providers=["CPUExecutionProvider"])

def segment(image):
    from rembg import remove
    return remove(image, session=model())

def handler(job):
    try:
        payload = job.get("input")
        if not isinstance(payload, dict):
            raise ValueError("Missing input")
        encoded = payload.get("image_base64")
        if not isinstance(encoded, str) or len(encoded) > 4 * ((MAX_BYTES + 2) // 3):
            raise ValueError("Supply a base64 image of at most 5 MB")
        raw = base64.b64decode(encoded, validate=True)
        if not raw or len(raw) > MAX_BYTES:
            raise ValueError("Invalid image size")
        with Image.open(io.BytesIO(raw), formats=["PNG", "JPEG", "WEBP"]) as source:
            if getattr(source, "n_frames", 1) != 1:
                raise ValueError("Animated images are not supported")
            if max(source.size) > MAX_SIDE or source.width * source.height > MAX_PIXELS:
                raise ValueError("Maximum image dimensions are 2048 by 2048")
            image = ImageOps.exif_transpose(source).convert("RGB")
        cutout = segment(image).convert("RGBA")
        if cutout.size != image.size:
            raise ValueError("Segmentation changed the original canvas")
        histogram = cutout.getchannel("A").histogram()
        pixels = image.width * image.height
        if sum(histogram[:16]) < pixels * 0.005 or sum(histogram[240:]) < pixels * 0.005:
            raise ValueError("Segmentation did not produce a usable cutout")
        output = io.BytesIO()
        cutout.save(output, format="WEBP", lossless=True, method=4)
        if output.tell() > MAX_BYTES:
            raise ValueError("Transparent WebP exceeds 5 MB")
        return {"image_base64": base64.b64encode(output.getvalue()).decode("ascii"),
                "mime_type": "image/webp", "width": image.width, "height": image.height}
    except (ValueError, binascii.Error, OSError, Image.DecompressionBombError) as exc:
        return {"error": str(exc)}
    except Exception:
        return {"error": "Background removal failed"}

if __name__ == "__main__":
    import runpod
    runpod.serverless.start({"handler": handler})
