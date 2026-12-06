import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, ButtonLink } from '../../components/ui/Button'
import { PageHeader } from '../../components/ui/Card'
import { Badge, StatusBadge } from '../../components/ui/Badge'
import { IconAction, PillAction } from '../../components/ui/Dropdown'
import { Fi } from '../../components/ui/Icon'
import { ConfirmDialog, Modal } from '../../components/ui/Overlay'
import { Toast } from '../../components/ui/Misc'
import { ConfusionMatrix, ModelPipeline, useModelFlow } from '../../components/admin/ModelFlow'
import { cx } from '../../lib/cx'
import { fmtPct } from '../../lib/cells'
import { modelLabel } from '../../lib/model'
import { useToast } from '../../lib/useToast'
import { useApp } from '../../context/AppContext'
import { activateModel, getModelVersions, getRetrainJobs, getTestResult, startRetraining, syncModelVersions, uploadModel } from '../../services/api'
import { errMsg } from '../../services/http'
import type { ModelVersion, RetrainJob, TestResult } from '../../types'

export const AdminBadge = () => (
  <Badge tone="violet" size="sm" className="gap-1 px-2.5 text-[13px]">
    <Fi name="shield-check" size={12} /> Khusus admin
  </Badge>
)

export default function ManajemenModel() {
  const { threshold, model, feedback, refreshModel, refreshFeedback } = useApp()
  const flow = useModelFlow()
  const [versions, setVersions] = useState<ModelVersion[]>([])
  const [jobs, setJobs] = useState<RetrainJob[]>([])
  const [matrixOf, setMatrixOf] = useState<{ v: ModelVersion; r: TestResult | null; err?: string } | null>(null)
  const [restoreOf, setRestoreOf] = useState<ModelVersion | null>(null)
  const [busy, setBusy] = useState(false)
  const [actErr, setActErr] = useState('')
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const nav = useNavigate()
  const toast = useToast()

  const load = useCallback(() => {
    getModelVersions()
      .then(setVersions)
      .catch((e) => setError(errMsg(e)))
    getRetrainJobs()
      .then(setJobs)
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    load()
    refreshFeedback()
  }, [load, refreshFeedback])

  const active = versions.find((v) => v.status === 'Aktif')
  const candidate = versions.find((v) => v.status === 'Kandidat')
  const waiting = jobs.find((j) => j.status === 'menunggu_model')
  const best = Math.max(0, ...versions.map((v) => v.accuracy))
  const lo = Math.min(94, ...versions.map((v) => Math.floor(v.accuracy) - 1))
  const hi = Math.max(97, ...versions.map((v) => Math.ceil(v.accuracy)))
  // tahap alur: kandidat menunggu keputusan → uji; job menunggu model → latih ulang di Colab
  const step = candidate ? 3 : waiting ? 2 : flow.step

  const openMatrix = async (v: ModelVersion) => {
    setMatrixOf({ v, r: null })
    try {
      setMatrixOf({ v, r: await getTestResult(v.version) })
    } catch (e) {
      setMatrixOf({ v, r: null, err: errMsg(e) })
    }
  }

  const restore = async () => {
    if (!restoreOf) return
    setBusy(true)
    setActErr('')
    try {
      const v = restoreOf.version
      await activateModel(v, true)
      setVersions(await getModelVersions())
      await refreshModel()
      setRestoreOf(null)
      toast.fire(`${v} sekarang menjadi model aktif`)
    } catch (e) {
      setActErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const retrain = async () => {
    setBusy(true)
    setError('')
    try {
      await startRetraining()
      await refreshFeedback()
      nav('/admin/model/latih-ulang')
    } catch (e) {
      setError(errMsg(e))
      setBusy(false)
    }
  }

  /** Bundle .zip dari tools/import_model.py --zip; versi baru masuk sebagai Kandidat. */
  const upload = async (file: File) => {
    setUploading(true)
    setError('')
    try {
      const v = await uploadModel(file)
      load()
      toast.fire(`${v.version} diunggah sebagai kandidat`)
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  /** Daftarkan bundle yang disalin manual ke folder backend/models/. */
  const sync = async () => {
    setError('')
    try {
      setVersions(await syncModelVersions())
      await refreshModel()
      toast.fire('Folder model disinkronkan')
    } catch (e) {
      setError(errMsg(e))
    }
  }

  // ajakan utama sesuai tahap alur
  const cta = candidate
    ? {
        title: `Uji & putuskan ${candidate.version}`,
        desc: `${candidate.version} sudah diunggah (akurasi ${fmtPct(candidate.accuracy)}). Bandingkan dengan model aktif, lalu aktifkan atau tolak.`,
        btn: (
          <ButtonLink to={`/admin/model/hasil-uji?versi=${encodeURIComponent(candidate.version)}`} className="h-12 gap-2">
            <Fi name="chart-histogram" size={15} /> Lihat hasil uji
          </ButtonLink>
        ),
      }
    : waiting
      ? {
          title: 'Latih ulang di Colab',
          desc: `Dataset ${waiting.jobId} (${waiting.count} koreksi) sudah dibuat. Latih ulang di Colab, lalu unggah bundle versi baru di halaman ini.`,
          btn: (
            <ButtonLink to="/admin/model/latih-ulang" className="h-12 gap-2">
              <Fi name="brain" size={15} /> Lanjutkan latih ulang
            </ButtonLink>
          ),
        }
      : flow.step === 0
      ? { title: `Kumpulkan ${flow.need} koreksi lagi`, desc: `Latih ulang baru bisa dijalankan setelah ${flow.min} koreksi dokter terkumpul, agar model tidak belajar dari data yang terlalu sedikit.`, btn: null }
      : flow.step === 1
        ? {
            title: 'Tinjau data feedback',
            desc: `${flow.feedbackCount} koreksi sudah terkumpul. Periksa dulu koreksinya, buang yang meragukan, baru jalankan latih ulang.`,
            btn: (
              <ButtonLink to="/admin/feedback" className="h-12 gap-2">
                <Fi name="list-check" size={16} /> Tinjau feedback
              </ButtonLink>
            ),
          }
        : {
            title: 'Siap latih ulang',
            desc: `${flow.feedbackUsed} koreksi lolos tinjauan. Server mengemasnya menjadi dataset feedback untuk dilatih di Colab bersama data latih asli.`,
            btn: (
              <Button className="h-12 gap-2" onClick={retrain} disabled={busy}>
                <Fi name="play" size={15} /> Mulai latih ulang
              </Button>
            ),
          }

  return (
    <>
      <PageHeader
        title="Manajemen Model"
        badge={<AdminBadge />}
        sub="Pantau model aktif, kelola pembaruan dari koreksi dokter, dan riwayat versinya."
        actions={
          <PillAction to="/admin/profil?tab=preferensi" icon="settings-sliders" tone="neutral" className="h-11 px-4 text-[14px]">
            Batas confidence {threshold}%
          </PillAction>
        }
      />
      {error && (
        <p role="alert" className="mb-5 flex items-center gap-1.5 rounded-[14px] bg-danger-bg px-4 py-3 text-[14px] text-danger-fg">
          <Fi name="exclamation" size={13} /> {error}
        </p>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_440px]">
        {/* ===== Model aktif ===== */}
        <section className="relative overflow-hidden rounded-card bg-[linear-gradient(135deg,#0F172A,#1E293B_55%,#172A8F)] p-6 text-white shadow-card">
          <div className="pointer-events-none absolute -right-10 -top-20 h-64 w-64 rounded-full bg-primary/40 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-lime/10 blur-3xl" />
          <div className="relative flex flex-wrap items-start justify-between gap-6">
            <div>
              <div className="inline-flex items-center gap-2 rounded-pill bg-white/10 px-3 py-1 text-[12.5px] font-semibold text-white/85">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-lime opacity-70" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-lime" />
                </span>
                Model aktif · dipakai semua dokter
              </div>
              <div className="mt-3 flex items-baseline gap-3">
                <span className="text-[52px] font-bold leading-none tracking-title text-lime">{active?.version ?? '—'}</span>
                <span className="text-[15px] text-white/70">{model?.mode === 'model' ? modelLabel(model) : (active?.modelName ?? 'Model belum dimuat')} · input 224×224</span>
              </div>
              <div className="mt-1 text-[14px] text-white/60">{active?.data}</div>
            </div>
            <AccuracyRing value={active?.accuracy ?? 0} />
          </div>
          <div className="relative mt-6 grid grid-cols-2 gap-2.5 md:grid-cols-4">
            {[
              ['calendar', 'Aktif sejak', active?.activatedAt ?? '—'],
              ['database', 'Data uji', active?.nTest ? `${active.nTest} sel` : '—'],
              ['settings-sliders', 'Threshold', `${threshold}%`],
              ['layers', 'Versi tersimpan', `${versions.length} versi`],
            ].map(([ic, k, v]) => (
              <div key={k} className="rounded-[16px] bg-white/[.07] px-3.5 py-3 ring-1 ring-white/10">
                <div className="flex items-center gap-1.5 text-[12px] text-white/60">
                  <Fi name={ic} size={12} /> {k}
                </div>
                <div className="mt-0.5 text-[15px] font-semibold">{v}</div>
              </div>
            ))}
          </div>
        </section>

        {/* ===== Status feedback (dulu kartu 104/100) ===== */}
        <section className="card flex flex-col p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-[13px] bg-primary-soft text-primary">
                <Fi name="comment-medical" size={17} />
              </span>
              <div>
                <h2 className="card-title">Koreksi dokter</h2>
                <div className="text-[13px] text-ink-3">Antrean untuk latih ulang berikutnya</div>
              </div>
            </div>
            {flow.enough ? (
              <Badge tone="ok" size="sm" className="gap-1">
                <Fi name="check" size={10} /> Syarat terpenuhi
              </Badge>
            ) : (
              <Badge tone="warn" size="sm">
                Belum cukup
              </Badge>
            )}
          </div>

          <div className="mt-5 flex items-end gap-2">
            <span className="text-[44px] font-bold leading-none tracking-title text-ink">{flow.feedbackCount}</span>
            <span className="pb-1.5 text-[14px] text-ink-2">koreksi terkumpul</span>
          </div>
          {/* progres terhadap syarat minimal: penanda 100 di tengah bar agar 104 tidak membingungkan */}
          <div className="relative mt-3">
            <div className="h-3 overflow-hidden rounded-pill bg-[#EEF0F4]">
              <div
                className={cx('h-full rounded-pill transition-[width] duration-700', flow.enough ? 'bg-[linear-gradient(90deg,#2F5BEA,#C6F135)]' : 'bg-primary')}
                style={{ width: `${Math.min(100, (flow.feedbackCount / (flow.min * 1.25)) * 100)}%` }}
              />
            </div>
            <span className="absolute -top-1 bottom-[-4px] w-[2px] rounded bg-ink" style={{ left: '80%' }} />
            <span className="absolute top-[18px] -translate-x-1/2 whitespace-nowrap text-[11.5px] font-semibold text-ink-2" style={{ left: '80%' }}>
              min. {flow.min}
            </span>
          </div>

          <dl className="mt-8 grid grid-cols-3 gap-2 text-center">
            <MiniCount label="Dipakai" value={feedback?.used ?? '—'} tone="text-primary" />
            <MiniCount label="Dibuang" value={feedback?.discarded ?? '—'} tone="text-abnormal-strong" />
            <MiniCount label="Belum ditinjau" value={feedback?.unreviewed ?? '—'} tone="text-ink" />
          </dl>

          <PillAction to="/admin/feedback" icon="eye" tone="neutral" className="mt-auto self-start" iconRight="arrow-small-right">
            Buka data feedback
          </PillAction>
        </section>
      </div>

      {/* ===== Alur pembaruan ===== */}
      <section className="card mt-5 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="card-title">Alur pembaruan model</h2>
            <p className="text-[14px] text-ink-2">Model diperbarui lewat 4 tahap. Versi baru hanya aktif bila lebih akurat pada test set yang sama.</p>
          </div>
        </div>
        <ModelPipeline current={step} className="mt-6" />
        <div
          className={cx(
            'mt-6 flex flex-wrap items-center justify-between gap-4 rounded-[20px] border p-4 pl-5',
            step === 0 ? 'border-line bg-surface' : 'border-[#DCE4FD] bg-[linear-gradient(90deg,#EEF2FF,#F7F9FF)]',
          )}
        >
          <div className="flex items-center gap-3.5">
            <span className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-[14px]', step === 0 ? 'bg-white text-ink-3' : 'bg-primary text-white')}>
              <Fi name={step === 0 ? 'hourglass-end' : step === 1 ? 'list-check' : step === 2 ? 'brain' : 'chart-histogram'} size={18} />
            </span>
            <div>
              <div className="text-[15px] font-semibold text-ink">
                Langkah berikutnya: {cta.title}
              </div>
              <div className="max-w-[720px] text-[13.5px] text-ink-2">{cta.desc}</div>
            </div>
          </div>
          {cta.btn ?? (
            <Button variant="muted" className="h-12" disabled>
              Latih ulang terkunci
            </Button>
          )}
        </div>
      </section>

      {/* ===== Riwayat versi ===== */}
      <div className="mt-5 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-[13px] bg-primary-soft text-primary">
                <Fi name="time-past" size={17} />
              </span>
              <div>
                <h2 className="card-title">Riwayat versi model</h2>
                <p className="text-[13px] text-ink-3">Versi lama bisa diaktifkan kembali bila diperlukan.</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <PillAction icon="refresh" tone="neutral" onClick={sync} disabled={uploading}>
                Sinkronkan folder
              </PillAction>
              <PillAction icon={uploading ? 'spinner' : 'upload'} onClick={() => fileRef.current?.click()} disabled={uploading}>
                {uploading ? 'Mengunggah…' : 'Unggah bundle (.zip)'}
              </PillAction>
              <input
                ref={fileRef}
                type="file"
                accept=".zip,application/zip"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) upload(f)
                }}
              />
            </div>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Versi</th>
                  <th>Tanggal latih</th>
                  <th>Data latih</th>
                  <th>Akurasi</th>
                  <th>Status</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {versions.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-ink-3">
                      Belum ada versi model. Unggah bundle .zip dari Colab.
                    </td>
                  </tr>
                )}
                {versions.map((v) => (
                  <tr key={v.version} className={cx(v.status === 'Aktif' && 'bg-lime-soft/50')}>
                    <td>
                      <span className={cx('inline-flex rounded-[8px] px-2 py-0.5 text-[14px] font-bold', v.status === 'Aktif' ? 'bg-lime text-ink' : 'bg-[#EEF0F4] text-ink-2')}>{v.version}</span>
                    </td>
                    <td className="whitespace-nowrap">{v.trainedAt}</td>
                    <td className="text-ink-2">{v.data}</td>
                    <td className="font-semibold">{fmtPct(v.accuracy)}</td>
                    <td>
                      <StatusBadge status={v.status} />
                    </td>
                    <td>
                      <div className="flex items-center justify-end gap-2">
                        <IconAction icon="apps" label="Confusion matrix" tone="neutral" onClick={() => openMatrix(v)} />
                        {v.status === 'Aktif' ? (
                          <span className="inline-flex h-9 items-center gap-1.5 rounded-pill px-3 text-[13px] font-semibold text-ok-fg">
                            <Fi name="badge-check" size={14} /> Dipakai
                          </span>
                        ) : v.status === 'Diarsipkan' ? (
                          <PillAction
                            icon="refresh"
                            onClick={() => {
                              setActErr('')
                              setRestoreOf(v)
                            }}
                          >
                            Aktifkan
                          </PillAction>
                        ) : v.status === 'Kandidat' ? (
                          <PillAction to={`/admin/model/hasil-uji?versi=${encodeURIComponent(v.version)}`} icon="chart-histogram">
                            Hasil uji
                          </PillAction>
                        ) : (
                          <span className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap px-3 text-[13px] text-ink-4" title="Versi ini sudah ditolak">
                            <Fi name="ban" size={13} /> Tidak bisa
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card p-6">
          <h2 className="card-title">Perbandingan akurasi</h2>
          <p className="text-[13px] text-ink-3">
            Test set {active?.nTest ?? '—'} sel · skala {lo}–{hi}%
          </p>
          <div className="mt-5 space-y-4">
            {[...versions]
              .sort((a, b) => a.version.localeCompare(b.version, undefined, { numeric: true }))
              .map((v) => {
                const w = ((v.accuracy - lo) / (hi - lo)) * 100
                return (
                  <div key={v.version}>
                    <div className="flex items-center justify-between text-[13.5px]">
                      <span className="font-semibold text-ink">
                        {v.version}
                        {v.accuracy === best && <span className="ml-2 rounded-pill bg-lime px-1.5 text-[11px] font-bold text-ink">terbaik</span>}
                      </span>
                      <span className="font-semibold text-ink-2">{fmtPct(v.accuracy)}</span>
                    </div>
                    <div className="mt-1.5 h-2.5 overflow-hidden rounded-pill bg-[#EEF0F4]">
                      <div
                        className={cx(
                          'h-full origin-left animate-[grow_.9s_ease-out_both] rounded-pill',
                          v.status === 'Aktif' ? 'bg-primary' : v.status === 'Kandidat' ? 'bg-lime' : v.status === 'Ditolak' ? 'bg-abnormal-bar/70' : 'bg-ink-4',
                        )}
                        style={{ width: `${Math.max(4, Math.min(100, w))}%` }}
                      />
                    </div>
                  </div>
                )
              })}
          </div>
          <p className="mt-5 rounded-[14px] bg-surface px-3.5 py-2.5 text-[12.5px] leading-relaxed text-ink-3">
            Versi <b className="text-ink-2">Kandidat</b> menunggu keputusan admin di halaman Hasil Uji. Versi <b className="text-ink-2">Ditolak</b> tidak lolos uji atau ditolak admin, jadi tidak pernah dipakai.
          </p>
        </section>
      </div>

      {/* ===== Popup ===== */}
      <Modal
        open={!!matrixOf}
        onClose={() => setMatrixOf(null)}
        size="lg"
        icon="apps"
        title={`Confusion matrix ${matrixOf?.v.version ?? ''}`}
        sub={`Akurasi ${matrixOf ? fmtPct(matrixOf.v.accuracy) : ''} pada test set ${matrixOf?.r?.nTest ?? matrixOf?.v.nTest ?? '—'} sel. Baris = jenis sel sebenarnya, kolom = tebakan model.`}
      >
        {matrixOf &&
          (matrixOf.err ? (
            <p className="text-[14px] text-danger-fg">{matrixOf.err}</p>
          ) : !matrixOf.r ? (
            <p className="text-[14px] text-ink-3">Memuat…</p>
          ) : matrixOf.r.matrix ? (
            <ConfusionMatrix matrix={matrixOf.r.matrix} classes={matrixOf.r.classes} />
          ) : (
            <p className="text-[14px] text-ink-3">Confusion matrix tidak tersedia di bundle ini.</p>
          ))}
      </Modal>

      <ConfirmDialog
        open={!!restoreOf}
        onClose={() => !busy && setRestoreOf(null)}
        onConfirm={restore}
        busy={busy}
        icon="triangle-warning"
        tone="warn"
        title={`Ganti model aktif ke ${restoreOf?.version}?`}
        sub="Semua analisis baru dari dokter akan memakai versi ini."
        confirmLabel={`Ya, aktifkan ${restoreOf?.version}`}
      >
        {restoreOf && active && (
          <div className="space-y-3">
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-[18px] bg-surface p-3">
              <div className="rounded-[14px] bg-white p-3 text-center">
                <div className="text-[12px] text-ink-3">Sekarang</div>
                <div className="text-[18px] font-bold text-ink">{active.version}</div>
                <div className="text-[13px] font-semibold text-primary">{fmtPct(active.accuracy)}</div>
              </div>
              <Fi name="arrow-small-right" size={20} className="text-ink-3" />
              <div className="rounded-[14px] bg-white p-3 text-center ring-2 ring-[#FCD34D]">
                <div className="text-[12px] text-ink-3">Menjadi</div>
                <div className="text-[18px] font-bold text-ink">{restoreOf.version}</div>
                <div className={cx('text-[13px] font-semibold', restoreOf.accuracy < active.accuracy ? 'text-abnormal-strong' : 'text-primary')}>{fmtPct(restoreOf.accuracy)}</div>
              </div>
            </div>
            {restoreOf.accuracy < active.accuracy && (
              <div className="flex gap-2.5 rounded-[14px] bg-warn-bg px-3.5 py-3 text-[13.5px] text-warn-fg">
                <Fi name="exclamation" size={15} className="mt-0.5" />
                <span>
                  Akurasi {restoreOf.version} <b>{(active.accuracy - restoreOf.accuracy).toFixed(1).replace('.', ',')}% lebih rendah</b> dari model aktif. Lakukan hanya bila ada masalah pada {active.version}.
                </span>
              </div>
            )}
            <ul className="space-y-1.5 text-[13.5px] text-ink-2">
              <li className="flex gap-2">
                <Fi name="check" size={13} className="mt-1 text-ok-fg" /> {active.version} diarsipkan dan bisa diaktifkan lagi kapan saja.
              </li>
              <li className="flex gap-2">
                <Fi name="check" size={13} className="mt-1 text-ok-fg" /> Hasil pemeriksaan lama tidak berubah.
              </li>
            </ul>
          </div>
        )}
        {actErr && <p className="mt-3 text-[13px] text-danger-fg">{actErr}</p>}
      </ConfirmDialog>
      <Toast show={toast.show}>{toast.msg}</Toast>
    </>
  )
}

function AccuracyRing({ value }: { value: number }) {
  const r = 44
  const c = 2 * Math.PI * r
  const f = Math.max(0, Math.min(1, value / 100))
  return (
    <div className="relative grid h-[112px] w-[112px] place-items-center">
      <svg viewBox="0 0 112 112" className="absolute inset-0 -rotate-90">
        <circle cx="56" cy="56" r={r} fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="10" />
        <circle
          cx="56"
          cy="56"
          r={r}
          fill="none"
          stroke="#C6F135"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - f)}
          className="transition-[stroke-dashoffset] duration-1000 ease-out"
        />
      </svg>
      <div className="text-center">
        <div className="text-[19px] font-bold leading-none">{fmtPct(value)}</div>
        <div className="mt-1 text-[11px] text-white/60">akurasi uji</div>
      </div>
    </div>
  )
}

function MiniCount({ label, value, tone }: { label: string; value: number | string; tone: string }) {
  return (
    <div className="rounded-[14px] bg-surface px-2 py-2.5">
      <dd className={cx('text-[20px] font-bold leading-none', tone)}>{value}</dd>
      <dt className="mt-1 text-[12px] text-ink-3">{label}</dt>
    </div>
  )
}
