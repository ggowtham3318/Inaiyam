# Manual test script

Run these checks against a **local Supabase project** after applying all repository migrations and starting the frontend with the local Supabase URL and anon key. Use synthetic accounts and profile data. Do not run `seed.sql` against a remote project.

## Authentication and consent

1. Open `/signup` and `/register` while signed out and confirm both go to login.
2. As an administrator, create a synthetic member and confirm their admin-entered password works on the first sign-in.
3. Use the contact link in the sign-in password note and confirm it opens Contact.
4. Use **Change password** in **Admin / Users** to set a different password. Check that the old password fails and the replacement works.
5. Sign in as the member and confirm the admin Users route is inaccessible.

## Member profiles

1. Open **Admin → Users** and enter the credentials, full profile details and an optional photo. Select **Create and publish**.
2. Sign in with a different member account and confirm the new profile appears in Discover, opens, and shows its photo if one was added.
3. Open **Edit profile** on the new member's row as an admin. Confirm the details are saved, update a field, and add or remove a photo. For an existing draft, use **Save and publish** and confirm an incomplete draft stays private.
4. Sign in as the new member and open **My profile**. Check the saved details and photos. Confirm there are no edit, upload, delete or submission controls.

## Admin navigation

Open **Dashboard**, **Users**, **Reports**, **Deletion requests**, and **Contact messages** on desktop and mobile. Confirm the dashboard shows the total profile count and each tab opens its corresponding page.

## Settings and account deletion

1. Open Settings as a member and confirm it only shows account information and account deletion. The Auth smoke test covers direct password changes against the server.
2. Submit a deletion request, first canceling once and then confirming it. Verify the request appears in the admin **Deletion requests** page.
3. Mark the request processed and verify its status and completion time update. Confirm the member account is not silently deleted by this action.

## Public contact and staff inbox

1. Open Contact while signed out. Submit empty fields, malformed email, and overlong values; verify validation prevents submission.
2. Submit one valid synthetic message and verify a success state appears and the form clears.
3. Submit repeatedly during the service rate limit window and verify the UI gives a wait-and-retry message if Supabase returns a rate-limit response.
4. As staff, open **Contact messages**, verify the submission content and timestamp, mark it handled, and verify its status changes.
5. As a non-staff account, try the staff message list/update through the API and verify access is denied by privileges/RLS.

## Reporting and blocking

1. Prepare two approved synthetic member profiles and sign in as one of them.
2. On the other profile’s detail page, report it with each available category and a description of at least 10 characters. Verify the report appears in the staff reports queue.
3. Cancel a block confirmation, then block the profile and verify the member returns to search.
4. Search as either member and verify the pair is absent from results. Open the other profile by its direct detail URL and verify it is unavailable.
5. Verify an unrelated member can still find both profiles.

## Homepage search

1. On the homepage, choose an age range and enter a city, then submit **Browse profiles**.
2. Verify navigation to `/app/search` includes `ageMin`, `ageMax`, and `city` query parameters and the search controls show those values.
3. Verify results respect the selected filters; try submitting without a city and verify only the selected ages are carried over.
4. Sign in with a draft profile. Confirm **Everyone** returns published profiles of all genders, opening a result shows its details and photo, and gender and location filters narrow the results.

## Legal pages

1. Open Privacy and Terms from the footer and signup form. Verify the structured sections render and links work on desktop and mobile widths.
2. Search the pages for bracketed fields and confirm they are filled and reviewed before production publication.
3. Confirm the version shown during signup is `v1` and that a new local signup records that version in consent records.
