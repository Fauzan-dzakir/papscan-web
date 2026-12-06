import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { Card, PageHeader } from '../../../components/ui/Card'
import { ResultBadge } from '../../../components/ui/Badge'
import { Stepper } from '../../../components/ui/Stepper'
import { Check, Fi } from '../../../components/ui/Icon'
import { CellThumb, CropThumb } from '../../../components/ui/Misc'
import { cx } from '../../../lib/cx'
import { groupOf } from '../../../lib/cells'
import { dateTimeLabel } from '../../../lib/date'
import { modelLabel } from '../../../lib/model'
import { useApp } from '../../../context/AppContext'
import { useAuth } from '../../../context/AuthContext'
import { can } from '../../../lib/roles'
import { analyzeCells } from '../../../services/api'
import { errMsg } from '../../../services/http'
import type { AnalyzeResponse, CellResult } from '../../../types'
import { EXAM_PATH, useExamDraft } from './shared'

export default function ProsesAnalisis() {
  const draft = useExamDraft()
  const { setExam, model, threshold, refreshReviewCount } = useApp()
  const nav = useNavigate()
  const p = draft.patient!
  const [cells] = useState(() => draft.picked.filter((c) => c.selected))
  const [results, setResults] = useState<CellResult[]>([])
  const [done, setDone] = useState(0)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const req = useRef<Promise<AnalyzeResponse> | null>(null)
  const timer = useRef<number>()
  // dokter lanjut memverifikasi; analis lab melihat ringkasan di riwayat (verifikasi oleh dokter)
  const next = can.verifikasi(useAuth().user?.role) ? EXAM_PATH.results : `/dokter/riwayat/${draft.examId}`
  const total = cells.length
  const fieldsUsed = new Set(cells.map((c) => c.field)).size
  // animasi per sel dipercepat supaya total ± 2,5 detik setelah hasil server masuk
  const STEP_MS = Math.min(850, Math.max(80, Math.round(2500 / Math.max(1, total))))

  // satu panggilan ke server untuk semua sel (dijaga supaya tidak terkirim dua kali)
  useEffect(() => {
    let alive = true
    if (!req.current) req.current = analyzeCells(draft.examId!, cells)
    req.current
      .then((r) => {
        if (!alive) return
        setResults(r.results)
        setExam((d) => ({
          ...d,
          results: r.results,
          evals: {},
          status: r.status,
          pendingAnalysis: false,
          modelMode: r.modelMode,
          modelVersion: r.modelVersion,
          analyzedAt: dateTimeLabel(),
        }))
        refreshReviewCount()
      })
      .catch((e) => alive && setError(errMsg(e)))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt])

  const retry = () => {
    req.current = null
    setError('')
    setAttempt((a) => a + 1)
  }

  useEffect(() => {
    if (!results.length) return
    if (done >= total) {
      timer.current = window.setTimeout(() => nav(next), 1400)
      return () => window.clearTimeout(timer.current)
    }
    timer.current = window.setTimeout(() => setDone((d) => d + 1), STEP_MS)
    return () => window.clearTimeout(timer.current)
  }, [done, results, total, nav, next, STEP_MS])

  const fieldOf = (id: string) => draft.files.find((f) => f.id === id)
  const pct = total ? Math.round((done / total) * 100) : 0
  const finished = done >= total && results.length > 0

  // tahap proses: 1-2 selesai di awal, 3 berjalan selama klasifikasi, 4 di akhir
  const stageState = (i: number) => {
    if (i < 2) return 'done'
    if (i === 2) return finished ? 'done' : 'active'
    return finished ? 'done' : 'todo'
  }
  const stages = [
    ['Crop & ubah ukuran', 'Kotak dipotong dari gambar asli, dijadikan persegi, lalu 224 × 224 px'],
    ['Normalisasi warna', 'Normalisasi warna seperti saat model dilatih'],
    [model?.mode === 'model' ? `Klasifikasi ${modelLabel(model)}` : 'Klasifikasi CNN', 'Memprediksi 5 jenis sel'],
    ['Menyusun alasan & heatmap', finished ? 'Heatmap Grad-CAM siap' : 'Menunggu klasifikasi selesai'],
  ]

  return (
    <>
      <PageHeader title="Menganalisis sel" sub={`${p.name} · ${p.id} · ${total} sel dari ${fieldsUsed} lapang pandang`} />
      <Stepper current={3} />

      {error && (
        <div role="alert" className="mb-5 flex flex-wrap items-center gap-3 rounded-card border border-danger-line bg-danger-bg px-5 py-4 text-[14px] text-danger-fg">
          <Fi name="triangle-warning" size={16} />
          <span className="min-w-[220px] flex-1">
            <b className="font-semibold">Analisis gagal.</b> {error}
          </span>
          <Button variant="outline" className="h-10" onClick={() => nav(EXAM_PATH.pick)}>
            Kembali ke pilih sel
          </Button>
          <Button className="h-10" onClick={retry}>
            Coba lagi
          </Button>
        </div>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_394px]">
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="card-title">
              {Math.min(done, total)} dari {total} sel selesai
            </h2>
            <span className="text-[15px] font-semibold text-primary">{pct}%</span>
          </div>
          <div className="mt-3 h-2.5 overflow-hidden rounded-pill bg-[#EEF0F4]">
            <div className="h-full rounded-pill bg-primary transition-[width] duration-700" style={{ width: `${pct}%` }} />
          </div>
          <ul className="mt-3">
            {cells.map((c, i) => {
              const r = results[i]
              const st = i < done ? 'done' : i === done && !error ? 'run' : 'wait'
              const f = fieldOf(c.field)
              return (
                <li key={c.id} className="flex items-center gap-4 border-b border-line py-3.5">
                  {r ? (
                    <CellThumb src={r.img} size={52} className="rounded-[14px]" />
                  ) : (
                    <CropThumb
                      src={f?.preview ?? ''}
                      x={c.x}
                      y={c.y}
                      sizePct={c.size}
                      aspect={f ? f.width / f.height : 4 / 3}
                      size={52}
                      className={cx('rounded-[14px]', st === 'wait' && 'opacity-50 grayscale')}
                    />
                  )}
                  <span className="text-[15px] font-semibold text-ink">Sel {i + 1}</span>
                  <span className="ml-auto flex items-center gap-2 text-[15px]">
                    {st === 'done' && r && (
                      <>
                        <ResultBadge result={groupOf(r.predicted)} />
                        <span className={cx('w-10 text-right font-semibold', (r.lowConfidence ?? r.confidence < threshold) ? 'text-abnormal-strong' : 'text-ink')}>{r.confidence}%</span>
                      </>
                    )}
                    {st === 'run' && (
                      <span className="flex items-center gap-2 font-medium text-abnormal-strong">
                        <span className="spin inline-block h-4 w-4 rounded-full border-2 border-[#F59E0B] border-t-transparent" /> Sedang dianalisis
                      </span>
                    )}
                    {st === 'wait' && <span className="text-ink-3">Menunggu</span>}
                  </span>
                </li>
              )
            })}
          </ul>
        </Card>

        <Card>
          <h2 className="card-title">Tahapan proses</h2>
          <ul className="mt-3 space-y-3">
            {stages.map(([t, d], i) => {
              const s = stageState(i)
              return (
                <li key={t} className="flex gap-3">
                  <span
                    className={cx(
                      'mt-0.5 grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full text-[13px] font-semibold',
                      s === 'done' && 'bg-primary text-white',
                      s === 'active' && 'bg-warn-bg text-warn-fg',
                      s === 'todo' && 'bg-[#EEF0F4] text-ink-3',
                    )}
                  >
                    {s === 'done' ? <Check size={13} strokeWidth={3} /> : i + 1}
                  </span>
                  <div>
                    <div className="text-[15px] font-medium text-ink">{t}</div>
                    <div className="text-[13px] text-ink-3">{d}</div>
                  </div>
                </li>
              )
            })}
          </ul>
          <p className="mt-4 text-[13px] text-ink-3">
            {error
              ? 'Analisis belum berhasil. Periksa pesan di atas.'
              : finished
                ? 'Analisis selesai. Membuka hasil…'
                : results.length
                  ? 'Menyusun hasil. Halaman berpindah ke hasil secara otomatis.'
                  : 'Server sedang memotong sel dan menjalankan model. Halaman berpindah ke hasil secara otomatis.'}
          </p>
          <Button className="mt-4 h-12 w-full" disabled={!results.length} onClick={() => nav(next)}>
            Lihat hasil
          </Button>
        </Card>
      </div>
    </>
  )
}
