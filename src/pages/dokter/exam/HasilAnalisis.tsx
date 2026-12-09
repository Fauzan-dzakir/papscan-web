import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { Card, PageHeader } from '../../../components/ui/Card'
import { Badge } from '../../../components/ui/Badge'
import { Checkbox, Textarea } from '../../../components/ui/Form'
import { Fi } from '../../../components/ui/Icon'
import { ConfirmDialog, Modal, SuccessDialog } from '../../../components/ui/Overlay'
import { cx } from '../../../lib/cx'
import { CELL_TYPES, groupOf } from '../../../lib/cells'
import { useApp } from '../../../context/AppContext'
import { evaluateCell, evaluateCells } from '../../../services/api'
import { errMsg } from '../../../services/http'
import type { CellResult, CellType, Evaluation, EvaluationItem } from '../../../types'
import { EXAM_PATH, EditBanner, changedCells, useExamDraft } from './shared'

export function finalType(r: CellResult, ev?: Evaluation): CellType {
  return ev?.kind === 'corrected' ? ev.to : r.predicted
}

/** Sel yang perlu ditinjau: keyakinan di bawah batas, atau lolos ambang skrining walau tebakannya normal. */
export const needsLook = (r: CellResult, threshold: number) => (r.lowConfidence ?? r.confidence < threshold) || !!r.flagged

export function SummaryBanner({ results, evals, threshold, compact }: { results: CellResult[]; evals: Record<number, Evaluation>; threshold: number; compact?: boolean }) {
  const finals = results.map((r) => finalType(r, evals[r.id]))
  const abn = finals.filter((t) => groupOf(t) === 'Abnormal')
  const types = Array.from(new Set(abn))
  const low = results.filter((r) => needsLook(r, threshold) && !evals[r.id]).length
  const corrections = results.filter((r) => evals[r.id]?.kind === 'corrected')
  const done = results.filter((r) => evals[r.id]).length
  const isAbn = abn.length > 0

  return (
    <div
      className={cx(
        'relative overflow-hidden rounded-card border',
        isAbn ? 'border-[#FDBA8C] bg-gradient-to-r from-[#FFF4EA] via-[#FFF8F1] to-white' : 'border-[#BFDBFE] bg-gradient-to-r from-[#EAF2FF] via-[#F3F7FF] to-white',
      )}
    >
      <div className="flex flex-wrap items-center gap-5 px-6 py-5">
        <div className={cx('flex items-center gap-3 rounded-[18px] px-4 py-3 text-white shadow-pop', isAbn ? 'bg-gradient-to-br from-[#EA580C] to-[#C2410C]' : 'bg-accent')}>
          <span className="grid h-10 w-10 place-items-center rounded-[12px] bg-white/20">
            <Fi name={isAbn ? 'triangle-warning' : 'shield-check'} size={20} />
          </span>
          <span className="leading-none">
            <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-white/80">{compact ? 'Menurut hasil sel' : 'Kesimpulan sementara'}</span>
            <span className="mt-1 block text-[22px] font-bold tracking-wide">{isAbn ? 'ABNORMAL' : 'NORMAL'}</span>
          </span>
        </div>

        <div className={cx('min-w-[260px] flex-1', isAbn ? 'text-abnormal-fg' : 'text-normal-fg')}>
          <div className="text-[17px] font-semibold">
            {isAbn ? `${abn.length} dari ${results.length} sel ${compact ? 'abnormal setelah evaluasi dokter' : 'terdeteksi abnormal'}` : `Semua ${results.length} sel normal`}
          </div>
          {compact ? (
            <div className="mt-0.5 text-[14px]">
              {corrections.length
                ? corrections.map((r) => `Sel ${r.id} dikoreksi dari ${r.predicted} menjadi ${(evals[r.id] as { to: CellType }).to}`).join('. ') + '.'
                : 'Semua hasil model disetujui dokter.'}
            </div>
          ) : (
            <>
              {types.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {types.map((t) => (
                    <span key={t} className="inline-flex items-center gap-1 rounded-pill bg-white/80 px-2.5 py-[3px] text-[12px] font-semibold text-abnormal-fg ring-1 ring-[#FDBA8C]">
                      <Fi name="dna" size={10} /> {t}
                    </span>
                  ))}
                </div>
              )}
              <div className="mt-2 text-[13px] opacity-90">Abnormal bila minimal 1 sel abnormal. Kesimpulan akhir ditetapkan dokter saat verifikasi.</div>
            </>
          )}
        </div>

        {!compact && (
          <div className="grid grid-cols-3 gap-2">
            {[
              { icon: 'dna', v: `${abn.length}/${results.length}`, l: 'Abnormal', c: 'text-abnormal-strong' },
              { icon: 'triangle-warning', v: low, l: 'Perlu ditinjau', c: low ? 'text-warn-fg' : 'text-ink-3' },
              { icon: 'list-check', v: `${done}/${results.length}`, l: 'Dievaluasi', c: 'text-primary' },
            ].map((s) => (
              <div key={s.l} className="min-w-[96px] rounded-[16px] bg-white/90 px-3 py-2.5 shadow-card">
                <div className="flex items-center gap-1.5 text-[11px] text-ink-3">
                  <Fi name={s.icon} size={11} /> {s.l}
                </div>
                <div className={cx('mt-1 text-[20px] font-bold leading-none', s.c)}>{s.v}</div>
              </div>
            ))}
          </div>
        )}
      </div>
      {!compact && (
        <div className="h-1.5 bg-white/60">
          <div className="h-full bg-primary transition-[width] duration-700" style={{ width: `${(done / Math.max(1, results.length)) * 100}%` }} />
        </div>
      )}
    </div>
  )
}

type Done = { kind: 'agree' | 'corrected'; cell: number; from: CellType; to?: CellType; prev?: Evaluation; nextId?: number }
/** hasil "Setujui semua": sel yang baru disetujui (untuk dibatalkan) dan sel berikutnya yang belum dievaluasi */
type BulkDone = { cells: number[]; nextId?: number }
const AUTO_MS = 3200

export default function HasilAnalisis() {
  const draft = useExamDraft()
  const { setExam, threshold, showHeatmapDefault, refreshReviewCount } = useApp()
  const nav = useNavigate()
  const p = draft.patient!
  const examId = draft.examId!
  const results = draft.results
  /** mode ubah hasil: perubahan disimpan sekaligus di langkah berikutnya, bukan per sel */
  const editing = !!draft.editing
  const [evals, setEvals] = useState<Record<number, Evaluation>>(draft.evals)
  const [sel, setSel] = useState<number>(() => {
    const low = [...results].filter((r) => needsLook(r, threshold) && !draft.evals[r.id]).sort((a, b) => a.confidence - b.confidence)[0]
    return (low ?? results[0]).id
  })
  const [heat, setHeat] = useState(showHeatmapDefault)
  const [correcting, setCorrecting] = useState(false)
  const [askAgree, setAskAgree] = useState(false)
  const [askFinish, setAskFinish] = useState(false)
  const [askAll, setAskAll] = useState(false)
  const [withDoubt, setWithDoubt] = useState(false)
  const [bulkDone, setBulkDone] = useState<BulkDone | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveErr, setSaveErr] = useState('')
  const r = results.find((x) => x.id === sel) ?? results[0]
  const ev = evals[r.id]
  const [corrTo, setCorrTo] = useState<CellType>('Metaplastic')
  const [note, setNote] = useState('')
  const timer = useRef<number>()

  const secondOf = (c: CellResult) => (Object.entries(c.probs) as [CellType, number][]).filter(([t]) => t !== c.predicted).sort((a, b) => b[1] - a[1])[0][0]

  const openCorrect = () => {
    setSaveErr('')
    setCorrTo(ev?.kind === 'corrected' ? ev.to : secondOf(r))
    setNote(ev?.kind === 'corrected' ? ev.note : '')
    setCorrecting(true)
  }

  /**
   * Simpan evaluasi satu sel ke server, lalu perbarui draf dengan data sel & status pemeriksaan terbaru.
   * Mode ubah hasil: hanya dicatat di draf (dikirim sekaligus saat Simpan perubahan).
   */
  const persist = async (cell: number, ev: Evaluation) => {
    const next = { ...evals }
    if (ev.kind === 'pending') delete next[cell]
    else next[cell] = ev
    if (editing) setExam((d) => ({ ...d, evals: next }))
    else {
      const res = await evaluateCell(examId, cell, ev)
      setExam((d) => ({ ...d, evals: next, status: res.examStatus, results: d.results.map((x) => (x.id === cell ? res.cell : x)) }))
      refreshReviewCount()
    }
    setEvals(next)
    return next
  }

  /** Sama dengan persist, untuk beberapa sel sekaligus (Setujui semua dan pembatalannya). */
  const persistMany = async (items: EvaluationItem[]) => {
    const next = { ...evals }
    for (const { n, ...ev } of items) {
      if (ev.kind === 'pending') delete next[n]
      else next[n] = ev as Evaluation
    }
    if (editing) setExam((d) => ({ ...d, evals: next }))
    else {
      const res = await evaluateCells(examId, items)
      const fresh = new Map(res.cells.map((c) => [c.id, c]))
      setExam((d) => ({ ...d, evals: next, status: res.examStatus, results: d.results.map((x) => fresh.get(x.id) ?? x) }))
      refreshReviewCount()
    }
    setEvals(next)
    return next
  }

  const nextPending = (next: Record<number, Evaluation>) => {
    const i = results.findIndex((x) => x.id === r.id)
    const order = [...results.slice(i + 1), ...results.slice(0, i)]
    return order.find((x) => !next[x.id])?.id
  }

  const finishNav = () => nav(EXAM_PATH.finalize)

  const agree = async () => {
    const prev = evals[r.id]
    setSaving(true)
    setSaveErr('')
    try {
      const next = await persist(r.id, { kind: 'agree' })
      setAskAgree(false)
      setDone({ kind: 'agree', cell: r.id, from: r.predicted, prev, nextId: nextPending(next) })
    } catch (e) {
      setSaveErr(errMsg(e))
    } finally {
      setSaving(false)
    }
  }

  const saveCorr = async () => {
    const prev = evals[r.id]
    setSaving(true)
    setSaveErr('')
    try {
      const next = await persist(r.id, { kind: 'corrected', to: corrTo, note: note.trim() })
      setCorrecting(false)
      setDone({ kind: 'corrected', cell: r.id, from: r.predicted, to: corrTo, prev, nextId: nextPending(next) })
    } catch (e) {
      setSaveErr(errMsg(e))
    } finally {
      setSaving(false)
    }
  }

  // popup sukses → otomatis pindah ke sel berikutnya / halaman finalisasi
  const proceed = () => {
    window.clearTimeout(timer.current)
    const d = done
    setDone(null)
    if (!d) return
    if (d.nextId) setSel(d.nextId)
    else finishNav()
  }
  useEffect(() => {
    if (!done) return
    timer.current = window.setTimeout(proceed, AUTO_MS)
    return () => window.clearTimeout(timer.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done])

  const undo = async () => {
    window.clearTimeout(timer.current)
    if (!done) return
    const d = done
    setDone(null)
    try {
      await persist(d.cell, d.prev ?? { kind: 'pending' })
      setSel(d.cell)
    } catch (e) {
      setSaveErr(errMsg(e))
    }
  }

  // ----- Setujui semua: sel yang belum dievaluasi; sel ragu hanya ikut bila dokter mencentangnya -----
  const pendingCells = results.filter((x) => !evals[x.id])
  const doubtful = pendingCells.filter((x) => needsLook(x, threshold))
  const confident = pendingCells.filter((x) => !needsLook(x, threshold))
  const bulkTarget = withDoubt ? pendingCells : confident

  const agreeAll = async () => {
    if (!bulkTarget.length) return
    setSaving(true)
    setSaveErr('')
    try {
      const next = await persistMany(bulkTarget.map((x) => ({ n: x.id, kind: 'agree' as const })))
      setAskAll(false)
      setWithDoubt(false)
      setBulkDone({ cells: bulkTarget.map((x) => x.id), nextId: results.find((x) => !next[x.id])?.id })
    } catch (e) {
      setSaveErr(errMsg(e))
    } finally {
      setSaving(false)
    }
  }

  const undoAll = async () => {
    const b = bulkDone
    setBulkDone(null)
    if (!b) return
    try {
      await persistMany(b.cells.map((n) => ({ n, kind: 'pending' as const })))
      setSel(b.cells[0])
    } catch (e) {
      setSaveErr(errMsg(e))
    }
  }

  const afterBulk = () => {
    const b = bulkDone
    setBulkDone(null)
    if (b?.nextId) setSel(b.nextId)
    else finishNav()
  }

  const changed = editing ? new Set(changedCells({ ...draft, evals }).map((x) => x.id)) : null
  const pendingCount = pendingCells.length
  const grp = groupOf(r.predicted)
  const low = r.lowConfidence ?? r.confidence < threshold
  const idx = results.findIndex((x) => x.id === r.id)
  const loc = r.field ? { field: r.field, x: r.x ?? 50, y: r.y ?? 50, size: r.size ?? 10 } : undefined
  const validFiles = draft.files.filter((f) => f.status === 'Valid')
  const locFile = loc ? draft.files.find((f) => f.id === loc.field) : undefined

  return (
    <>
      <PageHeader
        eyebrow={
          <span className="inline-flex items-center gap-1.5">
            <Fi name="user" size={12} /> {p.name} · {p.id} · {draft.analyzedAt ?? draft.date}
          </span>
        }
        title={editing ? 'Ubah Hasil Analisis' : 'Hasil Analisis'}
        actions={
          <>
            <span className="hidden items-center gap-2 rounded-pill bg-white px-3.5 py-2 text-[13px] text-ink-2 shadow-card md:inline-flex">
              <Fi name="list-check" size={13} className="text-primary" />
              <b className="font-semibold text-ink">{results.length - pendingCount}</b> dari {results.length} sel dievaluasi
            </span>
            {pendingCount > 0 && (
              <Button
                className="h-11"
                variant="outline-primary"
                onClick={() => {
                  setSaveErr('')
                  setWithDoubt(confident.length === 0)
                  setAskAll(true)
                }}
                title="Setujui hasil model untuk semua sel yang belum dievaluasi"
              >
                <Fi name="check-double" size={15} /> Setujui semua ({pendingCount})
              </Button>
            )}
            <Button className="h-11" variant={pendingCount ? 'outline' : 'primary'} onClick={() => (pendingCount ? setAskFinish(true) : finishNav())}>
              {editing ? 'Lanjut: simpan perubahan' : 'Selesai evaluasi'} <Fi name="arrow-small-right" size={16} />
            </Button>
          </>
        }
      />

      {editing && <EditBanner />}
      <SummaryBanner results={results} evals={evals} threshold={threshold} />
      {saveErr && (
        <p role="alert" className="mt-4 flex items-center gap-1.5 rounded-[14px] bg-danger-bg px-4 py-3 text-[14px] text-danger-fg">
          <Fi name="exclamation" size={13} /> Gagal menyimpan evaluasi: {saveErr}
        </p>
      )}

      {/* pemilih sel */}
      <Card className="mt-5 p-5">
        <div className="flex items-center justify-between">
          <div className="text-[15px] font-semibold text-ink">Pilih sel untuk melihat detail</div>
          <div className="flex items-center gap-3 text-[12px] text-ink-3">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#16A34A]" /> Disetujui
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#7C3AED]" /> Dikoreksi
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-warn-bar" /> Perlu ditinjau
            </span>
          </div>
        </div>
        <div className="mt-3 grid gap-3" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(150px, ${results.length < 6 ? '1fr' : '200px'}))` }}>
          {results.map((c) => {
            const e = evals[c.id]
            const active = c.id === sel
            const fg = groupOf(finalType(c, e))
            const lowC = c.lowConfidence ?? c.confidence < threshold
            const st = e?.kind === 'agree' ? { i: 'check', c: 'bg-[#16A34A]' } : e?.kind === 'corrected' ? { i: 'pencil', c: 'bg-[#7C3AED]' } : needsLook(c, threshold) ? { i: 'exclamation', c: 'bg-warn-bar' } : null
            return (
              <button
                key={c.id}
                onClick={() => setSel(c.id)}
                aria-pressed={active}
                className={cx(
                  'group relative rounded-[18px] border-2 bg-white p-2.5 text-left transition-all duration-200',
                  active ? '-translate-y-0.5 border-primary shadow-[0_10px_24px_-12px_rgba(47,91,234,.6)]' : 'border-transparent bg-surface hover:-translate-y-0.5 hover:border-line hover:bg-white',
                )}
              >
                <div className="relative overflow-hidden rounded-[12px]">
                  <img src={c.img} alt="" className="h-[92px] w-full object-cover transition-transform duration-300 group-hover:scale-105" />
                  <span className="absolute left-1.5 top-1.5 rounded-md bg-ink/75 px-1.5 py-[1px] text-[11px] font-semibold text-white backdrop-blur">Sel {c.id}</span>
                  {changed?.has(c.id) && (
                    <span className="absolute bottom-1.5 left-1.5 rounded-md bg-violet-fg px-1.5 py-[1px] text-[11px] font-semibold text-white">Diubah</span>
                  )}
                  {c.locked && (
                    <span className="absolute bottom-1.5 right-1.5 grid h-6 w-6 place-items-center rounded-full bg-ink/75 text-white" title="Sudah masuk dataset latih ulang">
                      <Fi name="lock" size={10} />
                    </span>
                  )}
                  {st && (
                    <span className={cx('absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full text-white shadow', st.c)}>
                      <Fi name={st.i} size={10} />
                    </span>
                  )}
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <Badge size="sm" tone={fg === 'Normal' ? 'normal' : 'abnormal'}>
                    {fg}
                  </Badge>
                  <span className={cx('text-[13px] font-semibold', lowC ? 'text-abnormal-strong' : 'text-ink')}>{c.confidence}%</span>
                </div>
                <div className="mt-1.5 h-1 overflow-hidden rounded-pill bg-[#E5E7EB]">
                  <div className={cx('h-full rounded-pill', lowC ? 'bg-warn-bar' : 'bg-primary')} style={{ width: `${c.confidence}%` }} />
                </div>
                <div className="mt-1.5 truncate text-[12px] text-ink-3">{e?.kind === 'corrected' ? `→ ${e.to}` : finalType(c, e)}</div>
              </button>
            )
          })}
        </div>
      </Card>

      {/* detail: dua kolom sama tinggi */}
      <div key={r.id} className="mt-5 grid animate-fade-in items-stretch gap-5 md:grid-cols-[minmax(260px,340px)_minmax(0,1fr)] xl:grid-cols-[400px_minmax(0,1fr)]">
        <Card className="flex flex-col">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="card-title">Sel {r.id}</h2>
              <span className="text-[13px] text-ink-3">
                {idx + 1} / {results.length}
              </span>
            </div>
            <button
              role="switch"
              aria-checked={heat}
              onClick={() => setHeat(!heat)}
              className={cx('inline-flex h-9 items-center gap-2 rounded-pill border px-3 text-[13px] font-semibold transition', heat ? 'border-[#FDBA8C] bg-[#FFF4EA] text-abnormal-strong' : 'border-line text-ink-2 hover:border-ink-4')}
            >
              <Fi name="fire-flame-curved" size={13} /> Heatmap {heat ? 'aktif' : 'mati'}
            </button>
          </div>
          <div className="relative mt-4 aspect-square overflow-hidden rounded-[18px] bg-surface">
            <img src={r.img} alt={`Crop sel ${r.id}`} className="absolute inset-0 h-full w-full object-cover" />
            {r.heatmap ? (
              // PNG Grad-CAM dari server, bingkai 224×224 yang sama dengan gambar sel
              <img src={r.heatmap} alt="" className={cx('absolute inset-0 h-full w-full transition-opacity duration-500', heat ? 'opacity-100' : 'opacity-0')} />
            ) : (
              <div
                className={cx('absolute inset-0 transition-opacity duration-500', heat ? 'opacity-100' : 'opacity-0')}
                style={{
                  background: `radial-gradient(circle at ${r.heat.x}% ${r.heat.y}%, rgba(240,90,20,.62) 0%, rgba(240,90,20,.55) ${r.heat.r * 0.72}%, rgba(245,200,40,.42) ${r.heat.r * 0.76}%, rgba(245,200,40,.36) ${r.heat.r}%, rgba(245,200,40,0) ${r.heat.r * 1.04}%)`,
                }}
              />
            )}
            <div className="absolute inset-x-3 bottom-3 flex items-center justify-between">
              <button
                aria-label="Sel sebelumnya"
                disabled={idx === 0}
                onClick={() => setSel(results[idx - 1].id)}
                className="grid h-9 w-9 place-items-center rounded-full bg-white/90 text-ink shadow-card backdrop-blur transition hover:bg-white disabled:opacity-40"
              >
                <Fi name="angle-small-left" />
              </button>
              <span className="rounded-pill bg-ink/70 px-3 py-1 text-[12px] text-white backdrop-blur">224 × 224 px</span>
              <button
                aria-label="Sel berikutnya"
                disabled={idx === results.length - 1}
                onClick={() => setSel(results[idx + 1].id)}
                className="grid h-9 w-9 place-items-center rounded-full bg-white/90 text-ink shadow-card backdrop-blur transition hover:bg-white disabled:opacity-40"
              >
                <Fi name="angle-small-right" />
              </button>
            </div>
          </div>
          <div className="flex items-start gap-2 pt-3 text-[13px] text-ink-3">
            <span className="mt-[3px] h-3 w-3 shrink-0 rounded-full bg-gradient-to-br from-[#F5C828] to-[#F05A14]" />
            Heatmap menunjukkan area yang paling memengaruhi keputusan model (oranye = paling berpengaruh).
          </div>
          {loc && locFile?.preview && (
            <div className="mt-auto pt-4">
              <div className="flex items-center gap-3 rounded-[16px] bg-surface p-2.5">
                <div className="relative h-[64px] w-[86px] shrink-0 overflow-hidden rounded-[10px]">
                  <img src={locFile.preview} alt="" className="h-full w-full object-cover" />
                  <span
                    className="absolute -translate-x-1/2 -translate-y-1/2 rounded-[2px] border-2 border-lime shadow-[0_0_0_2px_rgba(15,23,42,.35)]"
                    style={{ left: `${loc.x}%`, top: `${loc.y}%`, width: `${Math.max(loc.size, 9)}%`, aspectRatio: '1' }}
                  />
                </div>
                <div className="min-w-0 text-[13px] leading-snug">
                  <div className="font-semibold text-ink">Lokasi di lapang pandang</div>
                  <div className="text-ink-3">
                    {locFile.name} · LP {validFiles.findIndex((f) => f.id === loc.field) + 1}
                  </div>
                </div>
              </div>
            </div>
          )}
        </Card>

        <div className="card flex flex-col">
          <div className="p-6 pb-5">
            <div className="flex flex-wrap items-center gap-3">
              <Badge tone={grp === 'Normal' ? 'normal' : 'abnormal'} className="px-3.5 py-1 text-[15px]">
                {grp}
              </Badge>
              <span className="text-[19px] font-semibold text-ink">{r.predicted}</span>
              <span className={cx('ml-auto inline-flex items-center gap-1.5 rounded-pill px-3 py-1 text-[13px] font-semibold', low ? 'bg-warn-bg text-warn-fg' : 'bg-ok-bg text-ok-fg')}>
                <Fi name={low ? 'triangle-warning' : 'badge-check'} size={12} /> Keyakinan {r.confidence}%
              </span>
            </div>
            {low && !ev && (
              <div className="mt-4 flex items-start gap-2.5 rounded-[14px] bg-warn-bg/70 px-3.5 py-2.5 text-[13px] text-warn-fg">
                <Fi name="info" size={14} className="mt-[2px]" /> Keyakinan di bawah batas {threshold}%. Tentukan jenis sel ini sendiri sebelum melanjutkan.
              </div>
            )}
            {r.flagged && !ev && (
              <div className="mt-4 flex items-start gap-2.5 rounded-[14px] bg-[#FFF4EA] px-3.5 py-2.5 text-[13px] text-abnormal-fg">
                <Fi name="triangle-warning" size={14} className="mt-[2px]" /> Tebakan model normal, tetapi peluang abnormal {r.pAbnormal ?? '-'}% melewati ambang skrining. Periksa sel ini dengan teliti.
              </div>
            )}
            <h3 className="mt-5 flex items-center gap-2 text-[15px] font-semibold text-ink">
              <Fi name="bulb" size={14} className="text-primary" /> Alasan model
            </h3>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{r.reason}</p>
            <h3 className="mt-5 flex items-center gap-2 text-[15px] font-semibold text-ink">
              <Fi name="chart-simple" size={14} className="text-primary" /> Probabilitas tiap jenis sel
            </h3>
            <div className="mt-3 space-y-2">
              {CELL_TYPES.map((t) => {
                const top = t === r.predicted
                return (
                  <div key={t} className="grid grid-cols-[150px_minmax(0,1fr)_44px] items-center gap-3 text-[14px] xl:grid-cols-[190px_minmax(0,1fr)_50px]">
                    <span className={cx(top ? 'font-semibold text-ink' : 'text-ink-2')}>{t}</span>
                    <span className="h-2 overflow-hidden rounded-pill bg-[#EEF0F4]">
                      <span
                        className={cx('block h-full origin-left animate-[grow_.7s_ease-out_both] rounded-pill', groupOf(t) === 'Normal' ? 'bg-primary' : 'bg-abnormal-bar')}
                        style={{ width: `${Math.max(r.probs[t], 2.5)}%` }}
                      />
                    </span>
                    <span className={cx('text-right font-semibold', top ? 'text-ink' : 'text-ink-3')}>{r.probs[t]}%</span>
                  </div>
                )
              })}
            </div>
          </div>

          {/* evaluasi */}
          <div className="mt-auto rounded-b-card border-t border-line bg-surface px-6 py-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-[16px] font-semibold text-ink">Evaluasi dokter: apakah hasil sel ini benar?</h3>
                {ev ? (
                  <p className={cx('mt-1 inline-flex items-center gap-1.5 text-[13px] font-medium', ev.kind === 'agree' ? 'text-ok-fg' : 'text-violet-fg')}>
                    <Fi name={ev.kind === 'agree' ? 'badge-check' : 'pencil'} size={12} />
                    {ev.kind === 'corrected' ? `Sudah dikoreksi: ${r.predicted} → ${ev.to}` : 'Sudah diverifikasi: hasil model disetujui'}
                  </p>
                ) : (
                  <p className="mt-1 text-[13px] text-ink-3">Pilih salah satu. Anda bisa mengubahnya lagi nanti.</p>
                )}
                {r.locked && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-ink-3">
                    <Fi name="lock" size={12} /> Koreksi sel ini sudah masuk dataset latih ulang model, jadi tidak bisa diubah lagi.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2.5">
                <Button
                  variant={ev?.kind === 'agree' ? 'primary' : 'outline-primary'}
                  className="h-12"
                  disabled={r.locked}
                  onClick={() => {
                    setSaveErr('')
                    setAskAgree(true)
                  }}
                >
                  <Fi name="check" size={14} /> Setuju, verifikasi
                </Button>
                <Button variant={ev?.kind === 'corrected' ? 'danger' : 'outline-danger'} className="h-12" disabled={r.locked} onClick={openCorrect}>
                  <Fi name="pencil" size={14} /> Tidak, koreksi hasil
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* konfirmasi setuju */}
      <ConfirmDialog
        open={askAgree}
        onClose={() => setAskAgree(false)}
        onConfirm={agree}
        busy={saving}
        icon="badge-check"
        tone="primary"
        title={`Verifikasi Sel ${r.id}?`}
        sub="Anda menyatakan hasil model untuk sel ini sudah benar."
        confirmLabel="Ya, verifikasi"
      >
        <div className="flex items-center gap-3 rounded-[16px] bg-surface p-3">
          <img src={r.img} alt="" className="h-14 w-14 rounded-[12px] object-cover" />
          <div className="leading-tight">
            <div className="text-[15px] font-semibold text-ink">{r.predicted}</div>
            <div className="mt-1 flex items-center gap-2 text-[13px] text-ink-3">
              <Badge size="sm" tone={grp === 'Normal' ? 'normal' : 'abnormal'}>
                {grp}
              </Badge>
              Keyakinan {r.confidence}%
            </div>
          </div>
        </div>
        {saveErr && (
          <p role="alert" className="mt-3 flex items-center gap-1.5 text-[13px] text-danger-fg">
            <Fi name="exclamation" size={12} /> {saveErr}
          </p>
        )}
      </ConfirmDialog>

      {/* popup koreksi */}
      <Modal
        open={correcting}
        onClose={() => setCorrecting(false)}
        size="lg"
        icon="pencil"
        tone="abnormal"
        title={`Koreksi Sel ${r.id}`}
        sub={
          <>
            Model menebak <b className="text-ink">{r.predicted}</b> ({r.confidence}%). Pilih jenis sel yang benar menurut Anda.
          </>
        }
        footer={
          <>
            {saveErr ? (
              <span role="alert" className="mr-auto inline-flex items-center gap-1.5 text-[12px] text-danger-fg">
                <Fi name="exclamation" size={12} /> {saveErr}
              </span>
            ) : (
              <span className="mr-auto hidden items-center gap-1.5 text-[12px] text-ink-3 sm:inline-flex">
                <Fi name="database" size={12} /> {editing ? 'Masuk dataset feedback setelah perubahan disimpan' : 'Masuk ke dataset feedback untuk latih ulang'}
              </span>
            )}
            <Button variant="outline" onClick={() => setCorrecting(false)} disabled={saving}>
              Batal
            </Button>
            <Button variant="danger" onClick={saveCorr} disabled={saving}>
              {saving ? <Fi name="spinner" className="spin" /> : <Fi name="disk" size={14} />} Simpan koreksi
            </Button>
          </>
        }
      >
        <div className="grid gap-5 md:grid-cols-[150px_minmax(0,1fr)]">
          <div>
            <img src={r.img} alt="" className="aspect-square w-full rounded-[16px] object-cover" />
            <div className="mt-2 text-center text-[12px] text-ink-3">Sel {r.id} · 224×224</div>
          </div>
          <div>
            <div className="label">Jenis sel yang benar</div>
            <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
              {CELL_TYPES.filter((t) => t !== r.predicted).map((t) => {
                const on = corrTo === t
                const g = groupOf(t)
                return (
                  <button
                    key={t}
                    role="radio"
                    aria-checked={on}
                    onClick={() => setCorrTo(t)}
                    className={cx(
                      'flex items-center gap-2.5 rounded-[14px] border-2 px-3 py-2.5 text-left transition',
                      on ? (g === 'Normal' ? 'border-primary bg-primary-soft/70' : 'border-abnormal-strong bg-[#FFF4EA]') : 'border-line hover:border-ink-4/60',
                    )}
                  >
                    <span className={cx('grid h-5 w-5 shrink-0 place-items-center rounded-full border-2', on ? (g === 'Normal' ? 'border-primary bg-primary' : 'border-abnormal-strong bg-abnormal-strong') : 'border-[#CBD5E1]')}>
                      {on && <Fi name="check" size={9} className="text-white" />}
                    </span>
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block truncate text-[14px] font-semibold text-ink">{t}</span>
                      <span className={cx('text-[12px]', g === 'Normal' ? 'text-normal-fg' : 'text-abnormal-fg')}>
                        {g} · model {r.probs[t]}%
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
            <label htmlFor="ml" className="label mt-4">
              Catatan untuk tim ML <span className="font-normal text-ink-3">(opsional)</span>
            </label>
            <Textarea id="ml" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Contoh: Sitoplasma tidak oranyeofilik; bentuk bulat seragam khas metaplastik." />
            <div className="mt-3 flex items-center gap-2 rounded-[12px] bg-surface px-3 py-2 text-[13px]">
              <span className="text-ink-3 line-through">{r.predicted}</span>
              <Fi name="arrow-small-right" size={14} className="text-ink-3" />
              <span className="font-semibold text-ink">{corrTo}</span>
              <Badge size="sm" tone={groupOf(corrTo) === 'Normal' ? 'normal' : 'abnormal'} className="ml-auto">
                {groupOf(corrTo)}
              </Badge>
            </div>
          </div>
        </div>
      </Modal>

      {/* popup sukses → otomatis lanjut */}
      <SuccessDialog
        open={!!done}
        onClose={proceed}
        tone={done?.kind === 'corrected' ? 'violet' : 'ok'}
        icon={done?.kind === 'corrected' ? 'pencil' : 'check'}
        title={done?.kind === 'corrected' ? `Koreksi Sel ${done?.cell} tersimpan` : `Sel ${done?.cell} diverifikasi`}
        sub={
          editing
            ? `${done?.kind === 'corrected' ? `${done.from} → ${done.to}. ` : ''}Perubahan dicatat dan ikut tersimpan saat Anda menekan Simpan perubahan.`
            : done?.kind === 'corrected'
              ? `${done.from} → ${done.to}. Koreksi masuk ke dataset feedback dan akan dipakai saat model dilatih ulang.`
              : 'Hasil model untuk sel ini sudah Anda setujui.'
        }
        actions={
          <>
            <Button variant="outline" onClick={undo}>
              <Fi name="undo" size={14} /> Batalkan
            </Button>
            <Button onClick={proceed}>
              {done?.nextId ? `Lanjut ke Sel ${done.nextId}` : editing ? 'Lanjut: simpan perubahan' : 'Lanjut ke finalisasi'} <Fi name="arrow-small-right" size={16} />
            </Button>
          </>
        }
      >
        <div className="mx-auto h-1.5 w-full max-w-[280px] overflow-hidden rounded-pill bg-[#E5E7EB]">
          {done && <div key={done.cell + done.kind} className="h-full origin-left rounded-pill bg-primary" style={{ animation: `countdown ${AUTO_MS}ms linear both` }} />}
        </div>
        <p className="mt-2 text-[12px] text-ink-3">
          {done?.nextId ? `Otomatis pindah ke Sel ${done.nextId}…` : editing ? 'Semua sel sudah dievaluasi. Membuka langkah simpan perubahan…' : 'Semua sel sudah dievaluasi. Membuka finalisasi…'}
        </p>
      </SuccessDialog>

      {/* Setujui semua: konfirmasi */}
      <ConfirmDialog
        open={askAll}
        onClose={() => {
          setAskAll(false)
          setWithDoubt(false)
        }}
        onConfirm={agreeAll}
        busy={saving}
        disabled={!bulkTarget.length}
        icon="check-double"
        tone="primary"
        title={bulkTarget.length ? `Setujui ${bulkTarget.length} sel sekaligus?` : 'Belum ada sel yang dipilih'}
        sub="Hasil model untuk sel yang belum dievaluasi akan disetujui. Setelahnya Anda tetap bisa membuka tiap sel untuk mengubah atau mengoreksinya."
        confirmLabel={`Ya, setujui ${bulkTarget.length} sel`}
      >
        {bulkTarget.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {bulkTarget.slice(0, 14).map((x) => (
              <span key={x.id} className="relative">
                <img src={x.img} alt={`Sel ${x.id}`} className="h-9 w-9 rounded-[10px] object-cover" />
                <span className="absolute -bottom-1 -right-1 rounded-md bg-ink/80 px-1 text-[10px] font-semibold text-white">{x.id}</span>
              </span>
            ))}
            {bulkTarget.length > 14 && <span className="grid h-9 place-items-center rounded-[10px] bg-surface px-2 text-[12px] font-semibold text-ink-2">+{bulkTarget.length - 14}</span>}
          </div>
        )}
        {doubtful.length > 0 && (
          <div className="mt-3 rounded-[14px] bg-warn-bg/70 px-3.5 py-3 text-[13px] text-warn-fg">
            <p className="flex items-start gap-2">
              <Fi name="triangle-warning" size={13} className="mt-[2px]" />
              <span>
                {doubtful.length} sel ragu (keyakinan di bawah {threshold}% atau dicurigai abnormal) {withDoubt ? 'ikut disetujui' : 'tidak ikut disetujui'}. Sebaiknya
                sel ragu ditinjau satu per satu.
              </span>
            </p>
            <Checkbox className="mt-2 text-[13px] text-ink" checked={withDoubt} onChange={(e) => setWithDoubt(e.target.checked)} label={`Ikut setujui ${doubtful.length} sel ragu juga`} />
          </div>
        )}
        {saveErr && (
          <p role="alert" className="mt-3 flex items-center gap-1.5 text-[13px] text-danger-fg">
            <Fi name="exclamation" size={12} /> {saveErr}
          </p>
        )}
      </ConfirmDialog>

      {/* Setujui semua: selesai (bisa dibatalkan) */}
      <SuccessDialog
        open={!!bulkDone}
        onClose={() => setBulkDone(null)}
        icon="check-double"
        title={`${bulkDone?.cells.length ?? 0} sel disetujui`}
        sub={
          editing
            ? 'Perubahan dicatat dan ikut tersimpan saat Anda menekan Simpan perubahan.'
            : bulkDone?.nextId
              ? 'Masih ada sel yang belum dievaluasi. Tinjau sel tersebut sebelum finalisasi.'
              : 'Semua sel sudah dievaluasi. Anda masih bisa membuka tiap sel untuk mengubahnya.'
        }
        actions={
          <>
            <Button variant="outline" onClick={undoAll}>
              <Fi name="undo" size={14} /> Batalkan
            </Button>
            <Button onClick={afterBulk}>
              {bulkDone?.nextId ? `Tinjau Sel ${bulkDone.nextId}` : editing ? 'Lanjut: simpan perubahan' : 'Lanjut ke finalisasi'} <Fi name="arrow-small-right" size={16} />
            </Button>
          </>
        }
      />

      {/* selesai tapi masih ada yang belum dievaluasi */}
      <ConfirmDialog
        open={askFinish}
        onClose={() => setAskFinish(false)}
        onConfirm={() => {
          setAskFinish(false)
          finishNav()
        }}
        title={`${pendingCount} sel belum dievaluasi`}
        sub="Sel yang belum dievaluasi akan memakai hasil model apa adanya. Lanjutkan ke finalisasi?"
        confirmLabel="Tetap lanjut"
        cancelLabel="Evaluasi dulu"
      >
        <div className="flex flex-wrap gap-2">
          {results
            .filter((x) => !evals[x.id])
            .map((x) => (
              <button
                key={x.id}
                onClick={() => {
                  setAskFinish(false)
                  setSel(x.id)
                }}
                className="flex items-center gap-2 rounded-pill border border-line py-1 pl-1 pr-3 text-[13px] font-medium hover:border-primary hover:text-primary"
              >
                <img src={x.img} alt="" className="h-7 w-7 rounded-full object-cover" /> Sel {x.id}
              </button>
            ))}
        </div>
      </ConfirmDialog>
    </>
  )
}
