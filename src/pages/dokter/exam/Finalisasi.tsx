import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { Card, PageHeader } from '../../../components/ui/Card'
import { Badge, ResultBadge } from '../../../components/ui/Badge'
import { Checkbox, Field, Select, Textarea } from '../../../components/ui/Form'
import { Stepper } from '../../../components/ui/Stepper'
import { CellThumb } from '../../../components/ui/Misc'
import { Fi } from '../../../components/ui/Icon'
import { groupOf } from '../../../lib/cells'
import { useApp } from '../../../context/AppContext'
import { finalizeExam } from '../../../services/api'
import { errMsg } from '../../../services/http'
import { EXAM_PATH, useExamDraft } from './shared'
import { SummaryBanner, finalType } from './HasilAnalisis'

export default function Finalisasi() {
  const draft = useExamDraft()
  const { setExam, threshold, refreshReviewCount } = useApp()
  const nav = useNavigate()
  const p = draft.patient!
  const { results, evals } = draft
  const abnTypes = Array.from(new Set(results.map((r) => finalType(r, evals[r.id])).filter((t) => groupOf(t) === 'Abnormal')))
  const hasAbn = abnTypes.length > 0
  const [conclusion, setConclusion] = useState(draft.conclusion || (hasAbn ? 'Abnormal (sesuai hasil sel)' : 'Normal (sesuai hasil sel)'))
  const [note, setNote] = useState(
    draft.note || (hasAbn ? `Ditemukan sel ${abnTypes.join(', ')}. Rencana tindak lanjut: [diisi dokter].` : 'Tidak ditemukan sel abnormal. Kontrol pap smear rutin sesuai jadwal.'),
  )
  const [ok, setOk] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const pending = results.filter((r) => !evals[r.id]).length
  const corrections = results.filter((r) => evals[r.id]?.kind === 'corrected').length

  const save = async () => {
    setSaving(true)
    setError('')
    try {
      const res = await finalizeExam(draft.examId!, { conclusion, note })
      setExam((d) => ({ ...d, conclusion, note, savedAt: res.savedAt, reportId: res.reportId, status: res.status }))
      refreshReviewCount()
      nav(EXAM_PATH.report)
    } catch (e) {
      setError(errMsg(e))
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader title="Ringkasan & verifikasi akhir" sub={`${p.name} · ${p.id} · ${draft.date}`} />
      <Stepper current={3} />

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
                          <b className="font-semibold">Sel {r.id}</b>
                        </span>
                      </td>
                      <td>
                        {r.predicted} <span className="text-ink-3">· {r.confidence}%</span>
                      </td>
                      <td>
                        {e?.kind === 'agree' && <Badge tone="ok">Disetujui</Badge>}
                        {e?.kind === 'corrected' && <Badge tone="violet">Dikoreksi → {e.to}</Badge>}
                        {!e && <Badge tone="neutral">Belum dievaluasi</Badge>}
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
            <Field label="Kesimpulan pemeriksaan" htmlFor="kes">
              <Select id="kes" value={conclusion} onChange={(e) => setConclusion(e.target.value)}>
                <option>Abnormal (sesuai hasil sel)</option>
                <option>Normal (sesuai hasil sel)</option>
                <option>Tidak dapat disimpulkan, ulang pengambilan sampel</option>
              </Select>
            </Field>
            <Field label="Catatan untuk laporan" htmlFor="cat">
              <Textarea id="cat" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <Checkbox checked={ok} onChange={(e) => setOk(e.target.checked)} className="text-[14px]" label={`Saya sudah meninjau ${results.length === 5 ? 'kelima' : 'semua'} sel dan menyetujui kesimpulan ini.`} />
            <Button className="h-12 w-full" disabled={!ok || saving || !conclusion.trim()} onClick={save}>
              {saving ? 'Menyimpan…' : 'Verifikasi & simpan ke riwayat'}
            </Button>
            {error && (
              <p role="alert" className="flex items-center gap-1.5 text-[13px] text-danger-fg">
                <Fi name="exclamation" size={13} /> {error}
              </p>
            )}
            <p className="text-[13px] text-ink-3">
              Setelah disimpan, status menjadi Terverifikasi{corrections ? ` dan ${corrections} koreksi masuk ke dataset feedback` : ''}.
            </p>
          </div>
        </Card>
      </div>
    </>
  )
}
