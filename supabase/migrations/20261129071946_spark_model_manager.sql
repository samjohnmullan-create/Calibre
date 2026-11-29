create table public.spark_lora_settings (id text primary key check(length(id) between 1 and 80),enabled boolean not null default true,strength numeric not null check(strength between 0.1 and 1),updated_at timestamptz not null default now());
alter table public.spark_lora_settings enable row level security;
revoke all on public.spark_lora_settings from public,anon,authenticated;
grant select,insert,update,delete on public.spark_lora_settings to service_role;
create table public.spark_lora_candidates(id uuid primary key default gen_random_uuid(),label text not null check(length(label) between 1 and 120),source_url text not null check(length(source_url)<=1000),family text not null check(family in ('sdxl','flux','qwen')),notes text not null default '' check(length(notes)<=1000),created_at timestamptz not null default now());
alter table public.spark_lora_candidates enable row level security;
revoke all on public.spark_lora_candidates from public,anon,authenticated;
grant select,insert,delete on public.spark_lora_candidates to service_role;