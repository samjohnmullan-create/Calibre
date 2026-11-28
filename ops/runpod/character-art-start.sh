#!/bin/bash
set -euo pipefail
export PATH="/opt/venv/bin:$PATH"
cd /comfyui
download() {
  local path="$1" url="$2"
  if [ -s "$path" ]; then return; fi
  mkdir -p "$(dirname "$path")"
  echo "Downloading $path"
  timeout 1000 wget --no-verbose --tries=4 --timeout=30 --output-document="$path.part" "$url"
  echo "Downloaded $path"
  mv "$path.part" "$path"
}
download models/checkpoints/RealVisXL_V5.0_fp16.safetensors https://huggingface.co/SG161222/RealVisXL_V5.0/resolve/0af77673ba36fae655d7547a39f0e876dafe8954/RealVisXL_V5.0_fp16.safetensors &
realvis=$!
download models/checkpoints/Illustrious-XL-v1.0.safetensors https://huggingface.co/OnomaAIResearch/Illustrious-XL-v1.0/resolve/main/Illustrious-XL-v1.0.safetensors &
illustration=$!
download models/controlnet/calibre-openpose-sdxl.safetensors https://huggingface.co/xinsir/controlnet-openpose-sdxl-1.0/resolve/25bcee1b31701ba33ae71483be955fb8a6284718/diffusion_pytorch_model.safetensors &
openpose=$!
download models/background_removal/birefnet.safetensors https://huggingface.co/Comfy-Org/BiRefNet/resolve/main/background_removal/birefnet.safetensors &
birefnet=$!
for pid in "$realvis" "$illustration" "$openpose" "$birefnet"; do wait "$pid"; done
python - <<'PY'
from pathlib import Path
from PIL import Image, ImageDraw

edges = [(1,2),(1,5),(2,3),(3,4),(5,6),(6,7),(1,8),(8,9),(9,10),(1,11),(11,12),(12,13),(1,0),(0,14),(14,16),(0,15),(15,17)]
colours = [(255,0,0),(255,85,0),(255,170,0),(255,255,0),(170,255,0),(85,255,0),(0,255,0),(0,255,85),(0,255,170),(0,255,255),(0,170,255),(0,85,255),(0,0,255),(85,0,255),(170,0,255),(255,0,255),(255,0,170)]
poses = {
 "neutral": [(50,17),(50,26),(41,28),(37,42),(35,56),(59,28),(63,42),(65,56),(44,51),(43,70),(42,89),(56,51),(57,70),(58,89),(48,16),(52,16),(46,17),(54,17)],
 "action": [(53,19),(49,28),(40,27),(31,35),(19,28),(58,29),(70,37),(78,26),(42,50),(31,66),(22,85),(53,54),(68,66),(76,86),(51,17),(55,18),(49,18),(57,20)]
}
root = Path("input")
root.mkdir(exist_ok=True)
for name, points in poses.items():
    for width, height in ((1024,1024),(832,1248),(1248,832)):
        image = Image.new("RGB", (width,height))
        draw = ImageDraw.Draw(image)
        scale = min(width,height) / 100
        coords = [(round((width - scale*100)/2 + x*scale),round(y*height/100)) for x,y in points]
        for (a,b), colour in zip(edges,colours):
            draw.line([coords[a],coords[b]], fill=colour, width=max(5, round(scale)))
        joint = max(3,round(scale/2))
        for (x,y), colour in zip(coords, colours + [colours[-1]]):
            draw.ellipse((x-joint,y-joint,x+joint,y+joint),fill=colour)
        image.save(root / f"calibre-pose-{name}-{width}x{height}.png")
PY
exec /start.sh
