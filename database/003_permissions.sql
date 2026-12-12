-- RECORD ONLY: this has already been applied in Supabase. Do not run it again.
-- 003_permissions.sql: removes extra permissions so guests and signed-in users can only do what we intend.

revoke all on public.posts from anon;
revoke all on public.profiles from anon;
revoke truncate, trigger, references, delete on public.posts from authenticated;
revoke truncate, trigger, references, delete on public.profiles from authenticated;
