#!/bin/bash
set -euo pipefail
# Start script for the dedicated Qwen Image Edit 2509 worker (default endpoint tel3vmevcexyrh, override
# SPARK_RUNPOD_QWEN_EDIT_ENDPOINT). Intended value of the endpoint's CALIBRE_QWEN_SETUP env (image runpod/worker-comfyui:5.10.0-base).
# 1. Fetches the Qwen 2509 base weights and the Lightning 4-step LoRA (same as the current live CALIBRE_QWEN_SETUP).
# 2. Installs the same on-demand LoRA loader as character-art-start.sh / flux-dev-start.sh, then runs the image's /start.sh.
# Payload input.loras is preferred; LORAS is the fallback map keyed by workflow lora_name.
# Optional worker secrets: HF_TOKEN or HUGGING_FACE_HUB_TOKEN, CIVITAI_API_TOKEN.
export PATH="/opt/venv/bin:$PATH"
cd /comfyui
download() {
  local dest="$1" url="$2"
  if [ -s "$dest" ]; then return; fi
  mkdir -p "$(dirname "$dest")"
  timeout 1000 wget --no-verbose --tries=3 --timeout=30 --output-document="$dest.part" "$url"
  test "$(wc -c < "$dest.part")" -gt 100000000
  mv "$dest.part" "$dest"
}
download models/diffusion_models/qwen_image_edit_2509_fp8_e4m3fn.safetensors https://huggingface.co/Comfy-Org/Qwen-Image-Edit_ComfyUI/resolve/main/split_files/diffusion_models/qwen_image_edit_2509_fp8_e4m3fn.safetensors &
a=$!
download models/text_encoders/qwen_2.5_vl_7b_fp8_scaled.safetensors https://huggingface.co/Comfy-Org/Qwen-Image_ComfyUI/resolve/main/split_files/text_encoders/qwen_2.5_vl_7b_fp8_scaled.safetensors &
b=$!
download models/vae/qwen_image_vae.safetensors https://huggingface.co/Comfy-Org/Qwen-Image_ComfyUI/resolve/main/split_files/vae/qwen_image_vae.safetensors &
c=$!
download models/loras/Qwen-Image-Edit-2509-Lightning-4steps-V1.0-bf16.safetensors https://huggingface.co/lightx2v/Qwen-Image-Lightning/resolve/main/Qwen-Image-Edit-2509/Qwen-Image-Edit-2509-Lightning-4steps-V1.0-bf16.safetensors &
d=$!
for pid in "$a" "$b" "$c" "$d"; do wait "$pid"; done
cat > /calibre_checkpoint_loader.py <<'CALIBRE_PY'
from pathlib import Path
import fcntl
import hashlib
import os
import struct
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request

CHECKPOINTS = {}
ROOT = Path("/comfyui/models/checkpoints")  # unused on the Qwen worker

# Fallback URL map for the Qwen family in src/lib/ek/ai/portrait-loras.ts plus the baked Lightning LoRA (workflow node 4).
# Payload input.loras [{name,url,sha256?}] is preferred. Saved as the workflow lora_name, which may differ from the upstream filename.
# Every LoraLoaderModelOnly lora_name must be mapped here or in input.loras, including Lightning; files already on disk are not re-fetched.
LORAS = {
    'Qwen-Image-Edit-2509-Lightning-4steps-V1.0-bf16.safetensors': ('https://huggingface.co/lightx2v/Qwen-Image-Lightning/resolve/main/Qwen-Image-Edit-2509/Qwen-Image-Edit-2509-Lightning-4steps-V1.0-bf16.safetensors', None),
    'spark-qwen-skin.safetensors': ('https://huggingface.co/tlennon-ie/qwen-edit-skin/resolve/60fb653d46045074449f45068d91ce27f11eb1ca/qwen-edit-skin.safetensors', 'e4efd5ee1e5555eb438c214aa0ee6009f0215f13dbe817128615909871eed4b1'),
    'spark-qwen-nsfw.safetensors': ('https://huggingface.co/wiikoo/Qwen-lora-nsfw/resolve/6b01c0a1a863b6641fe274d2ef85dc6eb07958f5/loras/Qwen-NSFW-Beta4.safetensors', 'ddfa427e14f7637fc38a555265dcb60a85e0f7975eded6ed3443f9ec029551ee'),
}
LORA_ROOT = Path("/comfyui/models/loras")
ALLOWED_HOSTS = {"huggingface.co", "www.huggingface.co", "civitai.com", "www.civitai.com"}
MIN_LORA_BYTES = 1_000_000
LORA_FETCH_SECONDS = 900  # ~590 MB LoRAs; margin for slow CDN. Payload executionTimeout is 30 min when LoRAs download

def _lora_name_ok(name):
    return isinstance(name, str) and name == Path(name).name and name.endswith(".safetensors") and ".." not in name

def _url_ok(url):
    if not isinstance(url, str):
        return False
    parsed = urllib.parse.urlparse(url)
    return parsed.scheme == "https" and parsed.hostname in ALLOWED_HOSTS

def _looks_safetensors(path):
    with open(path, "rb") as handle:
        header = handle.read(9)
    if len(header) < 9:
        return False
    length = struct.unpack("<Q", header[:8])[0]
    return header[8:9] == b"{" and length < 100_000_000

def _sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()

def _auth_headers(url):
    host = urllib.parse.urlparse(url).hostname or ""
    headers = {"User-Agent": "calibre-worker"}
    token = ""
    if host.endswith("huggingface.co"):
        token = (os.environ.get("HF_TOKEN") or os.environ.get("HUGGING_FACE_HUB_TOKEN") or "").strip()
    elif host.endswith("civitai.com"):
        token = (os.environ.get("CIVITAI_API_TOKEN") or "").strip()
    if token:
        headers["Authorization"] = "Bearer " + token
    return headers

def _download_lora(filename, url, sha256=None):
    if not _lora_name_ok(filename):
        return {"error": "Calibre LoRA download rejected an invalid LoRA filename."}
    path = LORA_ROOT / filename
    LORA_ROOT.mkdir(parents=True, exist_ok=True)
    lock_path = path.with_name(path.name + ".lock")
    lock_path.touch(exist_ok=True)
    expected = sha256.lower() if isinstance(sha256, str) and sha256 else None
    with open(lock_path, "r+") as lockf:
        fcntl.flock(lockf.fileno(), fcntl.LOCK_EX)
        try:
            if path.exists() and path.stat().st_size >= MIN_LORA_BYTES and _looks_safetensors(path):
                if expected and _sha256(path) != expected:
                    print("calibre-worker - LoRA hash mismatch, re-fetching " + filename, flush=True)
                    path.unlink()
                else:
                    return None
            if not _url_ok(url):
                return {"error": "Calibre LoRA download rejected an untrusted URL for " + filename + "."}
            temporary = path.with_name(path.name + ".part")
            temporary.unlink(missing_ok=True)
            try:
                print("calibre-worker - Fetching LoRA " + filename, flush=True)
                request = urllib.request.Request(url, headers=_auth_headers(url))
                deadline = time.monotonic() + LORA_FETCH_SECONDS
                with urllib.request.urlopen(request, timeout=30) as response:
                    ctype = (response.headers.get("content-type") or "").lower()
                    if "html" in ctype or "text/html" in ctype:
                        return {"error": "Calibre LoRA download returned a web page instead of a file for " + filename + "."}
                    with open(temporary, "wb") as out:
                        while True:
                            if time.monotonic() > deadline:
                                return {"error": "Calibre LoRA download timed out for " + filename + "."}
                            chunk = response.read(1 << 20)
                            if not chunk:
                                break
                            out.write(chunk)
                if temporary.stat().st_size < MIN_LORA_BYTES or not _looks_safetensors(temporary):
                    return {"error": "Calibre LoRA download was incomplete or not a safetensors file for " + filename + "."}
                if expected and _sha256(temporary) != expected:
                    return {"error": "Calibre LoRA download hash did not match for " + filename + "."}
                temporary.replace(path)
            except urllib.error.HTTPError as error:
                if error.code in (401, 403):
                    return {"error": "Calibre LoRA download was unauthorized for " + filename + ". Set HF_TOKEN or CIVITAI_API_TOKEN on the worker if this file is gated."}
                print(f"calibre-worker - Could not fetch LoRA {filename}: {error}", flush=True)
                return {"error": "Calibre LoRA download failed for " + filename + "."}
            except (OSError, urllib.error.URLError) as error:
                print(f"calibre-worker - Could not fetch LoRA {filename}: {error}", flush=True)
                return {"error": "Calibre LoRA download failed for " + filename + "."}
            finally:
                temporary.unlink(missing_ok=True)
            return None
        finally:
            fcntl.flock(lockf.fileno(), fcntl.LOCK_UN)

def _wanted_loras(job):
    wanted = {}
    payload = (job.get("input") or {}).get("loras")
    if isinstance(payload, list):
        for item in payload:
            if not isinstance(item, dict):
                continue
            name, url, sha = item.get("name"), item.get("url"), item.get("sha256")
            if _lora_name_ok(name) and _url_ok(url):
                wanted[name] = (url, sha if isinstance(sha, str) else None)
    workflow = (job.get("input") or {}).get("workflow")
    if not isinstance(workflow, dict):
        return wanted, None
    for node in workflow.values():
        if not isinstance(node, dict) or node.get("class_type") not in ("LoraLoader", "LoraLoaderModelOnly"):
            continue
        filename = (node.get("inputs") or {}).get("lora_name")
        if not _lora_name_ok(filename):
            return None, {"error": "Calibre LoRA download rejected an invalid LoRA filename."}
        if filename not in wanted:
            mapped = LORAS.get(filename)
            if not mapped:
                return None, {"error": "Calibre LoRA download has no URL for " + filename + "."}
            wanted[filename] = mapped
    return wanted, None

def with_checkpoints(handler):
    def load_and_render(job):
        workflow = (job.get("input") or {}).get("workflow")
        if isinstance(workflow, dict):
            for node in workflow.values():
                if not isinstance(node, dict) or node.get("class_type") != "CheckpointLoaderSimple":
                    continue
                filename = (node.get("inputs") or {}).get("ckpt_name")
                if not isinstance(filename, str) or filename not in CHECKPOINTS:
                    continue
                path = ROOT / filename
                if path.exists():
                    continue
                temporary = path.with_suffix(".part")
                try:
                    print("calibre-worker - Fetching " + filename, flush=True)
                    subprocess.run(
                        ["wget", "--no-verbose", "--tries=3", "--timeout=30",
                         "--output-document=" + str(temporary), CHECKPOINTS[filename]],
                        check=True, timeout=550,
                    )
                    if temporary.stat().st_size < 100_000_000:
                        return {"error": "Calibre checkpoint download was incomplete."}
                    temporary.replace(path)
                except (OSError, subprocess.SubprocessError) as error:
                    print(f"calibre-worker - Could not fetch {filename}: {error}", flush=True)
                    return {"error": "Calibre checkpoint download failed."}
                finally:
                    temporary.unlink(missing_ok=True)
        wanted, problem = _wanted_loras(job)
        if problem:
            return problem
        for filename, (url, sha256) in wanted.items():
            error = _download_lora(filename, url, sha256)
            if error:
                return error
        return handler(job)
    return load_and_render
CALIBRE_PY
python - <<'CALIBRE_PATCH'
from pathlib import Path
path = Path("/handler.py")
text = path.read_text()
before = '    runpod.serverless.start({"handler": handler})'
after = '    from calibre_checkpoint_loader import with_checkpoints\n    runpod.serverless.start({"handler": with_checkpoints(handler)})'
if after not in text:
    if text.count(before) != 1:
        raise RuntimeError("Unexpected ComfyUI handler entry point")
    path.write_text(text.replace(before, after))
CALIBRE_PATCH
exec /start.sh
