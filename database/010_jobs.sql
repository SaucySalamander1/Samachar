alter table public.posts
  add column job_title text check (job_title is null or char_length(job_title) between 3 and 80),
  add column job_pay text check (job_pay is null or char_length(job_pay) <= 60),
  add column job_apply text check (job_apply is null or char_length(job_apply) <= 200),
  add column job_kind text check (job_kind is null or job_kind in ('full_time','part_time','one_day','volunteer'));

-- Job fields may only be used on job posts.
alter table public.posts add constraint job_fields_only_for_jobs
  check (post_type = 'opportunity'
         or (job_title is null and job_pay is null and job_apply is null and job_kind is null));

grant insert (job_title, job_pay, job_apply, job_kind) on public.posts to authenticated;

-- First layer against job scams: refuse job posts that ask for money or payment details.
create or replace function public.check_job_post()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  t text;
begin
  if new.post_type = 'opportunity' then
    t := lower(
      coalesce(new.body, '') || ' ' || coalesce(new.job_title, '') || ' ' ||
      coalesce(new.job_pay, '') || ' ' || coalesce(new.job_apply, '')
    );
    if t ~* '(advance (fee|payment|money)|registration fee|processing fee|security deposit|send money|pay first|bkash|nagad|rocket|অগ্রিম|এডভান্স|বিকাশ|নগদ)' then
      raise exception 'Job posts cannot ask for money or payment details';
    end if;
  end if;
  return new;
end;
$$;

create trigger posts_check_job
  before insert on public.posts
  for each row execute function public.check_job_post();

-- The feed function now also returns the job fields.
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
    select extensions.st_setsrid(extensions.st_makepoint(user_lng, user_lat), 4326)::extensions.geography as g
  ) pt
  where p.status in ('unconfirmed', 'confirmed', 'resolved')
    and extensions.st_dwithin(p.location, pt.g, least(radius_m, 20000))
  order by p.created_at desc
  limit 50;
$$;

revoke all on function public.nearby_posts(double precision, double precision, integer) from public, anon;
grant execute on function public.nearby_posts(double precision, double precision, integer) to authenticated;