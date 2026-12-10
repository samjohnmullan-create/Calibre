-- Additive: canonical artwork and all existing physical sidecars remain untouched.
alter table public.maps add column if not exists visual_artwork jsonb;
alter table public.chapters add column if not exists journey_plan jsonb;
comment on column public.maps.visual_artwork is 'Reviewed visual-only artwork revisions; image_path remains the authoritative physical reference.';
comment on column public.chapters.journey_plan is 'Author-reviewed chapter-relative travel plans; not automatic lore or timeline events.';
