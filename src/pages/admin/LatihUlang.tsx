import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { PageHeader } from '../../components/ui/Card'
import { Fi } from '../../components/ui/Icon'
import { ConfirmDialog } from '../../components/ui/Overlay'
import { PipelineStrip } from '../../components/admin/ModelFlow'
import { cx } from '../../lib/cx'
import { useApp } from '../../context/AppContext'
import { AdminBadge } from './ManajemenModel'

const TOTAL = 30
const START = 16
const TICK = 850

// kurva contoh (persen / loss) per epoch, dengan sedikit "noise" deterministik
const wob = (e: number, k: number) => Math.sin(e * 1.7 + k) * 0.35
const trainAcc = (e: number) => 70 + 27.4 * (1 - Math.exp(-e / 4.2)) + wob(e, 1)
const valAcc = (e: number) => 68 + 28.3 * (1 - Math.exp(-e / 4.6)) + wob(e, 2.4)
const loss = (e: number) => 1.15 * Math.exp(-e / 5) + 0.09 + Math.abs(wob(e, 0.7)) * 0.04
const fmt = (n: number, d = 1) => n.toFixed(d).replace('.', ',')

export default function LatihUlang() {
  const nav = useNavigate()
  const { feedbackUsed } = useApp()
  const fb = feedbackUsed ?? 98
  const [epoch, setEpoch] = useState(START)
  const [cancelled, setCancelled] = useState(false)
  const [askCancel, setAskCancel] = useState(false)
  const done = epoch >= TOTAL
  const logRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (done || cancelled) return
    const t = window.setTimeout(() => setEpoch((e) => e + 1), TICK)
    return () => window.clearTimeout(t)
  }, [epoch, done, cancelled])

  const W = 640
  const H = 220
  const PAD = 46
  const x = (e: number) => PAD + ((e - 1) / (TOTAL - 1)) * (W - PAD - 12)
  const y = (a: number) => H - 22 - ((a - 66) / (100 - 66)) * (H - 40)
  const pts = (f: (e: number) => number) => Array.from({ length: epoch }, (_, i) => i + 1).map((e) => [x(e), y(f(e))] as const)
  const line = (p: readonly (readonly [number, number])[]) => p.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)},${b.toFixed(1)}`).join(' ')
  const tp = pts(trainAcc)
  const vp = pts(valAcc)
  const area = `${line(vp)} L${x(epoch).toFixed(1)},${H - 22} L${x(1).toFixed(1)},${H - 22} Z`

  const val = valAcc(epoch)
  const pct = Math.round((epoch / TOTAL) * 100)
  const remaining = Math.max(1, Math.round(((TOTAL - epoch) * 40) / 60))
  const state = cancelled ? 'Dibatalkan' : done ? 'Selesai' : 'Berjalan'

  const logs = useMemo(() => {
    const l: [string, string, 'info' | 'ok' | 'warn'][] = [
      ['14.02', `Data dimuat: ${(4049 + fb).toLocaleString('id-ID')} sel (4.049 + ${fb} koreksi)`, 'info'],
      ['14.03', 'Augmentasi selesai: 16.588 gambar latih', 'info'],
      ['14.05', 'Pelatihan dimulai · VGG-19 · SGD lr 0,0001', 'info'],
    ]
    for (let e = Math.max(1, epoch - 5); e <= epoch; e++) {
      const mins = 5 + Math.round(e * 0.9)
      l.push([`14.${String(mins).padStart(2, '0')}`, `Epoch ${String(e).padStart(2, '0')} · acc ${fmt(trainAcc(e))}% · val ${fmt(valAcc(e))}%`, 'info'])
    }
    if (done) l.push(['14.33', 'Pelatihan selesai. Menguji pada 810 sel test set…', 'ok'], ['14.34', 'Uji selesai · akurasi 96,4%', 'ok'])
    if (cancelled) l.push(['—', 'Pelatihan dibatalkan oleh admin.', 'warn'])
    return l
  }, [epoch, done, cancelled, fb])

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' })
  }, [logs])

  const metrics = [
    { icon: 'chart-line-up', label: 'Akurasi latih', value: `${fmt(trainAcc(epoch))}%`, tone: 'text-primary' },
    { icon: 'chart-histogram', label: 'Akurasi validasi', value: `${fmt(val)}%`, tone: 'text-abnormal-strong' },
    { icon: 'arrow-trend-down', label: 'Loss', value: fmt(loss(epoch), 3), tone: 'text-ink' },
    { icon: 'stopwatch', label: 'Sisa waktu', value: done || cancelled ? '—' : `± ${remaining} mnt`, tone: 'text-ink' },
  ]

  return (
    <>
      <PageHeader title="Latih Ulang Model" badge={<AdminBadge />} sub="Membuat versi baru v1.3 dari data SIPaKMeD dan koreksi dokter." />
      <PipelineStrip current={done ? 3 : 2} />

      {/* ===== Hero progres ===== */}
      <section className="relative overflow-hidden rounded-card bg-[linear-gradient(135deg,#0F172A,#1E293B_55%,#172A8F)] p-6 text-white shadow-card">
        <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full bg-primary/40 blur-3xl" />
        {!done && !cancelled && <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(110deg,transparent_30%,rgba(255,255,255,.06)_50%,transparent_70%)] bg-[length:250%_100%] animate-shimmer" />}
        <div className="relative grid items-center gap-6 lg:grid-cols-[auto_1fr]">
          <ProgressRing pct={pct} epoch={epoch} state={state} />
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <span
                className={cx(
                  'inline-flex items-center gap-2 rounded-pill px-3 py-1 text-[12.5px] font-semibold',
                  cancelled ? 'bg-white/10 text-white/70' : done ? 'bg-lime text-ink' : 'bg-white/10 text-white',
                )}
              >
                {!done && !cancelled && (
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-lime opacity-75" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-lime" />
                  </span>
                )}
                {done && <Fi name="check" size={11} />}
                {state}
              </span>
              <span className="text-[13px] text-white/60">Job train-v1.3 · dimulai 14.05</span>
            </div>
            <h2 className="mt-2 text-[26px] font-semibold tracking-title">
              {cancelled ? 'Pelatihan dihentikan' : done ? 'Model v1.3 selesai dilatih' : 'Model v1.3 sedang belajar…'}
            </h2>
            {/* bar epoch tersegmentasi */}
            <div className="mt-4 flex gap-[3px]">
              {Array.from({ length: TOTAL }, (_, i) => (
                <span
                  key={i}
                  className={cx(
                    'h-2.5 flex-1 rounded-[3px] transition-colors duration-500',
                    i < epoch ? (cancelled ? 'bg-white/40' : 'bg-lime') : 'bg-white/10',
                    i === epoch - 1 && !done && !cancelled && 'animate-pulse',
                  )}
                />
              ))}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2.5 md:grid-cols-4">
              {metrics.map((m) => (
                <div key={m.label} className="rounded-[16px] bg-white/[.07] px-3.5 py-3 ring-1 ring-white/10">
                  <div className="flex items-center gap-1.5 text-[12px] text-white/60">
                    <Fi name={m.icon} size={12} /> {m.label}
                  </div>
                  <div key={m.value} className="mt-0.5 animate-[fade-up_.3s_ease_both] text-[19px] font-bold tabular-nums">
                    {m.value}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {done && (
        <div className="mt-5 flex animate-[fade-up_.4s_ease_both] flex-wrap items-center justify-between gap-4 rounded-card border border-[#D9F08A] bg-lime-soft p-5">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-[14px] bg-lime text-ink">
              <Fi name="badge-check" size={19} />
            </span>
            <div>
              <div className="font-semibold text-ink">Pelatihan & uji selesai</div>
              <div className="text-[14px] text-lime-ink">Bandingkan hasilnya dengan model aktif sebelum memutuskan aktivasi.</div>
            </div>
          </div>
          <Button className="h-12 gap-2" onClick={() => nav('/admin/model/hasil-uji')}>
            Lihat hasil uji <Fi name="arrow-small-right" size={16} />
          </Button>
        </div>
      )}

      <div className="mt-5 grid items-stretch gap-5 xl:grid-cols-[1fr_380px]">
        {/* ===== Grafik ===== */}
        <section className="card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="card-title">Kurva akurasi per epoch</h2>
              <div className="text-[13px] text-ink-3">Diperbarui langsung setiap epoch selesai</div>
            </div>
            <div className="flex gap-4 text-[13px] text-ink-2">
              <span className="flex items-center gap-1.5">
                <span className="h-[3px] w-4 rounded bg-primary" /> Latih
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-[3px] w-4 rounded bg-abnormal-bar" /> Validasi
              </span>
            </div>
          </div>
          <div className="mt-4 rounded-[18px] bg-surface p-3">
            <svg viewBox={`0 0 ${W} ${H}`} className="h-[240px] w-full" role="img" aria-label="Grafik akurasi per epoch">
              <defs>
                <linearGradient id="valArea" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#EA580C" stopOpacity=".22" />
                  <stop offset="100%" stopColor="#EA580C" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[70, 80, 90, 100].map((v) => (
                <g key={v}>
                  <line x1={PAD} x2={W - 8} y1={y(v)} y2={y(v)} stroke="#E5E7EB" strokeDasharray="4 4" />
                  <text x={PAD - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#94A3B8">
                    {v}%
                  </text>
                </g>
              ))}
              {[1, 10, 20, 30].map((e) => (
                <text key={e} x={x(e)} y={H - 4} textAnchor="middle" fontSize="11" fill="#94A3B8">
                  {e}
                </text>
              ))}
              <path d={area} fill="url(#valArea)" className="transition-all duration-500" />
              <path d={line(tp)} fill="none" stroke="#2F5BEA" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
              <path d={line(vp)} fill="none" stroke="#EA580C" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
              {/* titik terakhir berdenyut */}
              {[tp[tp.length - 1], vp[vp.length - 1]].map(([cx_, cy], i) => (
                <g key={i}>
                  {!done && !cancelled && (
                    <circle cx={cx_} cy={cy} r="9" fill={i ? '#EA580C' : '#2F5BEA'} opacity=".25">
                      <animate attributeName="r" values="5;12;5" dur="1.4s" repeatCount="indefinite" />
                      <animate attributeName="opacity" values=".35;0;.35" dur="1.4s" repeatCount="indefinite" />
                    </circle>
                  )}
                  <circle cx={cx_} cy={cy} r="4.5" fill="#fff" stroke={i ? '#EA580C' : '#2F5BEA'} strokeWidth="2.5" />
                </g>
              ))}
              {!done && !cancelled && <line x1={x(epoch)} x2={x(epoch)} y1={14} y2={H - 22} stroke="#0F172A" strokeOpacity=".15" strokeDasharray="3 3" />}
            </svg>
          </div>
          <div className="mt-3 flex flex-wrap justify-between gap-2 text-[13px] text-ink-3">
            <span>Sumbu X: epoch · Sumbu Y: akurasi</span>
            <span className="font-semibold text-ink-2">
              Epoch {epoch} · validasi {fmt(val)}%
            </span>
          </div>
        </section>

        {/* ===== Log ===== */}
        <section className="flex flex-col overflow-hidden rounded-card bg-ink shadow-card">
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
            <div className="flex items-center gap-2 text-[14px] font-semibold text-white">
              <Fi name="terminal" size={14} className="text-lime" /> Log pelatihan
            </div>
            <div className="flex gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#F87171]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#FBBF24]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#4ADE80]" />
            </div>
          </div>
          <div ref={logRef} className="h-[240px] flex-1 space-y-1.5 overflow-y-auto px-5 py-4 font-mono text-[12.5px] leading-relaxed">
            {logs.map(([t, m, k], i) => (
              <div key={`${i}-${m}`} className="animate-[fade-up_.3s_ease_both]">
                <span className="text-white/35">{t} </span>
                <span className={k === 'ok' ? 'text-lime' : k === 'warn' ? 'text-[#FCA5A5]' : 'text-white/85'}>{m}</span>
              </div>
            ))}
            {!done && !cancelled && <span className="inline-block h-4 w-2 animate-pulse bg-lime align-middle" />}
          </div>
        </section>
      </div>

      <div className="mt-5 grid items-start gap-5 xl:grid-cols-[1fr_380px]">
        <section className="card p-6">
          <h2 className="card-title">Konfigurasi</h2>
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {[
              ['database', 'Data dasar', 'SIPaKMeD · 4.049 sel'],
              ['comment-medical', 'Data feedback', `${fb} koreksi dokter`],
              ['brain', 'Arsitektur', 'CNN VGG-19'],
              ['expand', 'Ukuran input', '80 × 80 px'],
              ['refresh', 'Augmentasi', 'Flip horizontal & vertikal'],
              ['settings-sliders', 'Optimizer', 'SGD · lr 0,0001 · batch 50'],
            ].map(([ic, k, v]) => (
              <div key={k} className="flex items-center gap-3 rounded-[16px] bg-surface px-3.5 py-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[11px] bg-white text-primary">
                  <Fi name={ic} size={15} />
                </span>
                <div className="min-w-0">
                  <div className="text-[12px] text-ink-3">{k}</div>
                  <div className="truncate text-[13.5px] font-semibold">{v}</div>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-4 flex gap-2 text-[13px] text-ink-3">
            <Fi name="lock" size={13} className="mt-0.5" /> Test set tetap (810 sel) tidak pernah dipakai untuk latihan, jadi perbandingan dengan v1.2 adil.
          </p>
        </section>

        <section className="card flex flex-col gap-3 p-6">
          <h2 className="card-title">Aksi</h2>
          <Button className="h-12 w-full gap-2" disabled={!done} onClick={() => nav('/admin/model/hasil-uji')}>
            <Fi name="chart-histogram" size={15} /> {done ? 'Lihat hasil uji' : 'Hasil uji tersedia setelah selesai'}
          </Button>
          <Button variant="outline-danger" className="h-12 w-full gap-2" disabled={done || cancelled} onClick={() => setAskCancel(true)}>
            <Fi name="stop-circle" size={15} /> Batalkan pelatihan
          </Button>
          <p className="text-[12.5px] text-ink-3">Model aktif (v1.2) tetap dipakai dokter selama pelatihan berjalan.</p>
        </section>
      </div>

      <ConfirmDialog
        open={askCancel}
        onClose={() => setAskCancel(false)}
        onConfirm={() => {
          setAskCancel(false)
          setCancelled(true)
          setTimeout(() => nav('/admin/model'), 1400)
        }}
        tone="danger"
        icon="stop-circle"
        confirmVariant="danger"
        title="Batalkan pelatihan?"
        sub={`Progres epoch ${epoch} dari ${TOTAL} akan hilang dan harus diulang dari awal. Model aktif tidak berubah.`}
        confirmLabel="Ya, batalkan"
        cancelLabel="Lanjutkan pelatihan"
      />
    </>
  )
}

function ProgressRing({ pct, epoch, state }: { pct: number; epoch: number; state: string }) {
  const r = 62
  const c = 2 * Math.PI * r
  return (
    <div className="relative grid h-[156px] w-[156px] place-items-center">
      <svg viewBox="0 0 156 156" className={cx('absolute inset-0 -rotate-90')}>
        <circle cx="78" cy="78" r={r} fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="12" />
        <circle
          cx="78"
          cy="78"
          r={r}
          fill="none"
          stroke={state === 'Dibatalkan' ? 'rgba(255,255,255,.4)' : '#C6F135'}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          className="transition-[stroke-dashoffset] duration-700 ease-out"
        />
      </svg>
      {state === 'Berjalan' && <span className="absolute inset-3 animate-spin-slow rounded-full border-2 border-dashed border-white/15" />}
      <div className="text-center">
        <div className={cx('font-bold leading-none tabular-nums', pct >= 100 ? 'text-[28px]' : 'text-[32px]')}>{pct}%</div>
        <div className="mt-1 text-[12px] text-white/60">
          epoch {epoch}/{TOTAL}
        </div>
      </div>
    </div>
  )
}
