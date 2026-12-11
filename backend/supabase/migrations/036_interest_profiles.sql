create function app.list_my_interests()
returns table (
  id uuid, sender_user_id uuid, receiver_user_id uuid, status app.interest_status,
  message text, created_at timestamptz, member_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.sender_user_id, i.receiver_user_id, i.status, i.message, i.created_at,
    nullif(btrim(p.display_name), '')
  from app.interests i
  left join app.profiles p
    on p.user_id = case when i.receiver_user_id = auth.uid() then i.sender_user_id else i.receiver_user_id end
    and p.deleted_at is null and p.status not in ('suspended', 'deleted')
    and not exists (
      select 1 from app.blocks b
      where (b.blocker_user_id = auth.uid() and b.blocked_user_id = p.user_id)
         or (b.blocker_user_id = p.user_id and b.blocked_user_id = auth.uid())
    )
  where app.can_browse_profiles()
    and auth.uid() in (i.sender_user_id, i.receiver_user_id)
  order by i.created_at desc, i.id desc;
$$;

create function app.get_accepted_interest_profile(p_interest_id uuid)
returns table (
  id uuid, display_name text, age integer, gender app.gender,
  marital_status text, height_cm smallint, mother_tongue text,
  religion text, caste text, education text, occupation text,
  city text, state text, country text, mobile_number text, full_address text,
  about_me text, partner_preferences text
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.display_name, extract(year from age(current_date, p.date_of_birth))::integer,
    p.gender, ms.name, p.height_cm, p.mother_tongue, r.name, c.name, e.name, p.occupation,
    p.city, p.state, p.country, p.mobile_number, p.full_address, p.about_me,
    preferences.additional_preferences->>'description'
  from app.interests i
  join app.profiles p on p.user_id = i.sender_user_id
  left join app.lookup_marital_statuses ms on ms.id = p.marital_status_id
  left join app.lookup_religions r on r.id = p.religion_id
  left join app.lookup_castes c on c.id = p.caste_id
  left join app.lookup_education e on e.id = p.education_id
  left join app.partner_preferences preferences on preferences.profile_id = p.id
  where i.id = p_interest_id and i.receiver_user_id = auth.uid()
    and i.status = 'accepted' and app.can_browse_profiles()
    and p.deleted_at is null and p.status not in ('suspended', 'deleted')
    and not exists (
      select 1 from app.blocks b
      where (b.blocker_user_id = i.receiver_user_id and b.blocked_user_id = i.sender_user_id)
         or (b.blocker_user_id = i.sender_user_id and b.blocked_user_id = i.receiver_user_id)
    );
$$;

revoke all on function app.list_my_interests(), app.get_accepted_interest_profile(uuid) from public, anon;
grant execute on function app.list_my_interests(), app.get_accepted_interest_profile(uuid) to authenticated;
