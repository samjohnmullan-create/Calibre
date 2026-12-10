# Named Atlas region generation reliability

The planner now uses integer points in a 0–1000 coordinate frame built from the reviewed parent continent's accepted coastline. Land/subsurface requests see only their assigned landmass outlines; marine requests retain a whole-world frame. Server-side exact clipping, parent checks and approval remain unchanged. The compact schema bounds batches to 8 targets (4 by default) and 24 vertices, uses shorter explanations and a bounded reasoning setting. Existing saved proposals and coastline data are not rewritten. The editor reports when the world has no principal region lore rather than confusing kingdoms with physical regions.

Regression tests cover frame transformation, marine scope and output validation. No paid live-provider calls were performed.
