import { useEffect, useState } from 'react'
import { UserRound } from 'lucide-react'
import { getOwnProfile, getPhotoPreviewUrl, requireSupabase } from '../../lib/userData'
import styles from './layout.module.css'

export function ProfileAvatar({ userId, label = 'Your profile' }: { userId?: string; label?: string }) {
  const [photoUrl, setPhotoUrl] = useState('')

  useEffect(() => {
    if (!userId) return
    let active = true
    void getOwnProfile(userId).then(async profile => {
      if (!profile?.id) return
      const { data, error } = await requireSupabase().rpc('get_profile_photos', { p_profile_id: profile.id })
      if (error || !data?.length) return
      const photo = data[0] as { storage_bucket: string; storage_path: string }
      const url = await getPhotoPreviewUrl(photo.storage_bucket, photo.storage_path)
      if (active) setPhotoUrl(url)
    }).catch(error => {
      console.error('Unable to load profile picture.', error)
    })
    return () => { active = false }
  }, [userId])

  return <span className={styles.profileAvatar} aria-label={label} title={label}>{photoUrl ? <img src={photoUrl} alt="" /> : <UserRound size={17} aria-hidden="true" />}</span>
}
