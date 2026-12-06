import { useLayoutEffect, useRef, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useApp } from '../../context/AppContext'
import { cx } from '../../lib/cx'
import { Logo } from '../ui/Logo'
import { Avatar } from '../ui/Misc'
import { Fi } from '../ui/Icon'
import { ConfirmDialog } from '../ui/Overlay'
import { ROLE_META, areaOf, can, homeOf } from '../../lib/roles'
import type { Role } from '../../types'

interface NavItem {
  to: string
  label: string
  icon: string
  end?: boolean
  badge?: number
  badgeTone?: 'amber' | 'blue'
  tour?: string
}

export function useNav(role: Role): NavItem[] {
  const { feedbackCount, reviewCount } = useApp()
  if (role === 'admin')
    return [
      { to: '/admin', label: 'Dashboard', icon: 'apps', end: true },
      { to: '/admin/model', label: 'Manajemen Model', icon: 'brain' },
      { to: '/admin/feedback', label: 'Feedback Dokter', icon: 'comment-medical', badge: feedbackCount ? Math.min(feedbackCount, 999) : undefined, badgeTone: 'blue' },
      { to: '/admin/pengguna', label: 'Pengguna', icon: 'users-alt' },
    ]
  // menu klinik menyesuaikan peran: analis lab tanpa Review, kepala klinik hanya membaca
  const items: (NavItem | false)[] = [
    { to: '/dokter', label: 'Dashboard', icon: 'apps', end: true, tour: 'nav-dashboard' },
    can.periksa(role) && { to: '/dokter/pemeriksaan-baru', label: 'Pemeriksaan Baru', icon: 'microscope', tour: 'nav-periksa' },
    { to: '/dokter/pasien', label: 'Pasien', icon: 'users', tour: 'nav-pasien' },
    { to: '/dokter/riwayat', label: 'Riwayat Pemeriksaan', icon: 'time-past', tour: 'nav-riwayat' },
    can.verifikasi(role) && { to: '/dokter/review', label: 'Review & Evaluasi', icon: 'list-check', badge: reviewCount || undefined, badgeTone: 'amber', tour: 'nav-review' },
  ]
  return items.filter((it): it is NavItem => !!it)
}

function isActive(pathname: string, it: NavItem) {
  if (it.end) return pathname === it.to || pathname === `${it.to}/`
  return pathname === it.to || pathname.startsWith(`${it.to}/`)
}

export function SidebarContent({ role, onNavigate, activeOverride }: { role: Role; onNavigate?: () => void; activeOverride?: string }) {
  const nav = useNav(role)
  const { user, signOut } = useAuth()
  const { startTutorial } = useApp()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [askOut, setAskOut] = useState(false)

  const activeTo = activeOverride ?? nav.find((it) => isActive(pathname, it))?.to
  const profilTo = `/${areaOf(role)}/profil`
  const profilActive = pathname.startsWith(profilTo)

  // Indikator hitam yang bergeser mengikuti menu aktif
  const listRef = useRef<HTMLDivElement>(null)
  const [pill, setPill] = useState<{ top: number; h: number } | null>(null)
  useLayoutEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-to="${activeTo}"]`)
    setPill(el ? { top: el.offsetTop, h: el.offsetHeight } : null)
  }, [activeTo, nav.length])

  return (
    <div className="flex h-full flex-col">
      <div className="px-2.5 pt-1.5">
        <Logo to={homeOf(role)} height={30} />
      </div>
      <div className="mt-6 px-3 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">{`Menu ${ROLE_META[role].label}`}</div>

      <nav ref={listRef} className="relative mt-2 flex flex-col gap-1" data-tour="sidebar">
        {/* pill aktif */}
        <span
          aria-hidden
          className={cx(
            'pointer-events-none absolute left-0 right-0 overflow-hidden rounded-pill bg-ink shadow-[0_8px_20px_-8px_rgba(15,23,42,.55)] transition-[top,height,opacity] duration-[420ms] ease-[cubic-bezier(.5,1.6,.4,.8)]',
            pill ? 'opacity-100' : 'opacity-0',
          )}
          style={{ top: pill?.top ?? 0, height: pill?.h ?? 43 }}
        >
          <span className="absolute inset-y-0 -left-1/2 w-1/2 animate-[sheen_2.8s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-white/10 to-transparent" />
          <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-lime" />
        </span>

        {nav.map((it) => {
          const active = it.to === activeTo
          return (
            <NavLink
              key={it.to}
              to={it.to}
              end={it.end}
              data-to={it.to}
              data-tour={it.tour}
              onClick={onNavigate}
              className={cx(
                'group relative z-[1] flex h-[43px] items-center gap-2.5 rounded-pill px-3 text-[14.5px] transition-colors duration-300',
                active ? 'font-semibold text-white' : 'text-ink-2 hover:bg-surface hover:text-ink',
              )}
            >
              <span
                className={cx(
                  'grid h-7 w-7 shrink-0 place-items-center rounded-[10px] transition-all duration-300',
                  active ? 'bg-lime text-ink' : 'bg-[#F1F3F7] text-ink-3 group-hover:scale-110 group-hover:bg-primary-soft group-hover:text-primary',
                )}
              >
                <Fi name={it.icon} size={14} solid={active} />
              </span>
              <span className="min-w-0 flex-1 truncate">{it.label}</span>
              {it.badge !== undefined && (
                <span
                  className={cx(
                    'grid h-[22px] min-w-[22px] place-items-center rounded-pill px-1.5 text-[12px] font-semibold transition-colors',
                    active ? 'bg-white/15 text-white' : it.badgeTone === 'blue' ? 'bg-normal-bg text-normal-fg' : 'bg-warn-bg text-warn-fg',
                  )}
                >
                  {it.badge}
                </span>
              )}
            </NavLink>
          )
        })}
      </nav>

      <div className="mt-auto space-y-2.5">
        {role === 'dokter' && (
          <button
            data-tour="nav-tutorial"
            onClick={() => {
              onNavigate?.()
              startTutorial()
            }}
            className="group flex w-full items-center gap-3 rounded-[18px] border border-dashed border-[#C7D2FE] bg-primary-soft/60 px-3 py-2.5 text-left transition hover:border-primary hover:bg-primary-soft"
          >
            <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-white text-primary shadow-card transition group-hover:rotate-12">
              <Fi name="interrogation" size={15} />
            </span>
            <span className="leading-tight">
              <span className="block text-[14px] font-semibold text-primary-dark">Panduan PapScan</span>
              <span className="block text-[12px] text-ink-3">Tur langkah demi langkah</span>
            </span>
          </button>
        )}

        <div
          data-tour="nav-profil"
          className={cx('flex items-center gap-2 rounded-[18px] p-2 transition-colors', profilActive ? 'bg-ink text-white' : 'bg-surface')}
        >
          <button
            onClick={() => {
              onNavigate?.()
              navigate(profilTo)
            }}
            title="Profil & pengaturan"
            className="group flex min-w-0 flex-1 items-center gap-2.5 rounded-[14px] p-1 text-left"
          >
            <Avatar initials={user?.initials ?? ''} tone={role === 'admin' ? 'blue' : 'green'} size={34} />
            <span className="min-w-0 leading-tight">
              <span className={cx('block truncate text-[14px] font-semibold', profilActive ? 'text-white' : 'text-ink')}>{user?.name ?? '-'}</span>
              <span className={cx('flex items-center gap-1 whitespace-nowrap text-[12px]', profilActive ? 'text-white/70' : 'text-ink-3 group-hover:text-primary')}>
                <Fi name="settings" size={10} /> Profil & pengaturan
              </span>
            </span>
          </button>
          <button
            aria-label="Keluar"
            title="Keluar"
            onClick={() => setAskOut(true)}
            className={cx(
              'grid h-9 w-9 shrink-0 place-items-center rounded-full transition',
              profilActive ? 'text-white/80 hover:bg-white/10 hover:text-white' : 'text-ink-3 hover:bg-danger-bg hover:text-danger-fg',
            )}
          >
            <Fi name="sign-out-alt" size={15} />
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={askOut}
        onClose={() => setAskOut(false)}
        onConfirm={async () => {
          await signOut()
          navigate('/login')
        }}
        icon="sign-out-alt"
        tone="danger"
        title="Keluar dari PapScan?"
        sub="Pemeriksaan yang belum disimpan akan hilang. Anda perlu login lagi untuk melanjutkan."
        confirmLabel="Ya, keluar"
        confirmVariant="danger"
      />
    </div>
  )
}
