import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cx } from '../../lib/cx'

export function CellThumb({ src, size = 44, className, alt = 'crop sel' }: { src: string; size?: number; className?: string; alt?: string }) {
  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      className={cx('shrink-0 rounded-[12px] object-cover', className)}
      style={{ width: size, height: size }}
      draggable={false}
    />
  )
}

/** Thumbnail crop sel langsung dari gambar lapang pandang (untuk crop manual). */
export function CropThumb({ src, x, y, sizePct, aspect, size = 44, className }: { src: string; x: number; y: number; sizePct: number; aspect: number; size?: number; className?: string }) {
  // sizePct = lebar kotak dalam % lebar gambar; aspect = lebar/tinggi gambar
  const wPct = sizePct
  const hPct = sizePct * aspect
  const bx = ((x - wPct / 2) / (100 - wPct)) * 100
  const by = ((y - hPct / 2) / (100 - hPct)) * 100
  return (
    <span
      className={cx('block shrink-0 rounded-[12px] bg-no-repeat', className)}
      style={{
        width: size,
        height: size,
        backgroundImage: `url(${src})`,
        backgroundSize: `${(100 / wPct) * 100}% ${(100 / hPct) * 100}%`,
        backgroundPosition: `${bx}% ${by}%`,
      }}
    />
  )
}

export function Avatar({ initials, tone = 'green', size = 36 }: { initials: string; tone?: 'green' | 'blue' | 'amber' | 'lime' | 'violet'; size?: number }) {
  const tones = {
    green: 'bg-ok-bg text-ok-fg',
    blue: 'bg-primary-soft text-primary-dark',
    amber: 'bg-warn-bg text-warn-fg',
    lime: 'bg-lime-soft text-lime-ink',
    violet: 'bg-violet-bg text-violet-fg',
  }
  return (
    <span
      className={cx('grid shrink-0 place-items-center rounded-full font-semibold', tones[tone])}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
    >
      {initials}
    </span>
  )
}

export function Crumbs({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[14px]">
      {items.map((it, i) => (
        <span key={i} className="flex items-center gap-2">
          {i > 0 && <span className="text-ink-4">/</span>}
          {it.to ? (
            <Link to={it.to} className="text-primary hover:underline">
              {it.label}
            </Link>
          ) : (
            <span className="font-medium text-ink">{it.label}</span>
          )}
        </span>
      ))}
    </nav>
  )
}

export function Pagination({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  const base = 'h-9 min-w-9 rounded-pill border text-[14px] transition disabled:cursor-not-allowed disabled:text-ink-4 disabled:hover:border-line'
  const idle = 'border-line bg-white text-ink-2 hover:border-ink-4'
  return (
    <div className="flex items-center gap-2">
      <button className={cx(base, idle, 'px-3')} disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Sebelumnya
      </button>
      {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          onClick={() => onPage(n)}
          aria-current={n === page ? 'page' : undefined}
          className={cx(base, 'w-9 px-0', n === page ? 'border-primary bg-primary font-semibold text-white' : idle)}
        >
          {n}
        </button>
      ))}
      <button className={cx(base, idle, 'px-3')} disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Berikutnya
      </button>
    </div>
  )
}

/** Banner info lebar (misal oranye Abnormal, kuning peringatan) */
export function Banner({ tone, children, className }: { tone: 'abnormal' | 'warn' | 'violet' | 'lime' | 'primary'; children: ReactNode; className?: string }) {
  const t = {
    abnormal: 'border-[#FDBA8C] bg-[#FFF7ED] text-abnormal-fg',
    warn: 'border-[#FDE68A] bg-[#FFFBEB] text-warn-fg',
    violet: 'border-[#DDD6FE] bg-[#F5F3FF] text-violet-fg',
    lime: 'border-[#D9F08A] bg-lime-soft text-lime-ink',
    primary: 'border-[#D9F08A] bg-primary-soft text-primary-dark',
  }
  return <div className={cx('rounded-card border px-6 py-4', t[tone], className)}>{children}</div>
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string }[] }) {
  return (
    <div role="tablist" className="inline-flex gap-1 rounded-pill bg-[#EEF0F4] p-1">
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={cx('h-9 rounded-pill px-4 text-[14px] transition', value === it.value ? 'bg-white font-semibold text-ink shadow-card' : 'text-ink-2 hover:text-ink')}
        >
          {it.label}
        </button>
      ))}
    </div>
  )
}

export function Toast({ show, children }: { show: boolean; children: ReactNode }) {
  return (
    <div
      role="status"
      className={cx(
        'pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-pill bg-ink px-5 py-3 text-[14px] font-medium text-white shadow-pop transition-all',
        show ? 'translate-y-0 opacity-100' : 'translate-y-3 opacity-0',
      )}
    >
      {children}
    </div>
  )
}
