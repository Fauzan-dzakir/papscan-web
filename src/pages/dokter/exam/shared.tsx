import { useRef, type ReactNode } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useApp, type ExamDraft } from '../../../context/AppContext'
import { cx } from '../../../lib/cx'
import { Fi } from '../../../components/ui/Icon'
import { btnClass } from '../../../components/ui/Button'

export const EXAM_PATH = {
  start: '/dokter/pemeriksaan-baru',
  upload: '/dokter/pemeriksaan-baru/upload-gambar',
  pick: '/dokter/pemeriksaan-baru/pilih-sel',
  analyze: '/dokter/pemeriksaan-baru/proses-analisis',
  results: '/dokter/pemeriksaan-baru/hasil-analisis',
  finalize: '/dokter/pemeriksaan-baru/finalisasi',
  report: '/dokter/pemeriksaan-baru/laporan',
}

/** Draf pemeriksaan yang sedang berjalan. Halaman alur pemeriksaan dibungkus ExamGate, jadi pasien & nomor pemeriksaan pasti ada. */
export function useExamDraft(): ExamDraft {
  return useApp().exam
}

/** Data yang harus sudah ada sebelum halaman alur pemeriksaan boleh dibuka. */
export type ExamNeed = 'exam' | 'files' | 'analyze' | 'results' | 'report'

const hasValidFile = (d: ExamDraft) => d.files.some((f) => f.status === 'Valid')

/** Langkah terjauh yang datanya sudah ada (dipakai bila halaman dibuka langsung / setelah refresh). */
function fallbackPath(d: ExamDraft) {
  if (!d.examId || !d.patient) return EXAM_PATH.start
  if (d.reportId) return EXAM_PATH.report
  if (d.results.length) return EXAM_PATH.results
  if (hasValidFile(d)) return EXAM_PATH.pick
  return EXAM_PATH.upload
}

/**
 * Halaman langkah pemeriksaan hanya tampil bila datanya sudah ada; kalau tidak, diarahkan ke langkah yang sesuai.
 * Syarat dicek saat halaman dibuka saja: perubahan draf di tengah halaman (mis. hasil analisis masuk) tidak memindahkan halaman.
 */
export function ExamGate({ need, children }: { need: ExamNeed; children: ReactNode }) {
  const { exam, examLoading } = useApp()
  const passed = useRef(false)
  if (examLoading && !passed.current)
    return (
      <div className="card grid place-items-center px-6 py-16 text-[14px] text-ink-3">
        <span className="flex items-center gap-2">
          <Fi name="spinner" className="spin" /> Memuat pemeriksaan…
        </span>
      </div>
    )
  const base = !!exam.examId && !!exam.patient
  const final = !!exam.reportId
  const ok =
    base &&
    (need === 'report'
      ? final
      : !final &&
        (need === 'exam' ||
          (need === 'files' && hasValidFile(exam)) ||
          (need === 'analyze' && !!exam.pendingAnalysis && exam.picked.some((c) => c.selected)) ||
          (need === 'results' && exam.results.length > 0)))
  if (ok) passed.current = true
  if (!passed.current || !base) return <Navigate to={fallbackPath(exam)} replace />
  return <>{children}</>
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
