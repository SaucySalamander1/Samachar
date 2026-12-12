-- RECORD ONLY once you have run it in Supabase.
-- 008_feed_stats.sql: like and comment counts for many posts at once, for the feed cards.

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
    (select count(*)::integer from public.post_comments c where c.post_id = p.id),
    exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = auth.uid())
  from public.posts p
  where p.id = any (p_post_ids[1:50])
    and p.status in ('unconfirmed', 'confirmed', 'resolved');
$$;

revoke all on function public.posts_stats(uuid[]) from public, anon;
grant execute on function public.posts_stats(uuid[]) to authenticated;