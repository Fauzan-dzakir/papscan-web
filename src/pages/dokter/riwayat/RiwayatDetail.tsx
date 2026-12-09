import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { PageHeader } from '../../../components/ui/Card'
import { ResultBadge, StatusBadge } from '../../../components/ui/Badge'
import { PillAction } from '../../../components/ui/Dropdown'
import { Avatar, CellThumb, Crumbs } from '../../../components/ui/Misc'
import { Fi } from '../../../components/ui/Icon'
import { cx } from '../../../lib/cx'
import { groupOf } from '../../../lib/cells'
import { getExam } from '../../../services/api'
import { errMsg } from '../../../services/http'
import { useApp } from '../../../context/AppContext'
import { useAuth } from '../../../context/AuthContext'
import { can } from '../../../lib/roles'
import type { CellType, ExamDetail, ExamStatus } from '../../../types'
import { needsLook } from '../exam/HasilAnalisis'
import { EXAM_PATH } from '../exam/shared'

/** Tampilan status: warna, ikon, dan kalimat penjelas */
const STATUS: Record<ExamStatus | 'Draft', { icon: string; tone: string; ring: string; text: string }> = {
  Draft: { icon: 'hourglass-end', tone: 'bg-[#EEF0F4] text-ink-2', ring: 'ring-line', text: 'Gambar sudah diupload, tetapi sel belum dianalisis.' },
  'Perlu ditinjau': { icon: 'time-check', tone: 'bg-warn-bg text-warn-fg', ring: 'ring-[#FCD34D]', text: 'Ada sel dengan keyakinan model di bawah batas. Dokter perlu meninjau sebelum hasil final.' },
  'Menunggu verifikasi': { icon: 'hourglass-end', tone: 'bg-[#EEF0F4] text-ink-2', ring: 'ring-line', text: 'Analisis selesai, tetapi belum diverifikasi oleh dokter.' },
  Terverifikasi: { icon: 'badge-check', tone: 'bg-ok-bg text-ok-fg', ring: 'ring-[#86EFAC]', text: 'Semua hasil model sudah diperiksa dan disetujui dokter.' },
  Dikoreksi: { icon: 'pencil', tone: 'bg-violet-bg text-violet-fg', ring: 'ring-[#C4B5FD]', text: 'Dokter mengoreksi sebagian hasil. Koreksi masuk dataset feedback untuk melatih model.' },
}

export default function RiwayatDetail() {
  const verifier = can.verifikasi(useAuth().user?.role)
  const { id = '' } = useParams()
  const [sp] = useSearchParams()
  const nav = useNavigate()
  const [e, setE] = useState<ExamDetail | null>(null)
  const [error, setError] = useState('')
  const [hover, setHover] = useState<number | null>(null)
  const [field, setField] = useState('')
  const [opening, setOpening] = useState(false)
  const [actionErr, setActionErr] = useState('')
  const { loadExam, startEdit } = useApp()

  useEffect(() => {
    setE(null)
    setError('')
    getExam(id)
      .then(setE)
      .catch((x) => setError(errMsg(x)))
  }, [id])

  useEffect(() => {
    if (e && sp.get('cetak')) setTimeout(() => window.print(), 400)
  }, [e, sp])

  if (error)
    return (
      <div className="py-20 text-center">
        <p className="text-danger-fg">{error}</p>
        <Link to="/dokter/riwayat" className="mt-3 inline-block font-semibold text-primary">
          Kembali ke riwayat
        </Link>
      </div>
    )
  if (!e) return <div className="py-20 text-center text-ink-3">Memuat…</div>

  const threshold = e.threshold
  const rows = e.results.map((r) => {
    const fin: CellType = r.finalType ?? r.predicted
    return { r, fin, corrected: r.evaluation?.kind === 'corrected', pos: { field: r.field ?? '', x: r.x ?? 50, y: r.y ?? 50, size: r.size ?? 10 } }
  })
  const corrected = rows.some((x) => x.corrected)
  const abn = rows.filter((x) => groupOf(x.fin) === 'Abnormal')
  const low = rows.filter((x) => needsLook(x.r, threshold) && x.r.evaluation?.kind !== 'agree' && !x.corrected)
  const verified = e.status === 'Terverifikasi' || e.status === 'Dikoreksi'
  // final: kesimpulan dokter; belum final: hasil sementara menurut sel
  const shown = verified ? e.result : (e.cellsResult ?? e.result)
  const isAbn = shown === 'Abnormal'
  const override = verified && !!e.cellsResult && e.result !== e.cellsResult
  const st = STATUS[e.status]
  const avgConf = rows.length ? Math.round(rows.reduce((s, x) => s + x.r.confidence, 0) / rows.length) : 0
  const usedFields = e.fields.filter((f) => rows.some((x) => x.pos.field === f.id))
  const curField = usedFields.find((f) => f.id === field) ?? usedFields[0]

  /** Lanjutkan evaluasi pemeriksaan yang belum final di halaman Hasil Analisis. */
  const continueReview = async () => {
    setOpening(true)
    try {
      await loadExam(e.id)
      nav(e.results.length ? EXAM_PATH.results : EXAM_PATH.pick)
    } catch (x) {
      setError(errMsg(x))
      setOpening(false)
    }
  }

  /** Buka hasil final dalam mode ubah hasil (selama batas waktu perubahan). */
  const edit = async () => {
    setOpening(true)
    setActionErr('')
    try {
      await startEdit(e.id)
      nav(EXAM_PATH.results)
    } catch (x) {
      setActionErr(errMsg(x))
      setOpening(false)
    }
  }

  const timeline = [
    { icon: 'cloud-upload-alt', t: 'Gambar diupload', d: `${e.date}, ${e.time}`, done: true },
    { icon: 'microscope', t: 'Dianalisis model', d: `${e.model} · ${rows.length} sel`, done: true },
    { icon: 'eye', t: 'Ditinjau dokter', d: verified ? (e.verifiedBy ?? e.doctor) : 'Menunggu', done: verified },
    {
      icon: corrected ? 'pencil' : 'badge-check',
      t: corrected ? 'Dikoreksi & final' : 'Terverifikasi',
      d: verified ? (e.revision ? `Diperbarui ${e.revisedAt}` : e.finalizedAt) : 'Belum final',
      done: verified,
    },
  ]

  return (
    <>
      <PageHeader
        crumbs={<Crumbs items={[{ label: 'Riwayat Pemeriksaan', to: '/dokter/riwayat' }, { label: e.id }]} />}
        title="Detail Pemeriksaan"
        badge={<StatusBadge status={e.status} size="sm" />}
        sub={`${e.id} · dianalisis dengan model ${e.model}`}
        actions={
          <>
            <Button variant="outline" className="h-12 gap-2" onClick={() => window.print()}>
              <Fi name="print" size={16} /> Cetak
            </Button>
            <Button className="h-12 gap-2" onClick={() => window.print()}>
              <Fi name="file-pdf" size={16} /> Unduh laporan PDF
            </Button>
          </>
        }
      />

      <div id="print-area" className="space-y-5">
        {/* ===== Banner kesimpulan + status ===== */}
        <section
          className={cx(
            'relative overflow-hidden rounded-card p-6 shadow-card',
            isAbn ? 'bg-[linear-gradient(120deg,#FFF7ED,#FFEDD5_55%,#FED7AA)]' : 'bg-[linear-gradient(120deg,#EFF6FF,#DBEAFE_55%,#BFDBFE)]',
          )}
        >
          <div className={cx('pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full blur-2xl', isAbn ? 'bg-[#FB923C]/25' : 'bg-primary/15')} />
          <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
            <div className="flex gap-4">
              <span
                className={cx(
                  'grid h-16 w-16 shrink-0 place-items-center rounded-[20px] text-white shadow-pop',
                  isAbn ? 'bg-[linear-gradient(135deg,#F97316,#C2410C)]' : 'bg-[linear-gradient(135deg,#3B82F6,#1D4ED8)]',
                )}
              >
                <Fi name={isAbn ? 'triangle-warning' : 'shield-check'} size={28} />
              </span>
              <div className="min-w-0">
                <div className={cx('text-[12px] font-bold uppercase tracking-[.12em]', isAbn ? 'text-abnormal-strong' : 'text-normal-fg')}>
                  {verified ? 'Kesimpulan akhir dokter' : 'Hasil sementara · belum diverifikasi dokter'}
                </div>
                <div className={cx('text-[34px] font-bold leading-tight tracking-title', isAbn ? 'text-abnormal-fg' : 'text-normal-fg')}>{shown ?? 'Belum dianalisis'}</div>
                <p className={cx('mt-1 max-w-[640px] text-[14.5px] leading-relaxed', isAbn ? 'text-abnormal-fg/90' : 'text-normal-fg/90')}>
                  {!rows.length
                    ? 'Belum ada sel yang dianalisis.'
                    : override
                      ? `Ditetapkan dokter walaupun berbeda dari hasil sel (${abn.length ? `${abn.length} dari ${rows.length} sel abnormal` : `semua ${rows.length} sel normal`}). Alasannya ada di catatan dokter.`
                      : isAbn
                        ? `${abn.length} dari ${rows.length} sel abnormal. Hasil dianggap abnormal karena minimal satu sel abnormal.`
                        : 'Semua sel yang dianalisis termasuk kelompok normal.'}
                </p>
                {abn.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {abn.map((a) => (
                      <span key={a.r.id} className="inline-flex items-center gap-1.5 rounded-pill bg-white/80 px-2.5 py-1 text-[12.5px] font-semibold text-abnormal-fg">
                        <span className="h-1.5 w-1.5 rounded-full bg-abnormal-bar" />
                        Sel {a.r.id} · {a.fin}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <MiniStat icon="microscope" label="Sel dianalisis" value={rows.length} />
              <MiniStat icon="triangle-warning" label="Sel abnormal" value={abn.length} warn={abn.length > 0} />
              <MiniStat icon="chart-histogram" label="Rata-rata yakin" value={`${avgConf}%`} />
            </div>
          </div>

          {/* timeline status */}
          <div className="relative mt-6 rounded-[20px] bg-white/75 p-4 backdrop-blur">
            <div className="flex flex-wrap items-center gap-3">
              <span className={cx('inline-flex items-center gap-2 rounded-pill px-3 py-1.5 text-[13px] font-semibold ring-1', st.tone, st.ring)}>
                <Fi name={st.icon} size={14} />
                {e.status}
              </span>
              <span className="text-[13.5px] text-ink-2">{st.text}</span>
            </div>
            <ol className="relative mt-5 grid grid-cols-2 gap-y-4 md:grid-cols-4">
              {timeline.map((t, i) => (
                <li key={t.t} className="relative flex flex-col items-center text-center">
                  {i < timeline.length - 1 && (
                    <span
                      className={cx(
                        'absolute left-[calc(50%+24px)] right-[calc(-50%+24px)] top-[18px] hidden h-[2px] rounded md:block',
                        timeline[i + 1].done ? 'bg-ink' : 'bg-[repeating-linear-gradient(90deg,#CBD5E1_0_6px,transparent_6px_11px)]',
                      )}
                    />
                  )}
                  <span
                    className={cx(
                      'relative grid h-9 w-9 place-items-center rounded-full',
                      t.done ? 'bg-ink text-lime' : 'border-2 border-dashed border-[#CBD5E1] bg-white text-ink-4',
                    )}
                  >
                    <Fi name={t.done ? t.icon : 'hourglass-end'} size={15} />
                  </span>
                  <span className={cx('mt-2 text-[13.5px] font-semibold', t.done ? 'text-ink' : 'text-ink-3')}>{t.t}</span>
                  <span className="text-[12px] text-ink-3">{t.d}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {!verified && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-[#FCD34D] bg-warn-bg/70 p-5">
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-[14px] bg-white text-warn-fg">
                <Fi name="exclamation" size={18} />
              </span>
              <div>
                <div className="font-semibold text-ink">{verifier ? 'Hasil belum final' : 'Menunggu verifikasi dokter'}</div>
                <div className="text-[14px] text-warn-fg">
                  {!verifier
                    ? 'Hasil model sudah ada. Dokter akan menyetujui atau mengoreksi tiap sel sebelum laporan dibuat.'
                    : low.length > 0
                      ? `${low.length} sel di bawah batas ${threshold}% perlu dicek ulang.`
                      : 'Setujui atau koreksi hasil model untuk menyelesaikan pemeriksaan.'}
                </div>
              </div>
            </div>
            {verifier && (
              <Button className="h-11 gap-2" onClick={continueReview} disabled={opening}>
                <Fi name={opening ? 'spinner' : 'search-alt'} size={16} className={opening ? 'spin' : undefined} /> Tinjau & verifikasi sekarang
              </Button>
            )}
          </div>
        )}

        {verified &&
          (e.editable ? (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-[#C4B5FD] bg-violet-bg/60 p-5 print:hidden">
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-white text-violet-fg">
                  <Fi name="time-check" size={18} />
                </span>
                <div>
                  <div className="font-semibold text-ink">
                    Hasil masih bisa diubah sampai {e.editableUntil}
                    {e.editDaysLeft != null && <span className="font-normal text-violet-fg"> · {e.editDaysLeft <= 1 ? 'hari terakhir' : `sisa ${e.editDaysLeft} hari`}</span>}
                  </div>
                  <div className="text-[14px] text-violet-fg">
                    {verifier
                      ? 'Bila diagnosis berubah saat pasien kontrol, ubah evaluasi sel, kesimpulan, atau catatan. Nomor laporan tetap; laporan ditandai diperbarui.'
                      : 'Dokter masih bisa memperbarui hasil bila diagnosis berubah saat pasien kontrol.'}
                  </div>
                  {actionErr && (
                    <p role="alert" className="mt-1 flex items-center gap-1.5 text-[13px] text-danger-fg">
                      <Fi name="exclamation" size={12} /> {actionErr}
                    </p>
                  )}
                </div>
              </div>
              {verifier && (
                <Button variant="outline" className="h-11 gap-2 bg-white" onClick={edit} disabled={opening}>
                  <Fi name={opening ? 'spinner' : 'pencil'} size={15} className={opening ? 'spin' : undefined} /> Ubah hasil
                </Button>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-card bg-surface px-5 py-4 text-[14px] text-ink-2 print:hidden">
              <Fi name="lock" size={16} className="text-ink-3" />
              Hasil terkunci sejak {e.editableUntil} ({e.editDays} hari setelah diverifikasi) dan tidak bisa diubah lagi.
            </div>
          ))}

        <div className="grid items-stretch gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
          {/* ===== Gambar + lokasi sel ===== */}
          <section className="card flex flex-col p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <IconTile icon="picture" />
                <div>
                  <h2 className="card-title">Gambar lapang pandang</h2>
                  <div className="text-[13px] text-ink-3">Arahkan kursor ke baris sel untuk melihat lokasinya</div>
                </div>
              </div>
              {usedFields.length > 1 && curField && (
                <div className="flex rounded-pill bg-surface p-1">
                  {usedFields.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setField(f.id)}
                      className={cx('rounded-pill px-3.5 py-1.5 text-[13px] font-semibold transition', curField.id === f.id ? 'bg-ink text-white shadow-card' : 'text-ink-2 hover:text-ink')}
                    >
                      {f.file}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {curField ? (
            <div className="relative mt-4 overflow-hidden rounded-[18px] bg-ink" style={{ aspectRatio: `${curField.w} / ${curField.h}` }}>
              <img key={curField.id} src={curField.src} alt={`Lapang pandang ${curField.file}`} className="h-full w-full animate-[page-in_.3s_ease-out_both] object-cover" />
              {rows
                .filter((x) => x.pos.field === curField.id)
                .map((x) => {
                  const a = groupOf(x.fin) === 'Abnormal'
                  const on = hover === x.r.id
                  return (
                    <span
                      key={x.r.id}
                      onMouseEnter={() => setHover(x.r.id)}
                      onMouseLeave={() => setHover(null)}
                      className={cx('absolute -translate-x-1/2 -translate-y-1/2 rounded-[6px] border-2 transition-all duration-200', a ? 'border-[#F97316]' : 'border-[#3B82F6]', on && 'z-10 scale-110 shadow-[0_0_0_4px_rgba(198,241,53,.75)]')}
                      style={{ left: `${x.pos.x}%`, top: `${x.pos.y}%`, width: `${x.pos.size}%`, aspectRatio: '1' }}
                    >
                      <span className={cx('absolute -left-[2px] -top-6 whitespace-nowrap rounded-[6px] px-1.5 py-[1px] text-[11px] font-bold text-white', a ? 'bg-[#F97316]' : 'bg-[#3B82F6]')}>{x.r.id}</span>
                    </span>
                  )
                })}
            </div>
            ) : (
              <div className="mt-4 grid flex-1 place-items-center rounded-[18px] bg-surface p-10 text-[14px] text-ink-3">Belum ada sel yang dianalisis.</div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-ink-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-[3px] border-2 border-[#3B82F6]" /> Normal
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-[3px] border-2 border-[#F97316]" /> Abnormal
              </span>
              <span className="ml-auto inline-flex items-center gap-1.5">
                <Fi name="document" size={13} /> {usedFields.map((f) => f.file).join(', ')} · {rows.length} sel dipilih
              </span>
            </div>
          </section>

          {/* ===== Info pasien + pemeriksaan ===== */}
          <div className="flex flex-col gap-5">
            <section className="card p-6">
              <div className="flex items-center gap-3">
                <Avatar initials={e.patientName.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('')} tone={isAbn ? 'amber' : 'blue'} size={48} />
                <div className="min-w-0 flex-1">
                  <Link to={`/dokter/pasien/${e.patientId}`} className="block truncate text-[17px] font-semibold text-ink hover:text-primary">
                    {e.patientName}
                  </Link>
                  <div className="text-[13px] text-ink-3">{e.patientId}</div>
                </div>
                <PillAction to={`/dokter/pasien/${e.patientId}`} icon="user" tone="neutral">
                  Profil
                </PillAction>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-2.5">
                <Info icon="cake-birthday" k="Usia" v={`${e.patient.age} tahun`} />
                <Info icon="phone-call" k="No. HP" v={e.patient.phone || '—'} />
                <Info icon="calendar" k="HPHT" v={e.patient.hpht || '—'} />
                <Info icon="medicine" k="Kontrasepsi" v={e.patient.contraception || '—'} />
              </dl>
            </section>

            <section className="card flex-1 p-6">
              <div className="flex items-center gap-3">
                <IconTile icon="document" />
                <h2 className="card-title">Info pemeriksaan</h2>
              </div>
              <dl className="mt-4 divide-y divide-line text-[14px]">
                <Row icon="hastag" k="ID pemeriksaan" v={e.id} />
                <Row icon="calendar-clock" k="Tanggal" v={`${e.date}, ${e.time}`} />
                <Row icon="brain" k="Versi model" v={<span className="rounded-pill bg-lime px-2 py-[1px] text-[12.5px] font-bold text-ink">{e.model}</span>} />
                <Row icon="settings-sliders" k="Batas confidence" v={`${threshold}%`} />
                <Row icon="picture" k="File gambar" v={`${usedFields.length} file`} />
                <Row icon="stopwatch" k="Waktu analisis" v={e.analysisSeconds != null ? `${e.analysisSeconds.toLocaleString('id-ID')} detik` : '-'} />
                {e.reportId && <Row icon="document" k="No. laporan" v={e.revision ? `${e.reportId} · revisi ${e.revision}` : e.reportId} />}
                <Row icon="user-md" k="Diverifikasi oleh" v={verified ? (e.verifiedBy ?? e.doctor) : <span className="text-ink-3">Belum diverifikasi</span>} />
                {verified && <Row icon="calendar-clock" k="Tanggal verifikasi" v={e.finalizedAt} />}
                {e.revision > 0 && <Row icon="pencil" k="Terakhir diubah" v={`${e.revisedAt}${e.revisedBy ? ` · ${e.revisedBy}` : ''}`} />}
              </dl>
            </section>
          </div>
        </div>

        {/* ===== Hasil per sel ===== */}
        <section className="card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <IconTile icon="list-check" />
              <div>
                <h2 className="card-title">Hasil per sel</h2>
                <div className="text-[13px] text-ink-3">Tebakan model, keyakinan, dan evaluasi dokter</div>
              </div>
            </div>
            <div className="flex gap-2 text-[12.5px]">
              <span className="rounded-pill bg-normal-bg px-2.5 py-1 font-semibold text-normal-fg">{rows.length - abn.length} normal</span>
              <span className="rounded-pill bg-abnormal-bg px-2.5 py-1 font-semibold text-abnormal-fg">{abn.length} abnormal</span>
            </div>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {rows.map(({ r, fin, corrected: c, pos }) => {
              const lowConf = r.lowConfidence ?? r.confidence < threshold
              const kind = r.evaluation?.kind ?? 'pending'
              return (
                <div
                  key={r.id}
                  onMouseEnter={() => {
                    setHover(r.id)
                    if (pos.field) setField(pos.field)
                  }}
                  onMouseLeave={() => setHover(null)}
                  className={cx(
                    'flex gap-3.5 rounded-[18px] border p-3.5 transition-all duration-200',
                    hover === r.id ? '-translate-y-0.5 border-primary/40 bg-white shadow-pop' : 'border-line bg-surface/60',
                  )}
                >
                  <CellThumb src={r.img} size={72} className="rounded-[14px]" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-ink-3">Sel {r.id}</span>
                      <ResultBadge result={groupOf(fin)} size="sm" />
                    </div>
                    <div className="mt-0.5 truncate text-[15px] font-semibold text-ink">{fin}</div>
                    {c && <div className="truncate text-[12px] text-ink-3 line-through">{r.predicted}</div>}
                    <div className="mt-2 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-pill bg-[#E5E7EB]">
                        <div className={cx('h-full rounded-pill', lowConf ? 'bg-abnormal-bar' : 'bg-primary')} style={{ width: `${r.confidence}%` }} />
                      </div>
                      <span className={cx('text-[12.5px] font-bold', lowConf ? 'text-abnormal-strong' : 'text-ink')}>{r.confidence}%</span>
                    </div>
                    <div className="mt-2">
                      {c ? (
                        <EvalPill icon="pencil" cls="bg-violet-bg text-violet-fg">
                          Dikoreksi dokter
                        </EvalPill>
                      ) : kind === 'agree' ? (
                        <EvalPill icon="check" cls="bg-ok-bg text-ok-fg">
                          Disetujui
                        </EvalPill>
                      ) : verified ? (
                        <EvalPill icon="check" cls="bg-[#EEF0F4] text-ink-2">
                          Hasil model dipakai
                        </EvalPill>
                      ) : (
                        <EvalPill icon="hourglass-end" cls="bg-[#EEF0F4] text-ink-3">
                          Belum dievaluasi
                        </EvalPill>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="mt-5 flex gap-3 rounded-[18px] bg-surface p-4">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-white text-ink-2">
              <Fi name="comment-alt" size={16} />
            </span>
            <div>
              <div className="text-[14px] font-semibold text-ink">Catatan dokter</div>
              {e.conclusion && <p className="mt-0.5 text-[14px] font-semibold text-ink">{e.conclusion}</p>}
              <p className="mt-0.5 text-[14px] text-ink-2">
                {e.note || (verified ? (corrected ? 'Tidak ada catatan tambahan.' : 'Hasil model disetujui seluruhnya.') : 'Belum ada catatan. Pemeriksaan menunggu verifikasi dokter.')}
              </p>
            </div>
          </div>
        </section>
      </div>
    </>
  )
}

function IconTile({ icon }: { icon: string }) {
  return (
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-primary-soft text-primary">
      <Fi name={icon} size={17} />
    </span>
  )
}

function MiniStat({ icon, label, value, warn }: { icon: string; label: string; value: ReactNode; warn?: boolean }) {
  return (
    <div className="min-w-[108px] rounded-[18px] bg-white/80 px-3.5 py-3 backdrop-blur">
      <Fi name={icon} size={15} className={warn ? 'text-abnormal-strong' : 'text-ink-3'} />
      <div className={cx('mt-1.5 text-[24px] font-bold leading-none tracking-title', warn ? 'text-abnormal-strong' : 'text-ink')}>{value}</div>
      <div className="mt-1 text-[12px] text-ink-3">{label}</div>
    </div>
  )
}

function Info({ icon, k, v }: { icon: string; k: string; v: ReactNode }) {
  return (
    <div className="rounded-[14px] bg-surface px-3 py-2.5">
      <dt className="flex items-center gap-1.5 text-[12px] text-ink-3">
        <Fi name={icon} size={12} />
        {k}
      </dt>
      <dd className="mt-0.5 truncate text-[14px] font-semibold text-ink">{v}</dd>
    </div>
  )
}

function Row({ icon, k, v }: { icon: string; k: string; v: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <dt className="flex items-center gap-2 text-ink-3">
        <Fi name={icon} size={14} />
        {k}
      </dt>
      <dd className="text-right font-semibold text-ink">{v}</dd>
    </div>
  )
}

function EvalPill({ icon, cls, children }: { icon: string; cls: string; children: ReactNode }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-pill px-2.5 py-[3px] text-[12px] font-semibold', cls)}>
      <Fi name={icon} size={11} />
      {children}
    </span>
  )
}
