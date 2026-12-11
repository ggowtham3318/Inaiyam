import { type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, forwardRef } from 'react'
import { Check, ChevronLeft, ChevronRight, CircleX, X } from 'lucide-react'
import styles from './ui.module.css'
export { LanguageToggle } from './LanguageToggle'
export { LiveStats } from './LiveStats'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'gold'; icon?: ReactNode }
export function Button({ variant = 'primary', icon, children, className = '', ...props }: ButtonProps) { return <button className={`${styles.button} ${styles[variant]} ${className}`} {...props}>{icon}{children}</button> }
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label?: string; hint?: string; error?: string }>(({ label, hint, error, ...props }, ref) => <label className={styles.field}>{label && <span className={styles.label}>{label}</span>}<input ref={ref} className={styles.input} aria-invalid={Boolean(error)} {...props} />{hint && !error && <span className={styles.hint}>{hint}</span>}{error && <span className={styles.error}>{error}</span>}</label>)
Input.displayName = 'Input'
export const Select = forwardRef<HTMLSelectElement, { label?: string; children: ReactNode } & React.SelectHTMLAttributes<HTMLSelectElement>>(({ label, children, ...props }, ref) => <label className={styles.field}>{label && <span className={styles.label}>{label}</span>}<select ref={ref} className={styles.select} {...props}>{children}</select></label>)
Select.displayName = 'Select'
export function Checkbox({ label, ...props }: { label: string } & InputHTMLAttributes<HTMLInputElement>) { return <label className={styles.check}><input type="checkbox" {...props} /><span>{label}</span></label> }
export function RadioCards({ options, name, value, onChange }: { options: { label: string; value: string }[]; name: string; value?: string; onChange?: (value: string) => void }) { return <div className={styles.radioCards}>{options.map(option => <label className={`${styles.radioCard} ${value === option.value ? styles.radioCardSelected : ''}`} key={option.value}><input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange?.(option.value)} /><span>{option.label}</span></label>)}</div> }
export function Chip({ children, onRemove }: { children: ReactNode; onRemove?: () => void }) { return <span className={styles.chip}>{children}{onRemove && <button className={styles.close} aria-label="Remove" onClick={onRemove}><X size={13} /></button>}</span> }
export function Badge({ children }: { children: ReactNode }) { return <span className={styles.badge}><Check size={13} />{children}</span> }
export function Card({ children, className = '' }: { children: ReactNode; className?: string }) { return <section className={`${styles.card} ${className}`}>{children}</section> }
export function Modal({ title, open, onClose, children, scrollable = false }: {
  title: string
  open: boolean
  onClose: () => void
  children: ReactNode
  scrollable?: boolean
}) {
  if (!open) return null
  return <div className={styles.overlay} role="presentation" onMouseDown={onClose}>
    <div className={scrollable ? `${styles.modal} ${styles.scrollableModal}` : styles.modal}
      role="dialog" aria-modal="true" aria-labelledby="modal-title" onMouseDown={event => event.stopPropagation()}>
      <div className={styles.modalHead}><h3 id="modal-title">{title}</h3><button className={styles.close} type="button" aria-label="Close" onClick={onClose}><X /></button></div>
      {scrollable ? <div className={styles.modalScrollArea}>{children}</div> : children}
    </div>
  </div>
}
export function Drawer({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: ReactNode }) { if (!open) return null; return <div className={`${styles.overlay} ${styles.drawerOverlay}`} onMouseDown={onClose}><aside className={styles.drawer} onMouseDown={event => event.stopPropagation()}><div className={styles.modalHead}><h3>{title}</h3><button className={styles.close} aria-label="Close" onClick={onClose}><X /></button></div>{children}</aside></div> }
export function Tabs({ tabs, active, onChange }: { tabs: string[]; active: string; onChange: (tab: string) => void }) { return <div className={styles.tabs} role="tablist">{tabs.map(tab => <button key={tab} role="tab" aria-selected={active === tab} className={`${styles.tab} ${active === tab ? styles.activeTab : ''}`} onClick={() => onChange(tab)}>{tab}</button>)}</div> }
export function Toast({ message, onClose }: { message: string; onClose: () => void }) { return <div className={styles.toast} role="status">{message}<button aria-label="Dismiss" onClick={onClose}><CircleX size={17} /></button></div> }
export function Skeleton({ width = '100%', height = 18 }: { width?: string; height?: number }) { return <div className={styles.skeleton} style={{ width, height }} aria-hidden="true" /> }
export function EmptyState({ title, children }: { title: string; children?: ReactNode }) { return <div className={styles.empty}><h3>{title}</h3>{children}</div> }
export function Avatar({ initials }: { initials: string }) { return <span className={styles.avatar} aria-label={`Avatar for ${initials}`}>{initials}</span> }
export function Stepper({ current, total }: { current: number; total: number }) { return <div className={styles.stepper} aria-label={`Step ${current} of ${total}`}>{Array.from({ length: total }, (_, index) => <span className={`${styles.step} ${index < current ? styles.stepDone : ''}`} key={index} />)}</div> }
export function Pagination({ page, pages, onChange }: { page: number; pages: number; onChange: (page: number) => void }) { return <nav className={styles.pagination} aria-label="Pagination"><button className={styles.page} disabled={page === 1} onClick={() => onChange(page - 1)} aria-label="Previous page"><ChevronLeft size={16} /></button>{Array.from({ length: pages }, (_, index) => index + 1).map(number => <button className={`${styles.page} ${page === number ? styles.current : ''}`} key={number} aria-current={page === number ? 'page' : undefined} onClick={() => onChange(number)}>{number}</button>)}<button className={styles.page} disabled={page === pages} onClick={() => onChange(page + 1)} aria-label="Next page"><ChevronRight size={16} /></button></nav> }
export function Thread() { return <div className={styles.thread} aria-hidden="true"><span className={styles.threadLine} /><span className={styles.threadDot} /><span className={styles.threadLine} /></div> }
export function Kolam({ className = '' }: { className?: string }) { return <svg className={`${styles.kolam} ${className}`} width="88" height="88" viewBox="0 0 88 88" aria-hidden="true"><path d="M44 12v14m0 36v14M12 44h14m36 0h14M23 23l10 10m22 22 10 10M65 23 55 33M33 55 23 65M29 44c0-8 7-15 15-15s15 7 15 15-7 15-15 15-15-7-15-15Z" fill="none" stroke="currentColor" strokeWidth="1.2" /><circle cx="44" cy="44" r="3" fill="currentColor" /></svg> }
