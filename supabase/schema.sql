-- Run this once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Registered users live in Supabase Auth (Authentication -> Users). That IS your sign-up list.

create table if not exists public.scans (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  room        text,
  country     text,
  city        text,
  style       text,
  currency    text,
  budget_min  numeric,
  budget_max  numeric,
  result      jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists scans_user_time on public.scans (user_id, created_at desc);

alter table public.scans enable row level security;

-- Users can read only their own scans. Inserts come from the server (service role).
drop policy if exists "read own scans" on public.scans;
create policy "read own scans" on public.scans
  for select using (auth.uid() = user_id);

-- If you already ran the first version:
alter table public.scans add column if not exists country text;
alter table public.scans add column if not exists city text;

-- Guests who make an account after a scan can save that room themselves.
drop policy if exists "insert own scans" on public.scans;
create policy "insert own scans" on public.scans
  for insert with check (auth.uid() = user_id);

-- My rooms: small picture of each room, rename, and delete.
alter table public.scans add column if not exists thumb text;
drop policy if exists "update own scans" on public.scans;
create policy "update own scans" on public.scans
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "delete own scans" on public.scans;
create policy "delete own scans" on public.scans
  for delete using (auth.uid() = user_id);

-- ---------- 3D model cache (Tripo image-to-3D) ----------
-- One generated model per product, ever (product_key is stable across users).
-- Written ONLY by the server with the service role: RLS is on with no policies,
-- so anon and authenticated keys can do nothing here.
create table if not exists public.models3d (
  product_key text primary key,
  task_id     text,
  status      text not null default 'pending',
  glb_url     text,
  error       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.models3d enable row level security;

-- Public bucket for the generated GLB files (read by the browser, written by the server).
insert into storage.buckets (id, name, public)
values ('room-3d-models', 'room-3d-models', true)
on conflict (id) do nothing;

drop policy if exists "public read room-3d-models" on storage.objects;
create policy "public read room-3d-models" on storage.objects
  for select using (bucket_id = 'room-3d-models');
