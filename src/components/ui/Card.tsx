import type { HTMLAttributes, ReactNode } from 'react'
import { cx } from '../../lib/cx'

export function Card({ className, children, ...rest }: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) {
  return (
    <div className={cx('card p-6', className)} {...rest}>
      {children}
    </div>
  )
}

/** Kartu KPI kecil: label, angka besar, keterangan */
export function StatCard({
  label,
  value,
  hint,
  valueClass = 'text-ink',
  className,
  children,
  accent,
  icon,
  iconTone = 'bg-[#EEF2FF] text-primary',
}: {
  label: ReactNode
  value: ReactNode
  hint?: ReactNode
  valueClass?: string
  className?: string
  children?: ReactNode
  accent?: boolean
  /** nama ikon Flaticon (opsional) di pojok kanan atas */
  icon?: string
  iconTone?: string
}) {
  const ic = (cls: string) =>
    icon && (
      <span className={cx('absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-[13px]', cls)}>
        <i className={`fi fi-rr-${icon} inline-flex`} style={{ fontSize: 17 }} aria-hidden />
      </span>
    )
  if (accent)
    return (
      <div className={cx('relative rounded-card bg-accent p-5 text-white shadow-card', className)}>
        {ic('bg-white/15 text-lime')}
        <div className={cx('text-[14px] text-white/85', icon && 'pr-12')}>{label}</div>
        <div className="mt-1.5 text-[32px] font-bold leading-none tracking-title text-lime">{value}</div>
        {hint && <div className="mt-3 text-[13px] text-white/80">{hint}</div>}
        {children}
      </div>
    )
  return (
    <div className={cx('card relative p-5', className)}>
      {ic(iconTone)}
      <div className={cx('text-[14px] text-ink-2', icon && 'pr-12')}>{label}</div>
      <div className={cx('mt-1.5 text-[32px] font-bold leading-none tracking-title', valueClass)}>{value}</div>
      {hint && <div className="mt-3 text-[13px] text-ink-3">{hint}</div>}
      {children}
    </div>
  )
}

export function PageHeader({
  title,
  sub,
  actions,
  badge,
  crumbs,
  eyebrow,
}: {
  title: ReactNode
  sub?: ReactNode
  actions?: ReactNode
  badge?: ReactNode
  crumbs?: ReactNode
  eyebrow?: ReactNode
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {crumbs && <div className="mb-3 text-[14px]">{crumbs}</div>}
        {eyebrow && <div className="mb-1 text-[14px] text-ink-3">{eyebrow}</div>}
        <div className="flex items-center gap-3">
          <h1 className="page-title">{title}</h1>
          {badge}
        </div>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      {actions && <div className="flex items-center gap-3">{actions}</div>}
    </div>
  )
}

export function Bar({ value, max = 100, color = 'bg-primary', track = 'bg-[#EEF0F4]', h = 'h-2' }: { value: number; max?: number; color?: string; track?: string; h?: string }) {
  return (
    <div className={cx('w-full overflow-hidden rounded-pill', track, h)}>
      <div className={cx('h-full rounded-pill transition-[width] duration-500', color)} style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%` }} />
    </div>
  )
}
