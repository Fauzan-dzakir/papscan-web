import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, ButtonLink } from '../../components/ui/Button'
import { PageHeader, StatCard } from '../../components/ui/Card'
import { Fi } from '../../components/ui/Icon'
import { ConfirmDialog } from '../../components/ui/Overlay'
import { Toast } from '../../components/ui/Misc'
import { ConfusionMatrix, PipelineStrip } from '../../components/admin/ModelFlow'
import { cx } from '../../lib/cx'
import { fmtPct } from '../../lib/cells'
import { useToast } from '../../lib/useToast'
import { useApp } from '../../context/AppContext'
import { activateModel, getModelVersions, getTestResult, rejectModel } from '../../services/api'
import { errMsg } from '../../services/http'
import { AdminBadge } from './ManajemenModel'
import type { TestResult } from '../../types'

const sign = (d: number) => (d > 0 ? '+' : d < 0 ? '−' : '±')

/** Hasil uji satu versi pada test set, dibandingkan dengan model aktif (`?versi=`; kosong = kandidat terbaru). */
export default function HasilUji() {
  const [sp] = useSearchParams()
  const param = sp.get('versi')
  const [version, setVersion] = useState<string | null>(param)
  const [res, setRes] = useState<TestResult | null>(null)
  const [error, setError] = useState('')
  const [ask, setAsk] = useState<'activate' | 'reject' | null>(null)
  const [busy, setBusy] = useState(false)
  const [actErr, setActErr] = useState('')
  const { refreshModel, refreshFeedback } = useApp()
  const nav = useNavigate()
  const toast = useToast()

  useEffect(() => {
    setError('')
    if (param) {
      setVersion(param)
      return
    }
    getModelVersions()
      .then((l) => setVersion(l.find((v) => v.status === 'Kandidat')?.version ?? ''))
      .catch((e) => setError(errMsg(e)))
  }, [param])

  useEffect(() => {
    if (!version) return
    setRes(null)
    getTestResult(version)
      .then(setRes)
      .catch((e) => setError(errMsg(e)))
  }, [version])

  const header = <PageHeader title="Hasil Uji Model" badge={<AdminBadge />} />
  if (error)
    return (
      <>
        {header}
        <div className="card px-6 py-16 text-center text-danger-fg">{error}</div>
      </>
    )
  if (version === '')
    return (
      <>
        {header}
        <div className="card flex flex-col items-center px-6 py-16 text-center">
          <span className="grid h-16 w-16 place-items-center rounded-[20px] bg-primary-soft text-primary">
            <Fi name="chart-histogram" size={26} />
          </span>
          <h2 className="mt-4 text-[20px] font-semibold">Belum ada versi kandidat</h2>
          <p className="mt-1 max-w-[440px] text-[14px] text-ink-2">Unggah bundle .zip hasil latih ulang di Manajemen Model. Hasil ujinya akan muncul di sini.</p>
          <ButtonLink to="/admin/model" variant="outline" className="mt-5 h-11">
            Ke Manajemen Model
          </ButtonLink>
        </div>
      </>
    )
  if (!res)
    return (
      <>
        {header}
        <div className="card px-6 py-16 text-center text-ink-3">Memuat hasil uji…</div>
      </>
    )

  const v = res.version
  // pembanding = model aktif lain (bukan versi ini sendiri)
  const act = res.activeVersion && res.activeVersion !== v ? res.activeVersion : null
  const actAcc = act ? res.activeAccuracy : null
  const actMissed = act ? res.activeMissed : null
  const isCand = res.status === 'Kandidat'
  const good = isCand ? res.canActivate : res.status === 'Aktif'
  const diff = actAcc != null ? res.accuracy - actAcc : null
  const diffStr = diff != null ? `${sign(diff)}${fmtPct(Math.abs(diff))}` : ''
  const dMissed = res.missed != null && actMissed != null ? res.missed - actMissed : null

  const eyebrow = isCand ? (res.canActivate ? 'Disarankan diaktifkan' : 'Disarankan ditolak') : `Status: ${res.status}`
  const title = isCand ? (res.canActivate ? (act ? `${v} lebih akurat dari ${act}` : `${v} siap diaktifkan`) : `${v} tidak bisa diaktifkan`) : `Hasil uji ${v}`
  const desc = isCand
    ? res.canActivate
      ? act
        ? `Akurasi naik pada test set yang sama. ${act} tetap disimpan dan bisa dikembalikan.`
        : 'Belum ada model aktif, jadi versi ini langsung dipakai dokter setelah diaktifkan.'
      : `${res.reason}${act ? ` Model aktif tetap ${act}.` : ''}`
    : res.status === 'Diarsipkan'
      ? 'Versi arsip. Bisa diaktifkan kembali (rollback) dari Manajemen Model.'
      : res.reason || 'Tidak ada keputusan yang perlu diambil untuk versi ini.'

  const vals = res.perClass.flatMap((p) => [p.candidate, act ? p.active : null]).filter((x): x is number => x != null)
  const lo = Math.max(0, Math.min(90, Math.floor(Math.min(100, ...vals) / 10) * 10))
  const w = (x: number) => `${Math.max(2, ((x - lo) / (100 - lo)) * 100)}%`

  const open = (k: 'activate' | 'reject') => {
    setActErr('')
    setAsk(k)
  }

  const activate = async () => {
    setBusy(true)
    setActErr('')
    try {
      await activateModel(v)
      await Promise.all([refreshModel(), refreshFeedback()])
      nav(`/admin/model/aktivasi?versi=${encodeURIComponent(v)}${act ? `&dari=${encodeURIComponent(act)}` : ''}`)
    } catch (e) {
      setActErr(errMsg(e))
      setBusy(false)
    }
  }

  const reject = async () => {
    setBusy(true)
    setActErr('')
    try {
      await rejectModel(v)
      await refreshFeedback()
      setAsk(null)
      toast.fire(`${v} ditolak.${act ? ` Model aktif tetap ${act}.` : ''}`)
      setTimeout(() => nav('/admin/model'), 1200)
    } catch (e) {
      setActErr(errMsg(e))
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title={`Hasil Uji Model ${v}`}
        badge={<AdminBadge />}
        sub={
          act
            ? res.sameTestSet
              ? `Diuji pada test set yang sama dengan model aktif ${act}${res.nTest ? ` (${res.nTest} sel)` : ''}.`
              : `Test set berbeda dari model aktif ${act}, jadi akurasinya tidak bisa dibandingkan langsung.`
            : `Diuji pada ${res.nTest ?? '—'} sel test set.`
        }
      />

      <PipelineStrip current={3} />

      {/* ===== Putusan ===== */}
      <section
        className={cx(
          'relative overflow-hidden rounded-card p-6 shadow-card',
          good ? 'bg-[linear-gradient(120deg,#F4FBDC,#EEF2FF_70%)]' : 'bg-[linear-gradient(120deg,#FFF7ED,#FFEDD5)]',
        )}
      >
        <div className="grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div className="flex gap-4">
            <span className={cx('grid h-14 w-14 shrink-0 place-items-center rounded-[18px] text-white shadow-pop', good ? 'bg-primary' : 'bg-abnormal-strong')}>
              <Fi name={good ? 'arrow-trend-up' : 'arrow-trend-down'} size={24} />
            </span>
            <div>
              <div className={cx('text-[12px] font-bold uppercase tracking-[.12em]', good ? 'text-primary' : 'text-abnormal-strong')}>{eyebrow}</div>
              <h2 className={cx('mt-0.5 text-[26px] font-bold leading-tight tracking-title', good ? 'text-ink' : 'text-abnormal-fg')}>{title}</h2>
              <p className={cx('mt-1 max-w-[560px] text-[14px]', good ? 'text-ink-2' : 'text-abnormal-fg')}>{desc}</p>
            </div>
          </div>

          {/* perbandingan */}
          <div className="flex items-center gap-3">
            {act && (
              <>
                <VersionTile label="Aktif" version={act} acc={actAcc} />
                <div className="flex flex-col items-center">
                  <span className={cx('rounded-pill px-2.5 py-1 text-[13px] font-bold', good ? 'bg-lime text-ink' : 'bg-abnormal-strong text-white')}>{diffStr}</span>
                  <Fi name="arrow-small-right" size={22} className="mt-1 text-ink-3" />
                </div>
              </>
            )}
            <VersionTile label={isCand ? 'Baru' : res.status} version={v} acc={res.accuracy} highlight={good ? 'ok' : 'bad'} />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2.5 border-t border-ink/5 pt-5">
          {isCand ? (
            res.canActivate ? (
              <>
                <Button className="h-12 gap-2" onClick={() => open('activate')}>
                  <Fi name="rocket-lunch" size={15} /> Aktifkan {v}
                </Button>
                <Button variant="outline" className="h-12 gap-2" onClick={() => open('reject')}>
                  <Fi name="ban" size={15} /> Tolak saja
                </Button>
              </>
            ) : (
              <>
                <Button className="h-12 gap-2" onClick={() => open('reject')}>
                  <Fi name="ban" size={15} /> Tolak {v}
                </Button>
                <Button variant="muted" className="h-12 gap-2" disabled title={res.reason}>
                  <Fi name="lock" size={14} /> Aktifkan {v}
                </Button>
              </>
            )
          ) : (
            <ButtonLink to="/admin/model" variant="outline" className="h-12">
              Kembali ke Manajemen Model
            </ButtonLink>
          )}
        </div>
      </section>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon="badge-check"
          iconTone="bg-[#EEF0F4] text-ink-2"
          label={act ? `Akurasi ${act} (aktif)` : 'Model aktif'}
          value={actAcc != null ? fmtPct(actAcc) : '—'}
          hint={act ? 'Model yang dipakai sekarang' : res.activeVersion === v ? 'Versi ini sedang aktif' : 'Belum ada model aktif'}
        />
        <StatCard
          icon={good ? 'chart-line-up' : 'arrow-trend-down'}
          iconTone={good ? undefined : 'bg-danger-bg text-danger-fg'}
          label={`Akurasi ${v}`}
          value={fmtPct(res.accuracy)}
          valueClass={good ? 'text-primary' : 'text-danger-fg'}
          hint={res.correct != null && res.nTest ? `${res.correct} dari ${res.nTest} sel` : ''}
        />
        <StatCard icon="eye-crossed" iconTone="bg-[#EEF0F4] text-ink-2" label={`Abnormal terlewat ${act ?? 'model aktif'}`} value={actMissed ?? '—'} hint="Abnormal ditebak Normal" />
        <StatCard
          icon={dMissed != null && dMissed > 0 ? 'triangle-warning' : 'shield-check'}
          iconTone={dMissed == null ? 'bg-[#EEF0F4] text-ink-2' : dMissed > 0 ? 'bg-danger-bg text-danger-fg' : 'bg-ok-bg text-ok-fg'}
          label={`Abnormal terlewat ${v}`}
          value={res.missed ?? '—'}
          valueClass={dMissed != null && dMissed > 0 ? 'text-danger-fg' : 'text-primary'}
          hint={dMissed == null ? 'Abnormal ditebak Normal' : dMissed === 0 ? 'Sama dengan model aktif' : `${Math.abs(dMissed)} lebih ${dMissed < 0 ? 'sedikit' : 'banyak'}`}
        />
      </div>

      <div className="mt-5 grid items-start gap-5 xl:grid-cols-[440px_minmax(0,1fr)]">
        <section className="card p-6">
          <h2 className="card-title">Akurasi per jenis sel</h2>
          <div className="mt-1 flex gap-4 text-[12.5px] text-ink-3">
            {act && (
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px] bg-ink-4" /> {act}
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <span className={cx('h-2.5 w-2.5 rounded-[3px]', good ? 'bg-primary' : 'bg-abnormal-bar')} /> {v}
            </span>
            <span className="ml-auto">recall · skala {lo}–100%</span>
          </div>
          <div className="mt-4 space-y-4">
            {res.perClass.map((p, i) => {
              const a = act ? p.active : null
              const d = a != null && p.candidate != null ? p.candidate - a : null
              return (
                <div key={p.type}>
                  <div className="flex items-center justify-between text-[13.5px]">
                    <span className="font-medium text-ink">{p.type}</span>
                    {d != null && (
                      <span
                        className={cx(
                          'rounded-pill px-2 py-[1px] text-[12px] font-bold',
                          d > 0.001 ? 'bg-primary-soft text-primary' : d < -0.001 ? 'bg-danger-bg text-danger-fg' : 'bg-[#EEF0F4] text-ink-3',
                        )}
                      >
                        {d > 0.001 ? '+' : d < -0.001 ? '−' : '±'}
                        {fmt1(Math.abs(d))}
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 space-y-1">
                    {a != null && <Bar2 w={w(a)} cls="bg-ink-4/70" label={fmtPct(a)} delay={i * 60} />}
                    {p.candidate != null && <Bar2 w={w(p.candidate)} cls={good ? 'bg-primary' : 'bg-abnormal-bar'} label={fmtPct(p.candidate)} delay={i * 60 + 120} bold />}
                  </div>
                </div>
              )
            })}
          </div>
          {res.binary && (
            <p className="mt-5 rounded-[14px] bg-surface px-3.5 py-2.5 text-[12.5px] leading-relaxed text-ink-3">
              Skrining normal vs abnormal{res.binary.threshold != null ? ` (ambang ${res.binary.threshold.toLocaleString('id-ID')})` : ''}: sensitivitas{' '}
              <b className="text-ink-2">{fmtPct(res.binary.sensitivity)}</b> · spesifisitas <b className="text-ink-2">{fmtPct(res.binary.specificity)}</b>
            </p>
          )}
        </section>

        <section className="card p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="card-title">Confusion matrix {v}</h2>
              <p className="text-[13px] text-ink-3">Baris = jenis sel sebenarnya, kolom = tebakan model. Diagonal = tebakan benar.</p>
            </div>
          </div>
          <div className="mt-4">
            {res.matrix ? <ConfusionMatrix matrix={res.matrix} classes={res.classes} /> : <p className="text-[14px] text-ink-3">Confusion matrix tidak tersedia di bundle ini.</p>}
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={ask === 'activate'}
        onClose={() => !busy && setAsk(null)}
        onConfirm={activate}
        busy={busy}
        icon="rocket-lunch"
        tone="primary"
        title={`Aktifkan model ${v}?`}
        sub={`Mulai sekarang semua analisis baru dari dokter memakai ${v}.`}
        confirmLabel="Ya, aktifkan"
      >
        <ul className="space-y-1.5 text-[13.5px] text-ink-2">
          <li className="flex gap-2">
            <Fi name="check" size={13} className="mt-1 text-ok-fg" /> Akurasi {fmtPct(res.accuracy)}
            {act ? ` (${diffStr} dari ${act})` : ''}
          </li>
          {act && (
            <li className="flex gap-2">
              <Fi name="check" size={13} className="mt-1 text-ok-fg" /> {act} diarsipkan dan bisa dikembalikan kapan saja
            </li>
          )}
          <li className="flex gap-2">
            <Fi name="check" size={13} className="mt-1 text-ok-fg" /> Hasil pemeriksaan lama tidak berubah
          </li>
        </ul>
        {actErr && <p className="mt-3 text-[13px] text-danger-fg">{actErr}</p>}
      </ConfirmDialog>

      <ConfirmDialog
        open={ask === 'reject'}
        onClose={() => !busy && setAsk(null)}
        onConfirm={reject}
        busy={busy}
        icon="ban"
        tone="warn"
        title={`Tolak ${v}?`}
        sub={`${v} tidak akan dipakai. Koreksi dari job latih ulangnya kembali ke antrean untuk putaran berikutnya.${act ? ` Model aktif tetap ${act}.` : ''}`}
        confirmLabel="Ya, tolak"
      >
        {actErr && <p className="text-[13px] text-danger-fg">{actErr}</p>}
      </ConfirmDialog>
      <Toast show={toast.show}>{toast.msg}</Toast>
    </>
  )
}

const fmt1 = (n: number) => n.toFixed(1).replace('.', ',')

function VersionTile({ label, version, acc, highlight }: { label: string; version: string; acc: number | null; highlight?: 'ok' | 'bad' }) {
  return (
    <div className={cx('min-w-[112px] rounded-[18px] bg-white px-4 py-3 text-center shadow-card', highlight === 'ok' && 'ring-2 ring-primary', highlight === 'bad' && 'ring-2 ring-abnormal-bar')}>
      <div className="text-[11.5px] font-semibold uppercase tracking-wider text-ink-3">{label}</div>
      <div className="text-[15px] font-bold text-ink">{version}</div>
      <div className={cx('text-[24px] font-bold leading-tight tracking-title', highlight === 'ok' ? 'text-primary' : highlight === 'bad' ? 'text-abnormal-strong' : 'text-ink')}>
        {acc != null ? fmtPct(acc) : '—'}
      </div>
    </div>
  )
}

function Bar2({ w, cls, label, delay, bold }: { w: string; cls: string; label: string; delay: number; bold?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-2.5 flex-1 overflow-hidden rounded-pill bg-[#EEF0F4]">
        <div className={cx('h-full origin-left animate-[grow_.8s_ease-out_both] rounded-pill', cls)} style={{ width: w, animationDelay: `${delay}ms` }} />
      </div>
      <span className={cx('w-[46px] text-right text-[12.5px] tabular-nums', bold ? 'font-bold text-ink' : 'text-ink-3')}>{label}</span>
    </div>
  )
}
