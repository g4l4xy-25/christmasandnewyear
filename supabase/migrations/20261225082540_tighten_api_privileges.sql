-- Limit public projections to read-only access and make admin views respect RLS.
create or replace view public.admin_wishes
with (security_barrier = true, security_invoker = true)
as
select
  w.id,
  w.user_id,
  w.display_name,
  w.wish,
  w.is_anonymous,
  w.is_public,
  w.is_moderated,
  w.created_at,
  null::varchar(255) as author_email,
  exists (
    select 1
    from public.wish_replies r
    join public.admin_users a on a.user_id = r.author_id
    where r.wish_id = w.id
  ) as has_admin_reply
from public.wishes w
where (select public.is_tree_admin());

create or replace view public.admin_resolutions
with (security_barrier = true, security_invoker = true)
as
select
  r.id,
  r.user_id,
  r.resolution,
  r.created_at,
  r.star_x,
  r.star_y,
  r.star_size,
  r.star_brightness,
  null::varchar(255) as author_email
from public.resolutions r
where (select public.is_tree_admin());

revoke all on public.public_wishes from public, anon, authenticated;
grant select on public.public_wishes to anon, authenticated;

revoke all on public.public_resolution_stars from public, anon, authenticated;
grant select on public.public_resolution_stars to anon, authenticated;

revoke all on public.admin_wishes from public, anon, authenticated;
grant select on public.admin_wishes to authenticated;

revoke all on public.admin_resolutions from public, anon, authenticated;
grant select on public.admin_resolutions to authenticated;

-- This helper only checks the caller's own admin marker, so it needs no definer rights.
create or replace function public.is_tree_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_users
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_tree_admin() from public, anon, authenticated;
grant execute on function public.is_tree_admin() to authenticated;

-- Trigger functions are implementation details, not callable API endpoints.
revoke all on function public.prepare_wish_reply() from public, anon, authenticated;
revoke all on function public.guard_wish_insert() from public, anon, authenticated;
revoke all on function public.guard_reply_write() from public, anon, authenticated;
revoke all on function public.broadcast_public_wish_refresh() from public, anon, authenticated;
revoke all on function public.prepare_resolution_star() from public, anon, authenticated;
revoke all on function public.broadcast_resolution_star_refresh() from public, anon, authenticated;

-- A project-level event-trigger helper may not exist in every deployment.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    execute 'revoke all on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end;
$$;

alter policy "Users can read their own admin marker" on public.admin_users
  using (user_id = (select auth.uid()));

alter policy "Wish authors and admins can read private wishes" on public.wishes
  using (user_id = (select auth.uid()) or (select public.is_tree_admin()));

alter policy "Signed-in visitors can create their own wishes" on public.wishes
  with check (user_id = (select auth.uid()));

alter policy "Only admins can moderate wishes" on public.wishes
  using ((select public.is_tree_admin()))
  with check ((select public.is_tree_admin()));

alter policy "Only admins can delete wishes" on public.wishes
  using ((select public.is_tree_admin()));

alter policy "Authors and admins can read private replies" on public.wish_replies
  using ((select public.is_tree_admin()) or recipient_id = (select auth.uid()));

alter policy "Authors and admins can create replies" on public.wish_replies
  with check (
    author_id = (select auth.uid())
    and ((select public.is_tree_admin()) or (
      recipient_id = (select auth.uid())
      and exists (select 1 from public.tree_settings where id = 1 and visitor_replies_enabled)
    ))
  );

alter policy "Only admins can edit replies" on public.wish_replies
  using ((select public.is_tree_admin()))
  with check ((select public.is_tree_admin()));

alter policy "Only admins can delete replies" on public.wish_replies
  using ((select public.is_tree_admin()));

alter policy "Authors and admins can read private resolutions" on public.resolutions
  using (user_id = (select auth.uid()) or (select public.is_tree_admin()));

alter policy "Visitors can create their own resolutions" on public.resolutions
  with check (user_id = (select auth.uid()));

create index if not exists wish_replies_author_id_idx on public.wish_replies(author_id);