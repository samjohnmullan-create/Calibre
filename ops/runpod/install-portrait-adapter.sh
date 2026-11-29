#!/bin/bash
# Insert this setup fragment before the existing exec /start.sh in the character worker.
# Do not replace the live checkpoint loader or change worker scaling.
set -euo pipefail
export PATH="/opt/venv/bin:$PATH"
cd /comfyui
adapter=custom_nodes/ComfyUI_IPAdapter_plus
revision=a0f451a5113cf9becb0847b92884cb10cbdec0ef
if [ ! -d "$adapter/.git" ]; then
  git clone --no-checkout https://github.com/cubiq/ComfyUI_IPAdapter_plus.git "$adapter"
fi
git -C "$adapter" fetch --depth=1 origin "$revision"
git -C "$adapter" checkout --detach "$revision"
fetch_weight() {
  local path="$1" url="$2"
  if [ -s "$path" ]; then return; fi
  mkdir -p "$(dirname "$path")"
  timeout 1000 wget --no-verbose --tries=3 --timeout=30 --output-document="$path.part" "$url"
  test "$(wc -c < "$path.part")" -gt 100000000
  mv "$path.part" "$path"
}
fetch_weight models/clip_vision/CLIP-ViT-H-14-laion2B-s32B-b79K.safetensors https://huggingface.co/h94/IP-Adapter/resolve/main/models/image_encoder/model.safetensors &
vision=$!
fetch_weight models/ipadapter/ip-adapter-plus_sdxl_vit-h.safetensors https://huggingface.co/h94/IP-Adapter/resolve/main/sdxl_models/ip-adapter-plus_sdxl_vit-h.safetensors &
adapter_weights=$!
wait "$vision"
wait "$adapter_weights"
