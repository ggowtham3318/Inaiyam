import { useEffect, useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { useAuth } from '../app/AuthContext'
import { Card, EmptyState, Skeleton } from '../components/ui'
import { getMaritalStatuses, getOwnProfile, getProfilePhotos, requireSupabase } from '../lib/userData'
import styles from './user-pages.module.css'

async function loadProfile(userId: string) {
  const profile = await getOwnProfile(userId)
  if (!profile) return null
  const [statuses, photos, preferences] = await Promise.all([
    getMaritalStatuses(),
    getProfilePhotos(profile.id),
    requireSupabase().from('partner_preferences').select('additional_preferences').eq('profile_id', profile.id).maybeSingle(),
  ])
  if (preferences.error) throw preferences.error
  return {
    profile,
    photos,
    maritalStatus: statuses.find(status => status.id === profile.marital_status_id)?.name,
    preferences: preferences.data?.additional_preferences?.description,
  }
}

const genderLabels: Record<string, string> = { female: 'Woman', male: 'Man', other: 'Prefer to describe later' }

export function MyProfilePage() {
  const { user } = useAuth()
  const userId = user?.id
  const [loaded, setLoaded] = useState<{ userId: string; data: Awaited<ReturnType<typeof loadProfile>>; error?: string }>()

  useEffect(() => {
    if (!userId) return
    let active = true
    void loadProfile(userId)
      .then(data => { if (active) setLoaded({ userId, data }) })
      .catch(() => { if (active) setLoaded({ userId, data: null, error: 'Unable to load your profile.' }) })
    return () => { active = false }
  }, [userId])

  if (!loaded || loaded.userId !== userId) return <Skeleton height={160} />
  if (loaded.error) return <Card><p role="alert">{loaded.error}</p></Card>
  const data = loaded.data
  if (!data) return <Card><EmptyState title="Your profile is unavailable"><p>Contact the administrator for help.</p></EmptyState></Card>
  const { profile, photos, maritalStatus, preferences } = data

  return <section>
    <div className={styles.profileHeader}><div><span className={styles.eyebrow}>Your story</span><h1>My profile</h1><p className={styles.lead}>Contact the administrator to update your profile.</p></div></div>
    <Card className={styles.formCard}>
      <div className={styles.statusRow}><span>Status: <strong>{String(profile.status).replace('_', ' ')}</strong></span>{profile.status === 'approved' && <span className={styles.verified}><CheckCircle2 size={16} /> Verified</span>}</div>
      {profile.status === 'rejected' && profile.rejection_reason && <p className={styles.rejection}><strong>Changes requested:</strong> {profile.rejection_reason}</p>}
      <div className={styles.profileForm}>
        <ProfileValues title="Basic information" fields={[
          ['Display name', profile.display_name], ['Date of birth', profile.date_of_birth], ['Email address', user?.email],
          ['Mobile number', profile.mobile_number], ['Profile gender', genderLabels[profile.gender]], ['Marital status', maritalStatus],
        ]} />
        <ProfileValues title="Location and work" fields={[
          ['City', profile.city], ['State / Union Territory', profile.state], ['Country', profile.country],
          ['Occupation', profile.occupation], ['Full address', profile.full_address],
        ]} />
        <ProfileValues title="About you" fields={[[ 'Short introduction', profile.about_me ]]} />
        <ProfileValues title="Partner preferences" fields={[[ 'What are you looking for in a partner?', preferences ]]} />
        <section className={styles.profileSection}>
          <h2>Profile photo</h2>
          {photos.length ? <div className={styles.photoGrid}>{photos.map(photo => <div className={styles.photoItem} key={photo.id}>
            {photo.preview ? <img src={photo.preview} alt="Your profile photo" /> : <div className={styles.photoUnavailable}>Preview unavailable</div>}
            <span>{photo.status === 'approved' ? 'On profile' : photo.status}</span>
          </div>)}</div> : <p>No photo added yet.</p>}
        </section>
      </div>
    </Card>
  </section>
}

function ProfileValues({ title, fields }: { title: string; fields: [string, unknown][] }) {
  return <section className={styles.profileSection}>
    <h2>{title}</h2>
    <dl className={`${styles.twoCol} ${styles.profileValues}`}>{fields.map(([label, value]) => <div key={label}>
      <dt>{label}</dt><dd>{typeof value === 'string' && value.trim() ? value : 'Not provided'}</dd>
    </div>)}</dl>
  </section>
}
