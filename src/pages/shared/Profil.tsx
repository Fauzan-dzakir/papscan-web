import { useEffect, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Field, Input } from '../../components/ui/Form'
import { Avatar, Toast } from '../../components/ui/Misc'
import { Fi } from '../../components/ui/Icon'
import { Badge } from '../../components/ui/Badge'
import { useToast } from '../../lib/useToast'
import { cx } from '../../lib/cx'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import ThresholdPanel from '../admin/Pengaturan'
import { ROLE_META } from '../../lib/roles'
import { changePassword, getDoctorDashboard, getUsers, updateMe } from '../../services/api'
import { errMsg } from '../../services/http'
import type { Role } from '../../types'

type Tab = 'profil' | 'keamanan' | 'preferensi'

function IconInput({ icon, ...p }: { icon: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="group relative">
      <Fi name={icon} size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3 transition-colors group-focus-within:text-primary" />
      <Input {...p} className={cx('pl-10', p.className)} />
    </div>
  )
}

function Toggle({ checked, onChange, title, desc, icon }: { checked: boolean; onChange: (b: boolean) => void; title: string; desc: string; icon: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center gap-4 rounded-[18px] border border-line bg-white p-4 text-left transition hover:border-ink-4/60"
    >
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-primary-soft text-primary">
        <Fi name={icon} size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-ink">{title}</span>
        <span className="block text-[13px] text-ink-3">{desc}</span>
      </span>
      <span className={cx('relative h-7 w-12 shrink-0 rounded-pill transition-colors duration-200', checked ? 'bg-primary' : 'bg-[#CBD5E1]')}>
        <span className={cx('absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all duration-200', checked ? 'left-6' : 'left-1')} />
      </span>
    </button>
  )
}

export default function Profil({ role }: { role: Role }) {
  const { user, setUser } = useAuth()
  const { showHeatmapDefault, setShowHeatmapDefault, startTutorial, activeVersion, threshold } = useApp()
  const toast = useToast()
  const [sp, setSp] = useSearchParams()
  const tab = (sp.get('tab') as Tab) || 'profil'
  const setTab = (t: Tab) => setSp(t === 'profil' ? {} : { tab: t }, { replace: true })

  const isAdmin = role === 'admin'
  const r = user?.role ?? role
  const isDokter = r === 'dokter'
  const [name, setName] = useState(user?.name ?? '')
  const [username, setUsername] = useState(user?.username ?? '')
  const [str, setStr] = useState(user?.str ?? '')
  const [profileErr, setProfileErr] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)
  const [pw, setPw] = useState({ old: '', n1: '', n2: '' })
  const [pwErr, setPwErr] = useState('')
  const [pwBusy, setPwBusy] = useState(false)
  const [counts, setCounts] = useState<{ a: number; b: number } | null>(null)
  const strength = pw.n1.length === 0 ? 0 : pw.n1.length < 8 ? 1 : /[A-Z]/.test(pw.n1) && /\d/.test(pw.n1) ? 3 : 2

  // angka di kartu identitas: admin = jumlah pengguna; dokter = pemeriksaan & koreksi bulan ini
  useEffect(() => {
    if (user?.mustChangePassword) return
    if (isAdmin)
      getUsers()
        .then((l) => setCounts({ a: l.length, b: 0 }))
        .catch(() => undefined)
    else
      getDoctorDashboard()
        .then((d) => setCounts({ a: d.examsThisMonth, b: isDokter ? d.corrections : d.needReview }))
        .catch(() => undefined)
  }, [isAdmin, isDokter, user?.mustChangePassword])

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !username.trim()) return setProfileErr('Nama dan username wajib diisi.')
    setProfileErr('')
    setSavingProfile(true)
    try {
      setUser(await updateMe({ name: name.trim(), username: username.trim(), ...(isDokter ? { str: str.trim() } : {}) }))
      toast.fire('Profil tersimpan')
    } catch (x) {
      setProfileErr(errMsg(x))
    } finally {
      setSavingProfile(false)
    }
  }
  const changePw = async (e: FormEvent) => {
    e.preventDefault()
    if (!pw.old) return setPwErr('Isi password lama.')
    if (pw.n1.length < 8) return setPwErr('Password baru minimal 8 karakter.')
    if (pw.n1 !== pw.n2) return setPwErr('Ulangi password baru belum sama.')
    setPwErr('')
    setPwBusy(true)
    try {
      await changePassword(pw.old, pw.n1)
      if (user) setUser({ ...user, mustChangePassword: false })
      setPw({ old: '', n1: '', n2: '' })
      toast.fire('Password berhasil diganti')
    } catch (x) {
      setPwErr(errMsg(x))
    } finally {
      setPwBusy(false)
    }
  }

  const tabs: { v: Tab; label: string; icon: string }[] = [
    { v: 'profil', label: 'Profil', icon: 'user' },
    { v: 'keamanan', label: 'Keamanan', icon: 'lock' },
    { v: 'preferensi', label: isAdmin ? 'Pengaturan sistem' : 'Preferensi', icon: isAdmin ? 'settings-sliders' : 'settings' },
  ]

  const stats: { icon: string; label: string; value: ReactNode }[] = isAdmin
    ? [
        { icon: 'brain', label: 'Model aktif', value: activeVersion },
        { icon: 'users-alt', label: 'Pengguna', value: counts?.a ?? '—' },
        { icon: 'target', label: 'Batas keyakinan', value: `${threshold}%` },
      ]
    : [
        { icon: 'microscope', label: 'Pemeriksaan bulan ini', value: counts?.a ?? '—' },
        isDokter ? { icon: 'edit', label: 'Koreksi bulan ini', value: counts?.b ?? '—' } : { icon: 'time-check', label: 'Perlu ditinjau', value: counts?.b ?? '—' },
        { icon: 'target', label: 'Batas keyakinan', value: `${threshold}%` },
      ]

  return (
    <>
      {/* kartu identitas */}
      <div className="relative overflow-hidden rounded-panel bg-accent p-7 text-white shadow-card">
        <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-28 right-40 h-60 w-60 rounded-full bg-lime/15" />
        <div className="relative flex flex-wrap items-center gap-5">
          <div className="rounded-full bg-white/15 p-1.5">
            <Avatar initials={user?.initials ?? ''} tone={isAdmin ? 'blue' : 'lime'} size={76} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[28px] font-semibold leading-tight tracking-title">{user?.name ?? name}</h1>
              <span className="inline-flex items-center gap-1.5 rounded-pill bg-lime px-2.5 py-[3px] text-[12px] font-semibold text-ink">
                <Fi name={ROLE_META[r].icon} size={12} /> {ROLE_META[r].label}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-[14px] text-white/80">
              <span className="inline-flex items-center gap-1.5">
                <Fi name="at" size={13} /> {user?.username ?? username}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Fi name="calendar" size={13} /> Aktif sejak {user?.since ?? '—'}
              </span>
              {isDokter && (
                <span className="inline-flex items-center gap-1.5">
                  <Fi name="id-badge" size={13} /> STR {user?.str ?? str}
                </span>
              )}
            </div>
          </div>
          <div className="grid w-full grid-cols-3 gap-2.5 md:w-auto">
            {stats.map((s) => (
              <div key={s.label} className="rounded-[18px] bg-white/10 px-4 py-3 backdrop-blur">
                <div className="flex items-center gap-1.5 text-[12px] text-white/75">
                  <Fi name={s.icon} size={12} /> {s.label}
                </div>
                <div className="mt-1 text-[22px] font-bold leading-none text-lime">{s.value}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* tab */}
      <div role="tablist" className="mt-6 inline-flex gap-1 rounded-pill bg-white p-1.5 shadow-card">
        {tabs.map((t) => (
          <button
            key={t.v}
            role="tab"
            aria-selected={tab === t.v}
            onClick={() => setTab(t.v)}
            className={cx(
              'inline-flex h-10 items-center gap-2 rounded-pill px-4 text-[14px] transition-all duration-200',
              tab === t.v ? 'bg-ink font-semibold text-white shadow-pop' : 'text-ink-2 hover:bg-surface hover:text-ink',
            )}
          >
            <Fi name={t.icon} size={14} /> {t.label}
          </button>
        ))}
      </div>

      <div key={tab} className="mt-5 animate-rise">
        {tab === 'profil' && (
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
            <Card>
              <form onSubmit={saveProfile}>
                <h2 className="card-title">Data profil</h2>
                <p className="mt-1 text-[14px] text-ink-3">Nama dan STR tampil di laporan hasil pemeriksaan.</p>
                <div className="mt-5 grid gap-x-4 gap-y-5 md:grid-cols-2">
                  <Field label="Nama lengkap" required htmlFor="nm">
                    <IconInput icon="user" id="nm" value={name} onChange={(e) => setName(e.target.value)} />
                  </Field>
                  <Field label="Username" required htmlFor="un">
                    <IconInput icon="at" id="un" value={username} onChange={(e) => setUsername(e.target.value)} />
                  </Field>
                  {isDokter ? (
                    <Field label="No. STR" htmlFor="str">
                      <IconInput icon="id-badge" id="str" value={str} onChange={(e) => setStr(e.target.value)} />
                    </Field>
                  ) : (
                    <Field label="Peran" htmlFor="pr" hint="Peran diatur oleh admin">
                      <IconInput icon={ROLE_META[r].icon} id="pr" value={ROLE_META[r].label} disabled className="bg-[#EEF0F4]" />
                    </Field>
                  )}
                </div>
                {profileErr && (
                  <p className="mt-4 flex items-center gap-1.5 text-[13px] text-danger-fg">
                    <Fi name="exclamation" size={13} /> {profileErr}
                  </p>
                )}
                <div className="mt-6 flex justify-end border-t border-line pt-5">
                  <Button type="submit" className="h-12" disabled={savingProfile}>
                    <Fi name="disk" /> Simpan profil
                  </Button>
                </div>
              </form>
            </Card>
            <Card className="bg-surface shadow-none">
              <h2 className="card-title">Info akun</h2>
              <ul className="mt-3 space-y-3">
                {[
                  ['sign-in-alt', 'Login terakhir', user?.lastLogin || '—'],
                  ['calendar', 'Terdaftar sejak', user?.since ?? '—'],
                  [ROLE_META[r].icon, 'Peran', ROLE_META[r].label],
                ].map(([ic, t, d]) => (
                  <li key={t} className="flex items-center gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[12px] bg-white text-ink-2 shadow-card">
                      <Fi name={ic} size={14} />
                    </span>
                    <span className="min-w-0 leading-tight">
                      <span className="block text-[14px] font-medium text-ink">{t}</span>
                      <span className="block text-[12px] text-ink-3">{d}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        )}

        {tab === 'keamanan' && (
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
            <Card>
              <form onSubmit={changePw}>
                <h2 className="card-title">Ganti password</h2>
                <p className="mt-1 text-[14px] text-ink-3">Gunakan minimal 8 karakter dengan huruf besar dan angka.</p>
                {user?.mustChangePassword && (
                  <p className="mt-4 flex gap-2 rounded-[14px] bg-warn-bg px-4 py-3 text-[14px] text-warn-fg">
                    <Fi name="exclamation" size={14} className="mt-0.5 shrink-0" /> Anda masuk dengan password sementara. Ganti password dulu sebelum memakai PapScan.
                  </p>
                )}
                <div className="mt-5 grid gap-x-4 gap-y-5 md:grid-cols-2">
                  <Field label="Password lama" htmlFor="po" className="md:col-span-2">
                    <IconInput icon="lock" id="po" type="password" autoComplete="current-password" value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} />
                  </Field>
                  <Field label="Password baru" htmlFor="p1">
                    <IconInput icon="key" id="p1" type="password" autoComplete="new-password" placeholder="Minimal 8 karakter" value={pw.n1} onChange={(e) => setPw({ ...pw, n1: e.target.value })} />
                  </Field>
                  <Field label="Ulangi password baru" htmlFor="p2">
                    <IconInput icon="key" id="p2" type="password" autoComplete="new-password" value={pw.n2} onChange={(e) => setPw({ ...pw, n2: e.target.value })} />
                  </Field>
                </div>
                <div className="mt-4 flex items-center gap-3">
                  <div className="flex flex-1 gap-1.5">
                    {[1, 2, 3].map((k) => (
                      <span
                        key={k}
                        className={cx('h-1.5 flex-1 rounded-pill transition-colors', strength >= k ? (strength === 1 ? 'bg-abnormal-bar' : strength === 2 ? 'bg-warn-bar' : 'bg-[#16A34A]') : 'bg-[#E2E8F0]')}
                      />
                    ))}
                  </div>
                  <span className="w-16 text-right text-[12px] text-ink-3">{['', 'Lemah', 'Cukup', 'Kuat'][strength]}</span>
                </div>
                {pwErr && (
                  <p className="mt-3 flex items-center gap-1.5 text-[13px] text-danger-fg">
                    <Fi name="exclamation" size={13} /> {pwErr}
                  </p>
                )}
                <div className="mt-6 flex justify-end border-t border-line pt-5">
                  <Button type="submit" className="h-12" disabled={pwBusy}>
                    <Fi name="lock" /> Ganti password
                  </Button>
                </div>
              </form>
            </Card>
            <Card className="bg-surface shadow-none">
              <h2 className="card-title">Sesi aktif</h2>
              <div className="mt-3 flex items-center gap-3 rounded-[16px] bg-white p-3 shadow-card">
                <span className="grid h-10 w-10 place-items-center rounded-[12px] bg-ok-bg text-ok-fg">
                  <Fi name="laptop" size={16} />
                </span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block text-[14px] font-semibold">Perangkat ini</span>
                  <span className="block text-[12px] text-ink-3">Browser · aktif sekarang</span>
                </span>
                <Badge tone="ok" size="sm">
                  Aktif
                </Badge>
              </div>
            </Card>
          </div>
        )}

        {tab === 'preferensi' &&
          (isAdmin ? (
            <ThresholdPanel />
          ) : (
            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
              <Card>
                <h2 className="card-title">Preferensi tampilan</h2>
                <p className="mt-1 text-[14px] text-ink-3">Berlaku untuk akun Anda saja.</p>
                <div className="mt-5 space-y-3">
                  <Toggle
                    icon="fire-flame-curved"
                    checked={showHeatmapDefault}
                    onChange={(b) => {
                      setShowHeatmapDefault(b)
                      toast.fire(b ? 'Heatmap tampil secara bawaan' : 'Heatmap disembunyikan secara bawaan')
                    }}
                    title="Tampilkan heatmap secara bawaan"
                    desc="Area sel yang paling memengaruhi keputusan model langsung terlihat di hasil analisis."
                  />
                </div>
              </Card>
              {isDokter && (
              <Card className="bg-surface shadow-none">
                <h2 className="card-title">Panduan</h2>
                <p className="mt-1 text-[14px] text-ink-3">Ulangi tur pengenalan menu PapScan.</p>
                <Button variant="outline-primary" className="mt-4 h-11 w-full" onClick={startTutorial}>
                  <Fi name="interrogation" /> Buka panduan
                </Button>
                <p className="mt-4 text-[13px] text-ink-3">
                  Batas keyakinan model ({threshold}%) diatur oleh admin untuk semua dokter.
                </p>
              </Card>
              )}
            </div>
          ))}
      </div>
      <Toast show={toast.show}>{toast.msg}</Toast>
    </>
  )
}
