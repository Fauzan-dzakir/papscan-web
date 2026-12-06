import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Logo } from '../../components/ui/Logo'
import { Button } from '../../components/ui/Button'
import { Checkbox, Field, Input } from '../../components/ui/Form'
import { ArrowLeft, Fi } from '../../components/ui/Icon'
import { img } from '../../lib/images'
import { cx } from '../../lib/cx'
import { ROLE_META, areaOf, homeOf as roleHome } from '../../lib/roles'
import { login } from '../../services/api'
import { errMsg } from '../../services/http'
import { useAuth } from '../../context/AuthContext'
import type { Role, User } from '../../types'

/** Akun contoh dari `python tools/seed.py demo`; hanya tampil saat pengembangan (npm run dev). */
const DEMO: { role: Role; username: string }[] | null = import.meta.env.DEV
  ? [
      { role: 'dokter', username: 'rina.lestari' },
      { role: 'analis', username: 'sari.w' },
      { role: 'kepala', username: 'hadi.p' },
      { role: 'admin', username: 'andi.saputra' },
    ]
  : null

const homeOf = (u: User) => (u.mustChangePassword ? `/${areaOf(u.role)}/profil?tab=keamanan` : roleHome(u.role))

export default function Login() {
  const [username, setUsername] = useState(DEMO?.[0].username ?? '')
  const [password, setPassword] = useState(DEMO ? 'papscan1' : '')
  const [remember, setRemember] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const { user, ready, expired, signIn } = useAuth()
  const navigate = useNavigate()
  const from = (useLocation().state as { from?: string } | null)?.from

  if (ready && user) return <Navigate to={homeOf(user)} replace />

  const pickDemo = (u: string) => {
    setUsername(u)
    setPassword('papscan1')
    setError('')
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!username.trim() || !password) {
      setError('Isi nama pengguna dan kata sandi.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const { user: u } = await login(username.trim(), password, remember)
      signIn(u)
      const back = from && from.startsWith(`/${areaOf(u.role)}`) && !u.mustChangePassword ? from : null
      navigate(back ?? homeOf(u), { replace: true })
    } catch (err) {
      setError(errMsg(err))
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-canvas p-2 sm:p-4">
      <div className="grid min-h-[calc(100vh-16px)] rounded-panel bg-white p-4 shadow-card sm:min-h-[calc(100vh-32px)] lg:grid-cols-[1fr_719px]">
        <div className="flex flex-col px-4 py-6 sm:px-10 lg:px-[56px] lg:py-8">
          <div className="flex items-center justify-between">
            <Logo height={34} />
            <Link to="/" className="inline-flex h-10 items-center gap-1.5 rounded-pill border border-line px-4 text-[15px] font-medium text-ink transition hover:bg-surface">
              <ArrowLeft size={14} /> Beranda
            </Link>
          </div>

          <form onSubmit={submit} className="mx-auto my-auto w-full max-w-[400px] py-12">
            <h1 className="text-[34px] font-semibold tracking-title text-ink">Selamat datang kembali</h1>
            <p className="mt-1 text-[15px] text-ink-2">Masuk dengan akun dari klinik. Menu yang terbuka mengikuti peran akun Anda.</p>

            {DEMO && (
              <div className="mt-5 flex flex-wrap items-center gap-1.5 text-[12.5px] text-ink-3">
                <span>Akun contoh:</span>
                {DEMO.map((d) => (
                  <button
                    key={d.username}
                    type="button"
                    onClick={() => pickDemo(d.username)}
                    className={cx(
                      'rounded-pill border px-2.5 py-1 font-medium transition',
                      username === d.username ? 'border-primary bg-primary-soft text-primary-dark' : 'border-line text-ink-2 hover:bg-surface',
                    )}
                  >
                    {ROLE_META[d.role].label}
                  </button>
                ))}
              </div>
            )}

            <Field label="Nama pengguna" htmlFor="u" className="mt-6">
              <Input id="u" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" className="h-12" />
            </Field>
            <Field label="Kata sandi" htmlFor="p" className="mt-5">
              <Input id="p" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" className="h-12" />
            </Field>

            <div className="mt-5 flex items-center justify-between">
              <Checkbox label="Ingat saya" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              <span className="text-[14px] text-ink-3">Lupa sandi? Hubungi admin</span>
            </div>

            {expired && !error && (
              <p className="mt-4 flex items-center gap-1.5 rounded-[12px] bg-warn-bg px-3 py-2 text-[14px] text-warn-fg">
                <Fi name="time-past" size={13} /> Sesi Anda berakhir. Silakan masuk lagi.
              </p>
            )}
            {error && <p className="mt-4 text-[14px] text-danger-fg">{error}</p>}

            <Button type="submit" className="mt-6 h-[52px] w-full text-[16px]" disabled={loading}>
              {loading ? 'Memeriksa…' : 'Masuk'}
            </Button>
          </form>

          <p className="text-[13px] text-ink-3">Berjalan lokal di komputer klinik · Alat bantu, keputusan akhir tetap pada dokter</p>
        </div>

        <div className="relative hidden overflow-hidden rounded-[28px] lg:block">
          <img src={img.penelitiPipet} alt="Peneliti memeriksa sampel" className="absolute inset-0 h-full w-full object-cover object-[60%_center]" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#1D3FC4]/90 via-[#2F5BEA]/45 to-[#2F5BEA]/15" />
          <div className="absolute bottom-12 left-12 right-12 text-white">
            <h2 className="text-[42px] font-bold leading-[1.1] tracking-title">
              Analisis sel pap smear,
              <br />
              <span className="text-lime">diverifikasi dokter.</span>
            </h2>
            <p className="mt-6 max-w-[440px] text-[16px] leading-relaxed text-white/90">
              Sistem menebak jenis tiap sel beserta alasannya. Dokter memeriksa ulang, dan setiap koreksi membantu sistem belajar.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
