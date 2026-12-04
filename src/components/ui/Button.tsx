import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Link, type LinkProps } from 'react-router-dom'
import { cx } from '../../lib/cx'

export type Variant = 'primary' | 'lime' | 'ink' | 'outline' | 'outline-primary' | 'outline-danger' | 'danger' | 'ghost-light' | 'muted'
export type Size = 'sm' | 'md' | 'lg'

const variants: Record<Variant, string> = {
  primary: 'bg-primary text-white hover:bg-primary-dark',
  lime: 'bg-lime text-ink hover:brightness-95',
  ink: 'bg-ink text-white hover:bg-ink/90',
  outline: 'bg-white text-ink border border-line hover:border-ink-4 hover:bg-surface',
  'outline-primary': 'bg-white text-primary border border-primary hover:bg-primary-soft',
  'outline-danger': 'bg-white text-abnormal-strong border border-abnormal-strong/70 hover:bg-abnormal-bg/50',
  danger: 'bg-abnormal-strong text-white hover:brightness-95',
  'ghost-light': 'border border-white/50 text-white hover:bg-white/10',
  muted: 'bg-[#E2E8F0] text-ink-3 cursor-not-allowed',
}

const sizes: Record<Size, string> = {
  sm: 'h-9 px-4 text-[14px]',
  md: 'h-11 px-5 text-[15px]',
  lg: 'h-12 px-6 text-[16px]',
}

export const btnClass = (variant: Variant = 'primary', size: Size = 'md', extra?: string) =>
  cx(
    'inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-pill font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60',
    variants[variant],
    sizes[size],
    extra,
  )

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; children: ReactNode }

export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button(
  { variant = 'primary', size = 'md', className, type = 'button', ...rest },
  ref,
) {
  return <button ref={ref} type={type} className={btnClass(variant, size, className)} {...rest} />
})

export function ButtonLink({
  variant = 'primary',
  size = 'md',
  className,
  ...rest
}: LinkProps & { variant?: Variant; size?: Size }) {
  return <Link className={btnClass(variant, size, className)} {...rest} />
}
