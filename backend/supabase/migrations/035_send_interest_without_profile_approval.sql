-- Allow draft members to send interests to published profiles they can browse.
create or replace function app.send_interest(p_receiver_profile_id uuid, p_message text default null)
returns app.interests
language plpgsql
security definer
set search_path = app, pg_temp
as $$
declare
  v_interest app.interests;
  v_receiver_user_id uuid;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;
  if p_message is not null and char_length(p_message) > 500 then
    raise exception 'INTEREST_MESSAGE_TOO_LONG' using errcode = 'P0001';
  end if;
  if not app.can_browse_profiles() then
    raise exception 'INTEREST_SENDER_UNAVAILABLE' using errcode = 'P0001';
  end if;
  select user_id into v_receiver_user_id
  from app.profiles
  where id = p_receiver_profile_id and status = 'approved' and deleted_at is null;
  if not found then
    raise exception 'RECEIVER_PROFILE_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_receiver_user_id = auth.uid() then
    raise exception 'INTEREST_SELF' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from app.blocks
    where (blocker_user_id = auth.uid() and blocked_user_id = v_receiver_user_id)
       or (blocker_user_id = v_receiver_user_id and blocked_user_id = auth.uid())
  ) then
    raise exception 'INTEREST_BLOCKED' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtext('interest:' || auth.uid()::text));
  if (select count(*) from app.interests where sender_user_id = auth.uid() and created_at >= current_date) >= 50 then
    raise exception 'INTEREST_DAILY_LIMIT' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from app.interests
    where sender_user_id = auth.uid() and receiver_user_id = v_receiver_user_id
      and status in ('pending', 'accepted')
  ) then
    raise exception 'INTEREST_ALREADY_EXISTS' using errcode = 'P0001';
  end if;

  insert into app.interests(sender_user_id, receiver_user_id, message)
  values (auth.uid(), v_receiver_user_id, nullif(trim(p_message), ''))
  returning * into v_interest;
  insert into app.notifications(user_id, notification_type, title, body, data)
  values (
    v_receiver_user_id,
    'interest_received',
    'New interest',
    'Someone sent you an interest.',
    jsonb_build_object('interest_id', v_interest.id)
  );
  return v_interest;
end;
$$;
