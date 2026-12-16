-- 1. Comments can be hidden (posts already have a status we can use).
alter table public.post_comments add column hidden boolean not null default false;

-- 2. Reports. Nobody can read or write this table directly; only the functions below can.
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('post', 'comment')),
  target_id uuid not null,
  reason text not null,
  note text check (note is null or char_length(note) <= 300),
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  created_at timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);
create index reports_target_idx on public.reports (target_type, target_id);
alter table public.reports enable row level security;
revoke all on public.reports from anon, authenticated;

-- 3. Report a post or a comment. Content is hidden once enough different people report it.
--    hide_after is 2 for the prototype, because you only have 3 test accounts. Raise it later.
create or replace function public.report_content(
  p_type text,
  p_id uuid,
  p_reason text,
  p_note text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  hide_after constant integer := 2;
  added integer;
  n integer;
  result text := 'reported';
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if p_type not in ('post', 'comment') then raise exception 'Unknown content type'; end if;
  if p_reason not in ('hate_or_abuse', 'false_or_rumour', 'scam', 'naming_or_accusing', 'private_or_unsafe', 'other') then
    raise exception 'Choose a reason';
  end if;

  if p_type = 'post' then
    if not exists (
      select 1 from public.posts
      where id = p_id and status in ('unconfirmed', 'confirmed', 'resolved')
    ) then raise exception 'Post not available'; end if;
    if exists (select 1 from public.posts where id = p_id and author_id = uid) then
      raise exception 'You cannot report your own post';
    end if;
  else
    if not exists (select 1 from public.post_comments where id = p_id and not hidden) then
      raise exception 'Comment not available';
    end if;
    if exists (select 1 from public.post_comments where id = p_id and user_id = uid) then
      raise exception 'You cannot report your own comment';
    end if;
  end if;

  insert into public.reports (reporter_id, target_type, target_id, reason, note)
  values (uid, p_type, p_id, p_reason, nullif(btrim(p_note), ''))
  on conflict (reporter_id, target_type, target_id) do nothing;
  get diagnostics added = row_count;
  if added = 0 then raise exception 'You already reported this'; end if;

  select count(*) into n from public.reports
  where target_type = p_type and target_id = p_id and status = 'open';

  if n >= hide_after then
    if p_type = 'post' then
      -- Back to the review queue, so a moderator decides.
      update public.posts set status = 'pending_review'
      where id = p_id and status in ('unconfirmed', 'confirmed', 'resolved');
    else
      update public.post_comments set hidden = true where id = p_id;
    end if;
    result := 'hidden';
  end if;

  return result;
end;
$$;

-- 4. Hidden comments no longer show, and no longer count.
create or replace function public.get_comments(p_post_id uuid)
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
    and not c.hidden
    and exists (
      select 1 from public.posts p
      where p.id = p_post_id and p.status in ('unconfirmed', 'confirmed', 'resolved')
    )
  order by c.created_at asc
  limit 200;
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
    (select count(*)::integer from public.post_comments where post_id = p_post_id and not hidden),
    exists (select 1 from public.post_likes where post_id = p_post_id and user_id = auth.uid())
  where exists (
    select 1 from public.posts
    where id = p_post_id and status in ('unconfirmed', 'confirmed', 'resolved')
  );
$$;

create or replace function public.posts_stats(p_post_ids uuid[])
returns table (post_id uuid, like_count integer, comment_count integer, liked_by_me boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    (select count(*)::integer from public.post_likes l where l.post_id = p.id),
    (select count(*)::integer from public.post_comments c where c.post_id = p.id and not c.hidden),
    exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = auth.uid())
  from public.posts p
  where p.id = any (p_post_ids[1:50])
    and p.status in ('unconfirmed', 'confirmed', 'resolved');
$$;

revoke all on function public.report_content(text, uuid, text, text) from public, anon;
grant execute on function public.report_content(text, uuid, text, text) to authenticated;

notify pgrst, 'reload schema';