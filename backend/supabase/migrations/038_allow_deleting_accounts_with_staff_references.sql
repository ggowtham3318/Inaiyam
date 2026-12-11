-- Keep operational records when their former reviewer or editor is deleted.
alter table app.contact_messages drop constraint contact_messages_handled_by_fkey,
  add constraint contact_messages_handled_by_fkey foreign key (handled_by) references auth.users(id) on delete set null;
alter table app.account_deletion_requests drop constraint account_deletion_requests_reviewed_by_fkey,
  add constraint account_deletion_requests_reviewed_by_fkey foreign key (reviewed_by) references auth.users(id) on delete set null;
alter table app.data_export_requests drop constraint data_export_requests_reviewed_by_fkey,
  add constraint data_export_requests_reviewed_by_fkey foreign key (reviewed_by) references auth.users(id) on delete set null;
alter table app.profile_photos drop constraint profile_photos_reviewed_by_fkey,
  add constraint profile_photos_reviewed_by_fkey foreign key (reviewed_by) references auth.users(id) on delete set null;
alter table app.reports drop constraint reports_resolved_by_fkey,
  add constraint reports_resolved_by_fkey foreign key (resolved_by) references auth.users(id) on delete set null;
alter table app.site_settings drop constraint site_settings_updated_by_fkey,
  add constraint site_settings_updated_by_fkey foreign key (updated_by) references auth.users(id) on delete set null;
alter table app.cms_pages drop constraint cms_pages_updated_by_fkey,
  add constraint cms_pages_updated_by_fkey foreign key (updated_by) references auth.users(id) on delete set null;
alter table app.cms_banners drop constraint cms_banners_updated_by_fkey,
  add constraint cms_banners_updated_by_fkey foreign key (updated_by) references auth.users(id) on delete set null;
alter table app.cms_faqs drop constraint cms_faqs_updated_by_fkey,
  add constraint cms_faqs_updated_by_fkey foreign key (updated_by) references auth.users(id) on delete set null;
alter table app.cms_testimonials drop constraint cms_testimonials_updated_by_fkey,
  add constraint cms_testimonials_updated_by_fkey foreign key (updated_by) references auth.users(id) on delete set null;
alter table app.cms_success_stories drop constraint cms_success_stories_updated_by_fkey,
  add constraint cms_success_stories_updated_by_fkey foreign key (updated_by) references auth.users(id) on delete set null;
