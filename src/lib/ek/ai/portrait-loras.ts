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
  {
    "family": "sdxl",
    "id": "photoreal",
    "label": "Photorealistic slider",
    "file": "spark-photoreal.safetensors",
    "trigger": "",
    "strength": 0.65,
    "category": "General",
    "source": "https://huggingface.co/ostris/photorealistic-slider-sdxl-lora",
    "url": "https://huggingface.co/ostris/photorealistic-slider-sdxl-lora/resolve/07ca23b849863eb4cba0c1d4d4a40ae5d3ebc103/sdxl_photorealistic_slider_v1-0.safetensors",
    "sha256": "2764f1f25ee63df2ad7685b73572fce19593086b967a67c61e75ff6353746224",
    "license": "other (publisher license field; check HF)"
  },
  {
    "family": "sdxl",
    "id": "sharp-focus",
    "label": "Sharp focus",
    "file": "spark-sharp-focus.safetensors",
    "trigger": "sharp focus",
    "strength": 0.65,
    "category": "General",
    "source": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.sharp-focus",
    "url": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.sharp-focus/resolve/5f4d1339010cfd32f7c7a87b514d8ae745d2650d/sharp%20focus.safetensors",
    "sha256": "59ac81f6e61a16ea3875f680b78943cfdcf17e43bd25e7e0ec571ed78b6caf5c",
    "license": "MIT (publisher metadata)"
  },
  {
    "family": "sdxl",
    "id": "looking-at-viewer",
    "label": "Looking at viewer",
    "file": "spark-looking-at-viewer.safetensors",
    "trigger": "looking at viewer",
    "strength": 0.6,
    "category": "General",
    "source": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.looking-at-viewer",
    "url": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.looking-at-viewer/resolve/c6a7411a0a94c80ba013ebc17718c8a4b325d12d/looking%20at%20viewer.safetensors",
    "sha256": "b0f2bc8342b4aad13ce4df863308881128428ab40f48fb05d10af8b3d2d9ed70",
    "license": "MIT (publisher metadata)"
  },
  {
    "family": "sdxl",
    "id": "view-from-behind",
    "label": "View from behind",
    "file": "spark-view-from-behind.safetensors",
    "trigger": "view from behind",
    "strength": 0.6,
    "category": "General",
    "source": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.view-from-behind",
    "url": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.view-from-behind/resolve/b61b433a27434d3383fac6fd990e57c164ccc400/view%20from%20behind.safetensors",
    "sha256": "705d9c12b560d3b2ed93b5aae9f4500a4446301578f246d2483e844aec75c65c",
    "license": "MIT (publisher metadata)"
  },
  {
    "family": "sdxl",
    "id": "confident-pose",
    "label": "Confident pose",
    "file": "spark-confident-pose.safetensors",
    "trigger": "striking a confident pose",
    "strength": 0.6,
    "category": "General",
    "source": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.striking-a-confident-pose",
    "url": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.striking-a-confident-pose/resolve/f34b3b87dd3975cb7b37af316563cb89baba518c/striking%20a%20confident%20pose.safetensors",
    "sha256": "d678f85b45e38125ba53dcfa3a2440bbd12bcff18258fe9b476849921d4a99d5",
    "license": "MIT (publisher metadata)"
  },
  {
    "family": "sdxl",
    "id": "sexy",
    "label": "Sensual styling",
    "file": "spark-sexy.safetensors",
    "trigger": "sexy",
    "strength": 0.6,
    "category": "Mature themes",
    "source": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.sexy",
    "url": "https://huggingface.co/ntc-ai/SDXL-LoRA-slider.sexy/resolve/7f4b160b13e1a7188041862e1ecfbece657bc3fa/sexy.safetensors",
    "sha256": "8eeae31fc3be8c7012d1cea6147a42f2ee376dea30e31e3bc1364168ddf781f2",
    "license": "MIT (publisher metadata)"
  },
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
  },
  // Qwen Image Edit 2509 (family "qwen"). Chained after the baked Lightning 4-step LoRA by buildQwenEditWorkflow.
  // Pinned HF revisions; sha256 is the HF LFS hash (x-linked-etag), verified 2026-11-29. Worker: ops/runpod/qwen-edit-start.sh.
  {
    // Trained on Qwen-Image-Edit-2509; card recommends strength 1-1.5 (UI max 1).
    "family": "qwen",
    "id": "qwen-skin-detail",
    "label": "Qwen Natural skin detail",
    "file": "spark-qwen-skin.safetensors",
    "trigger": "make the subjects skin details more prominent and natural",
    "strength": 1,
    "category": "General",
    "source": "https://huggingface.co/tlennon-ie/qwen-edit-skin",
    "url": "https://huggingface.co/tlennon-ie/qwen-edit-skin/resolve/60fb653d46045074449f45068d91ce27f11eb1ca/qwen-edit-skin.safetensors",
    "sha256": "e4efd5ee1e5555eb438c214aa0ee6009f0215f13dbe817128615909871eed4b1",
    "license": "Apache-2.0"
  },
  {
    // "Qwen-Image NSFW" v0.3 BETA by sweetmax797 (Civitai 1896397), mirrored as wiikoo/Qwen-lora-nsfw loras/Qwen-NSFW-Beta4.safetensors.
    // Card: base model "Qwen" (Qwen-Image), realistic-only adult dataset, no trigger word, weight 0.6-1.0, FP8 + Lightning recommended.
    // The card does not claim Qwen-Image-Edit-2509; the jt65/Onise "Qwen-Image-Edit-2509-LoRAs-Fast2" spaces load it on Edit 2509.
    // Picked over v0.4 (Beta5) because the author reports more overfitting / deformed anatomy in v0.4.
    "family": "qwen",
    "id": "qwen-nsfw-unlock",
    "label": "Qwen NSFW Unlock",
    "file": "spark-qwen-nsfw.safetensors",
    "trigger": "",
    "strength": 0.8,
    "category": "Mature themes",
    "source": "https://huggingface.co/wiikoo/Qwen-lora-nsfw (mirror of Civitai 1896397 v0.3 BETA)",
    "url": "https://huggingface.co/wiikoo/Qwen-lora-nsfw/resolve/6b01c0a1a863b6641fe274d2ef85dc6eb07958f5/loras/Qwen-NSFW-Beta4.safetensors",
    "sha256": "ddfa427e14f7637fc38a555265dcb60a85e0f7975eded6ed3443f9ec029551ee",
    "license": "Apache-2.0 (mirror metadata); check Civitai"
  }
] as const;
export type PortraitLoraId = typeof portraitLoras[number]["id"];
export type PortraitLoraSelection = { id: PortraitLoraId; strength: number };
export const MAX_PORTRAIT_LORAS = 3;

export const lorasForFamily = (family: string) => portraitLoras.filter(l => l.family === family);
