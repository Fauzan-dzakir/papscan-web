import { createContext, useContext, useState, type ReactNode } from 'react'
import type { Role, User } from '../types'

interface AuthState {
  user: User | null
  role: Role | null
  signIn: (u: User) => void
  signOut: () => void
}

const KEY = 'papscan.session'
const AuthCtx = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    try {
      const raw = localStorage.getItem(KEY)
      return raw ? (JSON.parse(raw) as User) : null
    } catch {
      return null
    }
  })

  const signIn = (u: User) => {
    localStorage.setItem(KEY, JSON.stringify(u))
    setUser(u)
  }
  const signOut = () => {
    localStorage.removeItem(KEY)
    setUser(null)
  }

  return <AuthCtx.Provider value={{ user, role: user?.role ?? null, signIn, signOut }}>{children}</AuthCtx.Provider>
}

export function useAuth() {
  const c = useContext(AuthCtx)
  if (!c) throw new Error('useAuth harus di dalam AuthProvider')
  return c
}
