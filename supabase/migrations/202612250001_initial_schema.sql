create extension if not exists pgcrypto;

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_tree_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_users
    where user_id = auth.uid()
  );
$$;

revoke all on function public.is_tree_admin() from public;
grant execute on function public.is_tree_admin() to anon, authenticated;

create table if not exists public.wishes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 50),
  wish text not null check (char_length(wish) between 8 and 280),
  is_anonymous boolean not null default false,
  is_public boolean not null default true,
  is_moderated boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists wishes_user_id_idx on public.wishes(user_id);
create index if not exists wishes_created_at_idx on public.wishes(created_at desc);

create table if not exists public.tree_settings (
  id integer primary key check (id = 1),
  accepting_wishes boolean not null default true,
  visitor_replies_enabled boolean not null default false,
  ornament_style text not null default 'classic'
    check (ornament_style in ('classic', 'berry', 'frost')),
  updated_at timestamptz not null default now()
);

insert into public.tree_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.wish_replies (
  id uuid primary key default gen_random_uuid(),
  wish_id uuid not null references public.wishes(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists wish_replies_wish_id_idx on public.wish_replies(wish_id, created_at);
create index if not exists wish_replies_recipient_id_idx on public.wish_replies(recipient_id);

create or replace function public.prepare_wish_reply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid;
begin
  select w.user_id into owner_id from public.wishes w where w.id = new.wish_id;
  if owner_id is null then
    raise exception 'Wish not found';
  end if;
  new.recipient_id := owner_id;
  new.author_id := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists prepare_wish_reply_trigger on public.wish_replies;
create trigger prepare_wish_reply_trigger
  before insert on public.wish_replies
  for each row execute function public.prepare_wish_reply();

create or replace function public.guard_wish_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.tree_settings where id = 1 and accepting_wishes) then
    raise exception 'New wishes are currently paused';
  end if;
  if new.user_id <> auth.uid() then
    raise exception 'Wish owner must match the signed-in user';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_wish_insert_trigger on public.wishes;
create trigger guard_wish_insert_trigger
  before insert on public.wishes
  for each row execute function public.guard_wish_insert();

create or replace function public.guard_reply_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid;
begin
  select w.user_id into owner_id from public.wishes w where w.id = new.wish_id;
  if public.is_tree_admin() then
    return new;
  end if;
  if owner_id <> auth.uid() or not exists (
    select 1 from public.tree_settings where id = 1 and visitor_replies_enabled
  ) then
    raise exception 'Only Adeep or the wish author may reply';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_reply_write_trigger on public.wish_replies;
create trigger guard_reply_write_trigger
  before insert or update on public.wish_replies
  for each row execute function public.guard_reply_write();

alter table public.admin_users enable row level security;
alter table public.wishes enable row level security;
alter table public.wish_replies enable row level security;
alter table public.tree_settings enable row level security;

drop policy if exists "Users can read their own admin marker" on public.admin_users;
create policy "Users can read their own admin marker"
  on public.admin_users for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Wish authors and admins can read private wishes" on public.wishes;
create policy "Wish authors and admins can read private wishes"
  on public.wishes for select to authenticated
  using (user_id = auth.uid() or public.is_tree_admin());

drop policy if exists "Signed-in visitors can create their own wishes" on public.wishes;
create policy "Signed-in visitors can create their own wishes"
  on public.wishes for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Only admins can moderate wishes" on public.wishes;
create policy "Only admins can moderate wishes"
  on public.wishes for update to authenticated
  using (public.is_tree_admin())
  with check (public.is_tree_admin());

drop policy if exists "Only admins can delete wishes" on public.wishes;
create policy "Only admins can delete wishes"
  on public.wishes for delete to authenticated
  using (public.is_tree_admin());

drop policy if exists "Authors and admins can read private replies" on public.wish_replies;
create policy "Authors and admins can read private replies"
  on public.wish_replies for select to authenticated
  using (public.is_tree_admin() or recipient_id = auth.uid());

drop policy if exists "Authors and admins can create replies" on public.wish_replies;
create policy "Authors and admins can create replies"
  on public.wish_replies for insert to authenticated
  with check (
    author_id = auth.uid()
    and (public.is_tree_admin() or (
      recipient_id = auth.uid()
      and exists (select 1 from public.tree_settings where id = 1 and visitor_replies_enabled)
    ))
  );

drop policy if exists "Only admins can edit replies" on public.wish_replies;
create policy "Only admins can edit replies"
  on public.wish_replies for update to authenticated
  using (public.is_tree_admin())
  with check (public.is_tree_admin());

drop policy if exists "Only admins can delete replies" on public.wish_replies;
create policy "Only admins can delete replies"
  on public.wish_replies for delete to authenticated
  using (public.is_tree_admin());

drop policy if exists "Anyone can read tree settings" on public.tree_settings;
create policy "Anyone can read tree settings"
  on public.tree_settings for select to anon, authenticated
  using (true);

drop policy if exists "Only admins can change tree settings" on public.tree_settings;
create policy "Only admins can change tree settings"
  on public.tree_settings for update to authenticated
  using (public.is_tree_admin())
  with check (public.is_tree_admin());

create or replace view public.public_wishes
with (security_barrier = true)
as
select
  w.id,
  case when w.is_anonymous then 'Anonymous' else w.display_name end as display_name,
  w.wish,
  w.created_at,
  exists (
    select 1
    from public.wish_replies r
    where r.wish_id = w.id and exists (
      select 1 from public.admin_users a where a.user_id = r.author_id
    )
  ) as has_admin_reply
from public.wishes w
where w.is_public and not w.is_moderated;

create or replace view public.admin_wishes
with (security_barrier = true)
as
select
  w.id, w.user_id, w.display_name, w.wish, w.is_anonymous, w.is_public,
  w.is_moderated, w.created_at, u.email as author_email,
  exists (
    select 1 from public.wish_replies r
    join public.admin_users a on a.user_id = r.author_id
    where r.wish_id = w.id
  ) as has_admin_reply
from public.wishes w
left join auth.users u on u.id = w.user_id
where public.is_tree_admin();

revoke all on public.wishes from anon;
revoke all on public.wish_replies from anon;
revoke all on public.admin_users from anon;
grant select on public.public_wishes to anon, authenticated;
grant select on public.admin_wishes to authenticated;
grant select, insert, update, delete on public.wishes to authenticated;
grant select, insert, update, delete on public.wish_replies to authenticated;
grant select on public.admin_users to authenticated;
grant select on public.tree_settings to anon, authenticated;
grant update on public.tree_settings to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.wish_replies;
exception when duplicate_object then null;
end;
$$;

do $$
begin
  alter publication supabase_realtime add table public.tree_settings;
exception when duplicate_object then null;
end;
$$;

create or replace function public.broadcast_public_wish_refresh()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(
    jsonb_build_object('refresh', true),
    'refresh',
    'public-tree-wishes',
    false
  );
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists broadcast_public_wish_refresh_trigger on public.wishes;
create trigger broadcast_public_wish_refresh_trigger
  after insert or update or delete on public.wishes
  for each row execute function public.broadcast_public_wish_refresh();

-- After creating Adeep's account in Supabase Auth, authorize it in the SQL editor:
-- insert into public.admin_users (user_id) values ('YOUR_AUTH_USER_UUID');
