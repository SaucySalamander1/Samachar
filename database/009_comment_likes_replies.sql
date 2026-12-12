-- 009_comment_likes_replies.sql: likes on comments, and replies (one level deep).
-- Run this once in the Supabase SQL Editor. After that it is a record only.

alter table public.post_comments
  add column parent_id uuid references public.post_comments(id) on delete cascade;
create index post_comments_parent_idx on public.post_comments (parent_id);

create table public.comment_likes (
  comment_id uuid not null references public.post_comments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
alter table public.comment_likes enable row level security;
revoke all on public.comment_likes from anon, authenticated;

-- Read comments, now with reply parent and like info
drop function public.get_comments(uuid);
create function public.get_comments(p_post_id uuid)
returns table (
  id uuid, parent_id uuid, body text, created_at timestamptz,
  nickname text, is_mine boolean, like_count integer, liked_by_me boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id, c.parent_id, c.body, c.created_at, pr.nickname, (c.user_id = auth.uid()),
    (select count(*)::integer from public.comment_likes cl where cl.comment_id = c.id),
    exists (select 1 from public.comment_likes cl
            where cl.comment_id = c.id and cl.user_id = auth.uid())
  from public.post_comments c
  join public.profiles pr on pr.id = c.user_id
  where c.post_id = p_post_id
    and exists (
      select 1 from public.posts p
      where p.id = p_post_id and p.status in ('unconfirmed', 'confirmed', 'resolved')
    )
  order by c.created_at asc
  limit 200;
$$;

-- Write a comment or a reply. The old two-argument version is replaced.
drop function public.add_comment(uuid, text);
create function public.add_comment(p_post_id uuid, p_body text, p_parent_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  txt text := btrim(p_body);
  top_id uuid := null;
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

  -- A reply always attaches to the top-level comment of its thread.
  if p_parent_id is not null then
    select coalesce(c.parent_id, c.id) into top_id
    from public.post_comments c
    where c.id = p_parent_id and c.post_id = p_post_id;
    if top_id is null then
      raise exception 'The comment you are replying to was not found';
    end if;
  end if;

  if (
    select count(*) from public.post_comments
    where user_id = uid and created_at > now() - interval '1 minute'
  ) >= 10 then
    raise exception 'Slow down: too many comments';
  end if;

  insert into public.post_comments (post_id, user_id, body, parent_id)
  values (p_post_id, uid, txt, top_id) returning id into new_id;
  return new_id;
end;
$$;

-- Like or unlike a comment
create function public.toggle_comment_like(p_comment_id uuid)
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
    select 1 from public.post_comments c
    join public.posts p on p.id = c.post_id
    where c.id = p_comment_id and p.status in ('unconfirmed', 'confirmed', 'resolved')
  ) then
    raise exception 'Comment not available';
  end if;

  delete from public.comment_likes where comment_id = p_comment_id and user_id = uid;
  get diagnostics removed = row_count;
  if removed = 0 then
    insert into public.comment_likes (comment_id, user_id) values (p_comment_id, uid);
  end if;

  select count(*) into n from public.comment_likes where comment_id = p_comment_id;
  return query select (removed = 0), n;
end;
$$;

revoke all on function public.get_comments(uuid) from public, anon;
revoke all on function public.add_comment(uuid, text, uuid) from public, anon;
revoke all on function public.toggle_comment_like(uuid) from public, anon;
grant execute on function public.get_comments(uuid) to authenticated;
grant execute on function public.add_comment(uuid, text, uuid) to authenticated;
grant execute on function public.toggle_comment_like(uuid) to authenticated;
