-- Flask authenticates users and checks profiles.role before using the service role.
-- RLS defaults to deny for direct browser access. Only the user's own profile may be read.
grant select on public.profiles to authenticated;
create policy read_own_profile on public.profiles for select to authenticated using ((select auth.uid()) = id);
