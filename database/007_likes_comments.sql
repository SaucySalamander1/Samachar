-- RECORD ONLY: this has already been applied in Supabase. Do not run it again.
-- 007_likes_comments.sql: likes and comments, only reachable through four functions (M13/M6).

create table public.post_likes (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index post_comments_post_idx on public.post_comments (post_id, created_at);

alter table public.post_likes enable row level security;
alter table public.post_comments enable row level security;
revoke all on public.post_likes from anon, authenticated;
revoke all on public.post_comments from anon, authenticated;

create or replace function public.toggle_like(p_post_id uuid)
returns table (liked boolean, like_count integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  removed integer;
  n integer;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if not exists (
    select 1 from public.posts
    where id = p_post_id and status in ('unconfirmed', 'confirmed', 'resolved')
  ) then
    raise exception 'Post not available';
  end if;

  delete from public.post_likes where post_id = p_post_id and user_id = uid;
  get diagnostics removed = row_count;
  if removed = 0 then
    insert into public.post_likes (post_id, user_id) values (p_post_id, uid);
  end if;

  select count(*) into n from public.post_likes where post_id = p_post_id;
  return query select (removed = 0), n;
end;
$$;

create or replace function public.post_stats(p_post_id uuid)
returns table (like_count integer, comment_count integer, liked_by_me boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*)::integer from public.post_likes where post_id = p_post_id),
    (select count(*)::integer from public.post_comments where post_id = p_post_id),
    exists (select 1 from public.post_likes where post_id = p_post_id and user_id = auth.uid())
  where exists (
    select 1 from public.posts
    where id = p_post_id and status in ('unconfirmed', 'confirmed', 'resolved')
  );
$$;

create or replace function public.get_comments(p_post_id uuid)
returns table (id uuid, body text, created_at timestamptz, nickname text, is_mine boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.body, c.created_at, pr.nickname, (c.user_id = auth.uid())
  from public.post_comments c
  join public.profiles pr on pr.id = c.user_id
  where c.post_id = p_post_id
    and exists (
      select 1 from public.posts p
      where p.id = p_post_id and p.status in ('unconfirmed', 'confirmed', 'resolved')
    )
  order by c.created_at asc
  limit 100;
$$;

create or replace function public.add_comment(p_post_id uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  txt text := btrim(p_body);
  new_id uuid;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from public.profiles where id = uid) then
    raise exception 'Create a profile first';
  end if;
  if char_length(txt) < 1 or char_length(txt) > 500 then
    raise exception 'Comment must be 1 to 500 characters';
  end if;
  if not exists (
    select 1 from public.posts
    where id = p_post_id and status in ('unconfirmed', 'confirmed', 'resolved')
  ) then
    raise exception 'Post not available';
  end if;
  if (
    select count(*) from public.post_comments
    where user_id = uid and created_at > now() - interval '1 minute'
  ) >= 10 then
    raise exception 'Slow down: too many comments';
  end if;

  insert into public.post_comments (post_id, user_id, body)
  values (p_post_id, uid, txt) returning id into new_id;
  return new_id;
end;
$$;

revoke all on function public.toggle_like(uuid) from public, anon;
revoke all on function public.post_stats(uuid) from public, anon;
revoke all on function public.get_comments(uuid) from public, anon;
revoke all on function public.add_comment(uuid, text) from public, anon;
grant execute on function public.toggle_like(uuid) to authenticated;
grant execute on function public.post_stats(uuid) to authenticated;
grant execute on function public.get_comments(uuid) to authenticated;
grant execute on function public.add_comment(uuid, text) to authenticated;
