import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

export type UserRole = 'user' | 'admin' | 'moderator'
type AuthContextValue = {
  session: Session | null
  user: User | null
  role: UserRole | null
  roleError: string | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>
  signOut: () => Promise<{ error: Error | null }>
}

const NOT_CONFIGURED = 'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'

const ROLE_ERROR = 'Unable to verify your account access. Sign out and try again.'
const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [role, setRole] = useState<UserRole | null>(null)
  const [roleError, setRoleError] = useState<string | null>(null)
  const [roleLoading, setRoleLoading] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const client = supabase
    if (!client) {
      setLoading(false)
      return
    }

    let currentUserId: string | undefined
    let pendingRole: AbortController | undefined
    let roleTimer: number | undefined
    const { data: listener } = client.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession)
      setLoading(false)

      const nextUserId = nextSession?.user.id
      if (event !== 'INITIAL_SESSION' && nextUserId === currentUserId) return

      currentUserId = nextUserId
      window.clearTimeout(roleTimer)
      pendingRole?.abort()
      setRole(null)
      setRoleError(null)
      setRoleLoading(Boolean(nextUserId))
      if (!nextUserId) return

      const request = new AbortController()
      pendingRole = request
      // The Supabase auth callback runs under a lock. Query roles after it returns.
      roleTimer = window.setTimeout(async () => {
        try {
          const { data, error } = await client.from('user_roles')
            .select('role').eq('user_id', nextUserId).order('role').limit(1)
            .abortSignal(request.signal).maybeSingle()
          if (error) throw error
          if (!request.signal.aborted) {
            setRole(data?.role === 'admin' || data?.role === 'moderator' ? data.role : 'user')
          }
        } catch {
          if (!request.signal.aborted) setRoleError(ROLE_ERROR)
        } finally {
          if (!request.signal.aborted) setRoleLoading(false)
        }
      }, 0)
    })

    return () => {
      listener.subscription.unsubscribe()
      window.clearTimeout(roleTimer)
      pendingRole?.abort()
    }
  }, [])

  const value = useMemo<AuthContextValue>(() => ({
    session,
    user: session?.user ?? null,
    role,
    roleError,
    loading: loading || roleLoading,
    signIn: async (email, password) => {
      if (!supabase) return { error: new Error(NOT_CONFIGURED) }
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      return { error }
    },
    signOut: async () => {
      if (!supabase) return { error: null }
      const { error } = await supabase.auth.signOut()
      return { error }
    },
  }), [loading, role, roleError, roleLoading, session])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
