# Inaiyam Matrimony backend API

The frontend uses Supabase Auth, the `app` schema RPCs, and private Storage buckets.
All examples assume:

```ts
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
```

Signed-in members can search and view published profiles even while their own
profile is a draft. The Everyone filter includes all genders. Draft, rejected,
suspended, and deleted profiles stay out of search results. Contact access has
separate eligibility rules.

## Auth

Members sign in with their email and password. An authenticated administrator creates
member accounts with `admin-create-user` and changes member passwords with
`admin-set-password`. Administrators run both operations from **Admin / Users**.

```ts
await supabase.auth.signInWithPassword({ email, password })
const details = new FormData()
details.set('details', JSON.stringify({ email, password, profile, publish_profile: true }))
if (photo) details.set('photo', photo)
await supabase.functions.invoke('admin-create-user', { body: details })
await supabase.functions.invoke('admin-set-password', {
  body: { user_id, password: newPassword },
})
```

Both functions verify the caller's session and administrator role. They use the
service-role key inside the Edge Runtime. **Create and publish** collects sign-in
credentials and the full profile before submission. The function confirms the
account, saves the profile and preferences, attaches an optional photo, and
publishes the completed profile when `publish_profile` is true. The response
reports the result in `profile_published`. Requests without the flag save a draft.
The function cleans up the new account and file when provisioning fails.
Migrations 032 and 033 support the photo and publishing actions. To make an
existing draft visible, use **Edit profile** and **Save and publish**.

`admin-set-password` returns `{ ok: true }` after replacing a member password. A
database guard rejects direct member password updates and requires a fresh
server-controlled marker in the same transaction as the password change. Staff
targets are restricted to system operators. An operator using the trusted
server-side Auth Admin API must send a new UUID as
`app_metadata.portal_password_change_id` with the password in the same request.
App metadata is managed by trusted server clients. Recovery mail remains disabled.

## Public views and RPCs

### `public_teaser_profiles()`

Returns at most 12 safe teaser rows for anonymous or authenticated callers:
`profile_id`, `display_name`, `age`, `gender`, and `state`.

```ts
const { data, error } = await supabase.rpc('public_teaser_profiles')
```

### `get_profile_detail(p_profile_id)`

Returns one approved, non-deleted `public_profiles` row. It contains safe profile
fields only; it never contains phone, WhatsApp, or private email.

```ts
const { data, error } = await supabase.rpc('get_profile_detail', {
  p_profile_id: profileId
})
```

### `search_profiles(...)`

Authenticated callers with an approved, non-deleted profile receive approved,
non-deleted public profiles. It supports gender, age, religion, caste, state, city,
education, a 1–50 result limit, and descending keyset cursors (`created_at`, `id`).
It does not return auth user IDs, exact address, or contact data. A missing gender
filter defaults to the opposite gender for male/female accounts.

```ts
const { data, error } = await supabase.rpc('search_profiles', {
  p_gender: 'female',
  p_age_min: 25,
  p_age_max: 35,
  p_religion_id: null,
  p_caste_id: null,
  p_state: 'Tamil Nadu',
  p_city: null,
  p_education_id: null,
  p_cursor_created_at: null,
  p_cursor_id: null,
  p_limit: 20
})
```

## Profiles

Members read their own profile, partner preferences and photos using the `app` schema.
Administrators edit details and preferences in **Admin / Users / Edit profile**
through `admin_update_user_profile`. Administrators publish complete profiles from
the same editor. Migration 033 enables publishing directly from a draft.

```ts
await supabase.rpc('admin_set_profile_status', { p_profile_id: profileId, p_status: 'approved' })
```

Soft deletion is performed by staff through `admin_set_profile_status` with
`p_status: 'deleted'`. Deleted profiles are filtered from all public surfaces.

## Interests

### `send_interest(p_receiver_profile_id, p_message)`

Creates an interest with `sender_user_id = auth.uid()`. A member can send an
interest before their own profile is published. The target is supplied as a
published profile ID and resolved server-side. Self-interests, blocked pairs, duplicate open interests, messages over
500 characters, and requests above the daily cap fail.

```ts
await supabase.rpc('send_interest', {
  p_receiver_profile_id: targetProfileId,
  p_message: 'Hello'
})
```

### `respond_interest(p_interest_id, p_status)`

Only the receiver can set a pending interest to `accepted` or `declined`.

```ts
await supabase.rpc('respond_interest', {
  p_interest_id: interestId,
  p_status: 'accepted'
})
```

### `withdraw_interest(p_interest_id)`

Only the sender can withdraw a pending or accepted interest.

```ts
await supabase.rpc('withdraw_interest', { p_interest_id: interestId })
```

Interests are readable only by their sender, receiver, or staff.

## Contact details

Owners maintain their own `user_contact_details` row. Other users must call
`get_contact_details`; direct table reads do not reveal another user's contact data.
The target and viewer must have approved, non-deleted profiles, an accepted interest
in either direction, and no block between them. Staff contact access is separate and
must use the audited `admin_get_contact` RPC with a required reason.

```ts
const { data, error } = await supabase.rpc('get_contact_details', {
  p_target_user_id: targetUserId
})
```

## Photos and Storage

| Bucket | Access |
|---|---|
| `photos-pending` | Existing files remain available according to moderation rules |
| `photos-approved` | Staff writes; approved linked photos are readable to authenticated users |
| `horoscopes-private` | Owner and staff only |
| `cms-assets` | Staff only |

All buckets are private and limited to 5 MB. Photo buckets accept JPEG, PNG, and
WebP. Horoscope files accept JPEG, PNG, and PDF. CMS assets additionally accept SVG.
Set the `APP_ALLOWED_ORIGINS` Edge Function secret to a comma-separated list of exact
staging/local origins required for browser use. Keep `SUPABASE_SERVICE_ROLE_KEY`
server-side as a function secret only; never expose it as a `VITE_*` variable.

```ts
await supabase.storage
  .from('photos-approved')
  .upload(`${memberId}/photo.jpg`, file, { contentType: 'image/jpeg' })
```

Administrators attach the uploaded file with `add_profile_photo` and remove it with
`remove_profile_photo`. The owner and authorized staff use short-lived signed URLs
for private previews. Review of existing pending uploads
must call the `review-photo` Edge Function with `{ photo_id, status, reason? }`; it
validates staff access and pending state, copies approval into an owner-derived path,
updates the row through `admin_review_photo`, then removes the pending object. Do not
call `admin_review_photo` directly from the browser.

## Shortlists

`toggle_shortlist(p_profile_id)` adds or removes an approved profile from the
authenticated user's shortlist. The `shortlists` table is owner-only. Search uses a
keyset cursor (`created_at`, `id`); pass both cursor fields from the last returned row
for the next page.

```ts
await supabase.rpc('toggle_shortlist', { p_profile_id: profileId })
```

## Staff RPCs

The following require staff or admin role:

- `admin_list_pending_profiles()`
- `admin_list_pending_photos()`
- `admin_list_users()`
- `admin_set_profile_status(p_profile_id, p_status, p_reason)`
- `admin_review_photo(p_photo_id, p_status, p_reason, p_approved_storage_path)`
- `admin_dashboard_stats()`

Admins are represented by `app.user_roles.role = 'admin'`; moderators use
`'moderator'`. Staff cannot mutate the role table through the client.

## CMS and success stories

Published CMS pages, banners, FAQs, testimonials, and success stories are publicly
readable. Staff-only policies protect all writes. Use normal Supabase table reads
with the `app` schema and filter published/active content.

## Contact form

Anonymous and authenticated callers may insert `app.contact_messages` rows with:
`name` up to 120 characters, `email` up to 320 characters, and `message` up to
5000 characters. Only staff can read submissions.

```ts
await supabase.from('contact_messages').insert({
  name,
  email,
  message
})
```

## Error handling

RPCs return explicit database errors such as `AUTH_REQUIRED`,
`APPROVED_PROFILE_REQUIRED`, `CONTACT_NOT_AVAILABLE`, `INTEREST_NOT_FOUND`, and
`STAFF_REQUIRED`. The frontend should display a user-safe message and log the
operation context without logging contact data or access tokens.
