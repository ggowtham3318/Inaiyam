import type { ReactNode } from 'react'
import { Input, Select } from '../components/ui'
import type { AdminUserProfile } from '../lib/adminData'
import { indiaStatesAndTerritories } from '../lib/locations'
import type { getMaritalStatuses } from '../lib/userData'
import styles from './admin-pages.module.css'

export type AdminProfileDetails = Omit<AdminUserProfile, 'profile_id' | 'user_id' | 'email' | 'gender'> & {
  gender: AdminUserProfile['gender'] | ''
}

export function AdminProfileFields({ profile, statuses, busy, required = false, credentials, update }: {
  profile: AdminProfileDetails
  statuses: Awaited<ReturnType<typeof getMaritalStatuses>>
  busy: boolean
  required?: boolean
  credentials: ReactNode
  update: <K extends keyof AdminProfileDetails>(field: K, value: AdminProfileDetails[K]) => void
}) {
  const stateOptions: readonly string[] = indiaStatesAndTerritories
  const country = profile.country ?? 'India'
  return <>
    <section className={styles.profileSection}>
      <h3>Basic information</h3>
      <div className={styles.inviteGrid}>
        <Input label="Display name" required minLength={required ? 2 : undefined} maxLength={100} value={profile.display_name ?? ''} onChange={event => update('display_name', event.target.value)} disabled={busy} />
        <Input label="Date of birth" type="date" required={required} value={profile.date_of_birth ?? ''} onChange={event => update('date_of_birth', event.target.value || null)} disabled={busy} />
        {credentials}
        <Input label="Mobile number" type="tel" inputMode="numeric" maxLength={10} pattern="[6-9][0-9]{9}" value={profile.mobile_number?.replace(/^\+91/, '') ?? ''} onChange={event => {
          const digits = event.target.value.replace(/\D/g, '').slice(0, 10)
          update('mobile_number', digits ? `+91${digits}` : null)
        }} disabled={busy} />
        <Select label="Profile gender" required={required} value={profile.gender} onChange={event => update('gender', event.target.value as AdminUserProfile['gender'])} disabled={busy}>
          <option value="" disabled>Choose gender</option><option value="other">Prefer to describe later</option><option value="female">Woman</option><option value="male">Man</option>
        </Select>
        <Select label="Marital status" required={required} value={profile.marital_status_id ?? ''} onChange={event => update('marital_status_id', event.target.value || null)} disabled={busy}>
          <option value="">Choose one</option>
          {profile.marital_status_id && !statuses.some(item => item.id === profile.marital_status_id) && <option value={profile.marital_status_id}>Current status</option>}
          {statuses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </Select>
      </div>
    </section>
    <section className={styles.profileSection}>
      <h3>Location and work</h3>
      <div className={styles.inviteGrid}>
        <Input label="City" required={required} minLength={required ? 2 : undefined} maxLength={100} value={profile.city ?? ''} onChange={event => update('city', event.target.value)} disabled={busy} />
        <Select label="State / Union Territory" required={required} value={profile.state ?? ''} onChange={event => update('state', event.target.value || null)} disabled={busy}>
          <option value="">Choose a state or union territory</option>
          {profile.state && !stateOptions.includes(profile.state) && <option value={profile.state}>{profile.state}</option>}
          {stateOptions.map(state => <option key={state}>{state}</option>)}
        </Select>
        <Input label="Country" required={required} maxLength={100} value={country} onChange={event => update('country', event.target.value)} disabled={busy} />
        <Input label="Occupation" required={required} minLength={required ? 2 : undefined} maxLength={200} value={profile.occupation ?? ''} onChange={event => update('occupation', event.target.value)} disabled={busy} />
      </div>
      <label className={styles.textareaLabel}>Full address<textarea required={required} minLength={required ? 10 : undefined} rows={3} maxLength={1000} value={profile.full_address ?? ''} onChange={event => update('full_address', event.target.value)} disabled={busy} /></label>
    </section>
    <section className={styles.profileSection}>
      <h3>About you</h3>
      <label className={styles.textareaLabel}>Short introduction<textarea required={required} minLength={required ? 30 : undefined} rows={4} maxLength={5000} value={profile.about_me ?? ''} onChange={event => update('about_me', event.target.value)} disabled={busy} /></label>
    </section>
    <section className={styles.profileSection}>
      <h3>Partner preferences</h3>
      <label className={styles.textareaLabel}>What are you looking for in a partner?<textarea required={required} minLength={required ? 10 : undefined} rows={4} maxLength={2000} value={profile.partner_preferences} onChange={event => update('partner_preferences', event.target.value)} disabled={busy} /></label>
    </section>
  </>
}
