# PuLID-FLUX evaluation (not deployed)

This isolated ComfyUI API graph tests fictional adult character identity in a new scene and outfit. No optional content adapters are included. It is not referenced by production routes.

Candidate implementation: lldacing/ComfyUI_PuLID_Flux_ll (inspect and pin reviewed revision before installing). The graph uses the FaceNet loader on CPU and PuLID-FLUX v0.9.1. Node schemas were checked against the upstream source. The FaceNet embedding space is not the original InsightFace embedding space, so actual likeness must be evaluated, not assumed.

Before running: establish permitted rights for FLUX.1-dev self-hosted inference and every model weight (including FaceNet pretrained weights, EVA and any auxiliary face models); review dependencies and pin revisions and hashes; use an isolated environment with a synthetic fictional adult reference photograph. Do not install into the working production worker until dependency, licensing, memory, and image quality checks pass.

Compare same prompt, seed and sampling settings with no reference, Redux, and PuLID; test 3 seeds, close-up and full body, human-like and non-human characters. Review facial similarity, preservation of distinctive features, requested clothing, pose, artifact rate, queue delay, execution time and memory. No automatic fallback or silent identity-conditioning failure.

Acceptance: visible and repeatable identity improvement with tolerable cost and no regression to existing FLUX generation. Keep Redux for general visual inspiration, Qwen for edits, and gate PuLID until verified.