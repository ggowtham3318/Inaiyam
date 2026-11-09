create or replace function app.admin_get_user_profile(p_user_id uuid)
returns table (
  profile_id uuid,
  user_id uuid,
  email text,
  display_name text,
  date_of_birth date,
  gender app.gender,
  marital_status_id uuid,
  mobile_number text,
  city text,
  state text,
  country text,
  occupation text,
  full_address text,
  about_me text,
  partner_preferences text
)
language sql
security definer
set search_path = app, pg_temp
as $$
  select p.id, p.user_id, u.email, p.display_name, p.date_of_birth, p.gender,
    p.marital_status_id, p.mobile_number, p.city, p.state, p.country, p.occupation,
    p.full_address, p.about_me,
    coalesce(pp.additional_preferences->>'description', '')
  from app.profiles p
  join auth.users u on u.id = p.user_id
  left join app.partner_preferences pp on pp.profile_id = p.id
  where p.user_id = p_user_id and p.deleted_at is null and app.is_staff()
$$;

create or replace function app.admin_update_user_profile(
  p_user_id uuid,
  p_display_name text,
  p_date_of_birth date,
  p_gender app.gender,
  p_marital_status_id uuid,
  p_mobile_number text,
  p_city text,
  p_state text,
  p_country text,
  p_occupation text,
  p_full_address text,
  p_about_me text,
  p_partner_preferences text
) returns void
language plpgsql
security definer
set search_path = app, pg_temp
as $$
declare
  v_profile_id uuid;
  v_before jsonb;
begin
  if not app.is_staff() then raise exception 'STAFF_REQUIRED' using errcode = 'P0001'; end if;
  if p_display_name is null or char_length(trim(p_display_name)) not between 1 and 100
    or (p_date_of_birth is not null and p_date_of_birth > current_date - interval '18 years')
    or (p_mobile_number is not null and p_mobile_number !~ '^\+91[6-9][0-9]{9}$')
    or coalesce(char_length(p_city), 0) > 100 or coalesce(char_length(p_state), 0) > 100
    or coalesce(char_length(p_country), 0) > 100 or coalesce(char_length(p_occupation), 0) > 200
    or coalesce(char_length(p_full_address), 0) > 1000 or coalesce(char_length(p_about_me), 0) > 5000
    or coalesce(char_length(p_partner_preferences), 0) > 2000 then
    raise exception 'PROFILE_DETAILS_INVALID' using errcode = 'P0001';
  end if;
  select id, to_jsonb(p) into v_profile_id, v_before from app.profiles p
    where p.user_id = p_user_id and p.deleted_at is null for update;
  if v_profile_id is null then raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0001'; end if;
  update app.profiles set display_name = trim(p_display_name), date_of_birth = p_date_of_birth,
    gender = p_gender, marital_status_id = p_marital_status_id, mobile_number = p_mobile_number,
    city = nullif(trim(coalesce(p_city, '')), ''), state = nullif(trim(coalesce(p_state, '')), ''),
    country = coalesce(nullif(trim(p_country), ''), 'India'), occupation = nullif(trim(coalesce(p_occupation, '')), ''),
    full_address = nullif(trim(coalesce(p_full_address, '')), ''), about_me = nullif(trim(coalesce(p_about_me, '')), '')
    where id = v_profile_id;
  insert into app.partner_preferences(profile_id, additional_preferences)
    values (v_profile_id, jsonb_build_object('description', coalesce(p_partner_preferences, '')))
    on conflict (profile_id) do update set additional_preferences = coalesce(app.partner_preferences.additional_preferences, '{}'::jsonb)
      || jsonb_build_object('description', coalesce(p_partner_preferences, ''));
  perform app.write_audit('admin_update_user_profile', 'profiles', v_profile_id, v_before,
    (select to_jsonb(p) from app.profiles p where p.id = v_profile_id), 'admin');
end
$$;

create or replace function app.admin_delete_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = app, pg_temp
as $$
declare v_profile_id uuid;
begin
  if not app.is_staff() then raise exception 'STAFF_REQUIRED' using errcode = 'P0001'; end if;
  select id into v_profile_id from app.profiles where user_id = p_user_id and deleted_at is null for update;
  if v_profile_id is null then raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0001'; end if;
  perform app.admin_set_profile_status(v_profile_id, 'deleted', 'Deleted by administrator');
end
$$;

revoke all on function app.admin_get_user_profile(uuid) from public, anon;
revoke all on function app.admin_update_user_profile(uuid, text, date, app.gender, uuid, text, text, text, text, text, text, text, text) from public, anon;
revoke all on function app.admin_delete_user(uuid) from public, anon;
grant execute on function app.admin_get_user_profile(uuid) to authenticated;
grant execute on function app.admin_update_user_profile(uuid, text, date, app.gender, uuid, text, text, text, text, text, text, text, text) to authenticated;
grant execute on function app.admin_delete_user(uuid) to authenticated;
