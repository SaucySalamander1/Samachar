-- RECORD ONLY: this has already been applied in Supabase. Do not run it again.
-- 006_photos.sql: photo support (M3): a column, a private storage bucket, and the feed function with photos.

alter table public.posts add column media_path text;
grant insert (media_path) on public.posts to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-media', 'post-media', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "Signed-in users can upload photos"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'post-media');

create policy "Signed-in users can view photos"
  on storage.objects for select to authenticated
  using (bucket_id = 'post-media');

drop function public.nearby_posts(double precision, double precision, integer);

create function public.nearby_posts(
  user_lat double precision,
  user_lng double precision,
  radius_m integer default 5000
)
returns table (
  id uuid,
  post_type text,
  category text,
  body text,
  area_label text,
  status text,
  created_at timestamptz,
  distance_m double precision,
  author_nickname text,
  media_path text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id, p.post_type, p.category, p.body, p.area_label, p.status, p.created_at,
    extensions.st_distance(p.location, pt.g) as distance_m,
    case when p.is_anonymous then null else pr.nickname end as author_nickname,
    p.media_path
  from public.posts p
  join public.profiles pr on pr.id = p.author_id
  cross join (
    select extensions.st_setsrid(extensions.st_makepoint(user_lng, user_lat), 4326)::extensions.geography as g
  ) pt
  where p.status in ('unconfirmed', 'confirmed', 'resolved')
    and extensions.st_dwithin(p.location, pt.g, least(radius_m, 20000))
  order by p.created_at desc
  limit 50;
$$;

revoke all on function public.nearby_posts(double precision, double precision, integer) from public, anon;
grant execute on function public.nearby_posts(double precision, double precision, integer) to authenticated;
