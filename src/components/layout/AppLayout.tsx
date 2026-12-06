import { useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useApp } from '../../context/AppContext'
import { SidebarContent } from './Sidebar'
import { Tutorial } from './Tutorial'
import { Logo } from '../ui/Logo'
import { Close, Fi, Menu } from '../ui/Icon'
import { cx } from '../../lib/cx'
import { areaOf, homeOf } from '../../lib/roles'
import type { Role } from '../../types'

/** Peringatan bila analisis tidak memakai model sungguhan (mode demo) atau model belum terpasang. */
function ModelBanner({ role }: { role: Role }) {
  const { model } = useApp()
  if (!model) return null
  const admin = role === 'admin'
  const link = admin ? (
    <Link to="/admin/model" className="font-semibold underline">
      Buka Manajemen Model
    </Link>
  ) : null
  if (model.mode === 'demo')
    return (
      <div role="alert" className="mb-5 flex items-start gap-2.5 rounded-[16px] border border-danger-line bg-danger-bg px-4 py-3 text-[14px] text-danger-fg">
        <Fi name="triangle-warning" size={15} className="mt-[2px]" />
        <span>
          <b className="font-semibold">MODE DEMO — hasil acak, bukan model.</b> Jangan dipakai untuk pasien. {link}
        </span>
      </div>
    )
  if (model.mode === 'none')
    return (
      <div role="alert" className="mb-5 flex items-start gap-2.5 rounded-[16px] border border-[#FCD34D] bg-warn-bg px-4 py-3 text-[14px] text-warn-fg">
        <Fi name="exclamation" size={15} className="mt-[2px]" />
        <span>
          <b className="font-semibold">Model belum terpasang.</b> {admin ? 'Pasang bundle model dari Colab supaya dokter bisa menjalankan analisis.' : 'Analisis sel belum bisa dijalankan. Hubungi admin.'} {link}
        </span>
      </div>
    )
  if (admin && model.warning)
    return (
      <div role="alert" className="mb-5 flex items-start gap-2.5 rounded-[16px] border border-[#FCD34D] bg-warn-bg px-4 py-3 text-[14px] text-warn-fg">
        <Fi name="exclamation" size={15} className="mt-[2px]" />
        <span>{model.warning}</span>
      </div>
    )
  return null
}

/**
 * Tata letak aplikasi: sidebar mengambang (kartu putih radius 28) + konten.
 * Di bawah 1024 px sidebar berubah menjadi laci (drawer) dengan tombol menu.
 */
/** Halaman yang hanya boleh dibuka peran tertentu (mis. `can.periksa`); peran lain dikembalikan ke halaman awalnya. */
export function RoleGate({ allow, children }: { allow: (r: Role) => boolean; children?: ReactNode }) {
  const { user } = useAuth()
  if (!user || !allow(user.role)) return <Navigate to={homeOf(user?.role)} replace />
  return <>{children ?? <Outlet />}</>
}

/** Kerangka halaman setelah login. `area` = awalan URL: dokter (dokter, analis lab, kepala klinik) atau admin. */
export function AppLayout({ area }: { area: 'dokter' | 'admin' }) {
  const { user, ready } = useAuth()
  const current = user?.role ?? null
  const loc = useLocation()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    window.scrollTo(0, 0)
    setOpen(false)
  }, [loc.pathname])

  if (!ready)
    return (
      <div className="grid min-h-screen place-items-center bg-canvas text-ink-3">
        <span className="flex items-center gap-2 text-[14px]">
          <Fi name="spinner" className="spin" /> Memuat sesi…
        </span>
      </div>
    )
  if (!current) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />
  if (areaOf(current) !== area) return <Navigate to={homeOf(current)} replace />
  // akun baru / sandi direset admin: wajib ganti sandi dulu
  if (user?.mustChangePassword && !loc.pathname.startsWith(`/${area}/profil`)) return <Navigate to={`/${area}/profil?tab=keamanan`} replace />
  const role = current

  // Halaman laporan berada di bawah "Riwayat Pemeriksaan" (sesuai desain)
  const activeOverride = loc.pathname.endsWith('/laporan') ? '/dokter/riwayat' : undefined

  return (
    <div className="min-h-screen bg-canvas">
      {/* Sidebar desktop */}
      <aside className="fixed bottom-4 left-4 top-4 z-30 hidden w-[256px] rounded-side bg-white p-3.5 pt-6 shadow-card lg:block">
        <SidebarContent role={role} activeOverride={activeOverride} />
      </aside>

      {/* Top bar tablet */}
      <header className="sticky top-0 z-30 flex items-center justify-between bg-canvas/90 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex h-12 w-full items-center justify-between rounded-pill bg-white px-4 shadow-card">
          <Logo to={homeOf(role)} height={24} />
          <button aria-label="Buka menu" onClick={() => setOpen(true)} className="grid h-9 w-9 place-items-center rounded-full hover:bg-surface">
            <Menu size={20} />
          </button>
        </div>
      </header>

      {/* Drawer */}
      <div className={cx('fixed inset-0 z-40 lg:hidden', open ? 'pointer-events-auto' : 'pointer-events-none')}>
        <div className={cx('absolute inset-0 bg-ink/30 transition-opacity', open ? 'opacity-100' : 'opacity-0')} onClick={() => setOpen(false)} />
        <aside
          className={cx(
            'absolute bottom-3 left-3 top-3 w-[268px] rounded-side bg-white p-3.5 pt-6 shadow-pop transition-transform',
            open ? 'translate-x-0' : '-translate-x-[110%]',
          )}
        >
          <button aria-label="Tutup menu" onClick={() => setOpen(false)} className="absolute right-3 top-5 grid h-9 w-9 place-items-center rounded-full hover:bg-surface">
            <Close size={18} />
          </button>
          <SidebarContent role={role} onNavigate={() => setOpen(false)} activeOverride={activeOverride} />
        </aside>
      </div>

      <main className="px-4 pb-10 pt-2 lg:ml-[288px] lg:px-0 lg:pr-9 lg:pt-[38px]">
        <div key={loc.pathname} className="mx-auto max-w-[1180px] animate-[page-in_.35s_ease-out_both] lg:mx-0 lg:ml-[15px]">
          <ModelBanner role={role} />
          <Outlet />
        </div>
      </main>
      {role === 'dokter' && <Tutorial />}
    </div>
  )
}
