import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { Menu, X } from 'lucide-react'
import { useState } from 'react'
import { BRAND_NAME } from '../../app/branding'
import { Kolam, LanguageToggle, Thread } from '../ui'
import { useI18n } from '../../app/I18nContext'
import uiStyles from '../ui/ui.module.css'
import styles from './layout.module.css'

export function BrandMark() {
  return <div className={styles.brand}><img className={styles.brandLogo} src="/inaiyam-brand-logo.jpg" alt={BRAND_NAME} /></div>
}

export function PublicLayout() {
  const [open, setOpen] = useState(false); const { t } = useI18n(); const location = useLocation()
  return <div className={styles.publicLayout}><header className={styles.publicHeader}><BrandMark /><button className={styles.menuButton} aria-label={open ? 'Close navigation' : 'Open navigation'} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button><nav className={`${styles.publicNav} ${open ? styles.navOpen : ''}`}><NavLink to="/" end onClick={() => setOpen(false)}>Home</NavLink><NavLink to="/about" onClick={() => setOpen(false)}>{t.about}</NavLink><NavLink to="/how-it-works" onClick={() => setOpen(false)}>How it works</NavLink><NavLink to="/contact" onClick={() => setOpen(false)}>{t.contact}</NavLink><span className={styles.navDivider} /><LanguageToggle /><Link className={`${uiStyles.button} ${uiStyles.primary} ${styles.memberLogin}`} to="/login" onClick={() => setOpen(false)}>{t.memberLogin}</Link></nav></header><div key={location.pathname} className={styles.publicContent}><Outlet /></div><footer className={styles.footer}><Kolam className={styles.footerKolam} /><BrandMark /><Thread /><div className={styles.footerBottom}><span>© {new Date().getFullYear()} {BRAND_NAME}</span><span>Made with care for Tamil families.</span><span><Link to="/privacy">Privacy</Link> · <Link to="/terms">Terms</Link></span></div></footer></div>
}
