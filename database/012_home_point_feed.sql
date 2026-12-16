-- 1. A home point on each profile. Other users cannot read it: only the server can.
alter table public.profiles add column home_location extensions.geography(Point, 4326);
revoke select on public.profiles from authenticated;
grant select (id, nickname, home_area, trust_level, created_at) on public.profiles to authenticated;

-- 2. Save your own home point, rounded to about 1 km so a doorstep is never stored.
create or replace function public.set_home_area(
  p_lat double precision,
  p_lng double precision,
  p_label text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if p_lat is null or p_lng is null
     or p_lat not between 20.5 and 26.8 or p_lng not between 87.9 and 92.8 then
    raise exception 'That location is outside Bangladesh';
  end if;

  update public.profiles
  set home_location = extensions.st_setsrid(
        extensions.st_makepoint(
          round(p_lng::numeric, 2)::double precision,
          round(p_lat::numeric, 2)::double precision
        ), 4326)::extensions.geography,
      home_area = coalesce(nullif(btrim(p_label), ''), home_area)
  where id = uid;

  if not found then raise exception 'Create a profile first'; end if;
end;
$$;

-- 3. Does this user have a home point yet?
create or replace function public.has_home_point()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select home_location is not null from public.profiles where id = auth.uid()),
    false
  );
$$;

-- 4. The feed function, now with: start from home or from here, no distance limit (0),
--    sorting (new or near), and paging (offset).
drop function if exists public.nearby_posts(double precision, double precision, integer);
drop function if exists public.nearby_posts(double precision, double precision, integer, text[]);

create function public.nearby_posts(
  user_lat double precision,
  user_lng double precision,
  radius_m integer default 5000,
  p_types text[] default null,
  p_origin text default 'here',
  p_sort text default 'new',
  p_offset integer default 0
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
  media_path text,
  job_title text,
  job_pay text,
  job_apply text,
  job_kind text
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
    p.media_path, p.job_title, p.job_pay, p.job_apply, p.job_kind
  from public.posts p
  join public.profiles pr on pr.id = p.author_id
  cross join (
    select case
      when p_origin = 'home' then coalesce(
        (select h.home_location from public.profiles h where h.id = auth.uid()),
        extensions.st_setsrid(extensions.st_makepoint(user_lng, user_lat), 4326)::extensions.geography
      )
      else extensions.st_setsrid(extensions.st_makepoint(user_lng, user_lat), 4326)::extensions.geography
    end as g
  ) pt
  where p.status in ('unconfirmed', 'confirmed', 'resolved')
    and (p_types is null or p.post_type = any (p_types))
    and (radius_m <= 0 or extensions.st_dwithin(p.location, pt.g, least(radius_m, 20000)))
  order by
    (case when p_sort = 'near' then extensions.st_distance(p.location, pt.g) end) asc nulls last,
    p.created_at desc
  limit 50 offset greatest(p_offset, 0);
$$;

revoke all on function public.set_home_area(double precision, double precision, text) from public, anon;
revoke all on function public.has_home_point() from public, anon;
revoke all on function public.nearby_posts(double precision, double precision, integer, text[], text, text, integer) from public, anon;
grant execute on function public.set_home_area(double precision, double precision, text) to authenticated;
grant execute on function public.has_home_point() to authenticated;
grant execute on function public.nearby_posts(double precision, double precision, integer, text[], text, text, integer) to authenticated;

notify pgrst, 'reload schema';