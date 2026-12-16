# Satellite asset implementation

Satellite assets are photographic nadir cutouts, distinct from illustrated/angled stamps. Collection entries have stable IDs; the existing variant, rotation, scale, normalized-position, map camera and child-map projection contracts remain unchanged.

## First satellite landforms

28 locally bundled 288×288 alpha WebPs, four variations for each family: river deltas, salt basins, karst formations, volcanic fields, tidal flats, glacial landforms and erosion features. Two original atlases were generated as evenly spaced four-by-four sheets; four oblique coastal-cliff cutouts were rejected. Each cutout was sliced, padded, checked on an olive ground and encoded independently; all retain alpha. The catalogue supplies trusted descriptive labels for search, previews and generation guidance.

On first save each satellite family creates a named Natural geography overlay, e.g. `Satellite · River deltas`. It is reused on later saves, can be shown/hidden/locked independently, and is never substituted with an unrelated layer when locked. Existing stamps retain their old IDs and layers. Grouping by family avoids hundreds of individual layer controls on a large map. Each placement is still independently editable.

## Rendering and fidelity

- The map terrain, elevation and hydrology remain authoritative. A visual delta does not create a hydrological channel; a caldera image does not raise or lower elevation. Explicit sculpt and water tools do that.
- Keep all artwork in normalized ground coordinates, use map span and scale for real-world footprint guidance, and project through parent/child maps. Do not inverse-scale artwork as if it were UI pins.
- For subsequent production assets, prefer north-up nadir photographs with neutral colour/exposure, fine texture grain, similar lighting, feathered alpha and no surrounding rectangular background. Assign family, variant, biome/elevation setting and physical size range at ingestion; never infer new lore from pixels.
- Paint stamped clusters using deterministic world-coordinate spacing, seeded variants, density and jitter. Save the resulting placements or a deterministic stroke with its seed and asset version in the appropriate family layer; brush size, spacing and object size must be independent. Single significant landforms should use tap placement.
- Material textures are continuous land paint rather than stamps. Existing atlas-textures uses seam crossfade, fixed map-coordinate pattern scale and feather falloff. The next stage should mask per-material strokes by land, elevation, water, and layer visibility; preserve stroke ordering and legacy digests. Avoid introducing one layer per dab.
- Defer physical edits or new lore to explicit author actions. Later generation should read only visible trusted labels and fit the accepted geography; do not bake labels, invented settlements, or duplicate landforms into map imagery.

## Next asset sheets

Prioritize coastal shallows, tidal flats, rocky beaches, erosion gullies, glacial moraines, alpine scree, braided stream beds, peat moors, scrubland and volcanic/basalt soil. Use 4 variants per stamp family. Use representative seamless square swatches for paint materials and distinct physical scales for world, regional and local detail. Test on terrain material backgrounds and at several zoom levels before adding to the catalogue.
