import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Role, User } from '../types'
import { getMe, logout } from '../services/api'
import { SESSION_EXPIRED } from '../services/http'

interface AuthState {
  user: User | null
  role: Role | null
  /** false selama sesi lama (cookie) masih dicek ke server saat web dibuka */
  ready: boolean
  /** true bila sesi berakhir saat sedang dipakai; ditampilkan di halaman login */
  expired: boolean
  signIn: (u: User) => void
  /** perbarui data akun sendiri (setelah ubah profil / ganti sandi) */
  setUser: (u: User) => void
  signOut: () => Promise<void>
}

const AuthCtx = createContext<AuthState | null>(null)

/**
 * Sesi login disimpan server dalam cookie HttpOnly. Tidak ada password atau token di localStorage:
 * saat web dibuka, GET /api/auth/me memulihkan sesi bila cookie masih berlaku.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(null)
  const [ready, setReady] = useState(false)
  const [expired, setExpired] = useState(false)
  const current = useRef<User | null>(null)

  const setUser = (u: User | null) => {
    current.current = u
    setUserState(u)
  }

  useEffect(() => {
    localStorage.removeItem('papscan.session') // sesi tiruan versi lama
    let alive = true
    getMe()
      .then((u) => alive && setUser(u))
      .catch(() => undefined)
      .finally(() => alive && setReady(true))
    return () => {
      alive = false
    }
  }, [])

  // server membalas 401 di tengah pemakaian → sesi habis / akun dinonaktifkan
  useEffect(() => {
    const onExpired = () => {
      if (!current.current) return
      setExpired(true)
      setUser(null)
    }
    window.addEventListener(SESSION_EXPIRED, onExpired)
    return () => window.removeEventListener(SESSION_EXPIRED, onExpired)
  }, [])

  const signIn = (u: User) => {
    setExpired(false)
    setUser(u)
  }
  const signOut = async () => {
    current.current = null // 401 dari logout tidak dianggap "sesi berakhir"
    try {
      await logout()
    } catch {
      // tetap keluar di sisi browser
    }
    setExpired(false)
    setUser(null)
  }

  return (
    <AuthCtx.Provider value={{ user, role: user?.role ?? null, ready, expired, signIn, setUser, signOut }}>{children}</AuthCtx.Provider>
  )
}

export function useAuth() {
  const c = useContext(AuthCtx)
  if (!c) throw new Error('useAuth harus di dalam AuthProvider')
  return c
}
