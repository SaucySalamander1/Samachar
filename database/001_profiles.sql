-- RECORD ONLY: this has already been applied in Supabase. Do not run it again.
-- 001_profiles.sql: turns on PostGIS and creates the profiles table (M1 accounts).

create extension if not exists postgis with schema extensions;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null check (char_length(nickname) between 3 and 30),
  home_area text,
  trust_level text not null default 'newcomer'
    check (trust_level in ('newcomer','trusted_neighbour','community_helper')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Signed-in users can read profiles"
  on public.profiles for select to authenticated using (true);

create policy "Users can insert own profile"
  on public.profiles for insert to authenticated
  with check (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);

revoke insert, update on public.profiles from authenticated;
grant insert (id, nickname, home_area) on public.profiles to authenticated;
grant update (nickname, home_area) on public.profiles to authenticated;
