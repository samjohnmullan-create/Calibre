# Spark background removal pilot
Separate CPU-first Runpod worker using BiRefNet General through rembg (MIT upstream; check model-specific terms before commercial redistribution). Does not change existing image endpoints or the live application. CPU is a pilot, not a claim of sufficient production speed.
Build from the repository root: `docker build -f ops/runpod/birefnet/Dockerfile -t spark-birefnet:test .`. Dockerfile caches model weights at build time. Build locally or through Runpod GitHub integration; do not start a worker until the image build succeeds. Use zero active workers, one max, short idle timeout, CPU instance with enough RAM to load the model. Benchmark before enabling user-facing models.
Request: {"input":{"image_base64":"<raw base64 PNG/JPEG/WebP>"}}
Result output: image_base64, mime_type, width, height; or error. Max 5 MiB input/output, single frame, 2048 px per side. The service never fetches arbitrary URLs. No crop, resize or regeneration of the original canvas.
Run python -m unittest test_handler.py from this directory with Pillow installed for mocked contract tests. Real segmentation quality, cold start, memory, latency and image response limits must be evaluated separately. Next step: connect server-side to the endpoint only after successful live tests; keep existing native-alpha path as fallback and do not silently regenerate paid images.

## Runpod console deployment
- Serverless > New Endpoint > Import Git Repository > samjohnmullan-create/Calibre.
- Branch: spark-birefnet-worker (pilot only).
- Dockerfile Path: ops/runpod/birefnet/Dockerfile.
- Name: calibre-spark-background-removal. Queue endpoint; CPU general purpose (cpu3g), 4 vCPU / 16 GB RAM if offered; zero minimum, one maximum worker, idle timeout 5 seconds, execution timeout 300 seconds. If CPU is unavailable in the GitHub import flow, do not silently provision a GPU; use the private registry build route instead.
- Check Builds for completion before sending an image. Do not configure credentials in the repository. Existing Calibre and Forge & Ink endpoints are unaffected.
- For real tests use an owned, non-sensitive character artwork with a plain contrasting background, under 5 MiB. Compare input dimensions and alpha edges; record latency and memory. No public image hosting needed.
