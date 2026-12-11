import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { UserRound } from 'lucide-react'
import { getOwnProfile, getProfilePhotos } from '../../lib/userData'
import styles from './layout.module.css'

export function ProfileAvatar({ userId, label = 'Your profile' }: { userId?: string; label?: string }) {
  const [failedUrl, setFailedUrl] = useState('')
  const { data: photoUrl } = useQuery({
    queryKey: ['profile-avatar', userId],
    enabled: Boolean(userId),
    staleTime: 60_000,
    queryFn: async () => {
      const profile = userId ? await getOwnProfile(userId) : null
      if (!profile) return ''
      const photos = await getProfilePhotos(profile.id)
      return photos.find(photo => photo.preview)?.preview ?? ''
    },
  })

  return (
    <span className={styles.profileAvatar} role="img" aria-label={label} title={label}>
      {photoUrl && photoUrl !== failedUrl
        ? <img src={photoUrl} alt="" decoding="async" onError={() => setFailedUrl(photoUrl)} />
        : <UserRound size={17} aria-hidden="true" />}
    </span>
  )
}
