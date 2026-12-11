-- GoTrue writes the password before app metadata on the admin update path.
-- At commit, require a fresh marker on the same locked row. Member updates can
-- write raw_user_meta_data, but only the server can write raw_app_meta_data.
create function app.require_admin_password_change()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  change_id text;
begin
  select u.raw_app_meta_data ->> 'portal_password_change_id'
  into change_id
  from auth.users u
  where u.id = new.id;

  if change_id is null or change_id is not distinct from
    (old.raw_app_meta_data ->> 'portal_password_change_id') then
    raise exception 'ADMIN_PASSWORD_CHANGE_REQUIRED' using errcode = '42501';
  end if;

  return null;
end;
$$;

revoke all on function app.require_admin_password_change() from public, anon, authenticated;
grant execute on function app.require_admin_password_change() to supabase_auth_admin;

create constraint trigger require_admin_password_change
after update of encrypted_password on auth.users
deferrable initially deferred
for each row
when (old.encrypted_password is distinct from new.encrypted_password and new.deleted_at is null)
execute function app.require_admin_password_change();
