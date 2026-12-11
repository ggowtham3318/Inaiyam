import { useEffect, useState } from 'react'
import { Button, Input, Modal, Skeleton } from '../components/ui'
import { getAdminUserProfile, setProfileStatus, updateAdminUserProfile, type AdminUser, type AdminUserProfile } from '../lib/adminData'
import { AdminProfileFields, type AdminProfileDetails } from './AdminProfileFields'
import { getMaritalStatuses, getProfilePhotos, requireSupabase } from '../lib/userData'
import styles from './admin-pages.module.css'
import profileStyles from './user-pages.module.css'

async function loadProfile(userId: string) {
  const [profile, statuses] = await Promise.all([getAdminUserProfile(userId), getMaritalStatuses()])
  return { profile, statuses, photos: await getProfilePhotos(profile.profile_id) }
}

type Photo = Awaited<ReturnType<typeof getProfilePhotos>>[number]

function errorMessage(cause: unknown, fallback: string) {
  if (typeof cause !== 'object' || !cause || !('message' in cause)) return fallback
  if (cause.message === 'PROFILE_INCOMPLETE') return 'To publish, enter a valid date of birth, marital status, city, state, occupation, an introduction of at least 30 characters, and partner preferences of at least 10 characters.'
  if (cause.message === 'PROFILE_DETAILS_INVALID') return 'Check the profile details, including the date of birth and mobile number.'
  return typeof cause.message === 'string' ? cause.message : fallback
}

export function AdminProfileEditor({ user, onClose, onSaved }: {
  user: AdminUser
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const [loaded, setLoaded] = useState<Awaited<ReturnType<typeof loadProfile>>>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    void loadProfile(user.user_id).then(data => { if (active) setLoaded(data) })
      .catch(cause => { if (active) setError(errorMessage(cause, 'Unable to load this profile.')) })
    return () => { active = false }
  }, [user.user_id])

  function update<K extends keyof AdminProfileDetails>(field: K, value: AdminProfileDetails[K]) {
    if (field === 'gender' && !value) return
    setLoaded(current => current && { ...current, profile: { ...current.profile, [field]: value } })
  }

  async function save(publish: boolean) {
    if (!loaded || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await updateAdminUserProfile(loaded.profile)
      if (publish) {
        setNotice('Profile saved.')
        await setProfileStatus(loaded.profile.profile_id, 'approved')
      }
      onClose()
      await onSaved()
    } catch (cause) { setError(errorMessage(cause, 'Unable to save this profile.')) }
    finally { setBusy(false) }
  }

  async function changePhoto(change: () => Promise<void>) {
    if (!loaded || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try { await change() }
    catch (cause) { setError(errorMessage(cause, 'Unable to update the photo.')) }
    finally {
      try {
        const photos = await getProfilePhotos(loaded.profile.profile_id)
        setLoaded(current => current && { ...current, photos })
      } catch { setError('Unable to refresh photos. Reopen the profile to see its current photos.') }
      setBusy(false)
    }
  }

  async function uploadPhoto(file: File, profile: AdminUserProfile, isPrimary: boolean) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      throw new Error('Choose a JPG, PNG or WEBP image no larger than 5 MB.')
    }
    const client = requireSupabase()
    const bucket = client.storage.from('photos-approved')
    const path = `${profile.user_id}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '-')}`
    const { error: uploadError } = await bucket.upload(path, file, { upsert: false })
    if (uploadError) throw uploadError
    const { error: photoError } = await client.rpc('add_profile_photo', {
      p_profile_id: profile.profile_id, p_storage_path: path, p_is_primary: isPrimary,
    })
    if (photoError) {
      if (photoError.code) await bucket.remove([path])
      throw photoError
    }
    setNotice('Photo added.')
  }

  async function removePhoto(photo: Photo) {
    const client = requireSupabase()
    const { error: removalError } = await client.rpc('remove_profile_photo', { p_photo_id: photo.id })
    if (removalError) throw removalError
    const { error: storageError } = await client.storage.from(photo.storage_bucket).remove([photo.storage_path])
    if (storageError) throw new Error('The photo was removed from the profile, but its file could not be deleted.')
    setNotice('Photo removed.')
  }

  const profile = loaded?.profile

  return <Modal title={`Edit profile · ${user.email}`} open scrollable onClose={() => { if (!busy) onClose() }}>
    {!loaded || !profile ? error ? <p className={styles.error} role="alert">{error}</p> : <Skeleton height={180} /> :
      <form className={styles.profileForm} onSubmit={event => {
        event.preventDefault()
        const action = (event.nativeEvent as SubmitEvent).submitter
        void save(action instanceof HTMLButtonElement && action.value === 'publish')
      }}>
        <AdminProfileFields profile={profile} statuses={loaded.statuses} busy={busy} update={update}
          credentials={<Input label="Email address" type="email" value={profile.email} readOnly />} />
        <section className={styles.profileSection}>
          <h3>Profile photo</h3>
          <Input label="Choose a photo" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void changePhoto(() => uploadPhoto(file, profile, !loaded.photos.some(photo => photo.status === 'approved')))
          }} />
          <small className={styles.muted}>JPG, PNG or WEBP · up to 5 MB</small>
          <div className={profileStyles.photoGrid}>{loaded.photos.map(photo => <div className={profileStyles.photoItem} key={photo.id}>
            {photo.preview ? <img src={photo.preview} alt="Member profile photo" /> : <div className={profileStyles.photoUnavailable}>Preview unavailable</div>}
            <span>{photo.status === 'approved' ? 'On profile' : photo.status}</span>
            <button type="button" aria-label="Remove photo" disabled={busy} onClick={() => void changePhoto(() => removePhoto(photo))}>×</button>
          </div>)}</div>
        </section>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {notice && <p className={styles.success} role="status">{notice}</p>}
        <div className={styles.actions}>
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Working…' : 'Save changes'}</Button>
          {['draft', 'rejected', 'pending_review'].includes(user.status) && <Button type="submit" value="publish" variant="secondary" disabled={busy}>Save and publish</Button>}
        </div>
      </form>}
  </Modal>
}
