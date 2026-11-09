drop function if exists app.admin_delete_user(uuid);

create or replace function app.admin_list_users()
returns table (user_id uuid, email text, status app.profile_status, created_at timestamptz)
language sql
security definer
set search_path = ''
as $$
  select p.user_id, u.email, p.status, p.created_at
  from app.profiles p
  join auth.users u on u.id = p.user_id
  where app.is_staff() and p.deleted_at is null
  order by p.created_at desc
$$;
