import { Link } from 'react-router-dom'
import { cx } from '../../lib/cx'
import { CELL_TYPES, SHORT } from '../../lib/cells'
import { useApp } from '../../context/AppContext'
import type { CellType } from '../../types'
import { Fi } from '../ui/Icon'

export const FLOW_STEPS = [
  { key: 'kumpul', icon: 'comment-medical', title: 'Kumpulkan koreksi', desc: 'Minimal {min} koreksi dokter', to: '/admin/feedback' },
  { key: 'tinjau', icon: 'list-check', title: 'Tinjau feedback', desc: 'Pilih koreksi yang layak dipakai', to: '/admin/feedback' },
  { key: 'latih', icon: 'brain', title: 'Latih ulang', desc: 'Buat versi model baru', to: '/admin/model/latih-ulang' },
  { key: 'uji', icon: 'chart-histogram', title: 'Uji & aktifkan', desc: 'Bandingkan dengan model aktif', to: '/admin/model/hasil-uji' },
] as const

/**
 * Posisi alur pembaruan model (0..2) dari antrean koreksi di server. Tahap 2–3 juga ditentukan halaman
 * dari job latih ulang yang menunggu model dan versi Kandidat.
 */
export function useModelFlow() {
  const { feedback, feedbackCount, feedbackUsed, minFeedback } = useApp()
  const discarded = feedback?.discarded ?? 0
  // koreksi yang belum dibuang admin (yang belum ditinjau dihitung ikut dipakai)
  const usable = feedbackCount - discarded
  const enough = usable >= minFeedback
  const reviewed = feedbackUsed !== null
  const step = !enough ? 0 : !reviewed ? 1 : 2
  return {
    step,
    enough,
    reviewed,
    feedbackCount,
    feedbackUsed,
    min: minFeedback,
    used: feedback?.used ?? 0,
    discarded,
    unreviewed: feedback?.unreviewed ?? 0,
    need: Math.max(0, minFeedback - usable),
  }
}

/**
 * Pipeline 4 tahap pembaruan model. `current` = tahap yang sedang dikerjakan;
 * tahap sebelumnya dianggap selesai.
 */
export function ModelPipeline({ current, compact, className }: { current: number; compact?: boolean; className?: string }) {
  const { minFeedback } = useApp()
  return (
    <ol className={cx('relative grid grid-cols-2 gap-y-4 md:grid-cols-4', className)} aria-label="Alur pembaruan model">
      {FLOW_STEPS.map((s, i) => {
        const done = i < current
        const now = i === current
        const body = (
          <>
            <span
              className={cx(
                'relative grid shrink-0 place-items-center rounded-full transition-all duration-300',
                compact ? 'h-9 w-9' : 'h-12 w-12',
                done && 'bg-ink text-lime',
                now && 'bg-primary text-white shadow-[0_0_0_6px_rgba(47,91,234,.15)]',
                !done && !now && 'border-2 border-dashed border-[#CBD5E1] bg-white text-ink-4',
              )}
            >
              {now && <span className="absolute inset-0 animate-pulse-ring rounded-full bg-primary/30" />}
              <Fi name={s.icon} size={compact ? 15 : 19} />
              {done && (
                <span className="absolute -bottom-0.5 -right-0.5 grid h-[18px] w-[18px] place-items-center rounded-full border-2 border-white bg-lime text-ink">
                  <Fi name="check" size={9} />
                </span>
              )}
            </span>
            <span className={cx('min-w-0', compact ? 'mt-1.5' : 'mt-2.5')}>
              {!compact && <span className={cx('block text-[11px] font-bold uppercase tracking-[.12em]', now ? 'text-primary' : 'text-ink-4')}>Tahap {i + 1}</span>}
              <span className={cx('block font-semibold', compact ? 'text-[13px]' : 'text-[15px]', done || now ? 'text-ink' : 'text-ink-3')}>{s.title}</span>
              {!compact && <span className="block text-[12.5px] text-ink-3">{s.desc.replace('{min}', String(minFeedback))}</span>}
            </span>
          </>
        )
        return (
          <li key={s.key} className="relative flex flex-col items-center text-center">
            {i < FLOW_STEPS.length - 1 && (
              <span
                className={cx(
                  'absolute hidden h-[3px] rounded md:block',
                  compact ? 'left-[calc(50%+26px)] right-[calc(-50%+26px)] top-[17px]' : 'left-[calc(50%+34px)] right-[calc(-50%+34px)] top-[23px]',
                  i < current ? 'bg-ink' : 'bg-[repeating-linear-gradient(90deg,#CBD5E1_0_6px,transparent_6px_11px)]',
                )}
              >
                {i === current && <span className="absolute inset-y-0 left-0 w-1/2 animate-[grow_1.2s_ease-out_both] rounded bg-gradient-to-r from-primary to-transparent [transform-origin:left]" />}
              </span>
            )}
            {done ? (
              <Link to={s.to} className="flex flex-col items-center rounded-[14px] px-2 transition hover:opacity-80">
                {body}
              </Link>
            ) : (
              <div className="flex flex-col items-center px-2" aria-current={now ? 'step' : undefined}>
                {body}
              </div>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/** Kartu pipeline ringkas untuk bagian atas halaman Feedback / Latih ulang / Hasil uji */
export function PipelineStrip({ current }: { current: number }) {
  return (
    <div className="card mb-5 px-6 py-4">
      <ModelPipeline current={current} compact />
    </div>
  )
}

/** Confusion matrix 5×5 (baris = label sebenarnya, kolom = tebakan) */
export function ConfusionMatrix({ matrix, classes = CELL_TYPES }: { matrix: number[][]; classes?: CellType[] }) {
  const maxOff = Math.max(1, ...matrix.flatMap((r, i) => r.filter((_, j) => j !== i)))
  const total = (i: number) => matrix[i].reduce((s, v) => s + v, 0)
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-1 text-[13px]">
        <thead>
          <tr>
            <th className="text-left text-[11px] font-semibold uppercase tracking-wider text-ink-4">Asli ↓ / Tebakan →</th>
            {classes.map((t) => (
              <th key={t} className="pb-1 font-semibold text-ink-3">
                {SHORT[t]}
              </th>
            ))}
            <th className="pb-1 font-semibold text-ink-3">Benar</th>
          </tr>
        </thead>
        <tbody>
          {matrix.map((row, i) => (
            <tr key={i}>
              <th className="w-[120px] pr-2 text-left font-normal leading-tight text-ink-2">{classes[i]}</th>
              {row.map((v, j) => {
                const diag = i === j
                const a = v / maxOff
                return (
                  <td
                    key={j}
                    title={`${classes[i]} ditebak ${classes[j]}: ${v} sel`}
                    className={cx(
                      'h-11 min-w-[46px] rounded-[10px] text-center font-semibold transition-transform hover:scale-[1.06]',
                      diag ? 'bg-primary text-white' : v === 0 ? 'bg-surface text-ink-4' : 'text-abnormal-fg',
                    )}
                    style={!diag && v > 0 ? { background: `rgba(253, 186, 116, ${0.18 + a * 0.5})` } : undefined}
                  >
                    {v}
                  </td>
                )
              })}
              <td className="pl-1 text-center text-[12.5px] font-semibold text-ink-2">{total(i) ? `${((row[i] / total(i)) * 100).toFixed(1).replace('.', ',')}%` : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 flex flex-wrap gap-4 text-[12.5px] text-ink-3">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-[3px] bg-primary" /> Tebakan benar
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-[3px] bg-[#FDBA74]" /> Salah tebak (makin pekat makin sering)
        </span>
      </div>
    </div>
  )
}
