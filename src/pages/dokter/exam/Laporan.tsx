import { useNavigate } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { groupOf } from '../../../lib/cells'
import { cx } from '../../../lib/cx'
import { useApp } from '../../../context/AppContext'
import { useAuth } from '../../../context/AuthContext'
import { useExamDraft } from './shared'
import { finalType } from './HasilAnalisis'

export default function Laporan() {
  const draft = useExamDraft({ demoEvals: true })
  const { resetExam, activeVersion } = useApp()
  const { user } = useAuth()
  const nav = useNavigate()
  const p = draft.patient!
  const { results, evals } = draft
  const finals = results.map((r) => ({ r, t: finalType(r, evals[r.id]), corrected: evals[r.id]?.kind === 'corrected' }))
  const abn = finals.filter((f) => groupOf(f.t) === 'Abnormal')
  const isAbn = abn.length > 0
  const note = draft.note || 'Ditemukan sel koilosit. Rencana tindak lanjut: [diisi dokter].'

  const print = () => window.print()

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-card border border-[#D9F08A] bg-primary-soft px-5 py-4">
        <p className="text-[15px] text-primary-dark">
          <b className="font-semibold">Hasil tersimpan.</b> Pemeriksaan {p.name} berstatus Terverifikasi di riwayat pasien.
        </p>
        <div className="flex gap-2.5">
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

      <div className="rounded-card bg-[#E2E8F0]/80 px-4 py-8 sm:px-10">
        <article id="print-area" className="mx-auto max-w-[760px] border border-line bg-white px-8 py-12 text-ink sm:px-14">
          <header className="flex items-start justify-between border-b-2 border-ink pb-4">
            <div>
              <h1 className="text-[21px] font-semibold">Laporan Hasil Analisis Pap Smear</h1>
              <p className="text-[14px] text-ink-2">[NAMA KLINIK / RUMAH SAKIT] · [ALAMAT]</p>
            </div>
            <div className="text-right text-[14px]">
              <div className="text-ink-2">No. laporan</div>
              <div className="font-semibold">LP-2026-12-{p.id.slice(-4)}</div>
            </div>
          </header>

          <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-2.5 text-[14px]">
            {[
              ['Nama pasien', p.name],
              ['No. rekam medis', p.id],
              ['Usia', `${p.age} tahun`],
              ['Tanggal pemeriksaan', '3 Desember 2026'],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-ink-2">{k}</dt>
                <dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>

          <div className={cx('mt-5 flex items-center gap-4 rounded-[12px] border px-4 py-3', isAbn ? 'border-[#FDBA8C] bg-[#FFF7ED]' : 'border-[#BFDBFE] bg-[#EFF6FF]')}>
            <span className={cx('text-[19px] font-bold', isAbn ? 'text-abnormal-strong' : 'text-primary')}>{isAbn ? 'ABNORMAL' : 'NORMAL'}</span>
            <span className={cx('text-[14px]', isAbn ? 'text-abnormal-fg' : 'text-normal-fg')}>
              {isAbn ? `${abn.length} dari ${results.length} sel abnormal (${Array.from(new Set(abn.map((a) => a.t))).join(', ')})` : `Semua ${results.length} sel normal`}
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
          <p className="mt-1 text-[14px]">{note}</p>
          <p className="mt-5 text-[12px] leading-relaxed text-ink-3">
            Analisis dibantu model CNN {activeVersion} (akurasi uji 96,0%). Hasil model adalah alat bantu dan telah ditinjau serta diverifikasi oleh dokter pemeriksa.
          </p>

          <div className="mt-6 flex justify-end">
            <div className="w-[220px] text-center">
              <div className="text-[14px] text-ink-2">Diverifikasi oleh</div>
              <div className="mt-12 border-t border-ink pt-2 text-[14px] font-semibold">{user?.name ?? 'dr. Rina Lestari'}</div>
              <div className="text-[12px] text-ink-3">{draft.savedAt ?? '3 Des 2026, 09.31'}</div>
            </div>
          </div>
        </article>
      </div>
    </>
  )
}
