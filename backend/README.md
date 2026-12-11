# Inaiyam Matrimony backend

Supabase backend for a free matrimony application using Postgres, RLS, Auth, and
private Storage. The frontend API contract is documented in [BACKEND_API.md](./BACKEND_API.md).

Run the commands in this document from the `backend` directory.

## Local setup

```powershell
Set-Location backend
npx supabase start
npx supabase db reset
npx supabase gen types typescript --local > types/database.ts
```

Local seed data includes ten approved sample profiles (five men and five women), two
published success stories, and `seed-admin@example.local` with password
`LocalAdmin@12345`. All sample profile accounts use password `LocalUser@12345`;
their emails are `seed-man-01@example.local` through `seed-man-05@example.local`
and `seed-woman-01@example.local` through `seed-woman-05@example.local`. The sample
profiles have stable local-only accounts and include names, ages, cities, occupations,
and introductions for testing search and profile detail screens. Never use these
credentials outside local development.

Run the repeatable local integration suite by providing the local URL, publishable
key, and service-role key without committing them:

```powershell
$env:SUPABASE_URL = "http://127.0.0.1:54321"
$env:RLS_TEST_ALLOW_LOCAL = "true"
npx supabase status -o env | ForEach-Object {
  if ($_ -match '^ANON_KEY="?([^"]+)"?$')         { $env:SUPABASE_ANON_KEY = $Matches[1] }
  if ($_ -match '^SERVICE_ROLE_KEY="?([^"]+)"?$') { $env:SUPABASE_SERVICE_ROLE_KEY = $Matches[1] }
}
$env:SUPABASE_URL
$env:SUPABASE_ANON_KEY.Length
$env:SUPABASE_SERVICE_ROLE_KEY.Length
powershell -ExecutionPolicy Bypass -File .\tests\rls.ps1
# For isolated hosted tests, also set RLS_TEST_APP_ORIGIN to a permitted frontend origin.
```

To exercise admin provisioning, password login and administrator-only recovery,
set the same local environment variables and serve the Edge Functions with
`APP_ALLOWED_ORIGINS=http://localhost:5173` in `supabase/functions/.env`. Run `npx supabase functions serve` in a separate terminal.
```powershell
$env:RLS_TEST_ALLOW_LOCAL = "true"
powershell -ExecutionPolicy Bypass -File .\tests\auth-smoke.ps1
```

The auth smoke test uses the local Mailpit service on port 54324 to check that
the Auth recovery endpoint sends no email. It refuses non-loopback URLs and deletes its
temporary user when it finishes.

## Migrations

Migrations 001-008 establish the schema, RLS, moderation flow, private buckets, and
5 MB file limits. Migration 009 removes paid plans, subscriptions, payment ledgers,
and Razorpay dependencies. Migration 013 is a forward-only staging hardening change:
it restricts profile writes, restores consent, block, cursor-search, interest, contact,
and photo safeguards, and requires complete profile submissions. Apply it only after
a clean local replay and only to a separately verified isolated staging project.

## Production checklist

Before launch:

- Authenticate and link the intended Supabase project.
- Use `npx supabase db push`; never use `db reset` remotely.
- Keep the email provider enabled for password login. Disable public signup, email confirmations, secure password change reauthentication, and the phone provider in the Auth dashboard.
- Apply migration 031 and deploy both admin functions together. Retire the prior
  password-reset Edge Function and keep all password changes on the new admin path.
- Enable the Send Email hook and select `app.suppress_auth_email` from migration 030.
  Remove custom password-recovery templates and legacy Auth messaging hooks and
  providers. The hook suppresses mail from the managed recovery endpoint.
- On upgrades, rerun the Auth smoke test against an isolated project on the target
  Auth version. The database guard requires GoTrue to commit password and app
  metadata updates together. Automatic password hash rewrites can also be blocked
  by the guard. Check existing representative accounts before enabling a hash or
  credential encryption migration.
- Deploy `admin-create-user` and `admin-set-password` and set `APP_ALLOWED_ORIGINS`.
  Set `ADMIN_CREATE_USER_ALLOWED_ORIGINS` for additional origins that need only
  the account-creation endpoint.
- Set minimum password length to 8.
- Set the production Site URL and redirect URLs.
- Expose the `app` schema through the API settings.
- Confirm all four buckets are private and have the migration 008 MIME/size limits.
- Configure backups, PITR, logs, retention, DPDP notices, consent, and deletion
  procedures with the product/legal owner.
- Run `tests/rls.ps1` against an isolated project using the gitignored root `.env` file.

No payment gateway, subscriptions, plans, messaging, or ID-document bucket is part
of this backend.
