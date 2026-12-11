import { useEffect, useState } from 'react'
import { Eye, EyeOff, Pencil, KeyRound, RefreshCw, Trash2, Users } from 'lucide-react'
import { Button, Card, EmptyState, Input, Modal, Skeleton } from '../components/ui'
import { completeDeletionRequest, deleteAdminUser, getDeletionRequests, getAdminContactMessages, markContactMessageHandled, getAdminReports, getAdminProfileCount, getAdminUsers, getCmsPages, getCmsStories, saveCmsPage, saveCmsStory, updateReport, type AdminContactMessage, type AdminDeletionRequest, type AdminReport, type AdminUser, type CmsPage, type CmsStory } from '../lib/adminData'
import { useAuth } from '../app/AuthContext'
import { newPasswordFormSchema } from '../lib/passwordSchema'
import { getMaritalStatuses, requireSupabase } from '../lib/userData'
import { AdminProfileFields, type AdminProfileDetails } from './AdminProfileFields'
import { AdminProfileEditor } from './AdminProfileEditor'
import styles from './admin-pages.module.css'

function AdminState({ loading, error, children }: { loading: boolean; error: string; children: React.ReactNode }) {
  if (loading) return <div className={styles.skeletons}><Skeleton height={100} /><Skeleton height={100} /><Skeleton height={100} /></div>
  if (error) return <Card><p className={styles.error} role="alert">{error}</p></Card>
  return <>{children}</>
}

export function AdminDashboardPage() {
  const [count, setCount] = useState<number>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function loadCount() {
    setLoading(true)
    setError('')
    try { setCount(await getAdminProfileCount()) }
    catch { setError('Unable to load the profile count.') }
    finally { setLoading(false) }
  }

  useEffect(() => { void loadCount() }, [])

  return <section className={styles.page}>
    <div className={styles.dashboardHeading}>
      <h1>Dashboard</h1>
      <Button variant="ghost" icon={<RefreshCw size={16} />} onClick={() => void loadCount()} disabled={loading}>Refresh count</Button>
    </div>
    {loading ? <Skeleton height={110} /> : error ? <Card><p className={styles.error} role="alert">{error}</p></Card> :
      <div className={styles.statGrid}><Card className={[styles.stat, styles.statmaroon].join(' ')}>
        <span className={styles.statIcon}><Users /></span><div><strong>{count?.toLocaleString()}</strong><small>Total profiles</small></div>
      </Card></div>}
  </section>
}

function profileStatusLabel(status: string) {
  return status === 'pending_review' ? 'Unpublished' : status.replaceAll('_', ' ')
}

export function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([]); const [query, setQuery] = useState(''); const [loading, setLoading] = useState(true); const [error, setError] = useState('')
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null); const [deletingUser, setDeletingUser] = useState<AdminUser | null>(null); const [actionBusy, setActionBusy] = useState(false); const [actionError, setActionError] = useState('')
  const [passwordUser, setPasswordUser] = useState<AdminUser | null>(null)
  async function loadUsers() { setLoading(true); setError(''); try { setUsers(await getAdminUsers()) } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load users.') } finally { setLoading(false) } }
  useEffect(() => { void loadUsers() }, [])
  async function deleteUser() { if (!deletingUser) return; setActionBusy(true); setActionError(''); try { await deleteAdminUser(deletingUser.user_id); setDeletingUser(null); await loadUsers() } catch (cause) { setActionError(cause instanceof Error ? cause.message : 'Unable to delete this profile.') } finally { setActionBusy(false) } }
  const filtered = users.filter(user => `${user.email} ${profileStatusLabel(user.status)}`.toLowerCase().includes(query.toLowerCase()))
  return <section className={styles.page}><span className={styles.eyebrow}>Community oversight</span><h1>Users</h1><AdminCreateUserForm onCreated={loadUsers} /><div className={styles.toolbar}><Input aria-label="Search users" placeholder="Search email or status" value={query} onChange={event => setQuery(event.target.value)} /><Button variant="ghost" icon={<RefreshCw size={16} />} onClick={() => void loadUsers()}>Refresh</Button></div><AdminState loading={loading} error={error}>{filtered.length ? <div className={styles.tableWrap}><table><thead><tr><th>Email</th><th>Status</th><th>Joined</th><th>Actions</th></tr></thead><tbody>{filtered.map(user => <tr key={user.user_id}><td>{user.email}</td><td><span className={styles.status}>{profileStatusLabel(user.status)}</span></td><td>{new Date(user.created_at).toLocaleDateString()}</td><td><div className={styles.actions}><Button variant="ghost" icon={<Pencil size={14} />} onClick={() => setEditingUser(user)}>Edit profile</Button><Button variant="ghost" icon={<KeyRound size={14} />} onClick={() => setPasswordUser(user)}>Change password</Button><Button variant="secondary" icon={<Trash2 size={14} />} onClick={() => { setActionError(''); setDeletingUser(user) }}>Delete</Button></div></td></tr>)}</tbody></table></div> : <Card><EmptyState title="No users match this search" /></Card>}</AdminState>
    {editingUser && <AdminProfileEditor key={editingUser.user_id} user={editingUser} onClose={() => setEditingUser(null)} onSaved={loadUsers} />}
    {passwordUser && <AdminSetPasswordForm user={passwordUser} onClose={() => setPasswordUser(null)} />}
    <Modal title="Permanently delete user?" open={Boolean(deletingUser)} onClose={() => setDeletingUser(null)}><p>This permanently deletes <strong>{deletingUser?.email}</strong>, their profile, and related account data. This action cannot be undone.</p>{actionError && <p className={styles.error} role="alert">{actionError}</p>}<div className={styles.actions}><Button variant="secondary" onClick={() => setDeletingUser(null)}>Cancel</Button><Button variant="primary" onClick={() => void deleteUser()} disabled={actionBusy}>{actionBusy ? 'Deleting…' : 'Delete permanently'}</Button></div></Modal>
  </section>
}

const emptyAdminProfile: AdminProfileDetails = {
  display_name: '', date_of_birth: null, gender: '', marital_status_id: null, mobile_number: null,
  city: null, state: null, country: 'India', occupation: null, full_address: null, about_me: null,
  partner_preferences: '',
}

function AdminCreateUserForm({ onCreated }: { onCreated: () => Promise<void> }) {
  const [form, setForm] = useState<AdminProfileDetails>(emptyAdminProfile)
  const [emailInput, setEmailInput] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const [photoInputVersion, setPhotoInputVersion] = useState(0)
  const [statuses, setStatuses] = useState<Awaited<ReturnType<typeof getMaritalStatuses>>>([])
  const [lookupError, setLookupError] = useState('')

  useEffect(() => {
    let active = true
    void getMaritalStatuses().then(data => {
      if (active) setStatuses(data)
    }).catch(() => { if (active) setLookupError('Unable to load marital statuses. Refresh the page and try again.') })
    return () => { active = false }
  }, [])
  const [password, setPassword] = useState(''); const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false); const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [creating, setCreating] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState('')
  function update<K extends keyof AdminProfileDetails>(key: K, value: AdminProfileDetails[K]) { setForm(current => ({ ...current, [key]: value })) }
  function validateProfileForm() {
    const displayName = form.display_name?.trim() ?? ''
    if (displayName.length < 2 || displayName.length > 100) return 'Enter a display name of 2 to 100 characters.'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput.trim()) || emailInput.trim().length > 254) return 'Enter a valid email address.'
    if (!form.gender || !['male', 'female', 'other'].includes(form.gender)) return 'Choose a profile gender.'
    const passwordError = adminPasswordError(password, confirmPassword)
    if (passwordError) return passwordError
    return ''
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (creating) return
    setError('')
    setNotice('')
    const profileError = validateProfileForm()
    if (profileError) { setError(profileError); return }
    if (photo && (!['image/jpeg', 'image/png', 'image/webp'].includes(photo.type) || !photo.size || photo.size > 5 * 1024 * 1024)) {
      setError('Choose a JPG, PNG or WEBP image no larger than 5 MB.')
      return
    }

    const email = emailInput.trim().toLowerCase()
    setCreating(true)
    try {
      const payload = new FormData()
      payload.set('details', JSON.stringify({ email, password, profile: form }))
      if (photo) payload.set('photo', photo)
      const { data, error: requestError } = await requireSupabase().functions.invoke('admin-create-user', { body: payload })
      const body = requestError?.context instanceof Response
        ? await requestError.context.json().catch(() => null)
        : data
      if (body?.error === 'USER_ALREADY_EXISTS') throw new Error('An account already exists with this email.')
      if (body?.error === 'ADMIN_REQUIRED') throw new Error('Your session is not authorized to create users.')
      if (body?.error === 'INVALID_USER_DETAILS') throw new Error('Check the account and profile details and try again.')
      if (body?.error === 'INVALID_PROFILE_DETAILS') throw new Error('Check that the profile is complete, the date of birth is valid, and a marital status is selected.')
      if (body?.error === 'INVALID_PROFILE_PHOTO') throw new Error('Choose a JPG, PNG or WEBP image no larger than 5 MB.')
      if (body?.error === 'PROFILE_SAVE_FAILED') throw new Error('The profile could not be saved. You can retry creating this account.')
      if (body?.error === 'PROVISIONING_INCOMPLETE') throw new Error('Account creation was interrupted. Refresh the user list before retrying to check whether the account exists.')
      if (body?.error === 'WEAK_PASSWORD') throw new Error('Choose a stronger password. Use at least 8 characters with uppercase and lowercase letters and a number.')
      if (requestError?.context instanceof Response) {
        if (requestError.context.status === 401) throw new Error('Your admin session expired. Sign in again and retry.')
        if (requestError.context.status === 404) throw new Error('Account creation is unavailable. The admin-create-user function is missing from the configured Supabase project.')
      }
      if (requestError?.name === 'FunctionsFetchError') throw new Error('Could not reach the account creation service. Check your connection and try again.')
      if (requestError || body?.error || body?.ok !== true) throw new Error('Unable to create this user. Check the account details and try again.')

      if (body.profile_saved !== true) throw new Error('The account was created, but its profile could not be confirmed. Refresh the user list before retrying.')
      setNotice(`Account and profile created for ${email}. Share the sign-in details personally with the member.`)
      setForm(emptyAdminProfile)
      setEmailInput('')
      setPhoto(null)
      setPhotoInputVersion(version => version + 1)
      setPassword('')
      setConfirmPassword('')
      setShowPassword(false)
      setShowConfirmPassword(false)
      await onCreated()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create this user.')
    } finally {
      setCreating(false)
    }
  }
  return <Card className={styles.inviteCard}>
    <h2>Create user</h2>
    <p className={styles.muted}>Enter the account and full profile details. The profile is saved as a draft.</p>
    <form className={styles.profileForm} onSubmit={event => void submit(event)}>
      <AdminProfileFields profile={form} statuses={statuses} busy={creating} required update={update}
        credentials={<Input label="Email address" type="email" autoComplete="email" maxLength={254} disabled={creating} value={emailInput} onChange={event => setEmailInput(event.target.value)} required />} />
      <section className={styles.profileSection}>
        <h3>Sign-in password</h3>
        <div className={styles.inviteGrid}><label className={styles.passwordField}><span>Password</span><input type={showPassword ? 'text' : 'password'} autoComplete="new-password" disabled={creating} value={password} onChange={event => setPassword(event.target.value)} required /><button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button><small className={styles.fieldHint}>At least 8 characters.</small></label><label className={styles.passwordField}><span>Confirm password</span><input type={showConfirmPassword ? 'text' : 'password'} autoComplete="new-password" disabled={creating} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} required /><button type="button" aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'} onClick={() => setShowConfirmPassword(value => !value)}>{showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></label></div>
      </section>
      <section className={styles.profileSection}>
        <h3>Profile photo</h3>
        <Input key={photoInputVersion} label="Choose a photo (optional)" type="file" accept="image/jpeg,image/png,image/webp" disabled={creating}
          onChange={event => setPhoto(event.currentTarget.files?.[0] ?? null)} />
        <small className={styles.muted}>JPG, PNG or WEBP ? up to 5 MB</small>
      </section>
      {(lookupError || error) && <p className={styles.error} role="alert">{lookupError || error}</p>}
      {notice && <p className={styles.success} role="status">{notice}</p>}
      <div className={styles.actions}><Button type="submit" disabled={creating || !statuses.length}>{creating ? 'Creating account?' : 'Create user'}</Button></div>
    </form>
  </Card>
}

function adminPasswordError(password: string, confirmPassword: string) {
  const validation = newPasswordFormSchema.safeParse({ password, confirmPassword })
  if (!validation.success) return validation.error.issues[0].message
  if (new TextEncoder().encode(password).length > 72) return 'Use a password no longer than 72 bytes.'
  return ''
}

function AdminSetPasswordForm({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || saved) return
    const validationError = adminPasswordError(password, confirmPassword)
    setError(validationError)
    if (validationError) return

    setBusy(true)
    try {
      const { data, error: requestError } = await requireSupabase().functions.invoke('admin-set-password', {
        body: { user_id: user.user_id, password },
      })
      const body = requestError?.context instanceof Response
        ? await requestError.context.json().catch(() => null)
        : data
      if (body?.error === 'CANNOT_CHANGE_STAFF_PASSWORD') throw new Error('Staff passwords are managed by the system operator.')
      if (body?.error === 'ADMIN_REQUIRED') throw new Error('Your session is not authorized to change passwords.')
      if (body?.error === 'USER_NOT_FOUND') throw new Error('This account no longer exists.')
      if (body?.error === 'weak_password' || body?.error === 'same_password') throw new Error('Choose a different, stronger password.')
      if (requestError || body?.ok !== true) throw new Error('Unable to change the password. Try again.')
      setPassword('')
      setConfirmPassword('')
      setSaved(true)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to change the password.')
    } finally {
      setBusy(false)
    }
  }

  function close() {
    if (!busy) onClose()
  }

  return <Modal title={`Change password for ${user.email}`} open onClose={close}>
    {saved ? <>
      <p className={styles.success} role="status">Password updated. Share the new password securely with the member.</p>
      <div className={styles.actions}><Button onClick={onClose}>Done</Button></div>
    </> : <form className={styles.profileForm} onSubmit={submit}>
      <Input label="New password" type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} disabled={busy} required />
      <Input label="Confirm new password" type="password" autoComplete="new-password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} disabled={busy} required />
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.actions}>
        <Button type="button" variant="secondary" onClick={close} disabled={busy}>Cancel</Button>
        <Button type="submit" disabled={busy}>{busy ? 'Saving password' : 'Change password'}</Button>
      </div>
    </form>}
  </Modal>
}

export function AdminReportsPage() {
  const [reports, setReports] = useState<AdminReport[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [notes, setNotes] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState('')
  async function load() { setLoading(true); try { setReports(await getAdminReports()) } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load reports.') } finally { setLoading(false) } }
  useEffect(() => { void load() }, [])
  async function decide(id: string, status: 'reviewing' | 'resolved' | 'dismissed') { if (saving) return; setSaving(true); setActionError(''); try { const note = notes[id] ?? reports.find(report => report.id === id)?.resolution_notes ?? ''; await updateReport(id, status, note); setReports(current => current.map(report => report.id === id ? { ...report, status, resolution_notes: note || null } : report)) } catch (cause) { setActionError(cause instanceof Error ? cause.message : 'Unable to update this report.') } finally { setSaving(false) } }
  return <section className={styles.page}><span className={styles.eyebrow}>Community safety</span><h1>Reports and flags</h1><p className={styles.lead}>Review concerns raised by members and keep a clear resolution trail.</p>{actionError && <p className={styles.error} role="alert">{actionError}</p>}<AdminState loading={loading} error={error}>{reports.length ? <div className={styles.reportList}>{reports.map(report => <Card key={report.id}><div className={styles.reportHeader}><span className={styles.status}>{report.category.replace('_', ' ')}</span><span className={styles.muted}>{report.status}</span></div><p>{report.description}</p><small className={styles.muted}>Reported {new Date(report.created_at).toLocaleDateString()}</small><Input label="Resolution notes" placeholder="Add a private staff note" value={notes[report.id] ?? report.resolution_notes ?? ''} onChange={event => setNotes(current => ({ ...current, [report.id]: event.target.value }))} /><div className={styles.actions}><Button variant="ghost" disabled={saving} onClick={() => void decide(report.id, 'reviewing')}>Mark reviewing</Button><Button disabled={saving} onClick={() => void decide(report.id, 'resolved')}>Resolve</Button><Button variant="secondary" disabled={saving} onClick={() => void decide(report.id, 'dismissed')}>Dismiss</Button></div></Card>)}</div> : <Card><EmptyState title="No reports to review"><p>The community safety queue is clear.</p></EmptyState></Card>}</AdminState></section>
}

export function AdminDeletionRequestsPage() {
  const { user } = useAuth()
  const [requests, setRequests] = useState<AdminDeletionRequest[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState('')
  async function load() { setLoading(true); setError(''); try { setRequests(await getDeletionRequests()) } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load deletion requests.') } finally { setLoading(false) } }
  useEffect(() => { void load() }, [])
  async function markProcessed(id: string) { if (!user || saving) return; setSaving(true); setActionError(''); try { await completeDeletionRequest(id, user.id); await load() } catch (cause) { setActionError(cause instanceof Error ? cause.message : 'Unable to update this request.') } finally { setSaving(false) } }
  const ordered = [...requests].sort((a, b) => Number(a.status === 'completed') - Number(b.status === 'completed'))
  return <section className={styles.page}><span className={styles.eyebrow}>Account operations</span><h1>Deletion requests</h1><p className={styles.lead}>Review member requests to delete their accounts.</p>{actionError && <p className={styles.error} role="alert">{actionError}</p>}<AdminState loading={loading} error={error}><div className={styles.reportList}>{ordered.length ? ordered.map(request => <Card key={request.id}><div className={styles.reportHeader}><span className={styles.status}>{request.status}</span><span className={styles.muted}>Requested {new Date(request.requested_at).toLocaleString()}</span></div><p>Account user ID: <code>{request.user_id}</code></p>{request.reason && <p>{request.reason}</p>}{request.status !== 'completed' && request.status !== 'rejected' && request.status !== 'cancelled' && <Button disabled={saving} onClick={() => void markProcessed(request.id)}>Mark processed</Button>}{request.completed_at && <small className={styles.muted}>Completed {new Date(request.completed_at).toLocaleString()}</small>}</Card>) : <Card><EmptyState title="No deletion requests"><p>New requests will appear here.</p></EmptyState></Card>}</div></AdminState></section>
}

export function AdminContactMessagesPage() {
  const { user } = useAuth()
  const [messages, setMessages] = useState<AdminContactMessage[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState('')
  async function load() { setLoading(true); setError(''); try { setMessages(await getAdminContactMessages()) } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load contact messages.') } finally { setLoading(false) } }
  useEffect(() => { void load() }, [])
  async function markHandled(id: string) { if (!user || saving) return; setSaving(true); setActionError(''); try { await markContactMessageHandled(id, user.id); setMessages(current => current.map(message => message.id === id ? { ...message, handled_at: new Date().toISOString() } : message)) } catch (cause) { setActionError(cause instanceof Error ? cause.message : 'Unable to update this message.') } finally { setSaving(false) } }
  return <section className={styles.page}><span className={styles.eyebrow}>Community inbox</span><h1>Contact messages</h1><p className={styles.lead}>Messages submitted by visitors to the public contact form.</p>{actionError && <p className={styles.error} role="alert">{actionError}</p>}<AdminState loading={loading} error={error}><div className={styles.reportList}>{messages.length ? messages.map(message => <Card key={message.id}><div className={styles.reportHeader}><a href={`mailto:${message.email}`}>{message.name} · {message.email}</a><span className={styles.status}>{message.handled_at ? 'Handled' : 'New'}</span></div><p className={styles.contactMessageText}>{message.message}</p><small className={styles.muted}>Received {new Date(message.created_at).toLocaleString()}</small>{!message.handled_at && <Button disabled={saving} onClick={() => void markHandled(message.id)}>Mark handled</Button>}</Card>) : <Card><EmptyState title="No contact messages"><p>New submissions will appear here.</p></EmptyState></Card>}</div></AdminState></section>
}

export function AdminCmsPage() {
  const [tab, setTab] = useState<'pages' | 'stories'>('pages'); const [pages, setPages] = useState<CmsPage[]>([]); const [stories, setStories] = useState<CmsStory[]>([]); const [selectedPage, setSelectedPage] = useState<CmsPage | null>(null); const [selectedStory, setSelectedStory] = useState<CmsStory | null>(null); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [notice, setNotice] = useState('')
  async function load() { setLoading(true); try { const [pageRows, storyRows] = await Promise.all([getCmsPages(), getCmsStories()]); setPages(pageRows); setStories(storyRows) } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load CMS content.') } finally { setLoading(false) } }
  useEffect(() => { void load() }, [])
  async function save() { try { if (tab === 'pages' && selectedPage) await saveCmsPage(selectedPage); if (tab === 'stories' && selectedStory) await saveCmsStory(selectedStory); setNotice('CMS content saved.'); void load() } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to save CMS content.') } }
  const pagesView = pages.map(page => <button className={`${styles.cmsItem} ${selectedPage?.id === page.id ? styles.selected : ''}`} key={page.id} onClick={() => setSelectedPage(page)}><strong>{page.title}</strong><span>{page.slug} · {page.status}</span></button>)
  const storiesView = stories.map(story => <button className={`${styles.cmsItem} ${selectedStory?.id === story.id ? styles.selected : ''}`} key={story.id} onClick={() => setSelectedStory(story)}><strong>{story.title}</strong><span>{story.is_published ? 'Published' : 'Draft'}</span></button>)
  return <section className={styles.page}><span className={styles.eyebrow}>Content studio</span><h1>CMS content</h1><p className={styles.lead}>Keep the public Inaiyam Matrimony story current without changing application code.</p><div className={styles.cmsTabs}><button className={tab === 'pages' ? styles.activeTab : ''} onClick={() => setTab('pages')}>Pages</button><button className={tab === 'stories' ? styles.activeTab : ''} onClick={() => setTab('stories')}>Success stories</button></div><AdminState loading={loading} error={error}><div className={styles.cmsGrid}><Card><div className={styles.cmsList}>{tab === 'pages' ? pagesView : storiesView}</div></Card><Card>{tab === 'pages' && selectedPage && <div className={styles.cmsForm}><Input label="Slug" value={selectedPage.slug} onChange={event => setSelectedPage({ ...selectedPage, slug: event.target.value })} /><Input label="Title" value={selectedPage.title} onChange={event => setSelectedPage({ ...selectedPage, title: event.target.value })} /><label className={styles.textareaLabel}>Content<textarea rows={12} value={selectedPage.content} onChange={event => setSelectedPage({ ...selectedPage, content: event.target.value })} /></label><select className={styles.cmsSelect} value={selectedPage.status} onChange={event => setSelectedPage({ ...selectedPage, status: event.target.value as CmsPage['status'] })}><option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option></select><Button onClick={() => void save()}>Save page</Button></div>}{tab === 'stories' && selectedStory && <div className={styles.cmsForm}><Input label="Title" value={selectedStory.title} onChange={event => setSelectedStory({ ...selectedStory, title: event.target.value })} /><label className={styles.textareaLabel}>Story<textarea rows={12} value={selectedStory.story} onChange={event => setSelectedStory({ ...selectedStory, story: event.target.value })} /></label><label className={styles.checkLabel}><input type="checkbox" checked={selectedStory.is_published} onChange={event => setSelectedStory({ ...selectedStory, is_published: event.target.checked })} /> Published</label><Button onClick={() => void save()}>Save story</Button></div>}{((tab === 'pages' && !selectedPage) || (tab === 'stories' && !selectedStory)) && <EmptyState title="Select content to edit"><p>Choose an item from the list.</p></EmptyState>}{notice && <p className={styles.success}>{notice}</p>}</Card></div></AdminState></section>
}
