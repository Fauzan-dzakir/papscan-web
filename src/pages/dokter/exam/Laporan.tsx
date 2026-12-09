import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { Fi } from '../../../components/ui/Icon'
import { fmtPct, groupOf } from '../../../lib/cells'
import { cx } from '../../../lib/cx'
import { useApp } from '../../../context/AppContext'
import { getExam } from '../../../services/api'
import { errMsg } from '../../../services/http'
import type { ExamDetail, Group } from '../../../types'
import { EXAM_PATH, useExamDraft } from './shared'
import { finalType } from './HasilAnalisis'

export default function Laporan() {
  const draft = useExamDraft()
  const { resetExam, startEdit } = useApp()
  const nav = useNavigate()
  const [d, setD] = useState<ExamDetail | null>(null)
  const [error, setError] = useState('')
  const [opening, setOpening] = useState(false)

  // isi laporan diambil dari server (data yang benar-benar tersimpan)
  useEffect(() => {
    getExam(draft.examId!)
      .then(setD)
      .catch((e) => setError(errMsg(e)))
  }, [draft.examId])

  const p = d?.patient ?? draft.patient!
  const results = d?.results ?? draft.results
  const evals = draft.evals
  const finals = results.map((r) => {
    const t = r.finalType ?? finalType(r, evals[r.id])
    return { r, t, corrected: t !== r.predicted }
  })
  const abn = finals.filter((f) => groupOf(f.t) === 'Abnormal')
  const byCells: Group = d?.cellsResult ?? (abn.length > 0 ? 'Abnormal' : 'Normal')
  // kesimpulan akhir = keputusan dokter (bawaannya sama dengan hasil sel)
  const result: Group = d?.result ?? draft.result ?? byCells
  const isAbn = result === 'Abnormal'
  const override = result !== byCells
  const abnText = abn.length
    ? `${abn.length} dari ${results.length} sel abnormal (${Array.from(new Set(abn.map((a) => a.t))).join(', ')})`
    : `semua ${results.length} sel normal`
  const note = d?.note ?? draft.note
  const revision = d?.revision ?? 0

  const print = () => window.print()

  /** Buka lagi hasil ini dalam mode ubah hasil (selama batas waktu perubahan). */
  const edit = async () => {
    setOpening(true)
    setError('')
    try {
      await startEdit(draft.examId!)
      nav(EXAM_PATH.results)
    } catch (e) {
      setError(errMsg(e))
      setOpening(false)
    }
  }

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-card border border-[#D9F08A] bg-primary-soft px-5 py-4">
        <p className="text-[15px] text-primary-dark">
          <b className="font-semibold">{revision > 0 ? `Perubahan tersimpan (revisi ke-${revision}).` : 'Hasil tersimpan.'}</b> Pemeriksaan {p.name} berstatus{' '}
          {d?.status ?? draft.status ?? 'Terverifikasi'} di riwayat pasien.
          {d?.editable && <span className="block text-[13px] text-ink-2">Masih bisa diubah dokter sampai {d.editableUntil}.</span>}
        </p>
        <div className="flex flex-wrap gap-2.5">
          {d?.editable && (
            <Button variant="outline" className="h-12 gap-2" onClick={edit} disabled={opening}>
              <Fi name={opening ? 'spinner' : 'pencil'} size={14} className={opening ? 'spin' : undefined} /> Ubah hasil
            </Button>
          )}
          <Button className="h-12" onClick={print} title="Pilih 'Simpan sebagai PDF' di dialog cetak">
            Unduh PDF
          </Button>
          <Button variant="outline" className="h-12" onClick={print}>
            Cetak
          </Button>
          <Button
            variant="outline"
            className="h-12"
            onClick={() => {
              resetExam()
              nav('/dokter')
            }}
          >
            Ke dashboard
          </Button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mb-5 flex items-center gap-1.5 rounded-[14px] bg-danger-bg px-4 py-3 text-[14px] text-danger-fg">
          <Fi name="exclamation" size={13} /> Laporan dari server gagal dimuat: {error}
        </p>
      )}

      <div className="rounded-card bg-[#E2E8F0]/80 px-4 py-8 sm:px-10">
        <article id="print-area" className="mx-auto max-w-[760px] border border-line bg-white px-8 py-12 text-ink sm:px-14">
          <header className="flex items-start justify-between border-b-2 border-ink pb-4">
            <div>
              <h1 className="text-[21px] font-semibold">Laporan Hasil Analisis Pap Smear</h1>
              <p className="text-[14px] text-ink-2">[NAMA KLINIK / RUMAH SAKIT] · [ALAMAT]</p>
            </div>
            <div className="text-right text-[14px]">
              <div className="text-ink-2">No. laporan</div>
              <div className="font-semibold">{d?.reportId ?? draft.reportId ?? '-'}</div>
              {revision > 0 && <div className="text-[12px] text-ink-3">Revisi ke-{revision}</div>}
            </div>
          </header>

          <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-2.5 text-[14px]">
            {[
              ['Nama pasien', p.name],
              ['No. rekam medis', p.id],
              ['Usia', `${p.age} tahun`],
              ['Tanggal pemeriksaan', d?.date ?? draft.date],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-ink-2">{k}</dt>
                <dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>

          <div className={cx('mt-5 flex items-center gap-4 rounded-[12px] border px-4 py-3', isAbn ? 'border-[#FDBA8C] bg-[#FFF7ED]' : 'border-[#BFDBFE] bg-[#EFF6FF]')}>
            <span className="shrink-0 leading-none">
              <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">Kesimpulan</span>
              <span className={cx('mt-1 block text-[19px] font-bold', isAbn ? 'text-abnormal-strong' : 'text-primary')}>{isAbn ? 'ABNORMAL' : 'NORMAL'}</span>
            </span>
            <span className={cx('text-[14px]', isAbn ? 'text-abnormal-fg' : 'text-normal-fg')}>
              {override ? `Ditetapkan dokter, berbeda dari hasil sel: ${abnText}.` : abnText.charAt(0).toUpperCase() + abnText.slice(1)}
            </span>
          </div>

          <table className="mt-5 w-full text-[14px]">
            <thead>
              <tr className="border-b border-[#CBD5E1] text-left text-ink-2">
                <th className="px-1.5 py-2 font-normal">Sel</th>
                <th className="px-1.5 py-2 font-normal">Jenis sel (akhir)</th>
                <th className="px-1.5 py-2 font-normal">Kelompok</th>
                <th className="px-1.5 py-2 font-normal">Keyakinan model</th>
              </tr>
            </thead>
            <tbody>
              {finals.map(({ r, t, corrected }) => (
                <tr key={r.id} className="border-b border-line">
                  <td className="px-1.5 py-2">Sel {r.id}</td>
                  <td className="px-1.5 py-2">
                    {t}
                    {corrected && ' (dikoreksi dokter)'}
                  </td>
                  <td className={cx('px-1.5 py-2 font-semibold', groupOf(t) === 'Abnormal' ? 'text-abnormal-strong' : 'text-normal-fg')}>{groupOf(t)}</td>
                  <td className="px-1.5 py-2">{r.confidence}%</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2 className="mt-6 text-[14px] font-semibold">Catatan dokter</h2>
          {(d?.conclusion ?? draft.conclusion) && <p className="mt-1 text-[14px] font-semibold">{d?.conclusion ?? draft.conclusion}</p>}
          <p className="mt-1 text-[14px]">{note || '-'}</p>
          <p className="mt-5 text-[12px] leading-relaxed text-ink-3">
            {(d?.modelMode ?? draft.modelMode) === 'demo'
              ? 'PERHATIAN: analisis dijalankan dalam MODE DEMO (hasil acak, bukan model). Laporan ini tidak boleh dipakai untuk pasien.'
              : `Analisis dibantu model CNN ${d?.model ?? draft.modelVersion ?? '-'}${d?.modelAccuracy != null ? ` (akurasi uji ${fmtPct(d.modelAccuracy)})` : ''}. Hasil model adalah alat bantu dan telah ditinjau serta diverifikasi oleh dokter pemeriksa.`}
          </p>

          <div className="mt-6 flex justify-end">
            <div className="w-[220px] text-center">
              <div className="text-[14px] text-ink-2">Diverifikasi oleh</div>
              <div className="mt-12 border-t border-ink pt-2 text-[14px] font-semibold">{d?.verifiedBy ?? '-'}</div>
              <div className="text-[12px] text-ink-3">{d?.savedAt ?? draft.savedAt ?? '-'}</div>
              {revision > 0 && (
                <div className="mt-1 text-[12px] text-ink-3">
                  Diperbarui {d?.revisedAt}
                  {d?.revisedBy && d.revisedBy !== d.verifiedBy ? ` oleh ${d.revisedBy}` : ''}
                </div>
              )}
            </div>
          </div>
        </article>
      </div>
    </>
  )
}
