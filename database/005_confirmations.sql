-- RECORD ONLY: this has already been applied in Supabase. Do not run it again.
-- 005_confirmations.sql: the "I see this too" rules, enforced on the server (M4).

create table public.post_confirmations (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

alter table public.post_confirmations enable row level security;
revoke all on public.post_confirmations from anon, authenticated;

create or replace function public.confirm_post(
  p_post_id uuid,
  user_lat double precision,
  user_lng double precision
)
returns table (confirmations integer, post_status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  p record;
  n integer;
  inserted integer;
begin
  if uid is null then raise exception 'Sign in first'; end if;

  select id, author_id, status, location into p
  from public.posts where id = p_post_id;

  if not found or p.status not in ('unconfirmed', 'confirmed') then
    raise exception 'Post not available';
  end if;
  if p.author_id = uid then
    raise exception 'You cannot confirm your own post';
  end if;
  if not extensions.st_dwithin(
    p.location,
    extensions.st_setsrid(extensions.st_makepoint(user_lng, user_lat), 4326)::extensions.geography,
    500
  ) then
    raise exception 'You must be near the spot to confirm';
  end if;

  insert into public.post_confirmations (post_id, user_id)
  values (p_post_id, uid) on conflict do nothing;
  get diagnostics inserted = row_count;
  if inserted = 0 then raise exception 'You already confirmed this post'; end if;

  select count(*) into n from public.post_confirmations where post_id = p_post_id;

  if n >= 2 and p.status = 'unconfirmed' then
    update public.posts set status = 'confirmed' where id = p_post_id;
    return query select n, 'confirmed'::text;
  else
    return query select n, p.status;
  end if;
end;
$$;

revoke all on function public.confirm_post(uuid, double precision, double precision) from public, anon;
grant execute on function public.confirm_post(uuid, double precision, double precision) to authenticated;
