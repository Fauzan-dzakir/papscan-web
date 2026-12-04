import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { Card, PageHeader } from '../../../components/ui/Card'
import { ResultBadge } from '../../../components/ui/Badge'
import { Stepper } from '../../../components/ui/Stepper'
import { Check } from '../../../components/ui/Icon'
import { CellThumb } from '../../../components/ui/Misc'
import { cx } from '../../../lib/cx'
import { groupOf } from '../../../lib/cells'
import { useApp } from '../../../context/AppContext'
import { analyzeCells } from '../../../services/api'
import type { CellResult } from '../../../types'
import { useExamDraft } from './shared'

const STEP_MS = 850

export default function ProsesAnalisis() {
  const draft = useExamDraft()
  const { setExam } = useApp()
  const nav = useNavigate()
  const p = draft.patient!
  const [results, setResults] = useState<CellResult[]>([])
  const [done, setDone] = useState(0)
  const timer = useRef<number>()
  const total = draft.picked.length
  const fieldsUsed = new Set(draft.picked.map((c) => c.field)).size

  useEffect(() => {
    let alive = true
    analyzeCells(draft.picked).then((r) => {
      if (!alive) return
      setResults(r)
      setExam((d) => ({ ...d, patient: p, picked: draft.picked, results: r, evals: {} }))
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!results.length) return
    if (done >= total) {
      timer.current = window.setTimeout(() => nav('/dokter/pemeriksaan-baru/hasil-analisis'), 1400)
      return () => window.clearTimeout(timer.current)
    }
    timer.current = window.setTimeout(() => setDone((d) => d + 1), STEP_MS)
    return () => window.clearTimeout(timer.current)
  }, [done, results, total, nav])

  const pct = total ? Math.round((done / total) * 100) : 0
  const finished = done >= total && results.length > 0

  // tahap proses: 1-2 selesai di awal, 3 berjalan selama klasifikasi, 4 di akhir
  const stageState = (i: number) => {
    if (i < 2) return 'done'
    if (i === 2) return finished ? 'done' : 'active'
    return finished ? 'done' : 'todo'
  }
  const stages = [
    ['Crop & ubah ukuran', 'Setiap sel menjadi 80 × 80 px'],
    ['Normalisasi warna', 'Menyamakan pewarnaan antar slide'],
    ['Klasifikasi CNN (VGG-19)', 'Memprediksi 5 jenis sel'],
    ['Menyusun alasan & heatmap', finished ? 'Heatmap siap' : 'Menunggu klasifikasi selesai'],
  ]

  return (
    <>
      <PageHeader title="Menganalisis sel" sub={`${p.name} · ${p.id} · ${total} sel dari ${fieldsUsed} lapang pandang`} />
      <Stepper current={3} />

      <div className="grid items-start gap-5 xl:grid-cols-[1fr_394px]">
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
            {draft.picked.map((c, i) => {
              const r = results[i]
              const st = i < done ? 'done' : i === done ? 'run' : 'wait'
              return (
                <li key={c.id} className="flex items-center gap-4 border-b border-line py-3.5">
                  <CellThumb src={c.img ?? ''} size={52} className={cx('rounded-[14px]', st === 'wait' && 'opacity-50 grayscale')} />
                  <span className="text-[15px] font-semibold text-ink">Sel {i + 1}</span>
                  <span className="ml-auto flex items-center gap-2 text-[15px]">
                    {st === 'done' && r && (
                      <>
                        <ResultBadge result={groupOf(r.predicted)} />
                        <span className={cx('w-10 text-right font-semibold', r.confidence < 70 ? 'text-abnormal-strong' : 'text-ink')}>{r.confidence}%</span>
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
            {finished ? 'Analisis selesai. Membuka hasil…' : `Perkiraan selesai ± ${Math.max(1, Math.ceil(((total - done) * STEP_MS) / 1000))} detik. Halaman berpindah ke hasil secara otomatis.`}
          </p>
          <Button className="mt-4 h-12 w-full" disabled={!results.length} onClick={() => nav('/dokter/pemeriksaan-baru/hasil-analisis')}>
            Lihat hasil
          </Button>
        </Card>
      </div>
    </>
  )
}
