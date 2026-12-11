-- Keep historical actor and reviewer IDs after an account is deleted.
-- Updating either reference would also invoke the corresponding write guard.
alter table app.audit_logs drop constraint audit_logs_actor_user_id_fkey;
alter table app.profiles drop constraint profiles_reviewed_by_fkey;
