create or replace function app.admin_complete_user_profile(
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
) returns uuid
language plpgsql security definer
set search_path = app, pg_temp
as $$
declare
  v_profile_id uuid;
  v_before jsonb;
  v_after jsonb;
begin
  if auth.uid() is null or not app.is_admin() then
    raise exception 'ADMIN_REQUIRED' using errcode = 'P0001';
  end if;
  if p_display_name is null or char_length(trim(p_display_name)) not between 1 and 100
    or p_gender is null
    or (p_date_of_birth is not null and p_date_of_birth > current_date - interval '18 years')
    or (p_mobile_number is not null and p_mobile_number !~ '^\+91[6-9][0-9]{9}$')
    or coalesce(char_length(p_city), 0) > 100
    or coalesce(char_length(p_state), 0) > 100
    or coalesce(char_length(p_country), 0) > 100
    or coalesce(char_length(p_occupation), 0) > 200
    or coalesce(char_length(p_full_address), 0) > 1000
    or coalesce(char_length(p_about_me), 0) > 5000
    or coalesce(char_length(p_partner_preferences), 0) > 2000 then
    raise exception 'PROFILE_DETAILS_INVALID' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from auth.users u
    where u.id = p_user_id
      and u.email_confirmed_at is not null
      and u.raw_user_meta_data->>'admin_create_requested' = 'true'
      and u.raw_user_meta_data->>'admin_created_by' = auth.uid()::text
  ) then
    raise exception 'EMAIL_VERIFICATION_REQUIRED' using errcode = 'P0001';
  end if;
  if p_marital_status_id is not null and not exists (
    select 1 from app.lookup_marital_statuses where id = p_marital_status_id and is_active
  ) then
    raise exception 'MARITAL_STATUS_INVALID' using errcode = 'P0001';
  end if;

  select id into v_profile_id from app.profiles where user_id = p_user_id and deleted_at is null for update;
  if not found then raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0001'; end if;
  select to_jsonb(p) into v_before from app.profiles p where p.id = v_profile_id;

  update app.profiles set
    display_name = trim(p_display_name),
    date_of_birth = p_date_of_birth,
    gender = p_gender,
    marital_status_id = p_marital_status_id,
    mobile_number = p_mobile_number,
    city = nullif(trim(coalesce(p_city, '')), ''),
    state = nullif(trim(coalesce(p_state, '')), ''),
    country = nullif(trim(coalesce(p_country, '')), ''),
    occupation = nullif(trim(coalesce(p_occupation, '')), ''),
    full_address = nullif(trim(coalesce(p_full_address, '')), ''),
    about_me = nullif(trim(coalesce(p_about_me, '')), '')
  where id = v_profile_id;

  insert into app.partner_preferences(profile_id, additional_preferences)
  values (v_profile_id, jsonb_build_object('description', coalesce(p_partner_preferences, '')))
  on conflict (profile_id) do update
  set additional_preferences = coalesce(app.partner_preferences.additional_preferences, '{}'::jsonb)
    || jsonb_build_object('description', coalesce(p_partner_preferences, ''));

  select to_jsonb(p) into v_after from app.profiles p where p.id = v_profile_id;
  perform app.write_audit('admin_create_user_profile', 'profiles', v_profile_id, v_before, v_after, 'admin');
  return v_profile_id;
end
$$;

revoke all on function app.admin_complete_user_profile(uuid, text, date, app.gender, uuid, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function app.admin_complete_user_profile(uuid, text, date, app.gender, uuid, text, text, text, text, text, text, text, text) to authenticated;
