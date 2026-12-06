import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Button, ButtonLink, btnClass } from '../../components/ui/Button'
import { PageHeader } from '../../components/ui/Card'
import { Badge, type Tone } from '../../components/ui/Badge'
import { Fi } from '../../components/ui/Icon'
import { ConfirmDialog } from '../../components/ui/Overlay'
import { PipelineStrip } from '../../components/admin/ModelFlow'
import { cx } from '../../lib/cx'
import { fmtPct } from '../../lib/cells'
import { modelLabel } from '../../lib/model'
import { useApp } from '../../context/AppContext'
import { cancelRetraining, getModelVersions, getRetrainJobs, startRetraining } from '../../services/api'
import { errMsg } from '../../services/http'
import type { ModelVersion, RetrainJob } from '../../types'
import { AdminBadge } from './ManajemenModel'

const JOB_STATUS: Record<string, { label: string; tone: Tone }> = {
  menunggu_model: { label: 'Menunggu model', tone: 'warn' },
  selesai: { label: 'Selesai', tone: 'ok' },
  dibatalkan: { label: 'Dibatalkan', tone: 'neutral' },
  ditolak: { label: 'Model ditolak', tone: 'abnormal' },
}

/**
 * Latih ulang: server menyiapkan dataset feedback (crop + label dokter), pelatihan dijalankan di Colab
 * karena butuh GPU, lalu bundle versi baru diunggah kembali di Manajemen Model.
 */
export default function LatihUlang() {
  const { model, settings, feedback, minFeedback, refreshFeedback } = useApp()
  const [jobs, setJobs] = useState<RetrainJob[] | null>(null)
  const [versions, setVersions] = useState<ModelVersion[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [askCancel, setAskCancel] = useState(false)

  const load = useCallback(async () => {
    try {
      const [j, v] = await Promise.all([getRetrainJobs(), getModelVersions()])
      setJobs(j)
      setVersions(v)
    } catch (e) {
      setError(errMsg(e))
      setJobs((j) => j ?? [])
    }
  }, [])

  useEffect(() => {
    load()
    refreshFeedback()
  }, [load, refreshFeedback])

  const job = jobs?.find((j) => j.status === 'menunggu_model') ?? null
  const active = versions.find((v) => v.status === 'Aktif')
  const candidate = versions.find((v) => v.status === 'Kandidat')
  const used = feedback?.used ?? 0
  const ready = !!feedback?.ready
  const jobName = job?.jobId ?? 'train-…'

  const start = async () => {
    setBusy(true)
    setError('')
    try {
      await startRetraining()
      await Promise.all([load(), refreshFeedback()])
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const cancel = async () => {
    if (!job) return
    setBusy(true)
    setError('')
    try {
      await cancelRetraining(job.jobId)
      await Promise.all([load(), refreshFeedback()])
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy(false)
      setAskCancel(false)
    }
  }

  const steps: { icon: string; title: string; desc: ReactNode }[] = [
    { icon: 'download', title: 'Unduh dataset feedback', desc: 'Zip berisi crop sel resolusi asli, labels.csv (label dokter dan tebakan model lama), dan manifest.json.' },
    { icon: 'folder', title: 'Simpan ke Google Drive', desc: `Misalnya ke PapSmear_ML/feedback/${jobName}.zip, lalu buka notebook 01 di Colab.` },
    { icon: 'layers', title: 'Tambahkan ke data latih saja', desc: 'Sel feedback masuk DEV. TEST jangan diubah supaya akurasi versi baru bisa dibandingkan dengan model aktif.' },
    { icon: 'brain', title: 'Latih ulang & evaluasi', desc: 'Jalankan ulang notebook 03 (latih) dan 04 (evaluasi) seperti biasa.' },
    {
      icon: 'box',
      title: 'Buat bundle',
      desc: (
        <code className="mt-1 block overflow-x-auto whitespace-nowrap rounded-[10px] bg-ink px-3 py-2 font-mono text-[12px] text-lime">
          import_model.py --src … --versi {settings?.versi ?? 2} --version vX.Y --job {jobName} --zip
        </code>
      ),
    },
    { icon: 'upload', title: 'Unggah & uji', desc: 'Unggah zip bundle di Manajemen Model, lalu putuskan aktif atau tolak di halaman Hasil Uji.' },
  ]

  return (
    <>
      <PageHeader
        title="Latih Ulang Model"
        badge={<AdminBadge />}
        sub="Pelatihan berjalan di Google Colab (butuh GPU). Web ini menyiapkan dataset dari koreksi dokter dan menerima model hasilnya."
      />
      <PipelineStrip current={candidate ? 3 : 2} />
      {error && (
        <p role="alert" className="mb-5 flex items-center gap-1.5 rounded-[14px] bg-danger-bg px-4 py-3 text-[14px] text-danger-fg">
          <Fi name="exclamation" size={13} /> {error}
        </p>
      )}

      {/* ===== Status job ===== */}
      <section className="relative overflow-hidden rounded-card bg-[linear-gradient(135deg,#0F172A,#1E293B_55%,#172A8F)] p-6 text-white shadow-card">
        <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full bg-primary/40 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-6">
          <div className="min-w-0 max-w-[720px]">
            <div className="flex flex-wrap items-center gap-3">
              <span
                className={cx(
                  'inline-flex items-center gap-2 rounded-pill px-3 py-1 text-[12.5px] font-semibold',
                  candidate && !job ? 'bg-lime text-ink' : 'bg-white/10 text-white',
                )}
              >
                {job && (
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-lime opacity-75" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-lime" />
                  </span>
                )}
                {job ? 'Menunggu model dari Colab' : candidate ? 'Versi baru sudah diunggah' : 'Belum ada job'}
              </span>
              {job && (
                <span className="text-[13px] text-white/60">
                  Job {job.jobId} · dibuat {job.createdAt}
                </span>
              )}
            </div>
            <h2 className="mt-2 text-[26px] font-semibold tracking-title">
              {jobs === null
                ? 'Memuat…'
                : job
                  ? `Dataset ${job.count} koreksi siap dilatih`
                  : candidate
                    ? `${candidate.version} menunggu keputusan`
                    : 'Belum ada latih ulang yang berjalan'}
            </h2>
            <p className="mt-1 text-[14px] text-white/70">
              {job
                ? 'Unduh dataset, latih ulang di Colab, lalu unggah bundle versi baru di Manajemen Model.'
                : candidate
                  ? `Akurasi ${fmtPct(candidate.accuracy)} pada test set. Bandingkan dengan model aktif sebelum mengaktifkan.`
                  : ready
                    ? `${used} koreksi sudah ditinjau dan siap dikemas menjadi dataset feedback.`
                    : `Butuh minimal ${minFeedback} koreksi yang sudah ditinjau dan dipakai (sekarang ${used}).`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {job ? (
              <a href={job.datasetUrl} download className={btnClass('lime', 'md', 'h-12 gap-2')}>
                <Fi name="download" size={15} /> Unduh dataset (.zip)
              </a>
            ) : candidate ? (
              <ButtonLink to={`/admin/model/hasil-uji?versi=${encodeURIComponent(candidate.version)}`} variant="lime" className="h-12 gap-2">
                Lihat hasil uji <Fi name="arrow-small-right" size={16} />
              </ButtonLink>
            ) : (
              <Button variant="lime" className="h-12 gap-2" disabled={!ready || busy || jobs === null} onClick={start}>
                <Fi name={busy ? 'spinner' : 'play'} size={14} className={busy ? 'spin' : undefined} /> Buat dataset & mulai
              </Button>
            )}
          </div>
        </div>
      </section>

      <div className="mt-5 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        {/* ===== Langkah di Colab ===== */}
        <section className="card p-6">
          <h2 className="card-title">Langkah latih ulang di Colab</h2>
          <p className="text-[13px] text-ink-3">Panduan lengkap ada di backend/INTEGRASI.md bagian E.</p>
          <ol className="mt-4 space-y-2.5">
            {steps.map((s, i) => (
              <li key={s.title} className="flex gap-3.5 rounded-[16px] bg-surface px-4 py-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[11px] bg-white text-primary">
                  <Fi name={s.icon} size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-semibold text-ink">
                    {i + 1}. {s.title}
                  </div>
                  <div className="text-[13px] leading-snug text-ink-2">{s.desc}</div>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <aside className="space-y-5">
          <section className="card p-6">
            <h2 className="card-title">Konfigurasi</h2>
            <div className="mt-4 grid gap-2.5">
              {[
                ['database', 'Data dasar', active?.data ?? '—'],
                ['comment-medical', 'Data feedback', job ? `${job.count} koreksi dokter` : `${used} koreksi siap`],
                ['brain', 'Arsitektur', model?.mode === 'model' ? modelLabel(model) : (active?.modelName ?? '—')],
                ['expand', 'Ukuran input', '224 × 224 px'],
              ].map(([ic, k, v]) => (
                <div key={k} className="flex items-center gap-3 rounded-[16px] bg-surface px-3.5 py-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[11px] bg-white text-primary">
                    <Fi name={ic} size={15} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[12px] text-ink-3">{k}</div>
                    <div className="text-[13.5px] font-semibold">{v}</div>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-4 flex gap-2 text-[13px] text-ink-3">
              <Fi name="lock" size={13} className="mt-0.5 shrink-0" />
              <span>
                Test set{active?.nTest ? ` (${active.nTest} sel)` : ''} tidak pernah dipakai untuk latihan. Server menolak aktivasi bila test set versi baru berbeda dari{' '}
                {active?.version ?? 'model aktif'}.
              </span>
            </p>
          </section>

          <section className="card flex flex-col gap-3 p-6">
            <h2 className="card-title">Aksi</h2>
            <ButtonLink to="/admin/model" className="h-12 w-full gap-2">
              <Fi name="upload" size={15} /> Unggah bundle di Manajemen Model
            </ButtonLink>
            <Button variant="outline-danger" className="h-12 w-full gap-2" disabled={!job || busy} onClick={() => setAskCancel(true)}>
              <Fi name="stop-circle" size={15} /> Batalkan job
            </Button>
            <p className="text-[12.5px] text-ink-3">Model aktif ({active?.version ?? '—'}) tetap dipakai dokter selama latih ulang di Colab.</p>
          </section>
        </aside>
      </div>

      {/* ===== Riwayat job ===== */}
      <section className="card mt-5 p-6">
        <h2 className="card-title">Riwayat job latih ulang</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="tbl">
            <thead>
              <tr>
                <th>Job</th>
                <th>Dibuat</th>
                <th>Koreksi</th>
                <th>Status</th>
                <th>Versi hasil</th>
                <th className="text-right">Dataset</th>
              </tr>
            </thead>
            <tbody>
              {jobs?.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-ink-3">
                    Belum ada job latih ulang.
                  </td>
                </tr>
              )}
              {jobs?.map((j) => {
                const st = JOB_STATUS[j.status] ?? { label: j.status, tone: 'neutral' as Tone }
                return (
                  <tr key={j.jobId}>
                    <td className="font-semibold">{j.jobId}</td>
                    <td className="whitespace-nowrap">{j.createdAt}</td>
                    <td>{j.count}</td>
                    <td>
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </td>
                    <td>{j.resultVersion ?? '—'}</td>
                    <td className="text-right">
                      <a href={j.datasetUrl} download className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-primary hover:underline">
                        <Fi name="download" size={12} /> .zip
                      </a>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmDialog
        open={askCancel}
        onClose={() => !busy && setAskCancel(false)}
        onConfirm={cancel}
        busy={busy}
        tone="danger"
        icon="stop-circle"
        confirmVariant="danger"
        title="Batalkan job latih ulang?"
        sub={`Koreksi di ${job?.jobId ?? 'job ini'} kembali ke antrean dan bisa dipakai di putaran berikutnya. Model aktif tidak berubah.`}
        confirmLabel="Ya, batalkan"
        cancelLabel="Tidak"
      />
    </>
  )
}
