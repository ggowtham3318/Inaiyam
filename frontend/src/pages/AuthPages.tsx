import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { Eye, EyeOff } from 'lucide-react'
import { BRAND_NAME } from '../app/branding'
import { useAuth } from '../app/AuthContext'
import { Button, Card, Input, Thread } from '../components/ui'
import styles from './auth-pages.module.css'

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address.'),
  password: z.string().min(8, 'Use at least 8 characters.'),
})
type LoginValues = z.infer<typeof loginSchema>

export function LoginPage() {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const locationState = useLocation().state as { from?: string; notice?: string } | null
  const [serverError, setServerError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) })

  async function submit(values: LoginValues) {
    setServerError('')
    const result = await signIn(values.email, values.password)
    if (result.error) setServerError(result.error.message)
    else navigate(locationState?.from ?? '/app', { replace: true })
  }

  return (
    <main className={`${styles.page} ${styles.authPage} ${styles.loginPage}`}>
      <Card className={styles.card}>
        <span className={styles.eyebrow}>{BRAND_NAME}</span>
        <h1>Welcome back</h1>
        <p>Continue your search for a meaningful connection.</p>
        <Thread />
        <form onSubmit={handleSubmit(submit)} className={styles.form}>
          <Input label="Email address" type="email" autoComplete="email" placeholder="you@example.com" error={errors.email?.message} {...register('email')} />
          <label className={styles.passwordField}><span>Password</span><input type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="At least 8 characters" aria-invalid={Boolean(errors.password)} {...register('password')} /><button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button>{errors.password?.message && <small className={styles.fieldError}>{errors.password.message}</small>}</label>
          <p className={styles.forgot}>Forgot your password? Please <Link to="/contact">contact the admin</Link>.</p>
          {locationState?.notice && !serverError && <p className={styles.success} role="status">{locationState.notice}</p>}
          {serverError && <p className={styles.error} role="alert">{serverError}</p>}
          <Button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Please wait…' : 'Log in'}</Button>
        </form>
        <p className={styles.switch}>Membership is by invitation. Please <Link to="/contact">contact us</Link> to get your account created.</p>
      </Card>
    </main>
  )
}
