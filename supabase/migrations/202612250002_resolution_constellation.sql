create table if not exists public.resolutions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  resolution text not null check (char_length(btrim(resolution)) between 5 and 500),
  star_x double precision not null default random() * 96 + 2 check (star_x between 2 and 98),
  star_y double precision not null default random() * 78 + 5 check (star_y between 5 and 83),
  star_size double precision not null default random() * 3.8 + 1.2 check (star_size between 1.2 and 5),
  star_brightness double precision not null default random() * .55 + .42 check (star_brightness between .42 and .97),
  star_shimmer double precision not null default random() check (star_shimmer >= 0 and star_shimmer < 1),
  created_at timestamptz not null default now()
);

create index if not exists resolutions_user_id_idx on public.resolutions(user_id);
create index if not exists resolutions_created_at_idx on public.resolutions(created_at desc);

create or replace function public.prepare_resolution_star()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.user_id is null or new.user_id <> auth.uid() then
    raise exception 'Resolution owner must match the signed-in user';
  end if;
  new.star_x := random() * 96 + 2;
  new.star_y := random() * 78 + 5;
  new.star_size := random() * 3.8 + 1.2;
  new.star_brightness := random() * .55 + .42;
  new.star_shimmer := random();
  return new;
end;
$$;

drop trigger if exists prepare_resolution_star_trigger on public.resolutions;
create trigger prepare_resolution_star_trigger
  before insert on public.resolutions
  for each row execute function public.prepare_resolution_star();

alter table public.resolutions enable row level security;

drop policy if exists "Authors and admins can read private resolutions" on public.resolutions;
create policy "Authors and admins can read private resolutions"
  on public.resolutions for select to authenticated
  using (user_id = auth.uid() or public.is_tree_admin());

drop policy if exists "Visitors can create their own resolutions" on public.resolutions;
create policy "Visitors can create their own resolutions"
  on public.resolutions for insert to authenticated
  with check (user_id = auth.uid());

revoke all on public.resolutions from anon;
grant select, insert on public.resolutions to authenticated;

create or replace view public.public_resolution_stars
with (security_barrier = true)
as
select
  star_x as x,
  star_y as y,
  star_size as size,
  star_brightness as brightness,
  star_shimmer as shimmer
from public.resolutions;

create or replace view public.admin_resolutions
with (security_barrier = true)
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
  u.email as author_email
from public.resolutions r
left join auth.users u on u.id = r.user_id
where public.is_tree_admin();

revoke all on public.public_resolution_stars from public;
revoke all on public.admin_resolutions from public;
grant select on public.public_resolution_stars to anon, authenticated;
grant select on public.admin_resolutions to authenticated;

create or replace function public.broadcast_resolution_star_refresh()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(
    jsonb_build_object('refresh', true),
    'refresh',
    'public-resolution-constellation',
    false
  );
  return new;
end;
$$;

revoke all on function public.prepare_resolution_star() from public;
revoke all on function public.broadcast_resolution_star_refresh() from public;

drop trigger if exists broadcast_resolution_star_refresh_trigger on public.resolutions;
create trigger broadcast_resolution_star_refresh_trigger
  after insert on public.resolutions
  for each row execute function public.broadcast_resolution_star_refresh();
