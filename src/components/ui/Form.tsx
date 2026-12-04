import { forwardRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { cx } from '../../lib/cx'

export function Field({
  label,
  required,
  hint,
  children,
  className,
  htmlFor,
}: {
  label?: ReactNode
  required?: boolean
  hint?: ReactNode
  children: ReactNode
  className?: string
  htmlFor?: string
}) {
  return (
    <div className={className}>
      {label && (
        <label htmlFor={htmlFor} className="label">
          {label}
          {required && <span className="ml-1 text-danger-fg">*</span>}
        </label>
      )}
      {children}
      {hint && <p className="mt-2 text-[13px] text-ink-3">{hint}</p>}
    </div>
  )
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cx('field', className)} {...p} />
})

export function Select({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx('field cursor-pointer', className)} {...p}>
      {children}
    </select>
  )
}

export function Textarea({ className, rows = 3, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={rows} className={cx('field-area', className)} {...p} />
}

export function Checkbox({
  label,
  className,
  ...p
}: InputHTMLAttributes<HTMLInputElement> & { label?: ReactNode }) {
  return (
    <label className={cx('inline-flex cursor-pointer items-start gap-3 text-[15px] text-ink', className)}>
      <input type="checkbox" className="mt-[1px] h-5 w-5 shrink-0 cursor-pointer rounded" {...p} />
      {label && <span>{label}</span>}
    </label>
  )
}

export function Radio({ label, className, ...p }: InputHTMLAttributes<HTMLInputElement> & { label?: ReactNode }) {
  return (
    <label className={cx('inline-flex cursor-pointer items-center gap-3 text-[15px] text-ink', className)}>
      <input type="radio" className="h-5 w-5 shrink-0 cursor-pointer" {...p} />
      {label && <span>{label}</span>}
    </label>
  )
}

/** Segmented / pill tabs (dipakai di login) */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div role="tablist" className="grid rounded-pill bg-[#EEF0F4] p-1" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          type="button"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'h-10 rounded-pill text-[15px] transition',
            value === o.value ? 'bg-white font-semibold text-ink shadow-card' : 'text-ink-2 hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
