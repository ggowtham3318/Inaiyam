-- Let administrators publish complete profiles without entering a review queue.
create or replace function app.admin_set_profile_status(
  p_profile_id uuid,
  p_status app.profile_status,
  p_reason text default null
)
returns app.profiles
language plpgsql
security definer
set search_path = app, pg_temp
as $$
declare
  v_profile app.profiles;
  v_before jsonb;
begin
  if not app.is_staff() then
    raise exception 'STAFF_REQUIRED' using errcode = 'P0001';
  end if;
  if p_status not in ('approved', 'rejected', 'suspended', 'deleted') then
    raise exception 'PROFILE_INVALID_STATUS' using errcode = 'P0001';
  end if;
  if p_reason is not null and char_length(p_reason) > 1000 then
    raise exception 'PROFILE_REASON_TOO_LONG' using errcode = 'P0001';
  end if;
  select * into v_profile from app.profiles where id = p_profile_id for update;
  if not found or v_profile.status = 'deleted' then
    raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0001';
  end if;
  if p_status = 'approved' and (
    (v_profile.status <> 'pending_review' and (not app.is_admin() or v_profile.status not in ('draft', 'rejected')))
    or v_profile.display_name is null or char_length(trim(v_profile.display_name)) < 2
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
    or not exists (
      select 1 from app.partner_preferences pp
      where pp.profile_id = p_profile_id
        and char_length(trim(coalesce(pp.additional_preferences->>'description', ''))) >= 10
    )
  ) then
    raise exception 'PROFILE_INCOMPLETE' using errcode = 'P0001';
  end if;
  v_before := jsonb_build_object('status', v_profile.status, 'deleted_at', v_profile.deleted_at);
  perform set_config('app.profile_moderation_rpc', 'on', true);
  update app.profiles
  set status = p_status,
      reviewed_at = now(),
      reviewed_by = auth.uid(),
      rejection_reason = case when p_status = 'rejected' then p_reason else null end,
      deleted_at = case when p_status = 'deleted' then now() else null end,
      submitted_at = case when p_status = 'pending_review' then now() else submitted_at end
  where id = p_profile_id
  returning * into v_profile;
  perform app.write_audit(
    'admin_set_profile_status', 'profiles', p_profile_id,
    v_before,
    jsonb_build_object('status', v_profile.status, 'deleted_at', v_profile.deleted_at, 'reason', p_reason),
    null
  );
  perform set_config('app.profile_moderation_rpc', 'off', true);
  return v_profile;
end;
$$;
