#!/bin/bash
set -Eeuo pipefail
stage=bootstrap
trap 'rc=$?; echo "PuLID startup failed: stage=$stage line=$LINENO exit=$rc" >&2; exit "$rc"' ERR
export PYTHONUNBUFFERED=1
echo "PuLID startup: bootstrap"
# Isolated research evaluation; do not run on production Spark.
export PATH="/opt/venv/bin:$PATH"
cd /comfyui
stage=base-model
if [ ! -s models/unet/flux1-dev.safetensors ]; then
  echo 'Missing FLUX Dev UNET in models/unet/' >&2; exit 1
fi
echo "PuLID startup: base model present"
python --version
stage=custom-node
node=custom_nodes/ComfyUI_PuLID_Flux_ll
revision=7c7362b806c2c0f4bde8742ada9e7cb05b44d249
if [ ! -d "$node/.git" ]; then
  timeout 120 git clone --no-checkout https://github.com/lldacing/ComfyUI_PuLID_Flux_ll.git "$node"
fi
timeout 120 git -C "$node" fetch --depth=1 origin "$revision"
git -C "$node" checkout --detach "$revision"
stage=dependencies
echo "PuLID startup: installing pinned dependencies"
# Preserve the image's CUDA/PyTorch stack.
python -m pip freeze | grep -Ei '^(torch|torchvision|torchaudio|numpy)==' > /tmp/calibre-pulid-constraints.txt
timeout 420 python -m pip install --disable-pip-version-check --only-binary=insightface -c /tmp/calibre-pulid-constraints.txt 'cython==3.1.2' 'facexlib==0.3.0' 'insightface==1.0.1' 'onnxruntime==1.22.1' 'ftfy==6.3.1' 'timm==1.0.22'
timeout 420 python -m pip install --disable-pip-version-check --no-deps 'facenet-pytorch==2.6.0'
stage=import-check
python - <<'PY'
import torch, torchvision, numpy, cv2, facexlib, insightface, onnxruntime, facenet_pytorch, timm
from insightface.utils import face_align
from insightface.utils.download import download_file
from insightface.utils.storage import BASE_REPO_URL
from insightface.app import FaceAnalysis
print('PuLID dependency imports passed:', torch.__version__, torchvision.__version__, numpy.__version__, flush=True)
PY
stage=weight-download
fetch_verified() {
  local path="$1" url="$2" hash="$3"
  mkdir -p "$(dirname "$path")"
  if [ -s "$path" ] && printf '%s  %s\n' "$hash" "$path" | sha256sum -c --status; then return; fi
  local tmp="$path.part"
  echo "PuLID startup: fetching $(basename "$path")"
  timeout 600 wget --no-verbose --tries=3 --timeout=30 -O "$tmp" "$url"
  printf '%s  %s\n' "$hash" "$tmp" | sha256sum -c -
  mv "$tmp" "$path"
}
fetch_verified models/pulid/pulid_flux_v0.9.1.safetensors https://huggingface.co/guozinan/PuLID/resolve/ea0b0cb11f2a62564f5d963197b642514dcec524/pulid_flux_v0.9.1.safetensors 92c41c3af322b02e58e1b32842e4601e08c8f16ec1fe80089dbe957df510f51d &
p=$!
fetch_verified models/clip/EVA02_CLIP_L_336_psz14_s6B.pt https://huggingface.co/QuanSun/EVA-CLIP/resolve/11afd202f2ae80869d6cef18b1ec775e79bd8d12/EVA02_CLIP_L_336_psz14_s6B.pt 84c3a17a228c567a155259b2245b0b59072bf7da510260a0a02ec54de6d50b05 &
q=$!
stage=pulid-weight
wait "$p"
stage=eva-weight
wait "$q"
echo "Calibre PuLID evaluation dependencies installed"
exec /start.sh
