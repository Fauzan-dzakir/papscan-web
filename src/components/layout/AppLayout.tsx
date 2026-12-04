import { useEffect, useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { SidebarContent } from './Sidebar'
import { Tutorial } from './Tutorial'
import { Logo } from '../ui/Logo'
import { Close, Menu } from '../ui/Icon'
import { cx } from '../../lib/cx'
import type { Role } from '../../types'

/**
 * Tata letak aplikasi: sidebar mengambang (kartu putih radius 28) + konten.
 * Di bawah 1024 px sidebar berubah menjadi laci (drawer) dengan tombol menu.
 */
export function AppLayout({ role }: { role: Role }) {
  const { role: current } = useAuth()
  const loc = useLocation()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    window.scrollTo(0, 0)
    setOpen(false)
  }, [loc.pathname])

  if (!current) return <Navigate to="/login" replace state={{ from: loc.pathname }} />
  if (current !== role) return <Navigate to={current === 'admin' ? '/admin' : '/dokter'} replace />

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
          <Logo to={role === 'admin' ? '/admin' : '/dokter'} height={24} />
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
          <Outlet />
        </div>
      </main>
      {role === 'dokter' && <Tutorial />}
    </div>
  )
}
