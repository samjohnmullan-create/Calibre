#!/bin/bash
set -euo pipefail
# Isolated research evaluation; do not run on production Spark.
export PATH="/opt/venv/bin:$PATH"
cd /comfyui
test -s models/unet/flux1-dev.safetensors
node=custom_nodes/ComfyUI_PuLID_Flux_ll
revision=7c7362b806c2c0f4bde8742ada9e7cb05b44d249
if [ ! -d "$node/.git" ]; then
  git clone --no-checkout https://github.com/lldacing/ComfyUI_PuLID_Flux_ll.git "$node"
fi
git -C "$node" fetch --depth=1 origin "$revision"
git -C "$node" checkout --detach "$revision"
# Preserve the image's CUDA/PyTorch stack.
python -m pip freeze | grep -Ei '^(torch|torchvision|torchaudio|numpy)==' > /tmp/calibre-pulid-constraints.txt
python -m pip install --disable-pip-version-check -c /tmp/calibre-pulid-constraints.txt 'cython==3.1.2' 'facexlib==0.3.0' 'insightface==0.7.3' 'onnxruntime==1.22.1' 'ftfy==6.3.1' 'timm==1.0.22'
python -m pip install --disable-pip-version-check --no-deps 'facenet-pytorch==2.6.0'
fetch_verified() {
  local path="$1" url="$2" hash="$3"
  mkdir -p "$(dirname "$path")"
  if [ -s "$path" ] && printf '%s  %s\n' "$hash" "$path" | sha256sum -c --status; then return; fi
  local tmp="$path.part"
  timeout 600 wget -q --tries=3 --timeout=30 -O "$tmp" "$url"
  printf '%s  %s\n' "$hash" "$tmp" | sha256sum -c -
  mv "$tmp" "$path"
}
fetch_verified models/pulid/pulid_flux_v0.9.1.safetensors https://huggingface.co/guozinan/PuLID/resolve/ea0b0cb11f2a62564f5d963197b642514dcec524/pulid_flux_v0.9.1.safetensors 92c41c3af322b02e58e1b32842e4601e08c8f16ec1fe80089dbe957df510f51d &
p=$!
fetch_verified models/clip/EVA02_CLIP_L_336_psz14_s6B.pt https://huggingface.co/QuanSun/EVA-CLIP/resolve/11afd202f2ae80869d6cef18b1ec775e79bd8d12/EVA02_CLIP_L_336_psz14_s6B.pt 84c3a17a228c567a155259b2245b0b59072bf7da510260a0a02ec54de6d50b05 &
q=$!
wait "$p"
wait "$q"
echo "Calibre PuLID evaluation dependencies installed"
exec /start.sh
