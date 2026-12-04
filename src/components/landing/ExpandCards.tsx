import { useState, type ReactNode } from 'react'
import { cx } from '../../lib/cx'

export interface ExpandItem {
  key: string
  image: string
  /** konten pojok kiri atas (nomor / thumbnail) */
  corner: ReactNode
  title: string
  /** konten di bawah judul yang selalu tampil (mis. badge) saat tertutup */
  collapsedExtra?: ReactNode
  /** konten saat terbuka */
  expanded: ReactNode
}

/**
 * Kartu foto yang melebar saat di-hover / fokus keyboard dan menampilkan deskripsi.
 * Kartu pertama terbuka secara bawaan.
 */
export function ExpandCards({ items, height = 440, overlay = 'from-[#0B1A5C]/95 via-[#132A8A]/40 to-transparent' }: { items: ExpandItem[]; height?: number; overlay?: string }) {
  const [active, setActive] = useState(0)
  return (
    <div className="flex flex-col gap-3 md:flex-row" style={{ ['--h' as string]: `${height}px` }}>
      {items.map((it, i) => {
        const open = i === active
        return (
          <button
            key={it.key}
            type="button"
            aria-expanded={open}
            onMouseEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            onClick={() => setActive(i)}
            className={cx(
              'group relative h-[300px] overflow-hidden rounded-card text-left outline-none transition-[flex-grow] duration-500 ease-[cubic-bezier(.2,.8,.2,1)] focus-visible:ring-4 focus-visible:ring-lime md:h-[var(--h)] md:min-w-0',
              open ? 'md:flex-[2.8_1_0%]' : 'md:flex-[1_1_0%]',
            )}
          >
            <img src={it.image} alt="" className={cx('absolute inset-0 h-full w-full object-cover transition-transform duration-700', open && 'scale-105')} draggable={false} />
            <div className={cx('absolute inset-0 bg-gradient-to-t', overlay)} />
            <div className="absolute left-5 top-5">{it.corner}</div>
            <div className="absolute inset-x-5 bottom-6">
              <div className={cx('font-semibold leading-tight text-white', open ? 'text-[19px]' : 'text-[18px]')}>{it.title}</div>
              {!open && it.collapsedExtra}
              <div className={cx('grid transition-[grid-template-rows,opacity] duration-500', open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
                <div className="overflow-hidden">{it.expanded}</div>
              </div>
            </div>
          </button>
        )
      })}
    </div>
  )
}
