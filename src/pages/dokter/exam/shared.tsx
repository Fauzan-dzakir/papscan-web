import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useApp, type ExamDraft, type UploadedFile } from '../../../context/AppContext'
import { patients } from '../../../mocks/patients'
import { detectedCells, sampleResults } from '../../../mocks/analysis'
import { img } from '../../../lib/images'
import { cx } from '../../../lib/cx'
import { Fi } from '../../../components/ui/Icon'
import { btnClass } from '../../../components/ui/Button'

export const DEFAULT_FILES: UploadedFile[] = [
  { id: 'f1', name: '001.bmp', width: 2048, height: 1536, sizeMb: 9.4, preview: img.smear001, status: 'Valid', sharp: true, formatOk: true, sizeOk: true, resOk: true },
  { id: 'f2', name: '002.bmp', width: 2048, height: 1536, sizeMb: 9.1, preview: img.smear002, status: 'Valid', sharp: true, formatOk: true, sizeOk: true, resOk: true },
  {
    id: 'f3',
    name: '003.jpg',
    width: 640,
    height: 480,
    sizeMb: 0.3,
    status: 'Ditolak',
    reason: 'Resolusi terlalu kecil. Sisi terpanjang minimal 1024 px.',
    sharp: true,
    formatOk: true,
    sizeOk: true,
    resOk: false,
  },
]

/**
 * Mengambil draf pemeriksaan. Kalau halaman dibuka langsung (tanpa melewati langkah sebelumnya),
 * dipakai data contoh Siti Aminah supaya setiap layar tetap bisa dilihat.
 */
export function useExamDraft(opts: { demoEvals?: boolean } = {}): ExamDraft {
  const { exam } = useApp()
  const demo = !exam.results.length
  return {
    ...exam,
    patient: exam.patient ?? patients[0],
    files: exam.files.length ? exam.files : DEFAULT_FILES,
    picked: exam.picked.length ? exam.picked : detectedCells,
    results: demo ? sampleResults : exam.results,
    evals: demo && opts.demoEvals ? DEMO_EVALS : exam.evals,
  }
}

/** Evaluasi contoh sesuai desain: Sel 3 dikoreksi menjadi Metaplastic. */
export const DEMO_EVALS: ExamDraft['evals'] = {
  1: { kind: 'agree' },
  2: { kind: 'agree' },
  3: { kind: 'corrected', to: 'Metaplastic', note: 'Sitoplasma tidak oranyeofilik; bentuk bulat seragam khas metaplastik.' },
  4: { kind: 'agree' },
  5: { kind: 'agree' },
}

const INFO_TONES = ['bg-primary-soft text-primary', 'bg-lime-soft text-lime-ink', 'bg-[#FFF1E6] text-abnormal-strong', 'bg-violet-bg text-violet-fg', 'bg-ok-bg text-ok-fg']

/** Kartu info pasien di atas tiap langkah pemeriksaan (ikon Flaticon per data). */
export function InfoBar({
  items,
  action,
}: {
  items: { label: string; value: ReactNode; icon?: string }[]
  action?: { label: string; to: string; icon?: string }
}) {
  return (
    <div className="card mb-5 flex flex-wrap items-center justify-between gap-4 px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
        {items.map((it, i) => (
          <div key={it.label} className={cx('flex items-center gap-3 pr-5', i < items.length - 1 && 'md:border-r md:border-line')}>
            <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-[13px]', INFO_TONES[i % INFO_TONES.length])}>
              <Fi name={it.icon ?? 'info'} size={16} />
            </span>
            <span className="leading-tight">
              <span className="block text-[12px] text-ink-3">{it.label}</span>
              <span className="block text-[15px] font-semibold text-ink">{it.value}</span>
            </span>
          </div>
        ))}
      </div>
      {action && (
        <Link to={action.to} className={btnClass('outline', 'sm', 'h-10 gap-2')}>
          <Fi name={action.icon ?? 'refresh'} size={14} /> {action.label}
        </Link>
      )}
    </div>
  )
}
