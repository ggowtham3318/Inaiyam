import { requireSupabase } from './userData'

export type AdminStats = {
  total_profiles: number
  pending_profiles: number
  open_reports: number
}

export type AdminUser = { user_id: string; email: string; status: string; created_at: string }
export type AdminUserProfile = {
  profile_id: string
  user_id: string
  email: string
  display_name: string | null
  date_of_birth: string | null
  gender: 'male' | 'female' | 'other'
  marital_status_id: string | null
  mobile_number: string | null
  city: string | null
  state: string | null
  country: string
  occupation: string | null
  full_address: string | null
  about_me: string | null
  partner_preferences: string
}
export type PendingProfile = { id: string; user_id: string; display_name: string | null; status: string; city: string | null; created_at: string }
export type AdminReport = { id: string; reporter_user_id: string; reported_user_id: string; category: string; description: string; status: string; resolution_notes: string | null; created_at: string }
export type AdminDeletionRequest = { id: string; user_id: string; status: string; reason: string | null; requested_at: string; completed_at: string | null }
export type AdminContactMessage = { id: string; name: string; email: string; message: string; created_at: string; handled_at: string | null }
export type CmsPage = { id: string; slug: string; title: string; content: string; status: 'draft' | 'published' | 'archived'; updated_at: string }
export type CmsStory = { id: string; title: string; story: string; image_path: string | null; is_published: boolean; updated_at: string }
export async function getAdminStats() {
  const { data, error } = await requireSupabase().rpc('admin_dashboard_stats')
  if (error) throw error
  return data as AdminStats
}

export async function getAdminUsers() {
  const { data, error } = await requireSupabase().rpc('admin_list_users')
  if (error) throw error
  return (data ?? []) as AdminUser[]
}

export async function getAdminUserProfile(userId: string) {
  const { data, error } = await requireSupabase().rpc('admin_get_user_profile', { p_user_id: userId })
  if (error) throw error
  const profile = Array.isArray(data) ? data[0] : data
  if (!profile) throw new Error('User profile not found.')
  return profile as AdminUserProfile
}

export async function updateAdminUserProfile(profile: AdminUserProfile) {
  const { error } = await requireSupabase().rpc('admin_update_user_profile', {
    p_user_id: profile.user_id,
    p_display_name: profile.display_name,
    p_date_of_birth: profile.date_of_birth,
    p_gender: profile.gender,
    p_marital_status_id: profile.marital_status_id,
    p_mobile_number: profile.mobile_number,
    p_city: profile.city,
    p_state: profile.state,
    p_country: profile.country,
    p_occupation: profile.occupation,
    p_full_address: profile.full_address,
    p_about_me: profile.about_me,
    p_partner_preferences: profile.partner_preferences,
  })
  if (error) throw error
}

export async function deleteAdminUser(userId: string) {
  const { data, error } = await requireSupabase().functions.invoke('delete-user', { body: { user_id: userId } })
  if (error) {
    const context = (error as Error & { context?: Response }).context
    if (context) {
      try {
        const body = await context.clone().json() as { error?: string }
        if (body.error === 'ORIGIN_NOT_ALLOWED') throw new Error('This website URL is not allowed by the delete-user function. Add the current frontend URL to APP_ALLOWED_ORIGINS.')
        if (body.error === 'FUNCTION_NOT_CONFIGURED') throw new Error('The delete-user function is missing its Supabase configuration. Deploy it and configure its secrets.')
        if (body.error === 'ADMIN_REQUIRED') throw new Error('Your session is not authorized to permanently delete users.')
        if (body.error === 'USER_DELETE_FAILED') throw new Error('Supabase could not permanently delete this account. Check the Edge Function logs.')
      } catch (cause) {
        if (cause instanceof Error && cause.message !== error.message) throw cause
      }
    }
    throw new Error(`Delete request failed: ${error.message}. Confirm that the delete-user Edge Function is deployed.`)
  }
  if (data?.error) throw new Error(data.error === 'USER_NOT_FOUND' ? 'User account not found.' : data.error === 'CANNOT_DELETE_ADMIN' ? 'Administrator accounts cannot be deleted here.' : 'Unable to permanently delete this account.')
}

export async function getPendingProfiles() {
  const { data, error } = await requireSupabase().rpc('admin_list_pending_profiles')
  if (error) throw error
  return (data ?? []) as PendingProfile[]
}

export async function setProfileStatus(profileId: string, status: 'approved' | 'rejected' | 'suspended' | 'deleted', reason?: string) {
  const { error } = await requireSupabase().rpc('admin_set_profile_status', { p_profile_id: profileId, p_status: status, p_reason: reason || null })
  if (error) throw error
}

export async function getAdminReports() {
  const { data, error } = await requireSupabase().from('reports').select('*').order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as AdminReport[]
}

export async function updateReport(id: string, status: 'reviewing' | 'resolved' | 'dismissed', resolutionNotes: string) {
  const { error } = await requireSupabase().from('reports').update({
    status,
    resolution_notes: resolutionNotes || null,
    resolved_at: status === 'resolved' || status === 'dismissed' ? new Date().toISOString() : null,
  }).eq('id', id)
  if (error) throw error
}

export async function getDeletionRequests() {
  const { data, error } = await requireSupabase().from('account_deletion_requests').select('id,user_id,status,reason,requested_at,completed_at').order('requested_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as AdminDeletionRequest[]
}

export async function completeDeletionRequest(id: string, reviewerId: string) {
  const { error } = await requireSupabase().from('account_deletion_requests').update({ status: 'completed', completed_at: new Date().toISOString(), reviewed_by: reviewerId }).eq('id', id)
  if (error) throw error
}

export async function getAdminContactMessages() {
  const { data, error } = await requireSupabase().from('contact_messages').select('id,name,email,message,created_at,handled_at').order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as AdminContactMessage[]
}

export async function markContactMessageHandled(id: string, staffId: string) {
  const { error } = await requireSupabase().from('contact_messages').update({ handled_at: new Date().toISOString(), handled_by: staffId }).eq('id', id)
  if (error) throw error
}

export async function getCmsPages() {
  const { data, error } = await requireSupabase().from('cms_pages').select('id,slug,title,content,status,updated_at').order('updated_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as CmsPage[]
}

export async function saveCmsPage(page: Pick<CmsPage, 'id' | 'slug' | 'title' | 'content' | 'status'>) {
  const payload = { slug: page.slug, title: page.title, content: page.content, status: page.status }
  const result = page.id ? await requireSupabase().from('cms_pages').update(payload).eq('id', page.id) : await requireSupabase().from('cms_pages').insert(payload)
  if (result.error) throw result.error
}

export async function getCmsStories() {
  const { data, error } = await requireSupabase().from('cms_success_stories').select('id,title,story,image_path,is_published,updated_at').order('updated_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as CmsStory[]
}

export async function saveCmsStory(story: Pick<CmsStory, 'id' | 'title' | 'story' | 'is_published'>) {
  const payload = { title: story.title, story: story.story, is_published: story.is_published }
  const result = story.id ? await requireSupabase().from('cms_success_stories').update(payload).eq('id', story.id) : await requireSupabase().from('cms_success_stories').insert(payload)
  if (result.error) throw result.error
}
