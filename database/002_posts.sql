-- RECORD ONLY: this has already been applied in Supabase. Do not run it again.
-- 002_posts.sql: creates the posts table (M2 location, M3 posting).

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  post_type text not null
    check (post_type in ('emergency','help_needed','opportunity','social_work','civic_issue')),
  category text,
  body text not null check (char_length(body) between 1 and 1000),
  location extensions.geography(Point, 4326) not null,
  area_label text,
  is_anonymous boolean not null default false,
  status text not null default 'pending_review'
    check (status in ('pending_review','unconfirmed','confirmed','resolved','removed')),
  created_at timestamptz not null default now()
);

create index posts_location_idx on public.posts using gist (location);
create index posts_created_idx on public.posts (created_at desc);

alter table public.posts enable row level security;

create policy "Signed-in users can read published posts"
  on public.posts for select to authenticated
  using (status in ('unconfirmed','confirmed','resolved'));

create policy "Verified users can create posts"
  on public.posts for insert to authenticated
  with check (auth.uid() = author_id and status = 'pending_review');

revoke select, insert, update, delete on public.posts from authenticated;
grant select (id, post_type, category, body, location, area_label, is_anonymous, status, created_at)
  on public.posts to authenticated;
grant insert (author_id, post_type, category, body, location, area_label, is_anonymous)
  on public.posts to authenticated;
