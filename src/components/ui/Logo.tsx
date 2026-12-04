import { Link } from 'react-router-dom'
import { img } from '../../lib/images'
import { cx } from '../../lib/cx'

export function Logo({ className, to = '/', height = 30 }: { className?: string; to?: string; height?: number }) {
  return (
    <Link to={to} className={cx('inline-flex items-center', className)} aria-label="PapScan, ke beranda">
      <img src={img.logo} alt="PapScan" style={{ height }} className="w-auto select-none" draggable={false} />
    </Link>
  )
}
