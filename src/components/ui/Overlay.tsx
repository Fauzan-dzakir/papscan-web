import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../../lib/cx'
import { Fi } from './Icon'
import { Button, type Variant } from './Button'

type Tone = 'primary' | 'abnormal' | 'warn' | 'ok' | 'violet' | 'danger' | 'lime'

const toneRing: Record<Tone, string> = {
  primary: 'bg-primary-soft text-primary',
  abnormal: 'bg-abnormal-bg text-abnormal-strong',
  warn: 'bg-warn-bg text-warn-fg',
  ok: 'bg-ok-bg text-ok-fg',
  violet: 'bg-violet-bg text-violet-fg',
  danger: 'bg-danger-bg text-danger-fg',
  lime: 'bg-lime-soft text-lime-ink',
}

/** Animasi masuk/keluar: tetap ter-render selama transisi keluar */
function usePresence(open: boolean, ms = 200) {
  const [mounted, setMounted] = useState(open)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (open) {
      setMounted(true)
      const r = requestAnimationFrame(() => requestAnimationFrame(() => setVisible(true)))
      return () => cancelAnimationFrame(r)
    }
    setVisible(false)
    const t = window.setTimeout(() => setMounted(false), ms)
    return () => window.clearTimeout(t)
  }, [open, ms])
  return { mounted, visible }
}

export function Modal({
  open,
  onClose,
  title,
  sub,
  icon,
  tone = 'primary',
  children,
  footer,
  size = 'md',
  dismissable = true,
}: {
  open: boolean
  onClose: () => void
  title?: ReactNode
  sub?: ReactNode
  icon?: string
  tone?: Tone
  children?: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  dismissable?: boolean
}) {
  const { mounted, visible } = usePresence(open)
  const panel = useRef<HTMLDivElement>(null)
  // onClose sering berupa fungsi inline yang berubah tiap render; lewat ref supaya efek di bawah hanya berjalan
  // saat modal dibuka/ditutup (bukan saat mengetik), sehingga fokus tidak meloncat ke tombol Tutup.
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissable) closeRef.current()
    }
    document.addEventListener('keydown', onKey)
    const t = window.setTimeout(() => {
      // jangan rebut fokus bila pengguna sudah mengklik kolom di dalam popup (spasi lalu "menekan" tombol Tutup)
      if (panel.current?.contains(document.activeElement)) return
      const el = panel.current?.querySelector<HTMLElement>('[data-autofocus], button, select, textarea, input')
      el?.focus()
    }, 60)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      window.clearTimeout(t)
      document.body.style.overflow = ''
      prev?.focus?.()
    }
  }, [open, dismissable])

  if (!mounted) return null
  return createPortal(
    <div className="fixed inset-0 z-[80] grid place-items-center p-4" role="dialog" aria-modal="true">
      <div
        className={cx('absolute inset-0 bg-ink/40 backdrop-blur-[3px] transition-opacity duration-200', visible ? 'opacity-100' : 'opacity-0')}
        onClick={() => dismissable && onClose()}
      />
      <div
        ref={panel}
        className={cx(
          'relative w-full rounded-panel bg-white p-7 shadow-[0_24px_64px_-16px_rgba(15,23,42,.35)] transition-all duration-200 ease-out',
          size === 'sm' ? 'max-w-[420px]' : size === 'md' ? 'max-w-[540px]' : 'max-w-[720px]',
          visible ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-3 scale-[.97] opacity-0',
        )}
      >
        {dismissable && (
          <button aria-label="Tutup" onClick={onClose} className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-full text-ink-3 transition hover:bg-surface hover:text-ink">
            <Fi name="cross-small" size={18} />
          </button>
        )}
        {(icon || title) && (
          <div className="flex items-start gap-4 pr-8">
            {icon && (
              <span className={cx('grid h-12 w-12 shrink-0 place-items-center rounded-[16px]', toneRing[tone])}>
                <Fi name={icon} size={22} />
              </span>
            )}
            <div className="min-w-0">
              {title && <h2 className="text-[20px] font-semibold leading-tight tracking-title text-ink">{title}</h2>}
              {sub && <p className="mt-1.5 text-[14px] leading-relaxed text-ink-2">{sub}</p>}
            </div>
          </div>
        )}
        {children && <div className={cx(icon || title ? 'mt-5' : '')}>{children}</div>}
        {footer && <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

/** Popup konfirmasi ringkas (peringatan sebelum aksi penting) */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  sub,
  icon = 'triangle-warning',
  tone = 'warn',
  confirmLabel = 'Ya, lanjutkan',
  cancelLabel = 'Batal',
  confirmVariant = 'primary',
  children,
  busy,
  disabled,
}: {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: ReactNode
  sub?: ReactNode
  icon?: string
  tone?: Tone
  confirmLabel?: ReactNode
  cancelLabel?: ReactNode
  confirmVariant?: Variant
  children?: ReactNode
  busy?: boolean
  /** tombol konfirmasi nonaktif (mis. belum ada yang dipilih) */
  disabled?: boolean
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      sub={sub}
      icon={icon}
      tone={tone}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant={confirmVariant} onClick={onConfirm} disabled={busy || disabled} data-autofocus>
            {busy && <Fi name="spinner" className="spin" />}
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  )
}

/** Popup sukses dengan animasi centang */
export function SuccessDialog({
  open,
  onClose,
  title,
  sub,
  children,
  actions,
  tone = 'ok',
  icon = 'check',
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  sub?: ReactNode
  children?: ReactNode
  actions?: ReactNode
  tone?: 'ok' | 'violet' | 'primary'
  icon?: string
}) {
  const ring = tone === 'ok' ? 'bg-ok-bg text-ok-fg' : tone === 'violet' ? 'bg-violet-bg text-violet-fg' : 'bg-primary-soft text-primary'
  const dot = tone === 'ok' ? 'bg-[#16A34A]' : tone === 'violet' ? 'bg-[#7C3AED]' : 'bg-primary'
  return (
    <Modal open={open} onClose={onClose} size="sm">
      <div className="flex flex-col items-center pt-2 text-center">
        <span className={cx('relative grid h-[76px] w-[76px] place-items-center rounded-full', ring)}>
          <span className={cx('absolute inset-0 animate-ping-once rounded-full opacity-30', dot)} />
          <span className={cx('grid h-12 w-12 animate-pop-in place-items-center rounded-full text-white', dot)}>
            <Fi name={icon} size={22} />
          </span>
        </span>
        <h2 className="mt-5 text-[21px] font-semibold tracking-title text-ink">{title}</h2>
        {sub && <p className="mt-1.5 max-w-[340px] text-[14px] leading-relaxed text-ink-2">{sub}</p>}
        {children && <div className="mt-4 w-full">{children}</div>}
        {actions && <div className="mt-6 flex w-full flex-wrap justify-center gap-2.5">{actions}</div>}
      </div>
    </Modal>
  )
}
