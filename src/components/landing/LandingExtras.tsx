import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../../lib/cx'
import { cells, img, jenis } from '../../lib/images'
import { Fi } from '../ui/Icon'

/* ------------------------------------------------------------------ */
/* Animasi pembuka (sekali per sesi browser)                           */
/* ------------------------------------------------------------------ */
const INTRO_KEY = 'papscan.introSeen'

export function Intro() {
  const [phase, setPhase] = useState<'show' | 'leave' | 'gone'>(() => (sessionStorage.getItem(INTRO_KEY) ? 'gone' : 'show'))

  useEffect(() => {
    if (phase !== 'show') return
    document.body.style.overflow = 'hidden'
    const t1 = window.setTimeout(() => setPhase('leave'), 2600)
    return () => window.clearTimeout(t1)
  }, [phase])

  useEffect(() => {
    if (phase !== 'leave') return
    sessionStorage.setItem(INTRO_KEY, '1')
    document.body.style.overflow = ''
    const t = window.setTimeout(() => setPhase('gone'), 800)
    return () => window.clearTimeout(t)
  }, [phase])

  if (phase === 'gone') return null

  const boxes = [
    { x: 38, y: 47, d: 900 },
    { x: 62, y: 30, d: 1150 },
    { x: 55, y: 70, d: 1400 },
  ]

  return createPortal(
    <div
      className={cx(
        'fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-[#0E1A5E] transition-[transform,border-radius] duration-700 ease-[cubic-bezier(.7,0,.2,1)]',
        phase === 'leave' && '-translate-y-full rounded-b-[48px]',
      )}
      onClick={() => setPhase('leave')}
      role="presentation"
    >
      {/* latar: pendar & partikel sel */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-1/2 h-[720px] w-[720px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(47,91,234,.55),transparent_65%)]" />
        {[cells.koilo, cells.superficial, cells.dysk, cells.parabasal, cells.meta, jenis.koilocytotic.thumb].map((c, i) => (
          <img
            key={i}
            src={c}
            alt=""
            className="absolute h-14 w-14 animate-float rounded-full object-cover opacity-0 ring-2 ring-white/20"
            style={{
              left: `${[12, 80, 22, 70, 8, 88][i]}%`,
              top: `${[22, 18, 74, 78, 50, 52][i]}%`,
              animation: `intro-fade .6s ${0.15 * i + 0.2}s ease-out forwards, float ${4 + i}s ${i * 0.3}s ease-in-out infinite`,
            }}
          />
        ))}
      </div>

      {/* lensa mikroskop dengan garis pemindai */}
      <div className="relative h-[230px] w-[230px] animate-[intro-zoom_.9s_cubic-bezier(.2,.9,.3,1.2)_both] overflow-hidden rounded-full border-[6px] border-white/90 shadow-[0_0_0_14px_rgba(255,255,255,.08),0_30px_80px_-20px_rgba(0,0,0,.6)]">
        <img src={img.smear001} alt="" className="h-full w-full scale-125 object-cover" />
        <div className="absolute inset-0 bg-[#0E1A5E]/15" />
        <div className="absolute inset-x-0 h-[3px] animate-[intro-scan_1.6s_.35s_ease-in-out_both] bg-lime shadow-[0_0_18px_4px_rgba(198,241,53,.75)]" />
        {boxes.map((b, i) => (
          <span
            key={i}
            className="absolute h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-[4px] border-2 border-lime opacity-0"
            style={{ left: `${b.x}%`, top: `${b.y}%`, animation: `intro-pop .35s ${b.d}ms cubic-bezier(.2,.9,.3,1.4) forwards` }}
          />
        ))}
      </div>

      <div className="relative mt-9 flex items-center gap-3">
        <span className="flex gap-1.5">
          {['bg-primary', 'bg-[#4F7BFF]', 'bg-lime'].map((c, i) => (
            <span key={c} className={cx('h-3.5 w-3.5 rounded-full opacity-0', c)} style={{ animation: `intro-dot .4s ${1.1 + i * 0.12}s cubic-bezier(.2,.9,.3,1.6) forwards` }} />
          ))}
        </span>
        <span className="overflow-hidden">
          <span className="block translate-y-full text-[40px] font-bold tracking-[-0.03em] text-white" style={{ animation: 'intro-up .6s 1.3s cubic-bezier(.2,.8,.2,1) forwards' }}>
            Pap<span className="text-lime">Scan</span>
          </span>
        </span>
      </div>
      <p className="relative mt-2 text-[15px] text-white/70 opacity-0" style={{ animation: 'intro-fade .6s 1.6s ease-out forwards' }}>
        Membaca sel serviks, dengan alasan yang jelas.
      </p>
      <div className="relative mt-8 h-1 w-44 overflow-hidden rounded-pill bg-white/15">
        <div className="h-full origin-left rounded-pill bg-lime" style={{ animation: 'countdown 2.4s ease-in-out both' }} />
      </div>
      <span className="absolute bottom-6 text-[12px] text-white/40">Klik untuk melewati</span>
    </div>,
    document.body,
  )
}

/* ------------------------------------------------------------------ */
/* Muncul saat discroll                                                */
/* ------------------------------------------------------------------ */
export function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setShown(true)
          io.disconnect()
        }
      },
      { rootMargin: '0px 0px -12% 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <div
      ref={ref}
      className={cx('transition-[opacity,transform] duration-700 ease-[cubic-bezier(.2,.7,.2,1)]', shown ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0', className)}
      style={{ transitionDelay: `${delay}ms` }}
    >
      {children}
    </div>
  )
}

function useInView<T extends HTMLElement>(margin = '-15%') {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setInView(true), { rootMargin: `0px 0px ${margin} 0px` })
    io.observe(el)
    return () => io.disconnect()
  }, [margin])
  return [ref, inView] as const
}

/* ------------------------------------------------------------------ */
/* Fitur: daftar + tangkapan layar aplikasi yang berganti otomatis     */
/* ------------------------------------------------------------------ */
export interface Feature {
  icon: string
  tone: string
  title: string
  desc: string
  points: string[]
  shot: string
}

const ROTATE_MS = 6000

export function FeatureShowcase({ items }: { items: Feature[] }) {
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)
  const [ref, inView] = useInView<HTMLDivElement>('-25%')

  useEffect(() => {
    if (paused || !inView) return
    const t = window.setTimeout(() => setI((x) => (x + 1) % items.length), ROTATE_MS)
    return () => window.clearTimeout(t)
  }, [i, paused, inView, items.length])

  return (
    <div ref={ref} className="mt-10 grid items-center gap-8 lg:grid-cols-[400px_1fr]" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <ul className="space-y-2.5" role="tablist" aria-label="Fitur PapScan">
        {items.map((f, k) => {
          const on = k === i
          return (
            <li key={f.title}>
              <button
                role="tab"
                aria-selected={on}
                onClick={() => setI(k)}
                className={cx(
                  'relative w-full overflow-hidden rounded-[22px] border p-5 text-left transition-all duration-300',
                  on ? 'border-transparent bg-white shadow-[0_16px_40px_-18px_rgba(15,23,42,.35)]' : 'border-transparent bg-surface hover:bg-white',
                )}
              >
                <div className="flex items-center gap-4">
                  <span className={cx('grid h-12 w-12 shrink-0 place-items-center rounded-[14px] transition-transform duration-300', f.tone, on && 'scale-110')}>
                    <Fi name={f.icon} size={20} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] font-semibold text-ink">{f.title}</span>
                    {!on && <span className="block truncate text-[13px] text-ink-3">{f.desc}</span>}
                  </span>
                  <Fi name="angle-small-right" size={18} className={cx('text-ink-4 transition-transform', on && 'rotate-90 text-primary')} />
                </div>
                <div className={cx('grid transition-[grid-template-rows,opacity] duration-500', on ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
                  <div className="overflow-hidden">
                    <p className="mt-3 text-[14px] leading-relaxed text-ink-2">{f.desc}</p>
                    <ul className="mt-3 space-y-1.5">
                      {f.points.map((p) => (
                        <li key={p} className="flex items-center gap-2 text-[13px] text-ink">
                          <span className="grid h-4 w-4 place-items-center rounded-full bg-lime text-ink">
                            <Fi name="check" size={8} />
                          </span>
                          {p}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                {on && (
                  <span className="absolute inset-x-5 bottom-0 h-[3px] overflow-hidden rounded-pill bg-[#EEF0F4]">
                    <span
                      key={`${i}-${paused}-${inView}`}
                      className="block h-full origin-left bg-primary"
                      style={{ animation: paused || !inView ? 'none' : `countdown ${ROTATE_MS}ms linear both`, transform: paused || !inView ? 'scaleX(0)' : undefined }}
                    />
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>

      <div className="relative">
        <div className="pointer-events-none absolute -inset-6 rounded-[40px] bg-[radial-gradient(circle_at_30%_20%,rgba(47,91,234,.14),transparent_60%),radial-gradient(circle_at_80%_90%,rgba(198,241,53,.25),transparent_55%)]" />
        <div className="relative aspect-[1208/696] overflow-hidden">
          {items.map((f, k) => (
            <img
              key={f.shot}
              src={f.shot}
              alt={`Tampilan aplikasi: ${f.title}`}
              className={cx(
                'absolute inset-0 h-full w-full object-contain transition-all duration-700 ease-[cubic-bezier(.2,.7,.2,1)]',
                k === i ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-4 scale-[.97] opacity-0',
              )}
              draggable={false}
            />
          ))}
        </div>
        <div className="relative mt-3 flex justify-center gap-1.5">
          {items.map((f, k) => (
            <button key={f.title} aria-label={f.title} onClick={() => setI(k)} className={cx('h-2 rounded-pill transition-all', k === i ? 'w-7 bg-primary' : 'w-2 bg-[#CBD5E1] hover:bg-ink-4')} />
          ))}
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Ilustrasi 4 langkah pelatihan                                       */
/* ------------------------------------------------------------------ */
const thumbs = [jenis.superficial.thumb, jenis.parabasal.thumb, jenis.metaplastic.thumb, jenis.koilocytotic.thumb, jenis.dyskeratotic.thumb]

function IlluData({ on }: { on: boolean }) {
  return (
    <div className="relative grid h-full grid-cols-4 gap-1.5 p-3">
      {Array.from({ length: 12 }, (_, k) => (
        <img
          key={k}
          src={thumbs[k % 5]}
          alt=""
          className={cx('aspect-square w-full rounded-[8px] object-cover transition-all duration-500', on ? 'scale-100 opacity-100' : 'scale-50 opacity-0')}
          style={{ transitionDelay: `${k * 50}ms` }}
        />
      ))}
      <span className="absolute bottom-2 right-2 rounded-pill bg-ink/80 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur">4.049 sel</span>
    </div>
  )
}

function IlluPrep({ on }: { on: boolean }) {
  return (
    <div className="flex h-full items-center justify-center gap-3 p-3">
      <img src={jenis.koilocytotic.thumb} alt="" className="h-[86px] w-[86px] rounded-[12px] object-cover" />
      <Fi name="arrow-small-right" size={20} className={cx('text-primary transition-transform duration-700', on && 'translate-x-1')} />
      <div className="relative">
        <img src={jenis.koilocytotic.thumb} alt="" className={cx('h-[64px] w-[64px] rounded-[8px] object-cover transition-all duration-700', on ? 'scale-100' : 'scale-125')} style={{ imageRendering: 'pixelated' }} />
        <span
          className="pointer-events-none absolute inset-0 rounded-[8px]"
          style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.35) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.35) 1px,transparent 1px)', backgroundSize: '8px 8px' }}
        />
        <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-pill bg-primary px-2 py-0.5 text-[10px] font-semibold text-white">224×224</span>
      </div>
      <div className="flex flex-col gap-1.5">
        {['rotate-0', '-scale-x-100', '-scale-y-100'].map((t, k) => (
          <img
            key={t}
            src={jenis.koilocytotic.thumb}
            alt=""
            className={cx('h-7 w-7 rounded-[6px] object-cover transition-all duration-500', t, on ? 'opacity-100' : 'opacity-0')}
            style={{ transitionDelay: `${300 + k * 120}ms` }}
          />
        ))}
      </div>
    </div>
  )
}

function IlluTrain({ on }: { on: boolean }) {
  const cols = [3, 5, 5, 5]
  const W = 220
  const H = 120
  const pts = cols.map((n, ci) => Array.from({ length: n }, (_, k) => ({ x: 20 + ci * ((W - 40) / (cols.length - 1)), y: ((k + 1) * H) / (n + 1) })))
  const edges: [number, number, number, number][] = []
  pts.slice(0, -1).forEach((col, ci) => col.forEach((a) => pts[ci + 1].forEach((b) => edges.push([a.x, a.y, b.x, b.y]))))
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full p-2">
      {edges.map(([x1, y1, x2, y2], k) => (
        <line key={k} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#C7D2FE" strokeWidth="0.8" />
      ))}
      {on &&
        edges
          .filter((_, k) => k % 4 === 0)
          .map(([x1, y1, x2, y2], k) => (
            <circle key={`p${k}`} r="2" fill="#2F5BEA">
              <animate attributeName="cx" values={`${x1};${x2}`} dur="1.6s" begin={`${(k % 7) * 0.2}s`} repeatCount="indefinite" />
              <animate attributeName="cy" values={`${y1};${y2}`} dur="1.6s" begin={`${(k % 7) * 0.2}s`} repeatCount="indefinite" />
            </circle>
          ))}
      {pts.flat().map((p, k) => (
        <circle key={`n${k}`} cx={p.x} cy={p.y} r="5.5" fill={k >= pts.flat().length - 5 ? '#C6F135' : '#2F5BEA'} stroke="#fff" strokeWidth="2" />
      ))}
    </svg>
  )
}

function IlluTest({ on }: { on: boolean }) {
  const wrong = new Set([5, 17, 26])
  return (
    <div className="relative grid h-full grid-cols-8 content-center gap-1 p-3">
      {Array.from({ length: 32 }, (_, k) => (
        <span
          key={k}
          className={cx(
            'grid aspect-square place-items-center rounded-[5px] text-white transition-all duration-300',
            on ? (wrong.has(k) ? 'bg-abnormal-bar' : 'bg-[#16A34A]') : 'bg-[#E2E8F0]',
          )}
          style={{ transitionDelay: `${k * 35}ms` }}
        >
          <Fi name={wrong.has(k) ? 'cross-small' : 'check'} size={8} className={on ? 'opacity-100' : 'opacity-0'} />
        </span>
      ))}
      <span className="absolute bottom-2 right-2 rounded-pill bg-ink/80 px-2 py-0.5 text-[11px] font-semibold text-lime backdrop-blur">96,0% benar</span>
    </div>
  )
}

const TRAIN = [
  { t: 'Kumpulkan data', icon: 'database', d: '4.049 gambar sel tunggal dari SIPaKMeD, masing-masing sudah diberi label oleh ahli sitologi.', Illu: IlluData },
  { t: 'Siapkan gambar', icon: 'expand', d: 'Setiap sel dijadikan persegi dan diubah ke 224×224 piksel, lalu diperbanyak dengan augmentasi (flip, rotasi, variasi warna).', Illu: IlluPrep },
  { t: 'Latih model CNN', icon: 'brain', d: 'Model melihat data latih berulang kali dan menyesuaikan bobotnya setiap kali salah menebak.', Illu: IlluTrain },
  { t: 'Uji dengan data baru', icon: 'badge-check', d: 'Model diuji dengan 810 sel yang tidak pernah dilihatnya. Hasil inilah yang dilaporkan sebagai akurasi.', Illu: IlluTest },
]

export function TrainingVisual() {
  const [ref, inView] = useInView<HTMLDivElement>('-20%')
  return (
    <div ref={ref} className="relative mt-9 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {/* garis penghubung */}
      <span className="pointer-events-none absolute left-[12%] right-[12%] top-[86px] hidden h-[2px] bg-[#E2E8F0] lg:block">
        <span className={cx('block h-full origin-left bg-primary transition-transform duration-[1600ms] ease-out', inView ? 'scale-x-100' : 'scale-x-0')} />
      </span>
      {TRAIN.map(({ t, d, icon, Illu }, k) => (
        <div
          key={t}
          className={cx('relative rounded-card bg-surface p-2.5 pb-5 transition-all duration-700', inView ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0')}
          style={{ transitionDelay: `${k * 150}ms` }}
        >
          <div className="relative h-[150px] overflow-hidden rounded-[18px] bg-white shadow-card">
            <Illu on={inView} />
          </div>
          <div className="px-2.5">
            <div className="mt-4 flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-primary text-[13px] font-bold text-white">{k + 1}</span>
              <span className="grid h-8 w-8 place-items-center rounded-full bg-primary-soft text-primary">
                <Fi name={icon} size={14} />
              </span>
            </div>
            <h3 className="mt-3 text-[18px] font-semibold text-ink">{t}</h3>
            <p className="mt-1.5 text-[14px] leading-relaxed text-ink-2">{d}</p>
          </div>
        </div>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Siklus belajar dari dokter (orbit berputar)                         */
/* ------------------------------------------------------------------ */
const CYCLE = [
  { icon: 'pencil', t: 'Dokter mengoreksi', d: 'Masuk dataset feedback' },
  { icon: 'database', t: 'Terkumpul 100 koreksi', d: 'Admin latih ulang' },
  { icon: 'badge-check', t: 'Diuji 810 sel', d: 'Test set yang sama' },
  { icon: 'rocket-lunch', t: 'Aktif bila lebih akurat', d: 'Versi lama disimpan' },
]

export function LearningCycle() {
  const [k, setK] = useState(0)
  const [ref, inView] = useInView<HTMLDivElement>()
  useEffect(() => {
    if (!inView) return
    const t = window.setInterval(() => setK((x) => (x + 1) % 4), 1800)
    return () => window.clearInterval(t)
  }, [inView])
  const pos = ['left-1/2 top-0 -translate-x-1/2', 'right-0 top-1/2 -translate-y-1/2', 'bottom-0 left-1/2 -translate-x-1/2', 'left-0 top-1/2 -translate-y-1/2']
  return (
    <div ref={ref} className="relative mx-auto mt-4 h-[330px] w-full max-w-[440px]">
      {/* orbit */}
      <div className="absolute inset-[52px] rounded-full border-2 border-dashed border-[#B5D65A]" />
      <div className="absolute inset-[52px] animate-spin-slow rounded-full">
        <span className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full bg-lime-ink shadow-[0_0_0_4px_rgba(198,241,53,.5)]" />
      </div>
      {/* pusat */}
      <div className="absolute left-1/2 top-1/2 grid h-[92px] w-[92px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-lime text-ink shadow-[0_12px_30px_-10px_rgba(63,91,6,.6)]">
        <div className="text-center leading-tight">
          <Fi name="refresh" size={22} className="animate-spin-slow" />
          <div className="mt-1 text-[11px] font-bold">Model v1.2</div>
        </div>
      </div>
      {CYCLE.map((c, i) => {
        const on = i === k
        return (
          <div
            key={c.t}
            className={cx(
              'absolute w-[158px] rounded-[18px] bg-white p-3 transition-all duration-500',
              pos[i],
              on ? 'scale-105 shadow-[0_14px_30px_-14px_rgba(63,91,6,.55)] ring-2 ring-lime' : 'shadow-card',
            )}
          >
            <div className="flex items-center gap-2">
              <span className={cx('grid h-7 w-7 shrink-0 place-items-center rounded-full text-[12px] font-bold transition-colors', on ? 'bg-ink text-lime' : 'bg-lime text-ink')}>
                <Fi name={c.icon} size={12} />
              </span>
              <span className="text-[13px] font-semibold leading-tight text-ink">{c.t}</span>
            </div>
            <div className="mt-1 pl-9 text-[12px] leading-snug text-lime-ink">{c.d}</div>
          </div>
        )
      })}
    </div>
  )
}
