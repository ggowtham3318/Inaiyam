-- A member may browse before their own profile is published.
-- Existing target visibility, blocking and account suspension still apply.
create function app.can_browse_profiles()
returns boolean
language sql
stable
set search_path = ''
as $$
  select (select auth.uid()) is not null and not exists (
    select 1 from app.profiles
    where user_id = (select auth.uid())
      and (status in ('suspended', 'deleted') or deleted_at is not null)
  );
$$;

revoke all on function app.can_browse_profiles() from public, anon, authenticated;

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

  if not app.can_browse_profiles() then
    raise exception 'PROFILE_BROWSING_UNAVAILABLE' using errcode = 'P0001';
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

  return query
  select pp.*
  from app.public_profiles pp
  join app.profiles target on target.id = pp.id
  where target.user_id <> auth.uid()
    and (p_gender is null or pp.gender = p_gender)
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
  if not app.can_browse_profiles() then
    raise exception 'PROFILE_BROWSING_UNAVAILABLE' using errcode = 'P0001';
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

create or replace function app.can_view_profile_photo(p_storage_path text)
returns boolean
language sql
stable
security definer
set search_path = app, pg_catalog, pg_temp
as $$
  select exists (
    select 1
    from app.profile_photos photo
    join app.profiles target on target.id = photo.profile_id
    where photo.storage_bucket = 'photos-approved'
      and photo.storage_path = p_storage_path
      and photo.status = 'approved'
      and target.status = 'approved'
      and target.deleted_at is null
      and (
        target.user_id = (select auth.uid())
        or app.is_staff()
        or (
          app.can_browse_profiles()
          and not exists (
            select 1 from app.blocks b
            where (b.blocker_user_id = (select auth.uid()) and b.blocked_user_id = target.user_id)
               or (b.blocker_user_id = target.user_id and b.blocked_user_id = (select auth.uid()))
          )
        )
      )
  );
$$;

create or replace function app.report_profile(
  p_profile_id uuid,
  p_category text,
  p_description text
)
returns app.reports
language plpgsql
security definer
set search_path = app, pg_temp
as $$
declare
  v_target_user_id uuid;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;
  if not app.can_browse_profiles() then
    raise exception 'PROFILE_BROWSING_UNAVAILABLE' using errcode = 'P0001';
  end if;
  select user_id into v_target_user_id
  from app.profiles
  where id = p_profile_id and status = 'approved' and deleted_at is null;
  if not found then
    raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0001';
  end if;
  return app.report_user(v_target_user_id, p_category, p_description);
end;
$$;

create or replace function app.block_profile(
  p_profile_id uuid,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = app, pg_temp
as $$
declare
  v_target_user_id uuid;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;
  if not app.can_browse_profiles() then
    raise exception 'PROFILE_BROWSING_UNAVAILABLE' using errcode = 'P0001';
  end if;
  select user_id into v_target_user_id
  from app.profiles
  where id = p_profile_id and status = 'approved' and deleted_at is null;
  if not found then
    raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0001';
  end if;
  perform app.block_user(v_target_user_id, p_reason);
end;
$$;
