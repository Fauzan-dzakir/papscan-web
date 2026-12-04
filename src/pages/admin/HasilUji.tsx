import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { PageHeader, StatCard } from '../../components/ui/Card'
import { Fi } from '../../components/ui/Icon'
import { ConfirmDialog } from '../../components/ui/Overlay'
import { Toast } from '../../components/ui/Misc'
import { ConfusionMatrix, PipelineStrip } from '../../components/admin/ModelFlow'
import { cx } from '../../lib/cx'
import { CELL_TYPES, fmtPct } from '../../lib/cells'
import { useToast } from '../../lib/useToast'
import { useApp } from '../../context/AppContext'
import { getModelVersions, getTestResult, setModelVersions } from '../../services/api'
import { AdminBadge } from './ManajemenModel'
import type { ModelVersion } from '../../types'

type Res = Awaited<ReturnType<typeof getTestResult>>

const ACTIVE_ACC = 96.0
const ACTIVE_MISSED = 12

export default function HasilUji() {
  const [sp, setSp] = useSearchParams()
  const variant = sp.get('hasil') === 'lebih-rendah' ? 'worse' : 'better'
  const [res, setRes] = useState<Res | null>(null)
  const [ask, setAsk] = useState<'activate' | 'archive' | null>(null)
  const [busy, setBusy] = useState(false)
  const { setActiveVersion, setFeedbackCount, setFeedbackUsed, feedbackUsed } = useApp()
  const nav = useNavigate()
  const toast = useToast()

  useEffect(() => {
    getTestResult(variant).then(setRes)
  }, [variant])

  if (!res) return null
  const better = variant === 'better'
  const diff = res.accuracy - ACTIVE_ACC
  const diffStr = `${diff > 0 ? '+' : '−'}${fmtPct(Math.abs(diff))}`
  const fb = feedbackUsed ?? 98

  const addVersion = async (status: ModelVersion['status']) => {
    const v = await getModelVersions()
    const next: ModelVersion[] = [
      { version: 'v1.3', trainedAt: '4 Des 2026', data: `SIPaKMeD + ${fb} koreksi`, accuracy: res.accuracy, status },
      ...v.filter((x) => x.version !== 'v1.3').map((x) => (status === 'Aktif' && x.status === 'Aktif' ? { ...x, status: 'Diarsipkan' as const } : x)),
    ]
    setModelVersions(next)
  }

  const activate = async () => {
    setBusy(true)
    await addVersion('Aktif')
    setActiveVersion('v1.3')
    setFeedbackCount(0)
    setFeedbackUsed(null)
    nav('/admin/model/aktivasi')
  }
  const archive = async () => {
    setBusy(true)
    await addVersion(better ? 'Diarsipkan' : 'Ditolak')
    setBusy(false)
    setAsk(null)
    toast.fire('v1.3 diarsipkan. Model aktif tetap v1.2.')
    setTimeout(() => nav('/admin/model'), 1200)
  }

  return (
    <>
      <PageHeader
        title="Hasil Uji Model v1.3"
        badge={<AdminBadge />}
        sub="Diuji pada test set yang sama dengan model aktif v1.2 (810 sel)."
        actions={
          <div className="flex rounded-pill bg-white p-1 shadow-card" role="tablist" aria-label="Contoh skenario hasil">
            {[
              ['better', 'Contoh: lebih akurat'],
              ['worse', 'Contoh: lebih rendah'],
            ].map(([v, l]) => (
              <button
                key={v}
                role="tab"
                aria-selected={variant === v}
                onClick={() => setSp(v === 'worse' ? { hasil: 'lebih-rendah' } : {})}
                className={cx('rounded-pill px-3.5 py-2 text-[13px] font-semibold transition', variant === v ? 'bg-ink text-white' : 'text-ink-2 hover:text-ink')}
              >
                {l}
              </button>
            ))}
          </div>
        }
      />

      <PipelineStrip current={3} />

      {/* ===== Putusan ===== */}
      <section
        className={cx(
          'relative overflow-hidden rounded-card p-6 shadow-card',
          better ? 'bg-[linear-gradient(120deg,#F4FBDC,#EEF2FF_70%)]' : 'bg-[linear-gradient(120deg,#FFF7ED,#FFEDD5)]',
        )}
      >
        <div className="grid items-center gap-6 lg:grid-cols-[1fr_auto]">
          <div className="flex gap-4">
            <span className={cx('grid h-14 w-14 shrink-0 place-items-center rounded-[18px] text-white shadow-pop', better ? 'bg-primary' : 'bg-abnormal-strong')}>
              <Fi name={better ? 'arrow-trend-up' : 'arrow-trend-down'} size={24} />
            </span>
            <div>
              <div className={cx('text-[12px] font-bold uppercase tracking-[.12em]', better ? 'text-primary' : 'text-abnormal-strong')}>{better ? 'Disarankan diaktifkan' : 'Disarankan diarsipkan'}</div>
              <h2 className={cx('mt-0.5 text-[26px] font-bold leading-tight tracking-title', better ? 'text-ink' : 'text-abnormal-fg')}>
                v1.3 {better ? 'lebih akurat' : 'kurang akurat'} dari v1.2
              </h2>
              <p className={cx('mt-1 max-w-[560px] text-[14px]', better ? 'text-ink-2' : 'text-abnormal-fg')}>
                {better ? 'Akurasi naik dan sel abnormal yang terlewat berkurang. v1.2 tetap disimpan dan bisa dikembalikan.' : 'Akurasi turun pada test set yang sama, jadi model aktif tetap v1.2.'}
              </p>
            </div>
          </div>

          {/* perbandingan */}
          <div className="flex items-center gap-3">
            <VersionTile label="Aktif" version="v1.2" acc={ACTIVE_ACC} />
            <div className="flex flex-col items-center">
              <span className={cx('rounded-pill px-2.5 py-1 text-[13px] font-bold', better ? 'bg-lime text-ink' : 'bg-abnormal-strong text-white')}>{diffStr}</span>
              <Fi name="arrow-small-right" size={22} className="mt-1 text-ink-3" />
            </div>
            <VersionTile label="Baru" version="v1.3" acc={res.accuracy} highlight={better ? 'ok' : 'bad'} />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2.5 border-t border-ink/5 pt-5">
          {better ? (
            <>
              <Button className="h-12 gap-2" onClick={() => setAsk('activate')}>
                <Fi name="rocket-lunch" size={15} /> Aktifkan v1.3
              </Button>
              <Button variant="outline" className="h-12 gap-2" onClick={() => setAsk('archive')}>
                <Fi name="box" size={15} /> Arsipkan saja
              </Button>
            </>
          ) : (
            <>
              <Button className="h-12 gap-2" onClick={() => setAsk('archive')}>
                <Fi name="box" size={15} /> Arsipkan v1.3
              </Button>
              <Button variant="muted" className="h-12 gap-2" disabled title="Akurasi lebih rendah dari model aktif">
                <Fi name="lock" size={14} /> Aktifkan v1.3
              </Button>
            </>
          )}
        </div>
      </section>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon="badge-check" iconTone="bg-[#EEF0F4] text-ink-2" label="Akurasi v1.2 (aktif)" value="96,0%" hint="778 dari 810 sel" />
        <StatCard icon={better ? 'chart-line-up' : 'arrow-trend-down'} iconTone={better ? undefined : 'bg-danger-bg text-danger-fg'} label="Akurasi v1.3" value={fmtPct(res.accuracy)} valueClass={better ? 'text-primary' : 'text-danger-fg'} hint={`${res.correct} dari 810 sel`} />
        <StatCard icon="eye-crossed" iconTone="bg-[#EEF0F4] text-ink-2" label="Abnormal terlewat v1.2" value={ACTIVE_MISSED} hint="Abnormal ditebak Normal" />
        <StatCard
          icon={res.missed < ACTIVE_MISSED ? 'shield-check' : 'triangle-warning'}
          iconTone={res.missed < ACTIVE_MISSED ? 'bg-ok-bg text-ok-fg' : 'bg-danger-bg text-danger-fg'}
          label="Abnormal terlewat v1.3"
          value={res.missed}
          valueClass={better ? 'text-primary' : 'text-danger-fg'}
          hint={`${Math.abs(res.missed - ACTIVE_MISSED)} lebih ${res.missed < ACTIVE_MISSED ? 'sedikit' : 'banyak'}`}
        />
      </div>

      <div className="mt-5 grid items-start gap-5 xl:grid-cols-[440px_1fr]">
        <section className="card p-6">
          <h2 className="card-title">Akurasi per jenis sel</h2>
          <div className="mt-1 flex gap-4 text-[12.5px] text-ink-3">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px] bg-ink-4" /> v1.2
            </span>
            <span className="flex items-center gap-1.5">
              <span className={cx('h-2.5 w-2.5 rounded-[3px]', better ? 'bg-primary' : 'bg-abnormal-bar')} /> v1.3
            </span>
            <span className="ml-auto">skala 90–100%</span>
          </div>
          <div className="mt-4 space-y-4">
            {CELL_TYPES.map((t, i) => {
              const { v12, v13 } = res.perClass[i]
              const d = v13 - v12
              const w = (v: number) => `${((v - 90) / 10) * 100}%`
              return (
                <div key={t}>
                  <div className="flex items-center justify-between text-[13.5px]">
                    <span className="font-medium text-ink">{t}</span>
                    <span
                      className={cx(
                        'rounded-pill px-2 py-[1px] text-[12px] font-bold',
                        d > 0.001 ? 'bg-primary-soft text-primary' : d < -0.001 ? 'bg-danger-bg text-danger-fg' : 'bg-[#EEF0F4] text-ink-3',
                      )}
                    >
                      {d > 0.001 ? '+' : d < -0.001 ? '−' : '±'}
                      {fmt1(Math.abs(d))}
                    </span>
                  </div>
                  <div className="mt-1.5 space-y-1">
                    <Bar2 w={w(v12)} cls="bg-ink-4/70" label={fmtPct(v12)} delay={i * 60} />
                    <Bar2 w={w(v13)} cls={better ? 'bg-primary' : 'bg-abnormal-bar'} label={fmtPct(v13)} delay={i * 60 + 120} bold />
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        <section className="card p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="card-title">Confusion matrix v1.3</h2>
              <p className="text-[13px] text-ink-3">Baris = jenis sel sebenarnya, kolom = tebakan model. Diagonal = tebakan benar.</p>
            </div>
          </div>
          <div className="mt-4">
            <ConfusionMatrix matrix={res.matrix} />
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
        title="Aktifkan model v1.3?"
        sub="Mulai sekarang semua analisis baru dari dokter memakai v1.3."
        confirmLabel="Ya, aktifkan"
      >
        <ul className="space-y-1.5 text-[13.5px] text-ink-2">
          <li className="flex gap-2">
            <Fi name="check" size={13} className="mt-1 text-ok-fg" /> Akurasi {fmtPct(res.accuracy)} ({diffStr} dari v1.2)
          </li>
          <li className="flex gap-2">
            <Fi name="check" size={13} className="mt-1 text-ok-fg" /> v1.2 diarsipkan dan bisa dikembalikan kapan saja
          </li>
          <li className="flex gap-2">
            <Fi name="check" size={13} className="mt-1 text-ok-fg" /> Penghitung koreksi dokter mulai dari 0 lagi
          </li>
        </ul>
      </ConfirmDialog>

      <ConfirmDialog
        open={ask === 'archive'}
        onClose={() => !busy && setAsk(null)}
        onConfirm={archive}
        busy={busy}
        icon="box"
        tone="warn"
        title="Arsipkan v1.3?"
        sub={better ? 'v1.3 lebih akurat, tetapi tidak akan dipakai. Anda masih bisa mengaktifkannya nanti dari Manajemen Model.' : 'v1.3 akan ditandai Ditolak karena akurasinya lebih rendah. Model aktif tetap v1.2.'}
        confirmLabel="Ya, arsipkan"
      />
      <Toast show={toast.show}>{toast.msg}</Toast>
    </>
  )
}

const fmt1 = (n: number) => n.toFixed(1).replace('.', ',')

function VersionTile({ label, version, acc, highlight }: { label: string; version: string; acc: number; highlight?: 'ok' | 'bad' }) {
  return (
    <div className={cx('min-w-[112px] rounded-[18px] bg-white px-4 py-3 text-center shadow-card', highlight === 'ok' && 'ring-2 ring-primary', highlight === 'bad' && 'ring-2 ring-abnormal-bar')}>
      <div className="text-[11.5px] font-semibold uppercase tracking-wider text-ink-3">{label}</div>
      <div className="text-[15px] font-bold text-ink">{version}</div>
      <div className={cx('text-[24px] font-bold leading-tight tracking-title', highlight === 'ok' ? 'text-primary' : highlight === 'bad' ? 'text-abnormal-strong' : 'text-ink')}>{fmtPct(acc)}</div>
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
