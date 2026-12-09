import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { Card, PageHeader } from '../../../components/ui/Card'
import { Badge, ResultBadge } from '../../../components/ui/Badge'
import { Checkbox, Field, Textarea } from '../../../components/ui/Form'
import { Stepper } from '../../../components/ui/Stepper'
import { CellThumb } from '../../../components/ui/Misc'
import { Fi } from '../../../components/ui/Icon'
import { CELL_TYPES, groupOf } from '../../../lib/cells'
import { cx } from '../../../lib/cx'
import { useApp } from '../../../context/AppContext'
import { finalizeExam, reviseExam } from '../../../services/api'
import { errMsg } from '../../../services/http'
import type { Evaluation, Group } from '../../../types'
import { EXAM_PATH, EditBanner, changedCells, changedItems, useExamDraft } from './shared'
import { SummaryBanner, finalType } from './HasilAnalisis'

const PLACEHOLDER = '[diisi dokter]'

const evalLabel = (e?: Evaluation) => (e?.kind === 'agree' ? 'Disetujui' : e?.kind === 'corrected' ? `Dikoreksi (${e.to})` : 'Belum dievaluasi')

export default function Finalisasi() {
  const draft = useExamDraft()
  const { setExam, loadExam, threshold, refreshReviewCount, settings } = useApp()
  const nav = useNavigate()
  const p = draft.patient!
  const { results, evals } = draft
  const editing = !!draft.editing

  // hasil menurut sel (abnormal bila minimal 1 sel abnormal) = saran kesimpulan
  const finals = results.map((r) => finalType(r, evals[r.id]))
  const abnCount = finals.filter((t) => groupOf(t) === 'Abnormal').length
  const abnTypes = CELL_TYPES.filter((t) => groupOf(t) === 'Abnormal' && finals.includes(t))
  const byCells: Group = abnCount > 0 ? 'Abnormal' : 'Normal'

  const defaultNote = (g: Group) =>
    g === byCells
      ? g === 'Abnormal'
        ? `Ditemukan sel ${abnTypes.join(', ')}. Rencana tindak lanjut: ${PLACEHOLDER}.`
        : 'Tidak ditemukan sel abnormal. Kontrol pap smear rutin sesuai jadwal.'
      : g === 'Normal'
        ? `Ditemukan sel ${abnTypes.join(', ')}, tetapi dinilai normal oleh dokter karena: ${PLACEHOLDER}.`
        : `Semua sel yang dianalisis normal, tetapi dinilai abnormal oleh dokter karena: ${PLACEHOLDER}.`

  // mode ubah hasil: kesimpulan yang dulu ditetapkan berbeda dari hasil sel tetap dipakai; selain itu ikut hasil sel terbaru
  const initial: Group = editing && draft.result && draft.result !== draft.cellsResult ? draft.result : byCells
  const [result, setResult] = useState<Group>(initial)
  const [note, setNote] = useState(draft.note || defaultNote(initial))
  const [noteTouched, setNoteTouched] = useState(!!draft.note)
  const [ok, setOk] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const pending = results.filter((r) => !evals[r.id]).length
  const corrections = results.filter((r) => evals[r.id]?.kind === 'corrected').length
  const override = result !== byCells
  const needReason = override && (!note.trim() || note.includes(PLACEHOLDER))

  // mode ubah hasil: apa saja yang berbeda dari yang tersimpan
  const cellChanges = editing ? changedCells(draft) : []
  const changedIds = new Set(cellChanges.map((r) => r.id))
  const resultChanged = editing && result !== draft.result
  const noteChanged = editing && note.trim() !== (draft.note ?? '').trim()
  const dirty = cellChanges.length > 0 || resultChanged || noteChanged

  const pick = (g: Group) => {
    setResult(g)
    if (!noteTouched) setNote(defaultNote(g))
  }

  const save = async () => {
    setSaving(true)
    setError('')
    try {
      if (editing) {
        await reviseExam(draft.examId!, { result, note: note.trim(), items: changedItems(draft) })
        // muat ulang data tersimpan (keluar dari mode ubah hasil)
        await loadExam(draft.examId!).catch(() => setExam((d) => ({ ...d, editing: false })))
      } else {
        const res = await finalizeExam(draft.examId!, { result, note: note.trim() })
        setExam((d) => ({ ...d, note: note.trim(), result: res.result, savedAt: res.savedAt, reportId: res.reportId, status: res.status }))
      }
      refreshReviewCount()
      nav(EXAM_PATH.report)
    } catch (e) {
      setError(errMsg(e))
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader title={editing ? 'Simpan perubahan hasil' : 'Ringkasan & verifikasi akhir'} sub={`${p.name} · ${p.id} · ${draft.date}`} />
      {editing ? <EditBanner dirty={resultChanged || noteChanged} /> : <Stepper current={3} />}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <Card className="p-6">
          <SummaryBanner compact results={results} evals={evals} threshold={threshold} />
          <div className="mt-4 overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Sel</th>
                  <th>Hasil model</th>
                  <th>Evaluasi dokter</th>
                  <th>Hasil akhir</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r) => {
                  const e = evals[r.id]
                  return (
                    <tr key={r.id}>
                      <td>
                        <span className="flex items-center gap-2.5">
                          <CellThumb src={r.img} size={40} />
                          <b className="whitespace-nowrap font-semibold">Sel {r.id}</b>
                        </span>
                      </td>
                      <td>
                        {r.predicted} <span className="text-ink-3">· {r.confidence}%</span>
                      </td>
                      <td>
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          {e?.kind === 'agree' && <Badge tone="ok">Disetujui</Badge>}
                          {e?.kind === 'corrected' && <Badge tone="violet">Dikoreksi → {e.to}</Badge>}
                          {!e && <Badge tone="neutral">Belum dievaluasi</Badge>}
                          {changedIds.has(r.id) && (
                            <span className="rounded-md bg-violet-fg px-1.5 py-[1px] text-[11px] font-semibold text-white" title={`Sebelumnya: ${evalLabel(r.evaluation)}`}>
                              Diubah
                            </span>
                          )}
                        </span>
                      </td>
                      <td>
                        <ResultBadge result={groupOf(finalType(r, e))} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {pending > 0 && (
            <p className="mt-4 rounded-[14px] bg-warn-bg px-4 py-3 text-[14px] text-warn-fg">
              {pending} sel belum dievaluasi. Hasil model untuk sel tersebut akan dipakai apa adanya.{' '}
              <button className="font-semibold underline" onClick={() => nav(EXAM_PATH.results)}>
                Kembali ke evaluasi
              </button>
            </p>
          )}
        </Card>

        <Card>
          <h2 className="card-title">Kesimpulan dokter</h2>
          <div className="mt-3 space-y-4">
            <div>
              <div className="label">Kesimpulan akhir pasien</div>
              <div role="radiogroup" aria-label="Kesimpulan akhir pasien" className="grid grid-cols-2 gap-2.5">
                {(['Normal', 'Abnormal'] as const).map((g) => {
                  const on = result === g
                  const abn = g === 'Abnormal'
                  return (
                    <button
                      key={g}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => pick(g)}
                      className={cx(
                        'flex items-center gap-3 rounded-[16px] border-2 px-3 py-3 text-left transition',
                        on ? (abn ? 'border-abnormal-strong bg-[#FFF4EA]' : 'border-primary bg-primary-soft/70') : 'border-line hover:border-ink-4/60',
                      )}
                    >
                      <span
                        className={cx(
                          'grid h-10 w-10 shrink-0 place-items-center rounded-[12px]',
                          on ? (abn ? 'bg-abnormal-strong text-white' : 'bg-primary text-white') : 'bg-surface text-ink-3',
                        )}
                      >
                        <Fi name={abn ? 'triangle-warning' : 'shield-check'} size={17} />
                      </span>
                      <span className="min-w-0 leading-tight">
                        <span className={cx('block text-[16px] font-bold tracking-wide', on ? (abn ? 'text-abnormal-fg' : 'text-normal-fg') : 'text-ink')}>{g.toUpperCase()}</span>
                        <span className="text-[12px] text-ink-3">{g === byCells ? 'sesuai hasil sel' : 'berbeda dari hasil sel'}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
              <p className="mt-2 text-[13px] leading-snug text-ink-3">
                Menurut hasil sel: <b className="font-semibold text-ink">{byCells}</b> (
                {abnCount ? `${abnCount} dari ${results.length} sel abnormal` : `semua ${results.length} sel normal`}). Abnormal bila minimal 1 sel abnormal.
              </p>
              {override && (
                <p className="mt-2 flex items-start gap-2 rounded-[12px] bg-warn-bg px-3 py-2.5 text-[13px] text-warn-fg">
                  <Fi name="triangle-warning" size={13} className="mt-[2px]" />
                  <span>Kesimpulan Anda berbeda dari hasil sel. Tuliskan alasannya di catatan; laporan akan menandai bahwa kesimpulan ini ditetapkan dokter.</span>
                </p>
              )}
            </div>
            <Field label="Catatan untuk laporan" htmlFor="cat">
              <Textarea
                id="cat"
                rows={3}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value)
                  setNoteTouched(true)
                }}
              />
            </Field>
            {needReason && (
              <p className="-mt-2 text-[13px] text-warn-fg">Ganti tulisan {PLACEHOLDER} dengan alasan Anda sebelum menyimpan.</p>
            )}

            {editing && (
              <div className="rounded-[14px] bg-surface px-4 py-3 text-[13px]">
                <div className="font-semibold text-ink">Perubahan yang akan disimpan</div>
                {dirty ? (
                  <ul className="mt-1.5 space-y-1 text-ink-2">
                    {cellChanges.map((r) => (
                      <li key={r.id} className="flex items-start gap-1.5">
                        <Fi name="pencil" size={11} className="mt-[3px] text-violet-fg" />
                        <span>
                          Sel {r.id}: {evalLabel(r.evaluation)} → <b className="font-semibold text-ink">{evalLabel(evals[r.id])}</b>
                        </span>
                      </li>
                    ))}
                    {resultChanged && (
                      <li className="flex items-start gap-1.5">
                        <Fi name="pencil" size={11} className="mt-[3px] text-violet-fg" />
                        <span>
                          Kesimpulan: {draft.result ?? '-'} → <b className="font-semibold text-ink">{result}</b>
                        </span>
                      </li>
                    )}
                    {noteChanged && (
                      <li className="flex items-start gap-1.5">
                        <Fi name="pencil" size={11} className="mt-[3px] text-violet-fg" /> Catatan untuk laporan diubah
                      </li>
                    )}
                  </ul>
                ) : (
                  <p className="mt-1 text-ink-3">Belum ada perubahan. Ubah evaluasi sel, kesimpulan, atau catatan dulu.</p>
                )}
              </div>
            )}

            <Checkbox
              checked={ok}
              onChange={(e) => setOk(e.target.checked)}
              className="text-[14px]"
              label={
                override
                  ? `Saya sudah meninjau semua sel dan menetapkan hasil ${result.toUpperCase()} walaupun berbeda dari hasil sel.`
                  : `Saya sudah meninjau ${results.length === 5 ? 'kelima' : 'semua'} sel dan menyetujui kesimpulan ini.`
              }
            />
            <Button className="h-12 w-full" disabled={!ok || saving || needReason || (editing && !dirty)} onClick={save}>
              {saving ? 'Menyimpan…' : editing ? 'Simpan perubahan' : 'Verifikasi & simpan ke riwayat'}
            </Button>
            {error && (
              <p role="alert" className="flex items-center gap-1.5 text-[13px] text-danger-fg">
                <Fi name="exclamation" size={13} /> {error}
              </p>
            )}
            <p className="text-[13px] text-ink-3">
              {editing
                ? `Nomor laporan tetap ${draft.reportId ?? '-'}; laporan ditandai diperbarui${cellChanges.some((r) => evals[r.id]?.kind === 'corrected') ? ' dan koreksi baru masuk ke dataset feedback' : ''}.`
                : `Setelah disimpan, status menjadi ${corrections ? 'Dikoreksi' : 'Terverifikasi'}${corrections ? ` dan ${corrections} koreksi masuk ke dataset feedback` : ''}.${settings?.editDays === 0 ? '' : ` Hasil masih bisa diubah dokter selama ${settings?.editDays ?? 30} hari.`}`}
            </p>
          </div>
        </Card>
      </div>
    </>
  )
}
