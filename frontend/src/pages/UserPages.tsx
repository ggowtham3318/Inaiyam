import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { ArrowLeft, Heart, HeartHandshake, MapPin, Send, Sparkles, UserRound } from 'lucide-react'
import { useAuth } from '../app/AuthContext'
import { Badge, Button, Card, EmptyState, Input, Modal, Select, Skeleton, Toast } from '../components/ui'
import { getPhotoPreviewUrl, getProfileDetail, requireSupabase, searchProfiles, type Interest, type ProfileCursor, type PublicProfile } from '../lib/userData'
import { indiaStatesAndTerritories } from '../lib/locations'
import styles from './user-pages.module.css'

function DataState({ loading, error, children }: { loading: boolean; error: string; children: React.ReactNode }) {
  if (loading) return <div className={styles.loadingGrid}><Skeleton height={160} /><Skeleton height={160} /><Skeleton height={160} /></div>
  if (error) return <Card><p className={styles.error} role="alert">{error}</p></Card>
  return <>{children}</>
}

function ProfileCard({ profile, shortlisted, onShortlist }: { profile: PublicProfile; shortlisted?: boolean; onShortlist?: () => void }) {
  return <Card className={styles.profileCard}><div className={styles.profileImage}><ProfilePhoto profileId={profile.id} /></div><div className={styles.profileCardBody}><div className={styles.cardTitle}><div><h3>{profile.display_name || 'Inaiyam member'}</h3>{profile.age && <span>{profile.age} years</span>}</div>{onShortlist && <button className={styles.iconButton} aria-label={shortlisted ? 'Remove from shortlist' : 'Add to shortlist'} onClick={onShortlist}><Heart size={19} fill={shortlisted ? 'currentColor' : 'none'} /></button>}</div><div className={styles.facts}>{profile.city && <span><MapPin size={14} />{profile.city}</span>}{profile.education_name && <span>{profile.education_name}</span>}{profile.occupation && <span>{profile.occupation}</span>}</div><div className={styles.profileActions}><Link className={styles.viewLink} to={`/app/profile/${profile.id}`}>View profile <ArrowLeft size={15} className={styles.arrow} /></Link><Link className={styles.interestLink} to={`/app/profile/${profile.id}?interest=1`}>Send interest</Link></div></div></Card>
}

function ProfilePhoto({ profileId }: { profileId: string }) {
  const [photoUrl, setPhotoUrl] = useState('')
  useEffect(() => {
    let active = true
    void Promise.resolve(requireSupabase().rpc('get_profile_photos', { p_profile_id: profileId })).then(async ({ data, error }) => {
      if (error || !data?.length) return
      const photo = data[0] as { storage_bucket: string; storage_path: string }
      const url = await getPhotoPreviewUrl(photo.storage_bucket, photo.storage_path)
      if (active) setPhotoUrl(url)
    }).catch(() => undefined)
    return () => { active = false }
  }, [profileId])
  return photoUrl ? <img src={photoUrl} alt="Profile" loading="lazy" decoding="async" /> : <UserRound size={42} aria-label="No profile photo" />
}

function getProfileSearchError(cause: unknown) {
  const error = cause as { code?: string; message?: string } | null
  if (error?.message?.includes('AUTH_REQUIRED')) {
    return 'Sign in to search for profiles.'
  }
  if (error?.message === 'SEARCH_INVALID_AGE') return 'Choose an age range between 18 and 100.'
  if (error?.message === 'SEARCH_RATE_LIMIT') return 'Please wait a minute before searching again.'
  if (error?.message === 'PROFILE_BROWSING_UNAVAILABLE') return 'Profile browsing is unavailable for this account.'
  return cause instanceof Error ? cause.message : 'We could not load profiles right now.'
}

const interestErrors: Record<string, string> = {
  AUTH_REQUIRED: 'Sign in to send an interest.',
  INTEREST_SENDER_UNAVAILABLE: 'This account cannot send interests.',
  RECEIVER_PROFILE_NOT_FOUND: 'This profile is no longer available.',
  INTEREST_SELF: 'You cannot send an interest to your own profile.',
  INTEREST_BLOCKED: 'You cannot send an interest to this profile.',
  INTEREST_MESSAGE_TOO_LONG: 'Keep your message to 500 characters or fewer.',
  INTEREST_DAILY_LIMIT: 'You have reached today’s interest limit. Try again tomorrow.',
  INTEREST_ALREADY_EXISTS: 'You already have an interest with this member. Check your Sent tab.',
}

export function SearchPage() {
  const [searchParams] = useSearchParams()
  const { user } = useAuth()
  const userId = user?.id
  const [profiles, setProfiles] = useState<PublicProfile[]>([]); const [shortlisted, setShortlisted] = useState<Set<string>>(new Set()); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [toast, setToast] = useState(''); const [page, setPage] = useState(0); const [hasMore, setHasMore] = useState(false); const cursors = useRef<(ProfileCursor | undefined)[]>([undefined])
  const { register, handleSubmit, getValues } = useForm({ defaultValues: { gender: '', ageMin: searchParams.get('ageMin') ?? '', ageMax: searchParams.get('ageMax') ?? '', city: searchParams.get('city') ?? '', state: '' } })
  const appliedFilters = useRef(getValues())
  const latestRequest = useRef({ id: 0 }).current
  const load = useCallback(async (nextPage = 0) => {
    const id = ++latestRequest.id
    const filters = appliedFilters.current
    setLoading(true); setError('')
    try {
      const pageCursor = nextPage === 0 ? undefined : cursors.current[nextPage]
      const result = await searchProfiles({ ...filters, ageMin: filters.ageMin ? Number(filters.ageMin) : undefined, ageMax: filters.ageMax ? Number(filters.ageMax) : undefined, cursor: pageCursor, limit: 21 })
      if (id !== latestRequest.id) return
      const nextProfiles = result.slice(0, 20)
      setProfiles(nextProfiles)
      setPage(nextPage)
      setHasMore(result.length > 20)
      const last = nextProfiles[nextProfiles.length - 1]
      cursors.current = cursors.current.slice(0, nextPage + 1)
      if (last) cursors.current[nextPage + 1] = { created_at: last.created_at, id: last.id }
    }
    catch (cause) { if (id === latestRequest.id) setError(getProfileSearchError(cause)) }
    finally { if (id === latestRequest.id) setLoading(false) }
  }, [latestRequest])
  useEffect(() => {
    void load(0)
    return () => { latestRequest.id++ }
  }, [load, latestRequest])
  useEffect(() => {
    if (!userId) return
    const request = new AbortController()
    void Promise.resolve(requireSupabase().from('shortlists').select('shortlisted_profile_id')
      .eq('user_id', userId).abortSignal(request.signal)).then(({ data, error: listError }) => {
      if (request.signal.aborted) return
      if (listError) setToast('Could not load your saved profiles.')
      else setShortlisted(new Set((data ?? []).map(row => row.shortlisted_profile_id)))
    }, () => {
      if (!request.signal.aborted) setToast('Could not load your saved profiles.')
    })
    return () => request.abort()
  }, [userId])
  async function toggleShortlist(profileId: string) {
    try {
      const { data, error: rpcError } = await requireSupabase().rpc('toggle_shortlist', { p_profile_id: profileId })
      if (rpcError) throw rpcError
      setShortlisted(current => {
        const next = new Set(current)
        if (data) {
          next.add(profileId)
        } else {
          next.delete(profileId)
        }
        return next
      })
    } catch { setToast('Could not update your shortlist. Please try again.') }
  }
  return <section><div className={styles.pageHeading}><div><span className={styles.eyebrow}>Discover thoughtfully</span><h1>Explore matches</h1><p>Use a few filters, then take your time with each profile.</p></div></div><Card className={styles.filterCard}><form className={styles.filters} onSubmit={handleSubmit(values => { appliedFilters.current = values; return load() })}><Select label="Gender" {...register('gender')}><option value="">Everyone</option><option value="female">Women</option><option value="male">Men</option><option value="other">Other</option></Select><Input label="Age from" type="number" min="18" max="100" {...register('ageMin')} /><Input label="Age to" type="number" min="18" max="100" {...register('ageMax')} /><Input label="City" placeholder="Chennai" {...register('city')} /><div><Input label="State / Union Territory" list="profile-search-states" placeholder="All states and territories" {...register('state')} /><datalist id="profile-search-states">{indiaStatesAndTerritories.map(state => <option key={state} value={state} />)}</datalist></div><Button type="submit">Search</Button></form></Card><DataState loading={loading} error={error}>{profiles.length === 0 ? <Card><EmptyState title="No profiles found"><p>Try widening your search and discover a new possibility.</p></EmptyState></Card> : <><div className={styles.profileGrid}>{profiles.map(profile => <ProfileCard key={profile.id} profile={profile} shortlisted={shortlisted.has(profile.id)} onShortlist={() => void toggleShortlist(profile.id)} />)}</div><div className={styles.pageActions}><Button variant="secondary" disabled={page === 0} onClick={() => void load(page - 1)}>Previous</Button><span>Page {page + 1}</span><Button variant="secondary" disabled={!hasMore} onClick={() => void load(page + 1)}>Next</Button></div></>}</DataState>{toast && <Toast message={toast} onClose={() => setToast('')} />}</section>
}

export function ProfileDetailPage() {
  const { profileId } = useParams(); const [searchParams] = useSearchParams(); const navigate = useNavigate(); const [profile, setProfile] = useState<PublicProfile | null>(null); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [actionError, setActionError] = useState(''); const [notice, setNotice] = useState(''); const [message, setMessage] = useState(''); const [modalOpen, setModalOpen] = useState(searchParams.get('interest') === '1'); const [sending, setSending] = useState(false); const [safetyAction, setSafetyAction] = useState<'report' | 'block' | null>(null); const [reportCategory, setReportCategory] = useState('fake_profile'); const [reportDescription, setReportDescription] = useState(''); const [blockReason, setBlockReason] = useState('Safety concern'); const [safetyBusy, setSafetyBusy] = useState(false)
  useEffect(() => { if (!profileId) return; void getProfileDetail(profileId).then(setProfile).catch(cause => setError(cause instanceof Error ? cause.message : 'Unable to load this profile.')).finally(() => setLoading(false)) }, [profileId])
  async function sendInterest() {
    if (!profile || sending) return
    setSending(true)
    setActionError('')
    try {
      const { error: rpcError } = await requireSupabase().rpc('send_interest', { p_receiver_profile_id: profile.id, p_message: message.trim() || null })
      if (rpcError) throw rpcError
      navigate('/app/interests?tab=sent')
    } catch (cause) {
      const reason = typeof cause === 'object' && cause && 'message' in cause ? String(cause.message) : ''
      setActionError(interestErrors[reason] ?? 'Unable to send this interest. Please try again.')
    } finally { setSending(false) }
  }
  async function shortlist() {
    if (!profile) return
    setActionError('')
    try {
      const { data, error: rpcError } = await requireSupabase().rpc('toggle_shortlist', { p_profile_id: profile.id })
      if (rpcError) throw rpcError
      setNotice(data ? 'Added to your shortlist.' : 'Removed from your shortlist.')
    } catch (cause) { setActionError(cause instanceof Error ? cause.message : 'Unable to update your shortlist.') }
  }
  async function submitSafetyAction() {
    if (!profile || !safetyAction) return
    setSafetyBusy(true); setActionError('')
    try {
      const client = requireSupabase()
      if (safetyAction === 'report') {
        const { error: rpcError } = await client.rpc('report_profile', { p_profile_id: profile.id, p_category: reportCategory, p_description: reportDescription.trim() })
        if (rpcError) throw rpcError
        setNotice('Thank you. Your report has been sent to our team for review.')
      } else {
        const { error: rpcError } = await client.rpc('block_profile', { p_profile_id: profile.id, p_reason: blockReason })
        if (rpcError) throw rpcError
        navigate('/app/search', { replace: true })
      }
      setSafetyAction(null); setReportDescription('')
    } catch (cause) { setActionError(cause instanceof Error ? cause.message : `Unable to ${safetyAction} this profile.`) }
    finally { setSafetyBusy(false) }
  }
  const canSubmitReport = reportDescription.trim().length >= 10 && reportDescription.trim().length <= 1000
  const safetyTitle = safetyAction === 'report' ? 'Report this profile?' : 'Block this profile?'
  return <section><Link className={styles.backLink} to="/app/search"><ArrowLeft size={16} />Back to search</Link><DataState loading={loading} error={error}>{profile && <div className={styles.detailGrid}><div className={styles.detailPhoto}><ProfilePhoto profileId={profile.id} /></div><Card><span className={styles.eyebrow}>Profile</span><h1>{profile.display_name || 'Inaiyam member'}</h1><div className={styles.detailFacts}>{profile.age && <span>{profile.age} years</span>}{profile.city && <span><MapPin size={15} />{profile.city}</span>}{profile.education_name && <span>{profile.education_name}</span>}</div><p>{profile.about_me || 'This member is building their story on Inaiyam Matrimony.'}</p><div className={styles.formActions}><Button icon={<Heart size={16} />} onClick={() => void shortlist()}>Shortlist</Button><Button variant="secondary" icon={<Send size={16} />} onClick={() => { setActionError(''); setModalOpen(true) }}>Send interest</Button></div><div className={styles.safetyActions}><button type="button" onClick={() => { setActionError(''); setSafetyAction('report') }}>Report profile</button><button type="button" onClick={() => { setActionError(''); setSafetyAction('block') }}>Block profile</button></div>{notice && <p className={styles.success} role="status">{notice}</p>}{!modalOpen && actionError && <p className={styles.error} role="alert">{actionError}</p>}</Card></div>}</DataState>{modalOpen && profile && <div className={styles.inlineModal}><Card><h2>Send a kind first message</h2><p>If this member accepts, they can view the details on your profile, including your saved mobile number and address.</p>{actionError && <p className={styles.error} role="alert">{actionError}</p>}<Input label="Optional message" placeholder="A simple hello goes a long way." maxLength={500} disabled={sending} value={message} onChange={event => setMessage(event.target.value)} /><div className={styles.formActions}><Button onClick={() => void sendInterest()} disabled={sending}>{sending ? 'Sending' : 'Send interest'}</Button><Button variant="ghost" disabled={sending} onClick={() => { setModalOpen(false); setActionError('') }}>Cancel</Button></div></Card></div>}<Modal title={safetyTitle} open={Boolean(safetyAction)} onClose={() => !safetyBusy && setSafetyAction(null)}><div className={styles.safetyDialog}>{safetyAction === 'report' ? <><p>Choose the closest reason and add enough detail for our team to review it.</p><Select label="Report reason" value={reportCategory} onChange={event => setReportCategory(event.target.value)}><option value="fake_profile">Fake or misleading profile</option><option value="harassment">Harassment</option><option value="scam">Scam or suspicious behavior</option><option value="inappropriate_content">Inappropriate content</option><option value="underage">Underage user</option><option value="other">Other</option></Select><label className={styles.textareaLabel}>Details<textarea rows={4} maxLength={1000} value={reportDescription} onChange={event => setReportDescription(event.target.value)} placeholder="Describe what concerned you (10–1,000 characters)." /></label><small>{reportDescription.trim().length}/1,000 characters</small></> : <><p>Blocking hides each other’s profiles from search and profile details and stops further interactions.</p><Select label="Reason for blocking" value={blockReason} onChange={event => setBlockReason(event.target.value)}><option>Safety concern</option><option>Unwanted contact</option><option>Inappropriate behavior</option><option>Other</option></Select><p className={styles.muted}>You can continue using Inaiyam. This profile will no longer be available to you.</p></>}{actionError && <p className={styles.error} role="alert">{actionError}</p>}<div className={styles.formActions}><Button variant="secondary" onClick={() => setSafetyAction(null)} disabled={safetyBusy}>Cancel</Button><Button onClick={() => void submitSafetyAction()} disabled={safetyBusy || (safetyAction === 'report' && !canSubmitReport)}>{safetyBusy ? 'Submitting…' : safetyAction === 'report' ? 'Send report' : 'Confirm block'}</Button></div></div></Modal></section>
}

export function ShortlistPage() {
  const { user } = useAuth(); const [profiles, setProfiles] = useState<PublicProfile[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState('')
  useEffect(() => { if (!user) return; void (async () => { try { const client = requireSupabase(); const { data, error: listError } = await client.from('shortlists').select('shortlisted_profile_id').eq('user_id', user.id); if (listError) throw listError; const rows = await Promise.all((data ?? []).map(row => getProfileDetail(row.shortlisted_profile_id))); setProfiles(rows) } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load your shortlist.') } finally { setLoading(false) } })() }, [user])
  async function removeFromShortlist(profileId: string) {
    try {
      const { data, error: toggleError } = await requireSupabase().rpc('toggle_shortlist', { p_profile_id: profileId })
      if (toggleError) throw toggleError
      if (!data) setProfiles(current => current.filter(profile => profile.id !== profileId))
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to update your shortlist.') }
  }
  return <section><span className={styles.eyebrow}>Saved with intention</span><h1>Your shortlist</h1><p className={styles.lead}>Keep the profiles you would like to revisit.</p><DataState loading={loading} error={error}>{profiles.length ? <div className={styles.profileGrid}>{profiles.map(profile => <ProfileCard key={profile.id} profile={profile} shortlisted onShortlist={() => void removeFromShortlist(profile.id)} />)}</div> : <Card><EmptyState title="Your shortlist is waiting"><p>When a profile feels worth a second look, save it here.</p><Link to="/app/search">Explore profiles</Link></EmptyState></Card>}</DataState></section>
}

const acceptedProfileFields = {
  age: 'Age',
  gender: 'Gender',
  marital_status: 'Marital status',
  height_cm: 'Height (cm)',
  mother_tongue: 'Mother tongue',
  religion: 'Religion',
  caste: 'Caste',
  education: 'Education',
  occupation: 'Occupation',
  city: 'City',
  state: 'State',
  country: 'Country',
  mobile_number: 'Mobile number',
  full_address: 'Full address',
  about_me: 'About me',
  partner_preferences: 'Partner preferences',
}

type AcceptedProfile = { id: string; display_name: string | null } &
  Record<keyof typeof acceptedProfileFields, string | number | null>

function AcceptedProfileDialog({ interestId, onClose }: { interestId: string; onClose: () => void }) {
  const [profile, setProfile] = useState<AcceptedProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function loadProfile() {
      try {
        const { data, error: profileError } = await requireSupabase()
          .rpc('get_accepted_interest_profile', { p_interest_id: interestId }).maybeSingle()
        if (profileError) throw profileError
        if (active) setProfile(data as AcceptedProfile | null)
      } catch {
        if (active) setError('Unable to load this profile. Please try again.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadProfile()
    return () => { active = false }
  }, [interestId])

  return (
    <Modal title={profile?.display_name || 'Full profile'} open scrollable onClose={onClose}>
      {loading && <Skeleton height={160} />}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!loading && !error && !profile && <p>This profile is no longer available.</p>}
      {profile && <>
        <div className={styles.profileImage}><ProfilePhoto profileId={profile.id} /></div>
        <dl className={`${styles.twoCol} ${styles.profileValues}`}>
          {(Object.keys(acceptedProfileFields) as (keyof typeof acceptedProfileFields)[]).map(field => {
            const value = profile[field]
            if (value == null || value === '') return null
            return <div key={field}><dt>{acceptedProfileFields[field]}</dt><dd>{value}</dd></div>
          })}
        </dl>
      </>}
    </Modal>
  )
}

export function InterestsPage() {
  const { user } = useAuth()
  const userId = user?.id
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedTab = searchParams.get('tab')
  const tab = requestedTab === 'sent' || requestedTab === 'accepted' ? requestedTab : 'received'
  const [interests, setInterests] = useState<Interest[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [pending, setPending] = useState<{ id: string; status: 'accepted' | 'declined' | 'withdrawn' } | null>(null)
  const [celebrationId, setCelebrationId] = useState('')
  const [profileInterestId, setProfileInterestId] = useState('')

  const load = useCallback(async () => {
    if (!userId) return
    try {
      const { data, error: listError } = await requireSupabase().rpc('list_my_interests')
      if (listError) throw listError
      setInterests((data ?? []) as Interest[])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load interests.')
    } finally {
      setLoading(false)
    }
  }, [userId])
  useEffect(() => { void load() }, [load])
  const visible = useMemo(() => interests.filter(item => tab === 'accepted' ? item.status === 'accepted' : tab === 'received' ? item.receiver_user_id === userId : item.sender_user_id === userId), [interests, tab, userId])

  async function updateInterest(id: string, status: 'accepted' | 'declined' | 'withdrawn') {
    if (pending) return
    setPending({ id, status })
    setActionError('')
    try {
      const client = requireSupabase()
      const { error: updateError } = status === 'withdrawn'
        ? await client.rpc('withdraw_interest', { p_interest_id: id })
        : await client.rpc('respond_interest', { p_interest_id: id, p_status: status })
      if (updateError) throw updateError
      setInterests(current => current.map(item => item.id === id ? { ...item, status } : item))
      if (status === 'accepted') setCelebrationId(id)
    } catch {
      setActionError(status === 'withdrawn' ? 'Unable to withdraw this interest. Please try again.' : 'Unable to update this interest. Please try again.')
    } finally {
      setPending(null)
    }
  }

  function showTab(nextTab: typeof tab) {
    setCelebrationId('')
    if (nextTab !== tab) setSearchParams({ tab: nextTab })
  }
  return (
    <section>
      <span className={styles.eyebrow}>Meaningful signals</span>
      <h1>Interests</h1>
      <div className={styles.interestTabs}>
        {(['received', 'sent', 'accepted'] as const).map(item => (
          <button type="button" aria-pressed={tab === item} className={tab === item ? styles.activeTab : ''} key={item} onClick={() => showTab(item)}>
            {item[0].toUpperCase() + item.slice(1)}
          </button>
        ))}
      </div>
      <div role="status">
        {celebrationId && (
          <div className={styles.interestCelebration} key={celebrationId}>
            <span className={styles.celebrationIcon} aria-hidden="true">
              <HeartHandshake size={25} />
              <Sparkles className={styles.celebrationSpark} size={16} />
              <span className={styles.celebrationBurst}><i /><i /><i /><i /></span>
            </span>
            <div><strong>Interest accepted!</strong><p>You can now view the member’s full profile.</p></div>
            <Button type="button" variant="secondary" onClick={() => setProfileInterestId(celebrationId)}>View full profile</Button>
          </div>
        )}
      </div>
      <DataState loading={loading} error={error}>
        {visible.length ? (
          <div className={styles.interestList} key={tab}>
            {visible.map(item => (
              <Card className={item.id === celebrationId ? `${styles.interestCard} ${styles.justAccepted}` : styles.interestCard} key={item.id}>
                <div>
                  <strong>{item.receiver_user_id === userId
                    ? item.member_name ? `Interest from ${item.member_name}` : 'Interest from an Inaiyam member'
                    : item.member_name ? `Interest sent to ${item.member_name}` : 'Interest sent'}</strong>
                  <p>{item.message || 'A new beginning starts with a hello.'}</p>
                  {item.status === 'pending' && item.receiver_user_id === userId && (
                    <p>Accept to view this member’s full profile.</p>
                  )}
                  <small>{new Date(item.created_at).toLocaleDateString()}</small>
                </div>
                {item.status === 'accepted' && <Badge>Accepted</Badge>}
                {item.status === 'accepted' && item.receiver_user_id === userId && (
                  <Button type="button" variant="secondary" onClick={() => setProfileInterestId(item.id)}>View full profile</Button>
                )}
                {item.status === 'declined' && <span className={styles.interestStatus}>Declined</span>}
                {item.status === 'withdrawn' && <span className={styles.interestStatus}>Withdrawn</span>}
                {item.status === 'pending' && item.receiver_user_id === userId && (
                  <div className={styles.formActions}>
                    <Button disabled={Boolean(pending)} onClick={() => void updateInterest(item.id, 'accepted')}>{pending?.id === item.id && pending.status === 'accepted' ? 'Accepting…' : 'Accept'}</Button>
                    <Button variant="ghost" disabled={Boolean(pending)} onClick={() => void updateInterest(item.id, 'declined')}>{pending?.id === item.id && pending.status === 'declined' ? 'Declining…' : 'Decline'}</Button>
                  </div>
                )}
                {item.status === 'pending' && item.sender_user_id === userId && (
                  <Button variant="ghost" disabled={Boolean(pending)} onClick={() => void updateInterest(item.id, 'withdrawn')}>{pending?.id === item.id && pending.status === 'withdrawn' ? 'Withdrawing…' : 'Withdraw'}</Button>
                )}
              </Card>
            ))}
          </div>
        ) : (
          <Card><EmptyState title="No interests in this view"><p>Your thoughtful introductions will appear here.</p></EmptyState></Card>
        )}
      </DataState>
      {actionError && <p className={styles.error} role="alert">{actionError}</p>}
      {profileInterestId && userId && <AcceptedProfileDialog key={`${userId}:${profileInterestId}`} interestId={profileInterestId} onClose={() => setProfileInterestId('')} />}
    </section>
  )
}
