-- Fab Hub · Web-to-APK Builder schema (Phase 2/4)
-- Run in the Supabase SQL editor. The worker uses the service role key and
-- bypasses RLS; the browser only ever touches its own rows.

create table if not exists public.apk_builds (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null,
  app_name          text not null,
  package_id        text not null,
  source_type       text not null check (source_type in ('url','files')),
  source_url        text,
  source_path       text,               -- storage object for uploaded .zip
  source_filename   text,
  app_icon_url      text,
  version_name      text not null default '1.0.0',
  version_code      integer not null default 1 check (version_code > 0),
  config            jsonb not null default '{}'::jsonb,
  build_status      text not null default 'queued'
                    check (build_status in ('queued','building','completed','failed')),
  build_stage       text,
  build_progress    integer not null default 0 check (build_progress between 0 and 100),
  build_log         text,
  storage_path      text,               -- storage object for the signed .apk
  apk_size          bigint,
  signing_fingerprint text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  dispatched_at     timestamptz,
  completed_at      timestamptz,
  expires_at        timestamptz
);

-- Keep existing installations compatible with the API's build insert payload.
alter table public.apk_builds
  add column if not exists app_icon_url text,
  add column if not exists version_name text not null default '1.0.0',
  add column if not exists version_code integer not null default 1,
  add column if not exists dispatched_at timestamptz;

create index if not exists apk_builds_queue_idx on public.apk_builds (build_status, created_at);
create index if not exists apk_builds_user_idx on public.apk_builds (user_id, created_at desc);

-- Append-only build log: the worker PATCHes { build_log: "<new line>" }.
create or replace function public.apk_builds_append_log()
returns trigger language plpgsql as $$
begin
  if new.build_log is distinct from old.build_log and new.build_log is not null then
    new.build_log := coalesce(old.build_log, '') || E'\n' || new.build_log;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists apk_builds_log_trg on public.apk_builds;
create trigger apk_builds_log_trg before update on public.apk_builds
for each row execute function public.apk_builds_append_log();

alter table public.apk_builds enable row level security;

drop policy if exists "own rows select" on public.apk_builds;
create policy "own rows select" on public.apk_builds
  for select using (auth.uid() = user_id);
drop policy if exists "own rows insert" on public.apk_builds;
create policy "own rows insert" on public.apk_builds
  for insert with check (auth.uid() = user_id);
drop policy if exists "own rows delete" on public.apk_builds;
create policy "own rows delete" on public.apk_builds
  for delete using (auth.uid() = user_id);
-- No update policy: status/progress are written by the worker (service role).

-- Private storage bucket for source zips and signed APKs.
insert into storage.buckets (id, name, public)
values ('apk-builds', 'apk-builds', false)
on conflict (id) do nothing;

drop policy if exists "own apk objects" on storage.objects;
create policy "own apk objects" on storage.objects
  for all using (bucket_id = 'apk-builds' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'apk-builds' and (storage.foldername(name))[1] = auth.uid()::text);
