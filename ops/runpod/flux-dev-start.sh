#!/bin/bash
set -euo pipefail
# Start script for the dedicated FLUX worker used by character portraits (default endpoint h9kdaok8xww8x2,
# override SPARK_RUNPOD_FLUX_ENDPOINT). Portraits run FLUX.1-dev, so the worker must already have:
#   models/unet/flux1-dev.safetensors (black-forest-labs/FLUX.1-dev, gated; loaded as fp8_e4m3fn)
#   models/clip/t5xxl_fp8_e4m3fn.safetensors, models/clip/clip_l.safetensors, models/vae/ae.safetensors
# e.g. the runpod/worker-comfyui *-flux1-dev image. This script does not download the dev weights.
# Installs the same on-demand LoRA loader as character-art-start.sh, plus on-demand FLUX Redux
# (flux1-redux-dev.safetensors, public Comfy-Org package) and SigCLIP vision weights for StyleModelApply, then runs /start.sh.
# PuLID-FLUX is not installed: it needs custom_nodes (balazik/ComfyUI-PuLID-Flux), InsightFace/AntelopeV2,
# EVA-CLIP, facexlib, and a verified image rebuild; a failed pip/git install would take down worker start.
# Payload input.loras is preferred; LORAS is the fallback map keyed by workflow lora_name.
# Optional worker secrets: HF_TOKEN or HUGGING_FACE_HUB_TOKEN, CIVITAI_API_TOKEN.
export PATH="/opt/venv/bin:$PATH"
cd /comfyui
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

CHECKPOINTS = {
    "CyberRealisticXLPlay_V5.7.safetensors": "https://huggingface.co/cyberdelia/CyberRealisticXL/resolve/main/CyberRealisticXLPlay_V5.7.safetensors",
    "nightvisionxl_V900.safetensors": "https://huggingface.co/asiryan/night-vision-xl/resolve/main/nightvisionxl_V900.safetensors",
    "albedobaseXL_v12.safetensors": "https://huggingface.co/albedobond/albedobaseXL_v12/resolve/main/albedobaseXL_v12.safetensors",
    "ProteusV0.4.safetensors": "https://huggingface.co/dataautogpt3/ProteusV0.4/resolve/main/ProteusV0.4.safetensors",
    "animagine-xl-3.1.safetensors": "https://huggingface.co/cagliostrolab/animagine-xl-3.1/resolve/main/animagine-xl-3.1.safetensors"
}
ROOT = Path("/comfyui/models/checkpoints")

# Fallback URL map from src/lib/ek/ai/portrait-loras.ts. Payload input.loras [{name,url,sha256?}] is preferred.
# Saved as the workflow lora_name, which may differ from the upstream filename.
LORAS = {
    'spark-detail.safetensors': ('https://huggingface.co/ntc-ai/SDXL-LoRA-slider.extremely-detailed/resolve/main/extremely%20detailed.safetensors', None),
    'spark-lighting.safetensors': ('https://huggingface.co/ntc-ai/SDXL-LoRA-slider.cinematic-lighting/resolve/main/cinematic%20lighting.safetensors', None),
    'spark-fantasy.safetensors': ('https://huggingface.co/ntc-ai/SDXL-LoRA-slider.fantasy/resolve/main/fantasy.safetensors', None),
    'spark-anatomy.safetensors': ('https://huggingface.co/ntc-ai/SDXL-LoRA-slider.dynamic-anatomy/resolve/main/dynamic%20anatomy.safetensors', None),
    'spark-costume.safetensors': ('https://huggingface.co/ntc-ai/SDXL-LoRA-slider.cosplay-outfit/resolve/main/cosplay%20outfit.safetensors', None),
    'spark-horror.safetensors': ('https://huggingface.co/ntc-ai/SDXL-LoRA-slider.cosmic-horror/resolve/main/cosmic%20horror.safetensors', None),
    'spark-figure.safetensors': ('https://huggingface.co/NicoEmb/BodyEnhancement-LoRAs/resolve/main/10mb_bodyproportion.safetensors', None),
    'spark-flux-realism.safetensors': ('https://huggingface.co/hugovntr/flux-schnell-realism/resolve/d0e607fc454a61a99d593e9e99d475bd5866b816/schnell-realism_v2.3.safetensors', None),
    'spark-chiaroscuro.safetensors': ('https://huggingface.co/ntc-ai/SDXL-LoRA-slider.Chiaroscuro/resolve/115d4a4811f060bb4f26ee7760e011e4bb8b5a2a/Chiaroscuro.safetensors', None),
    'spark-editorial.safetensors': ('https://huggingface.co/ntc-ai/SDXL-LoRA-slider.stylish-photoshoot/resolve/aa496a8/stylish%20photoshoot.safetensors', None),
    'spark-photoreal.safetensors': ('https://huggingface.co/ostris/photorealistic-slider-sdxl-lora/resolve/07ca23b849863eb4cba0c1d4d4a40ae5d3ebc103/sdxl_photorealistic_slider_v1-0.safetensors', '2764f1f25ee63df2ad7685b73572fce19593086b967a67c61e75ff6353746224'),
    'spark-sharp-focus.safetensors': ('https://huggingface.co/ntc-ai/SDXL-LoRA-slider.sharp-focus/resolve/5f4d1339010cfd32f7c7a87b514d8ae745d2650d/sharp%20focus.safetensors', '59ac81f6e61a16ea3875f680b78943cfdcf17e43bd25e7e0ec571ed78b6caf5c'),
    'spark-looking-at-viewer.safetensors': ('https://huggingface.co/ntc-ai/SDXL-LoRA-slider.looking-at-viewer/resolve/c6a7411a0a94c80ba013ebc17718c8a4b325d12d/looking%20at%20viewer.safetensors', 'b0f2bc8342b4aad13ce4df863308881128428ab40f48fb05d10af8b3d2d9ed70'),
    'spark-view-from-behind.safetensors': ('https://huggingface.co/ntc-ai/SDXL-LoRA-slider.view-from-behind/resolve/b61b433a27434d3383fac6fd990e57c164ccc400/view%20from%20behind.safetensors', '705d9c12b560d3b2ed93b5aae9f4500a4446301578f246d2483e844aec75c65c'),
    'spark-confident-pose.safetensors': ('https://huggingface.co/ntc-ai/SDXL-LoRA-slider.striking-a-confident-pose/resolve/f34b3b87dd3975cb7b37af316563cb89baba518c/striking%20a%20confident%20pose.safetensors', 'd678f85b45e38125ba53dcfa3a2440bbd12bcff18258fe9b476849921d4a99d5'),
    'spark-sexy.safetensors': ('https://huggingface.co/ntc-ai/SDXL-LoRA-slider.sexy/resolve/7f4b160b13e1a7188041862e1ecfbece657bc3fa/sexy.safetensors', '8eeae31fc3be8c7012d1cea6147a42f2ee376dea30e31e3bc1364168ddf781f2'),
    'spark-flux-historic.safetensors': ('https://huggingface.co/AlekseyCalvin/historic_color_schnell/resolve/909a072cf36e4750bf878c37a1b602d6cd9c344d/HST_Color_Schnell.safetensors', None),
    'aidmaNSFWunlock.safetensors': ('https://huggingface.co/Drockdgd/aidmaNSFWunlock-FLUX-V0.2/resolve/d9ddca975cc1cc5411d836a772948cdfaffd7b4f/aidmaNSFWunlock-FLUX-V0.2.safetensors', '7d3408f4a7b7890f470c1cce7f7255b6d8e03ea770a2829066c1ce41145562ec'),
    'lustly-uncensored-v1.safetensors': ('https://huggingface.co/lustlyai/Flux_Lustly.ai_Uncensored_nsfw_v1/resolve/f3d088d9b3ecbcb7fd24dac5154b7d8391fbd309/flux_lustly-ai_v1.safetensors', 'b1470828b182a72ac2c1b75eed8f20b21a096555bf3a6cdac29f5ed530ca5ebe'),
    'flux-uncensored-v2.safetensors': ('https://huggingface.co/longlong1988/Flux-Uncensored-V2/resolve/ace06ccd7b358989198482e4cfba1d497f1e709e/lora.safetensors', '5266abdf521187efbb37f93f3c0f583e576056daf9bc689d9e49e8cf76f28068'),
}
LORA_ROOT = Path("/comfyui/models/loras")
ALLOWED_HOSTS = {"huggingface.co", "www.huggingface.co", "civitai.com", "www.civitai.com"}
MIN_LORA_BYTES = 1_000_000
LORA_FETCH_SECONDS = 550

# Official FLUX.1 Redux + SigCLIP. Not in runpod/worker-comfyui:5.10.0-flux1-dev. Fetched when the
# workflow contains StyleModelLoader / CLIPVisionLoader. Redux uses the public Comfy-Org package; original model licensing still applies.
REFERENCE_MODELS = {
    'flux1-redux-dev.safetensors': (
        'https://huggingface.co/Comfy-Org/Flux1-Redux-Dev/resolve/f814ed6/flux1-redux-dev.safetensors',
        'a1b3bdcb4bdc58ce04874b9ca776d61fc3e914bb6beab41efb63e4e2694dca45',
        Path('/comfyui/models/style_models'),
    ),
    'sigclip_vision_patch14_384.safetensors': (
        'https://huggingface.co/Comfy-Org/sigclip_vision_384/resolve/main/sigclip_vision_patch14_384.safetensors',
        '1fee501deabac72f0ed17610307d7131e3e9d1e838d0363aa3c2b97a6e03fb33',
        Path('/comfyui/models/clip_vision'),
    ),
}
REFERENCE_FETCH_SECONDS = 900
MIN_REFERENCE_BYTES = 1_000_000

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

def _download_reference(filename, url, sha256, root):
    if not isinstance(filename, str) or filename != Path(filename).name or ".." in filename:
        return {"error": "Calibre reference model download rejected an invalid filename."}
    path = root / filename
    root.mkdir(parents=True, exist_ok=True)
    lock_path = path.with_name(path.name + ".lock")
    lock_path.touch(exist_ok=True)
    expected = sha256.lower() if isinstance(sha256, str) and sha256 else None
    with open(lock_path, "r+") as lockf:
        fcntl.flock(lockf.fileno(), fcntl.LOCK_EX)
        try:
            if path.exists() and path.stat().st_size >= MIN_REFERENCE_BYTES and _looks_safetensors(path):
                if expected and _sha256(path) != expected:
                    print("calibre-worker - Reference model hash mismatch, re-fetching " + filename, flush=True)
                    path.unlink()
                else:
                    return None
            if not _url_ok(url):
                return {"error": "Calibre reference model download rejected an untrusted URL for " + filename + "."}
            temporary = path.with_name(path.name + ".part")
            temporary.unlink(missing_ok=True)
            try:
                print("calibre-worker - Fetching reference model " + filename, flush=True)
                request = urllib.request.Request(url, headers=_auth_headers(url))
                deadline = time.monotonic() + REFERENCE_FETCH_SECONDS
                with urllib.request.urlopen(request, timeout=30) as response:
                    ctype = (response.headers.get("content-type") or "").lower()
                    if "html" in ctype or "text/html" in ctype:
                        return {"error": "Calibre reference model download returned a web page instead of a file for " + filename + "."}
                    with open(temporary, "wb") as out:
                        while True:
                            if time.monotonic() > deadline:
                                return {"error": "Calibre reference model download timed out for " + filename + "."}
                            chunk = response.read(1 << 20)
                            if not chunk:
                                break
                            out.write(chunk)
                if temporary.stat().st_size < MIN_REFERENCE_BYTES or not _looks_safetensors(temporary):
                    return {"error": "Calibre reference model download was incomplete or not a safetensors file for " + filename + "."}
                if expected and _sha256(temporary) != expected:
                    return {"error": "Calibre reference model download hash did not match for " + filename + "."}
                temporary.replace(path)
            except urllib.error.HTTPError as error:
                if error.code in (401, 403):
                    return {"error": "Calibre reference model download was unauthorized for " + filename + ". Set HF_TOKEN on the worker if this file is gated."}
                print(f"calibre-worker - Could not fetch reference model {filename}: {error}", flush=True)
                return {"error": "Calibre reference model download failed for " + filename + "."}
            except (OSError, urllib.error.URLError) as error:
                print(f"calibre-worker - Could not fetch reference model {filename}: {error}", flush=True)
                return {"error": "Calibre reference model download failed for " + filename + "."}
            finally:
                temporary.unlink(missing_ok=True)
            return None
        finally:
            fcntl.flock(lockf.fileno(), fcntl.LOCK_UN)

def _wanted_references(workflow):
    wanted = {}
    if not isinstance(workflow, dict):
        return wanted, None
    for node in workflow.values():
        if not isinstance(node, dict):
            continue
        kind = node.get("class_type")
        inputs = node.get("inputs") or {}
        filename = None
        if kind == "StyleModelLoader":
            filename = inputs.get("style_model_name")
        elif kind == "CLIPVisionLoader":
            filename = inputs.get("clip_name")
        if not filename:
            continue
        mapped = REFERENCE_MODELS.get(filename)
        if not mapped:
            return None, {"error": "Calibre reference model download has no URL for " + str(filename) + "."}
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
        refs, ref_problem = _wanted_references(workflow)
        if ref_problem:
            return ref_problem
        for filename, (url, sha256, root) in refs.items():
            error = _download_reference(filename, url, sha256, root)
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
