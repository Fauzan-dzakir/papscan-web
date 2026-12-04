import type { CSSProperties } from 'react'
import { cx } from '../../lib/cx'

/**
 * Semua ikon memakai Flaticon UIcons (paket @flaticon/flaticon-uicons).
 * `name` = nama ikon Flaticon tanpa prefix, mis. "search" → fi-rr-search.
 * `solid` memakai gaya solid rounded (fi-sr-*), default regular rounded (fi-rr-*).
 */
export interface FiProps {
  name: string
  size?: number
  solid?: boolean
  className?: string
  style?: CSSProperties
  /** diabaikan; ada agar pemanggil lama (strokeWidth) tetap valid */
  strokeWidth?: number
  'aria-label'?: string
}

export function Fi({ name, size = 16, solid, className, style, 'aria-label': label }: FiProps) {
  return (
    <i
      className={cx('fi inline-flex shrink-0 items-center justify-center leading-none', `fi-${solid ? 's' : 'r'}r-${name}`, className)}
      style={{ fontSize: size, width: size, height: size, ...style }}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
    />
  )
}

type P = Omit<FiProps, 'name'>
const make = (name: string, solid?: boolean) => {
  const C = (p: P) => <Fi name={name} solid={solid} {...p} />
  C.displayName = `Fi(${name})`
  return C
}

export const ArrowRight = make('arrow-small-right')
export const ArrowLeft = make('arrow-small-left')
export const ArrowUp = make('arrow-small-up')
export const ArrowDown = make('arrow-small-down')
export const Check = make('check')
export const Upload = make('cloud-upload-alt')
export const Alert = make('exclamation')
export const Refresh = make('refresh')
export const ChevronLeft = make('angle-small-left')
export const ChevronRight = make('angle-small-right')
export const Doc = make('document')
export const Menu = make('menu-burger')
export const Close = make('cross-small')
