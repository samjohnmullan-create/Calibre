# Atlas — planetary circulation diagnostics

The guided climate workflow now has an optional Circulation tab. Imported full-world globes with accepted coastlines expose the same panel. Pressure/wind and ocean current maps share the same permanent geometry. Switch from annual belt positions to one of twelve orbital steps using the saved axial tilt (or an explicitly labelled Earth-like assumption).

- Relative pressure belts and smooth trade wind/westerly/polar easterly directions. Seasonal migration of latitude belts; authored wind override changes displayed wind arrows, not the gyre approximation.
- Approximate subtropical and subpolar surface gyres. Shared streamfunction vertices produce balanced discrete face fluxes; coastline and polar boundaries are impermeable, longitude is periodic, and freshwater lakes are excluded using the original land outline. No ocean currents through continents. This is a dimensionless kinematic field, not a pressure-driven or momentum-conserving ocean simulation.
- Bounded upwind advection of a latitude temperature proxy produces warm/cold heat-transport tendencies, not measured SST. No transport speeds, tides, salinity, depth, rotating fluid dynamics or actual weather forecasts. Arrows are relative strength.
- No modification of saved annual climate, seasonal rainfall, sea ice, hydrology, biomes, artwork, borders or lore. Existing world maps without accepted coastlines do not receive fabricated current overlays. No database migration or paid request. The globe tool presents a flat diagnostic chart beside the globe, not a new spherical shader surface.

Qualitative Earth-like reference: NOAA Global Atmospheric Circulations (https://www.noaa.gov/jetstream/global/global-atmospheric-circulations) and NOAA Boundary Currents (https://oceanservice.noaa.gov/education/tutorial_currents/04currents3.html). These motivate the broad belts/gyres, not numerical calibration.

Tests cover pressure bands, seasonal shift, forced wind, no land-crossing flux, discrete balance, wrap, bounded map edges, isolated water, finite heat and all-land grids. Authenticated desktop/mobile visual tests remain necessary. Next: climate review with explicitly approved feedback of ocean heat and atmospheric moisture, then seasonal snow/ice and runoff, calendar alignment and cross-studio access.
