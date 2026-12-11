import { Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { Heart, Search, Sparkles, UserRound } from 'lucide-react'
import { useAuth } from '../app/AuthContext'
import { BRAND_NAME } from '../app/branding'
import { Card, Button, Modal, Skeleton } from '../components/ui'
import { requireSupabase } from '../lib/userData'
import uiStyles from '../components/ui/ui.module.css'
import styles from './app-pages.module.css'

export function UserDashboard() {
  const { user } = useAuth()
  const userId = user?.id
  const [counts, setCounts] = useState({ saved: 0, received: 0, sent: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!userId) return
    const client = requireSupabase()
    void Promise.all([
      client.from('shortlists').select('shortlisted_profile_id', { count: 'exact', head: true }).eq('user_id', userId),
      client.from('interests').select('id', { count: 'exact', head: true }).eq('receiver_user_id', userId),
      client.from('interests').select('id', { count: 'exact', head: true }).eq('sender_user_id', userId),
    ]).then(([saved, received, sent]) => {
      const queryError = [saved.error, received.error, sent.error].find(Boolean)
      if (queryError) throw queryError
      setCounts({ saved: saved.count ?? 0, received: received.count ?? 0, sent: sent.count ?? 0 })
    }).catch(cause => setError(cause instanceof Error ? cause.message : 'Unable to load your dashboard.')).finally(() => setLoading(false))
  }, [userId])
  if (loading) return <section><Skeleton height={38} width="60%" /><Skeleton height={22} width="45%" /><div className={styles.statCards}>{[1, 2, 3].map(item => <Card key={item}><Skeleton height={32} /><Skeleton height={80} /></Card>)}</div></section>
  if (error) return <section><h1>Welcome to {BRAND_NAME}</h1><Card className={styles.dashboardError}><p role="alert">{error}</p></Card></section>
  const activity = [
    { Icon: Heart, count: counts.saved, label: 'Saved profiles', link: 'View shortlist', to: '/app/shortlist' },
    { Icon: UserRound, count: counts.received, label: 'Received interests', link: 'Review interests', to: '/app/interests' },
    { Icon: Search, count: counts.sent, label: 'Sent interests', link: 'View sent interests', to: '/app/interests?tab=sent' },
  ]

  return (
    <section>
      <header className={styles.dashboardHeading}>
        <h1>Welcome to {BRAND_NAME}</h1>
        <p className={styles.lead}>Find matches, review interests, and revisit your saved profiles.</p>
      </header>
      <Card className={styles.nextAction}>
        <span className={styles.cardIcon}><Sparkles aria-hidden="true" /></span>
        <div>
          <h2>Explore matches</h2>
          <p>Browse member profiles and find people whose values and plans feel aligned.</p>
          <div className={styles.dashboardActions}>
            <Link className={`${uiStyles.button} ${uiStyles.primary} ${styles.buttonLink}`} to="/app/search">Explore matches</Link>
            <Link className={`${uiStyles.button} ${uiStyles.secondary} ${styles.buttonLink}`} to="/app/profile">View my profile</Link>
          </div>
        </div>
      </Card>
      <div className={styles.statCards}>
        {activity.map(({ Icon, count, label, link, to }) => (
          <Card className={styles.statCard} key={label}>
            <span className={styles.cardIcon}><Icon size={20} aria-hidden="true" /></span>
            <div className={styles.statDetails}>
              <h2>{label}</h2>
              <strong>{count.toLocaleString()}</strong>
              <Link to={to}>{link}</Link>
            </div>
          </Card>
        ))}
      </div>
    </section>
  )
}
export function SettingsPage() {
  const { user } = useAuth()
  const [confirming, setConfirming] = useState(false)
  const [requesting, setRequesting] = useState(false)
  const [requestError, setRequestError] = useState('')
  const [requestNotice, setRequestNotice] = useState('')

  async function requestDeletion() {
    setRequesting(true); setRequestError(''); setRequestNotice('')
    try {
      const { error } = await requireSupabase().from('account_deletion_requests').insert({ user_id: user!.id, status: 'requested' })
      if (error) throw error
      setConfirming(false); setRequestNotice('Your account deletion request was submitted. Our team will review it.')
    } catch (cause) { setRequestError(cause instanceof Error ? cause.message : 'Unable to submit your request.') }
    finally { setRequesting(false) }
  }

  return <section className={styles.settingsPage}><span className={styles.eyebrow}>{BRAND_NAME}</span><h1>Settings</h1><p className={styles.lead}>Manage your account requests.</p><Card className={styles.settingsCard}><h2>Account</h2><p>{user?.email}</p></Card>
    <Card className={styles.settingsCard}><h2>Delete account</h2><p>Request deletion of your Inaiyam account and associated profile data. A staff member will review the request.</p>{requestError && <p className={styles.settingsError} role="alert">{requestError}</p>}{requestNotice && <p className={styles.settingsSuccess} role="status">{requestNotice}</p>}<Button variant="secondary" onClick={() => setConfirming(true)}>Request account deletion</Button></Card>
    <Modal title="Request account deletion?" open={confirming} onClose={() => setConfirming(false)}><div className={styles.settingsForm}><p>This submits a request for staff review. You can continue using your account while it is reviewed.</p>{requestError && <p className={styles.settingsError} role="alert">{requestError}</p>}<div className={styles.settingsActions}><Button variant="secondary" onClick={() => setConfirming(false)} disabled={requesting}>Cancel</Button><Button onClick={() => void requestDeletion()} disabled={requesting}>{requesting ? 'Submitting…' : 'Confirm request'}</Button></div></div></Modal>
  </section>
}
