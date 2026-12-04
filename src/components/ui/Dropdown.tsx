import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cx } from '../../lib/cx'
import { Fi } from './Icon'

export interface DropdownOption<T extends string> {
  value: T
  label: string
  icon?: string
  /** kelas warna untuk ikon / titik (mis. "text-abnormal-strong") */
  tone?: string
  hint?: string
  count?: number
}

/**
 * Dropdown kustom pengganti <select> bawaan browser: ikon per opsi,
 * jumlah data, centang pada pilihan aktif, navigasi keyboard.
 */
export function Dropdown<T extends string>({
  value,
  onChange,
  options,
  icon,
  label,
  className,
  placeholder = 'Pilih',
  align = 'left',
  size = 'md',
}: {
  value: T
  onChange: (v: T) => void
  options: DropdownOption<T>[]
  icon?: string
  label?: string
  className?: string
  placeholder?: string
  align?: 'left' | 'right'
  size?: 'sm' | 'md'
}) {
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const id = useId()
  const current = options.find((o) => o.value === value)

  useEffect(() => {
    if (!open) return
    setHi(Math.max(0, options.findIndex((o) => o.value === value)))
    const onDoc = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open, options, value])

  const pick = (v: T) => {
    onChange(v)
    setOpen(false)
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) return setOpen(true)
      setHi((h) => (h + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (open) pick(options[hi].value)
      else setOpen(true)
    } else if (e.key === 'Escape') setOpen(false)
  }

  return (
    <div ref={root} className={cx('relative', className)}>
      {label && (
        <div id={`${id}-l`} className="label">
          {label}
        </div>
      )}
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={label ? `${id}-l` : undefined}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onKey}
        className={cx(
          'flex w-full items-center gap-2.5 rounded-input border bg-surface px-3.5 text-left text-[15px] text-ink outline-none transition',
          size === 'md' ? 'h-11' : 'h-10',
          open ? 'border-primary bg-white ring-4 ring-primary/10' : 'border-line hover:border-ink-4/60 hover:bg-white',
        )}
      >
        {icon && <Fi name={icon} size={16} className="text-ink-3" />}
        {current?.icon && !icon && <Fi name={current.icon} size={15} className={current.tone ?? 'text-ink-3'} />}
        <span className={cx('min-w-0 flex-1 truncate', !current && 'text-ink-4')}>{current?.label ?? placeholder}</span>
        <Fi name="angle-small-down" size={18} className={cx('text-ink-3 transition-transform duration-200', open && 'rotate-180')} />
      </button>
      {open && (
        <ul
          role="listbox"
          className={cx(
            'absolute z-40 mt-2 max-h-[320px] min-w-full animate-drop overflow-auto rounded-[18px] border border-line bg-white p-1.5 shadow-[0_16px_40px_-12px_rgba(15,23,42,.22)]',
            align === 'right' ? 'right-0' : 'left-0',
          )}
        >
          {options.map((o, i) => {
            const sel = o.value === value
            return (
              <li key={o.value} role="option" aria-selected={sel}>
                <button
                  type="button"
                  onMouseEnter={() => setHi(i)}
                  onClick={() => pick(o.value)}
                  className={cx(
                    'flex w-full items-center gap-3 whitespace-nowrap rounded-[12px] px-3 py-2.5 text-left text-[14px] transition-colors',
                    i === hi ? 'bg-surface' : '',
                    sel ? 'font-semibold text-ink' : 'text-ink-2',
                  )}
                >
                  {o.icon && (
                    <span className={cx('grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-[#F1F3F7]', o.tone ?? 'text-ink-3')}>
                      <Fi name={o.icon} size={15} />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block">{o.label}</span>
                    {o.hint && <span className="block text-[12px] font-normal text-ink-3">{o.hint}</span>}
                  </span>
                  {o.count !== undefined && <span className="rounded-pill bg-[#EEF0F4] px-2 py-[1px] text-[12px] font-semibold text-ink-3">{o.count}</span>}
                  <Fi name="check" size={13} className={cx('text-primary', sel ? 'opacity-100' : 'opacity-0')} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** Kolom pencarian dengan ikon kaca pembesar & tombol hapus */
export function SearchField({
  value,
  onChange,
  placeholder = 'Cari…',
  className,
  label,
  autoFocus,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  className?: string
  label?: string
  autoFocus?: boolean
}) {
  const id = useId()
  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="label">
          {label}
        </label>
      )}
      <div className="group relative">
        <Fi name="search" size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3 transition-colors group-focus-within:text-primary" />
        <input
          id={id}
          type="search"
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="field pl-10 pr-10 [&::-webkit-search-cancel-button]:hidden"
        />
        {value && (
          <button
            type="button"
            aria-label="Hapus pencarian"
            onClick={() => onChange('')}
            className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-ink-3 transition hover:bg-[#E2E8F0] hover:text-ink"
          >
            <Fi name="cross-small" size={15} />
          </button>
        )}
      </div>
    </div>
  )
}

/** Chip filter aktif dengan tombol hapus */
export function Chip({ children, icon, onClear }: { children: ReactNode; icon?: string; onClear?: () => void }) {
  return (
    <span className="inline-flex h-7 animate-[fade-up_.2s_ease_both] items-center gap-1.5 rounded-pill border border-[#DCE4FD] bg-primary-soft pl-2.5 pr-1 text-[12.5px] font-medium text-primary">
      {icon && <Fi name={icon} size={12} />}
      {children}
      {onClear && (
        <button type="button" aria-label="Hapus filter" onClick={onClear} className="grid h-5 w-5 place-items-center rounded-full transition hover:bg-primary hover:text-white">
          <Fi name="cross-small" size={12} />
        </button>
      )}
    </span>
  )
}

/** Tombol ikon bulat dengan tooltip (pengganti tautan teks di tabel) */
export function IconAction({
  icon,
  label,
  to,
  onClick,
  tone = 'primary',
  className,
  disabled,
}: {
  icon: string
  label: string
  to?: string
  onClick?: () => void
  tone?: 'primary' | 'danger' | 'ok' | 'neutral' | 'violet'
  className?: string
  disabled?: boolean
}) {
  const t = {
    primary: 'text-primary hover:bg-primary hover:text-white border-[#DCE4FD] bg-primary-soft/60',
    danger: 'text-danger-fg hover:bg-danger-fg hover:text-white border-[#FBD5D5] bg-danger-bg',
    ok: 'text-ok-fg hover:bg-[#16A34A] hover:text-white border-[#BBF7D0] bg-ok-bg/60',
    neutral: 'text-ink-2 hover:bg-ink hover:text-white border-line bg-white',
    violet: 'text-violet-fg hover:bg-violet-fg hover:text-white border-[#DDD6FE] bg-violet-bg/60',
  }[tone]
  const cls = cx(
    'group/ia relative grid h-9 w-9 shrink-0 place-items-center rounded-full border transition-all duration-150 hover:-translate-y-[1px] hover:shadow-pop disabled:pointer-events-none disabled:opacity-40',
    t,
    className,
  )
  const tip = (
    <span className="pointer-events-none absolute -top-9 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-[8px] bg-ink px-2 py-1 text-[12px] font-medium text-white opacity-0 shadow-pop transition-opacity group-hover/ia:opacity-100 group-focus-visible/ia:opacity-100">
      {label}
    </span>
  )
  if (to)
    return (
      <Link to={to} aria-label={label} className={cls}>
        <Fi name={icon} size={15} />
        {tip}
      </Link>
    )
  return (
    <button type="button" aria-label={label} onClick={onClick} className={cls} disabled={disabled}>
      <Fi name={icon} size={15} />
      {tip}
    </button>
  )
}

/** Tombol pill kecil berikon (pengganti teks tautan "Lihat semua", "Confusion matrix", dll.) */
export function PillAction({
  icon,
  children,
  to,
  onClick,
  tone = 'primary',
  className,
  iconRight,
  disabled,
}: {
  icon?: string
  children: ReactNode
  to?: string
  onClick?: () => void
  tone?: 'primary' | 'neutral' | 'danger' | 'violet' | 'solid'
  className?: string
  iconRight?: string
  disabled?: boolean
}) {
  const t = {
    primary: 'border-[#DCE4FD] bg-primary-soft/70 text-primary hover:bg-primary hover:text-white hover:border-primary',
    neutral: 'border-line bg-white text-ink-2 hover:border-ink-4 hover:text-ink',
    danger: 'border-[#FBD5D5] bg-danger-bg text-danger-fg hover:bg-danger-fg hover:text-white',
    violet: 'border-[#DDD6FE] bg-violet-bg/70 text-violet-fg hover:bg-violet-fg hover:text-white',
    solid: 'border-primary bg-primary text-white hover:bg-primary-dark',
  }[tone]
  const cls = cx(
    'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-pill border px-3.5 text-[13px] font-semibold transition-all duration-150 hover:-translate-y-[1px] disabled:pointer-events-none disabled:opacity-50',
    t,
    className,
  )
  const body = (
    <>
      {icon && <Fi name={icon} size={14} />}
      {children}
      {iconRight && <Fi name={iconRight} size={14} />}
    </>
  )
  if (to)
    return (
      <Link to={to} className={cls}>
        {body}
      </Link>
    )
  return (
    <button type="button" onClick={onClick} className={cls} disabled={disabled}>
      {body}
    </button>
  )
}
