# Inaiyam Matrimony

The project is organized as a monorepo:

- [`backend/`](./backend/) - Supabase migrations, Edge Functions, integration tests,
  generated database types, and backend API documentation.
- [`frontend/`](./frontend/) - public site, member area, and admin console.

Administrators create member accounts and manage member passwords in the admin
console. Members sign in with their email and password and contact the administrator
for password changes.

Backend setup and deployment instructions are in
[`backend/README.md`](./backend/README.md).
