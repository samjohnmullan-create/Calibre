create table public.spark_image_jobs (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null,
  entry_id uuid not null,
  model text not null,
  status text not null default 'submitting' check (status in ('submitting','queued','running','completed','failed','unknown')),
  provider_endpoint text not null,
  provider_job_id text unique,
  callback_hash text not null,
  coin_ledger_id uuid not null,
  result_path text,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.spark_image_jobs enable row level security;
revoke all on public.spark_image_jobs from public, anon, authenticated;
grant select, insert, update, delete on public.spark_image_jobs to service_role;
create index spark_image_jobs_owner_entry on public.spark_image_jobs(user_id,project_id,entry_id,created_at desc);
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('spark-job-results','spark-job-results',false,12582912,array['image/png'])
on conflict (id) do nothing;
