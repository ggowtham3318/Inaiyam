-- Members retain access to their own saved profile data.
drop policy if exists profiles_owner_insert on app.profiles;
drop policy if exists profiles_owner_update on app.profiles;

drop policy if exists preferences_owner on app.partner_preferences;
create policy preferences_owner_read on app.partner_preferences
for select to authenticated using (
  app.is_staff() or exists (
    select 1 from app.profiles p where p.id = profile_id and p.user_id = (select auth.uid())
  )
);

drop policy if exists photos_pending_owner_upload on storage.objects;
drop policy if exists photos_pending_owner_delete on storage.objects;
drop policy if exists photos_approved_owner_upload on storage.objects;
drop policy if exists approved_photo_owner_delete on storage.objects;
create policy photos_pending_admin_delete on storage.objects
for delete to authenticated using (bucket_id = 'photos-pending' and app.is_admin());

drop policy if exists photos_owner_or_approved on app.profile_photos;
create policy photos_owner_read on app.profile_photos
for select to authenticated using (
  app.is_staff() or exists (
    select 1 from app.profiles p where p.id = profile_id and p.user_id = (select auth.uid())
  )
);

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
  if not app.is_admin() then raise exception 'ADMIN_REQUIRED' using errcode = 'P0001'; end if;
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

create or replace function app.submit_profile_for_review(p_profile_id uuid)
returns app.profiles
language plpgsql
security definer
set search_path = app, pg_temp
as $$
declare
  v_profile app.profiles;
  v_before jsonb;
  v_preferences text;
begin
  if not app.is_admin() then
    raise exception 'ADMIN_REQUIRED' using errcode = 'P0001';
  end if;
  select * into v_profile
  from app.profiles
  where id = p_profile_id
    and status in ('draft', 'rejected') and deleted_at is null
  for update;
  if not found then
    raise exception 'PROFILE_NOT_EDITABLE' using errcode = 'P0001';
  end if;
  select additional_preferences->>'description' into v_preferences
  from app.partner_preferences
  where profile_id = p_profile_id;
  if v_profile.display_name is null or char_length(trim(v_profile.display_name)) < 2
     or v_profile.date_of_birth is null
     or v_profile.date_of_birth > current_date - interval '18 years'
     or v_profile.date_of_birth < current_date - interval '101 years'
     or v_profile.gender is null
     or v_profile.marital_status_id is null
     or v_profile.city is null or char_length(trim(v_profile.city)) < 2
     or v_profile.state is null or char_length(trim(v_profile.state)) < 2
     or v_profile.country is null
     or v_profile.occupation is null or char_length(trim(v_profile.occupation)) < 2
     or v_profile.about_me is null or char_length(trim(v_profile.about_me)) < 30
     or v_preferences is null or char_length(trim(v_preferences)) < 10 then
    raise exception 'PROFILE_INCOMPLETE' using errcode = 'P0001';
  end if;

  v_before := jsonb_build_object('status', v_profile.status);
  perform set_config('app.profile_moderation_rpc', 'on', true);
  update app.profiles
  set status = 'pending_review', submitted_at = now(),
      reviewed_at = null, reviewed_by = null, rejection_reason = null
  where id = p_profile_id
  returning * into v_profile;
  perform app.write_audit(
    'submit_profile_for_review', 'profiles', p_profile_id,
    v_before, jsonb_build_object('status', v_profile.status), null
  );
  perform set_config('app.profile_moderation_rpc', 'off', true);
  return v_profile;
end;
$$;

create or replace function app.add_profile_photo(
  p_profile_id uuid,
  p_storage_path text,
  p_is_primary boolean default false,
  p_is_blurred boolean default false,
  p_is_private boolean default false
)
returns app.profile_photos
language plpgsql
security definer
set search_path = app, pg_temp
as $$
declare
  v_photo app.profile_photos;
  v_owner uuid;
begin
  if not app.is_admin() then
    raise exception 'ADMIN_REQUIRED' using errcode = 'P0001';
  end if;
  select user_id into v_owner from app.profiles
    where id = p_profile_id and deleted_at is null
    for update;
  if not found then
    raise exception 'PROFILE_NOT_UPLOADABLE' using errcode = 'P0001';
  end if;
  if p_storage_path is null or split_part(p_storage_path, '/', 1) <> v_owner::text then
    raise exception 'PHOTO_PATH_INVALID' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from storage.objects
    where bucket_id = 'photos-approved' and name = p_storage_path
  ) then
    raise exception 'PHOTO_OBJECT_NOT_FOUND' using errcode = 'P0001';
  end if;
  if (select count(*) from app.profile_photos
      where profile_id = p_profile_id and status in ('pending', 'approved')) >= 6 then
    raise exception 'PHOTO_LIMIT_REACHED' using errcode = 'P0001';
  end if;
  insert into app.profile_photos(
    profile_id, uploaded_by, storage_bucket, storage_path,
    is_primary, is_blurred, is_private, status, reviewed_at, rejection_reason
  ) values (
    p_profile_id, auth.uid(), 'photos-approved', p_storage_path,
    p_is_primary, p_is_blurred, p_is_private, 'approved', now(), null
  ) returning * into v_photo;
  perform app.write_audit(
    'upload_profile_photo', 'profile_photos', v_photo.id,
    null, to_jsonb(v_photo), null
  );
  return v_photo;
end;
$$;

create or replace function app.remove_profile_photo(p_photo_id uuid)
returns app.profile_photos
language plpgsql
security definer
set search_path = app, pg_temp
as $$
declare
  v_photo app.profile_photos;
begin
  if not app.is_admin() then
    raise exception 'ADMIN_REQUIRED' using errcode = 'P0001';
  end if;
  select ph.* into v_photo
  from app.profile_photos ph
  join app.profiles p on p.id = ph.profile_id
  where ph.id = p_photo_id and p.deleted_at is null
  for update;
  if not found then
    raise exception 'PHOTO_NOT_FOUND' using errcode = 'P0001';
  end if;
  delete from app.profile_photos where id = p_photo_id;
  perform app.write_audit(
    'remove_profile_photo',
    'profile_photos',
    p_photo_id,
    to_jsonb(v_photo),
    null,
    null
  );
  return v_photo;
end;
$$;
