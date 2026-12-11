-- Remove code-verification wrappers and restore the existing member RPC implementations.
drop trigger if exists verified_interest_guard on app.interests;
drop trigger if exists verified_shortlist_guard on app.shortlists;
drop trigger if exists sync_profile_verification on auth.users;

drop function if exists app.guard_verified_writes();
drop function if exists app.sync_profile_verification();

drop function if exists app.send_interest(uuid, text);
alter function app.send_interest_unverified(uuid, text) rename to send_interest;
grant execute on function app.send_interest(uuid, text) to authenticated;

drop function if exists app.toggle_shortlist(uuid);
alter function app.toggle_shortlist_unverified(uuid) rename to toggle_shortlist;
grant execute on function app.toggle_shortlist(uuid) to authenticated;

drop function if exists app.submit_profile_for_review(uuid);
alter function app.submit_profile_for_review_unverified(uuid) rename to submit_profile_for_review;
grant execute on function app.submit_profile_for_review(uuid) to authenticated;

drop function if exists app.get_contact_details(uuid);
alter function app.get_contact_details_unverified(uuid) rename to get_contact_details;
grant execute on function app.get_contact_details(uuid) to authenticated;

drop function if exists app.is_fully_verified();

-- Recreate the view and its typed RPCs without the removed flags.
drop function if exists app.search_profiles(app.gender, integer, integer, uuid, uuid, text, text, uuid, timestamptz, uuid, integer);
drop function if exists app.get_profile_detail(uuid);
drop view if exists app.public_profiles;
alter table app.profiles
  drop column if exists email_verified,
  drop column if exists phone_verified;

create or replace view app.public_profiles
with (security_barrier = true)
as
select p.id, p.gender,
  extract(year from age(current_date, p.date_of_birth))::integer as age,
  p.profile_for, p.display_name, p.mother_tongue, p.religion_id,
  religion.name as religion_name, p.caste_id, caste.name as caste_name,
  p.marital_status_id, ms.name as marital_status_name, p.height_cm, p.state,
  p.city, p.education_id, e.name as education_name, p.occupation_category_id,
  oc.name as occupation_category_name, p.occupation, p.created_at, p.about_me
from app.profiles p
left join app.lookup_religions religion on religion.id = p.religion_id
left join app.lookup_castes caste on caste.id = p.caste_id
left join app.lookup_marital_statuses ms on ms.id = p.marital_status_id
left join app.lookup_education e on e.id = p.education_id
left join app.lookup_occupation_categories oc on oc.id = p.occupation_category_id
where p.status = 'approved' and p.deleted_at is null;

revoke all on app.public_profiles from public, anon, authenticated;

create or replace function app.search_profiles(
  p_gender app.gender default null,
  p_age_min integer default null,
  p_age_max integer default null,
  p_religion_id uuid default null,
  p_caste_id uuid default null,
  p_state text default null,
  p_city text default null,
  p_education_id uuid default null,
  p_cursor_created_at timestamptz default null,
  p_cursor_id uuid default null,
  p_limit integer default 20
) returns setof app.public_profiles
language plpgsql
security definer
set search_path = app, pg_temp
as $$
declare
  v_caller app.profiles;
  v_gender app.gender;
  v_rate app.search_rate_limits;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'SEARCH_INVALID_LIMIT' using errcode = 'P0001';
  end if;
  if (p_cursor_created_at is null) <> (p_cursor_id is null) then
    raise exception 'SEARCH_INVALID_CURSOR' using errcode = 'P0001';
  end if;
  if (p_age_min is not null and (p_age_min < 18 or p_age_min > 100))
     or (p_age_max is not null and (p_age_max < 18 or p_age_max > 100))
     or (p_age_min is not null and p_age_max is not null and p_age_min > p_age_max) then
    raise exception 'SEARCH_INVALID_AGE' using errcode = 'P0001';
  end if;

  select * into v_caller
  from app.profiles
  where user_id = auth.uid() and status = 'approved' and deleted_at is null;
  if not found then
    raise exception 'APPROVED_PROFILE_REQUIRED' using errcode = 'P0001';
  end if;

  insert into app.search_rate_limits(user_id, window_started_at, request_count)
  values (auth.uid(), now(), 0)
  on conflict (user_id) do nothing;
  select * into v_rate from app.search_rate_limits where user_id = auth.uid() for update;
  if v_rate.window_started_at < now() - interval '1 minute' then
    update app.search_rate_limits
      set window_started_at = now(), request_count = 1
      where user_id = auth.uid();
  elsif v_rate.request_count >= 60 then
    raise exception 'SEARCH_RATE_LIMIT' using errcode = 'P0001';
  else
    update app.search_rate_limits
      set request_count = request_count + 1
      where user_id = auth.uid();
  end if;

  select case
    when v_caller.gender = 'male' then 'female'::app.gender
    when v_caller.gender = 'female' then 'male'::app.gender
    else null
  end into v_gender;

  return query
  select pp.*
  from app.public_profiles pp
  join app.profiles target on target.id = pp.id
  where target.user_id <> auth.uid()
    and (p_gender is not null and pp.gender = p_gender
      or p_gender is null and (v_gender is null or pp.gender = v_gender))
    and (p_age_min is null or pp.age >= p_age_min)
    and (p_age_max is null or pp.age <= p_age_max)
    and (p_religion_id is null or pp.religion_id = p_religion_id)
    and (p_caste_id is null or pp.caste_id = p_caste_id)
    and (p_state is null or lower(pp.state) = lower(p_state))
    and (p_city is null or lower(pp.city) = lower(p_city))
    and (p_education_id is null or pp.education_id = p_education_id)
    and (p_cursor_created_at is null or (pp.created_at, pp.id) < (p_cursor_created_at, p_cursor_id))
    and not exists (
      select 1 from app.blocks b
      where (b.blocker_user_id = auth.uid() and b.blocked_user_id = target.user_id)
         or (b.blocker_user_id = target.user_id and b.blocked_user_id = auth.uid())
    )
  order by pp.created_at desc, pp.id desc
  limit p_limit;
end;
$$;

-- Profile details are authenticated-member-only and concealed for blocked pairs.
create or replace function app.get_profile_detail(p_profile_id uuid)
returns app.public_profiles
language plpgsql
stable
security definer
set search_path = app, pg_temp
as $$
declare
  v_profile app.public_profiles;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from app.profiles
    where user_id = auth.uid() and status = 'approved' and deleted_at is null
  ) then
    raise exception 'APPROVED_PROFILE_REQUIRED' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from app.blocks b
    join app.profiles target on target.user_id = b.blocked_user_id
    where b.blocker_user_id = auth.uid() and target.id = p_profile_id
  ) or exists (
    select 1 from app.blocks b
    join app.profiles target on target.user_id = b.blocker_user_id
    where b.blocked_user_id = auth.uid() and target.id = p_profile_id
  ) then
    raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0001';
  end if;
  select pp.* into v_profile
  from app.public_profiles pp
  where pp.id = p_profile_id;
  if not found then
    raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0001';
  end if;
  return v_profile;
end;
$$;

alter function app.search_profiles(app.gender, integer, integer, uuid, uuid, text, text, uuid, timestamptz, uuid, integer) set search_path = app, pg_temp;
alter function app.get_profile_detail(uuid) set search_path = app, pg_temp;
revoke all on function app.search_profiles(app.gender, integer, integer, uuid, uuid, text, text, uuid, timestamptz, uuid, integer), app.get_profile_detail(uuid) from public, anon;
grant execute on function app.search_profiles(app.gender, integer, integer, uuid, uuid, text, text, uuid, timestamptz, uuid, integer), app.get_profile_detail(uuid) to authenticated;

-- Public signup is disabled. Create profiles for provisioned accounts and record consent only when supplied.
create or replace function app.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = app, pg_catalog, pg_temp
as $$
declare
  v_version text := new.raw_user_meta_data->>'policy_version';
  v_gender app.gender;
  v_profile_for app.profile_for_type;
  v_date_of_birth date;
begin
  v_gender := coalesce(nullif(new.raw_user_meta_data->>'gender', ''), 'other')::app.gender;
  v_profile_for := coalesce(nullif(new.raw_user_meta_data->>'profile_for', ''), 'self')::app.profile_for_type;
  v_date_of_birth := nullif(new.raw_user_meta_data->>'date_of_birth', '')::date;

  insert into app.profiles(user_id, display_name, profile_for, gender, date_of_birth)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', ''),
    v_profile_for,
    v_gender,
    v_date_of_birth
  )
  on conflict (user_id) do nothing;

  if new.raw_user_meta_data->>'privacy_policy_accepted' = 'true'
    and new.raw_user_meta_data->>'terms_accepted' = 'true'
    and v_version = 'v1' then
    insert into app.consent_records(user_id, consent_type, policy_version, granted)
    values
      (new.id, 'privacy_policy', v_version, true),
      (new.id, 'terms_of_service', v_version, true);
  end if;
  return new;
end;
$$;

alter function app.handle_new_user() set search_path = app, pg_catalog, pg_temp;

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
      and u.raw_app_meta_data->>'portal_created_by' = auth.uid()::text
  ) then
    raise exception 'ADMIN_CREATED_USER_REQUIRED' using errcode = 'P0001';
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
    country = coalesce(nullif(trim(p_country), ''), country),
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

-- Suppress Auth email while keeping the same response for known and unknown addresses.
create or replace function app.suppress_auth_email(event jsonb)
returns jsonb
language sql
set search_path = ''
as $$
  select '{}'::jsonb;
$$;

grant usage on schema app to supabase_auth_admin;
revoke all on function app.suppress_auth_email(jsonb) from public, anon, authenticated;
grant execute on function app.suppress_auth_email(jsonb) to supabase_auth_admin;
