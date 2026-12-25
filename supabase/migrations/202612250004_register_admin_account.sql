insert into public.admin_users (user_id)
select id
from auth.users
where lower(email) = lower('adeepmohanty69@gmail.com')
on conflict (user_id) do nothing;
