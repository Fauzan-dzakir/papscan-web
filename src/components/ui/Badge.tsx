import type { ReactNode } from 'react'
import { cx } from '../../lib/cx'

export type Tone = 'normal' | 'abnormal' | 'warn' | 'ok' | 'violet' | 'neutral' | 'lime' | 'primary' | 'danger'

const tones: Record<Tone, string> = {
  normal: 'bg-normal-bg text-normal-fg',
  abnormal: 'bg-abnormal-bg text-abnormal-fg',
  warn: 'bg-warn-bg text-warn-fg',
  ok: 'bg-ok-bg text-ok-fg',
  violet: 'bg-violet-bg text-violet-fg',
  neutral: 'bg-[#EEF0F4] text-ink-2',
  lime: 'bg-lime text-ink',
  primary: 'bg-primary-soft text-primary-dark',
  danger: 'bg-[#FEE2E2] text-danger-fg',
}

export function Badge({
  tone = 'neutral',
  children,
  className,
  size = 'md',
}: {
  tone?: Tone
  children: ReactNode
  className?: string
  size?: 'sm' | 'md'
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center whitespace-nowrap rounded-pill font-semibold',
        size === 'md' ? 'px-2.5 py-[3px] text-[13px]' : 'px-2 py-[2px] text-[12px]',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

/** Badge hasil Normal / Abnormal */
export const ResultBadge = ({ result, size }: { result: string; size?: 'sm' | 'md' }) => (
  <Badge size={size} tone={result === 'Normal' ? 'normal' : result === 'Abnormal' ? 'abnormal' : 'neutral'}>
    {result}
  </Badge>
)

const statusTone: Record<string, Tone> = {
  'Perlu ditinjau': 'warn',
  'Menunggu verifikasi': 'neutral',
  Terverifikasi: 'ok',
  Dikoreksi: 'violet',
  Aktif: 'ok',
  Kandidat: 'primary',
  Nonaktif: 'neutral',
  Diarsipkan: 'neutral',
  Ditolak: 'abnormal',
  Lolos: 'ok',
  Disetujui: 'ok',
}

export const StatusBadge = ({ status, label, size }: { status: string; label?: string; size?: 'sm' | 'md' }) => (
  <Badge size={size} tone={statusTone[status] ?? 'neutral'}>
    {label ?? status}
  </Badge>
)
