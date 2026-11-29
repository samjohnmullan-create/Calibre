// Curated, opt-in architecture-specific adapters. All weights must be verified in a worker smoke test.
export const portraitLoras = [
  {
    "family": "sdxl",
    "id": "detail",
    "label": "Fine detail",
    "file": "spark-detail.safetensors",
    "trigger": "extremely detailed",
    "strength": 0.65,
    "category": "General",
    "source": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.extremely-detailed",
    "url": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.extremely-detailed/resolve/main/extremely%20detailed.safetensors",
    "license": "MIT (publisher metadata)"
  },
  {
    "family": "sdxl",
    "id": "lighting",
    "label": "Cinematic lighting",
    "file": "spark-lighting.safetensors",
    "trigger": "cinematic lighting",
    "strength": 0.65,
    "category": "General",
    "source": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.cinematic-lighting",
    "url": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.cinematic-lighting/resolve/main/cinematic%20lighting.safetensors",
    "license": "MIT (publisher metadata)"
  },
  {
    "family": "sdxl",
    "id": "fantasy",
    "label": "Fantasy character styling",
    "file": "spark-fantasy.safetensors",
    "trigger": "fantasy",
    "strength": 0.6,
    "category": "General",
    "source": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.fantasy",
    "url": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.fantasy/resolve/main/fantasy.safetensors",
    "license": "MIT (publisher metadata)"
  },
  {
    "family": "sdxl",
    "id": "anatomy",
    "label": "Dynamic anatomy",
    "file": "spark-anatomy.safetensors",
    "trigger": "dynamic anatomy",
    "strength": 0.55,
    "category": "General",
    "source": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.dynamic-anatomy",
    "url": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.dynamic-anatomy/resolve/main/dynamic%20anatomy.safetensors",
    "license": "MIT (publisher metadata)"
  },
  {
    "family": "sdxl",
    "id": "costume",
    "label": "Costume styling",
    "file": "spark-costume.safetensors",
    "trigger": "cosplay outfit",
    "strength": 0.55,
    "category": "General",
    "source": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.cosplay-outfit",
    "url": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.cosplay-outfit/resolve/main/cosplay%20outfit.safetensors",
    "license": "MIT (publisher metadata)"
  },
  {
    "family": "sdxl",
    "id": "horror",
    "label": "Cosmic horror",
    "file": "spark-horror.safetensors",
    "trigger": "cosmic horror",
    "strength": 0.55,
    "category": "Mature themes",
    "source": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.cosmic-horror",
    "url": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.cosmic-horror/resolve/main/cosmic%20horror.safetensors",
    "license": "MIT (publisher metadata)"
  },
  {
    "family": "sdxl",
    "id": "figure",
    "label": "Fine-art figure proportions",
    "file": "spark-figure.safetensors",
    "trigger": "",
    "strength": 0.65,
    "category": "Mature themes",
    "source": "https://huggingface.co/NicoEmb/BodyEnhancement-LoRAs",
    "url": "https://huggingface.co/NicoEmb/BodyEnhancement-LoRAs/resolve/main/10mb_bodyproportion.safetensors",
    "license": "CreativeML OpenRAIL-M; publisher usage terms apply"
  },
  { family: "flux", id: "flux-realism", label: "FLUX Natural realism", file: "spark-flux-realism.safetensors", trigger: "", strength: 0.65, category: "General", source: "https://huggingface.co/hugovntr/flux-schnell-realism", url: "https://huggingface.co/hugovntr/flux-schnell-realism/resolve/d0e607fc454a61a99d593e9e99d475bd5866b816/schnell-realism_v2.3.safetensors", license: "Apache-2.0" },
  {"family":"sdxl","id":"chiaroscuro","label":"Fine-art chiaroscuro","file":"spark-chiaroscuro.safetensors","trigger":"Chiaroscuro","strength":0.65,"category":"Mature themes","source":"https://huggingface.co/ntc-ai/SDXL-LoRA-slider.Chiaroscuro","url":"https://huggingface.co/ntc-ai/SDXL-LoRA-slider.Chiaroscuro/resolve/115d4a4811f060bb4f26ee7760e011e4bb8b5a2a/Chiaroscuro.safetensors","license":"MIT (publisher metadata)"},
  {"family":"sdxl","id":"editorial","label":"Editorial fashion photography","file":"spark-editorial.safetensors","trigger":"stylish photoshoot","strength":0.6,"category":"General","source":"https://huggingface.co/ntc-ai/SDXL-LoRA-slider.stylish-photoshoot","url":"https://huggingface.co/ntc-ai/SDXL-LoRA-slider.stylish-photoshoot/resolve/aa496a8/stylish%20photoshoot.safetensors","license":"MIT (publisher metadata)"},
  {"family":"flux","id":"flux-historic","label":"Historic colour photography","file":"spark-flux-historic.safetensors","trigger":"HST style autochrome photograph","strength":0.6,"category":"General","source":"https://huggingface.co/AlekseyCalvin/historic_color_schnell","url":"https://huggingface.co/AlekseyCalvin/historic_color_schnell/resolve/909a072cf36e4750bf878c37a1b602d6cd9c344d/HST_Color_Schnell.safetensors","license":"Apache-2.0"},
  {
    "family": "flux",
    "id": "flux-nsfw-unlock",
    "label": "FLUX NSFW Unlock",
    "file": "aidmaNSFWunlock.safetensors",
    "trigger": "aidmaNSFWunlock",
    "strength": 0.7,
    "category": "Mature themes",
    "source": "Civitai aidmaNSFWunlock",
    // Civitai API download for v0.2 (models/780667) returned 401 without CIVITAI_API_TOKEN. This public HF copy has the same SHA256 as Civitai's published file, so the worker does not need a Civitai token for the current URL.
    "url": "https://huggingface.co/Drockdgd/aidmaNSFWunlock-FLUX-V0.2/resolve/d9ddca975cc1cc5411d836a772948cdfaffd7b4f/aidmaNSFWunlock-FLUX-V0.2.safetensors",
    "sha256": "7d3408f4a7b7890f470c1cce7f7255b6d8e03ea770a2829066c1ce41145562ec",
    "license": "check Civitai"
  },
  {
    "family": "flux",
    "id": "flux-lustly-uncensored",
    "label": "Lustly Uncensored",
    "file": "lustly-uncensored-v1.safetensors",
    "trigger": "",
    "strength": 0.8,
    "category": "Mature themes",
    "source": "Lustly.ai",
    "url": "https://huggingface.co/lustlyai/Flux_Lustly.ai_Uncensored_nsfw_v1/resolve/f3d088d9b3ecbcb7fd24dac5154b7d8391fbd309/flux_lustly-ai_v1.safetensors",
    "sha256": "b1470828b182a72ac2c1b75eed8f20b21a096555bf3a6cdac29f5ed530ca5ebe",
    "license": "OpenRAIL-M or as stated"
  },
  {
    "family": "flux",
    "id": "flux-uncensored-v2",
    "label": "FLUX Uncensored V2",
    "file": "flux-uncensored-v2.safetensors",
    "trigger": "nsfw, nude",
    "strength": 0.75,
    "category": "Mature themes",
    "source": "enhanceaiteam / community",
    // Canonical kenerateai/Flux-Uncensored-V2/resolve/main/lora.safetensors returns 401 without HF_TOKEN.
    // Public copy below is the same byte size (687476088) and a valid safetensors; worker still sends HF_TOKEN when set.
    "url": "https://huggingface.co/longlong1988/Flux-Uncensored-V2/resolve/ace06ccd7b358989198482e4cfba1d497f1e709e/lora.safetensors",
    "sha256": "5266abdf521187efbb37f93f3c0f583e576056daf9bc689d9e49e8cf76f28068",
    "license": "check HF"
  }
] as const;
export type PortraitLoraId = typeof portraitLoras[number]["id"];
export type PortraitLoraSelection = { id: PortraitLoraId; strength: number };
export const MAX_PORTRAIT_LORAS = 3;

export const lorasForFamily = (family: string) => portraitLoras.filter(l => l.family === family);
