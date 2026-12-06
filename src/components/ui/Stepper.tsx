import { cx } from '../../lib/cx'
import { Fi } from './Icon'

export interface Step {
  title: string
  desc: string
  icon: string
}

export const EXAM_STEPS: Step[] = [
  { title: 'Pasien', desc: 'Pilih atau tambah pasien', icon: 'user' },
  { title: 'Upload gambar', desc: 'Foto lapang pandang', icon: 'cloud-upload-alt' },
  { title: 'Pilih sel', desc: 'Tandai sel, crop 224×224', icon: 'square-dashed' },
  { title: 'Hasil & evaluasi', desc: 'Verifikasi atau koreksi', icon: 'microscope' },
]

/**
 * Stepper: lingkaran ikon yang tersambung garis progres.
 * Selesai = lingkaran gelap + garis penuh; aktif = lingkaran biru berdenyut
 * + garis bergradasi menuju langkah berikutnya; belum = abu-abu.
 */
export function Stepper({ current, steps = EXAM_STEPS }: { current: number; steps?: Step[] }) {
  const n = steps.length
  return (
    <nav aria-label="Langkah pemeriksaan" className="mb-6 rounded-card bg-white px-6 pb-4 pt-5 shadow-card">
      <ol className="relative grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {/* garis dasar + garis progres */}
        <span aria-hidden className="absolute top-[22px] h-[3px] rounded-pill bg-[#E5E7EB]" style={{ left: `${50 / n}%`, right: `${50 / n}%` }} />
        <span
          aria-hidden
          className="absolute top-[22px] h-[3px] rounded-pill transition-[width] duration-700 ease-out"
          style={{
            left: `${50 / n}%`,
            width: `${(Math.min(current + 0.55, n - 1) / n) * 100}%`,
            background: 'linear-gradient(90deg, #0F172A 0%, #0F172A calc(100% - 90px), #2F5BEA calc(100% - 40px), rgba(47,91,234,0) 100%)',
          }}
        />
        {steps.map((s, i) => {
          const state = i < current ? 'done' : i === current ? 'active' : 'todo'
          return (
            <li key={s.title} aria-current={state === 'active' ? 'step' : undefined} className="relative flex flex-col items-center text-center">
              <span
                className={cx(
                  'relative z-[1] grid h-[47px] w-[47px] place-items-center rounded-full border-4 border-white transition-all duration-500',
                  state === 'done' && 'bg-ink text-white',
                  state === 'active' && 'animate-pulse-ring bg-primary text-white',
                  state === 'todo' && 'bg-[#EEF0F4] text-ink-4',
                )}
              >
                <Fi name={s.icon} size={17} solid={state !== 'todo'} />
                {state === 'done' && (
                  <span className="absolute -bottom-0.5 -right-0.5 grid h-[18px] w-[18px] animate-pop-in place-items-center rounded-full border-2 border-white bg-lime text-ink">
                    <Fi name="check" size={8} />
                  </span>
                )}
              </span>
              <span className={cx('mt-2 text-[12px] font-semibold uppercase tracking-[0.06em]', state === 'active' ? 'text-primary' : state === 'done' ? 'text-ink-3' : 'text-ink-4')}>
                Langkah {i + 1}
              </span>
              <span className={cx('text-[15px] font-semibold leading-tight', state === 'todo' ? 'text-ink-3' : 'text-ink')}>{s.title}</span>
              <span className="mt-0.5 hidden text-[13px] leading-snug text-ink-3 md:block">{state === 'done' ? 'Selesai' : s.desc}</span>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
