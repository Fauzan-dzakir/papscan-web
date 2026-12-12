import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { cx } from '../../lib/cx'
import { Fi } from '../ui/Icon'
import { Button } from '../ui/Button'

interface Step {
  target?: string
  icon: string
  title: string
  body: string
  points?: string[]
}

const STEPS: Step[] = [
  {
    icon: 'hand-wave',
    title: 'Selamat datang di PapScan',
    body: 'PapScan membantu Anda membaca gambar pap smear: model CNN menebak jenis tiap sel, lalu Anda yang memverifikasi. Tur singkat ini menunjukkan menu-menu utama.',
    points: ['± 1 menit', 'Bisa dibuka lagi kapan saja lewat tombol Panduan'],
  },
  { target: 'nav-dashboard', icon: 'apps', title: 'Dashboard', body: 'Ringkasan bulan ini: jumlah pemeriksaan, hasil abnormal, dan sel yang perlu Anda tinjau ulang.' },
  {
    target: 'nav-periksa',
    icon: 'microscope',
    title: 'Pemeriksaan Baru',
    body: 'Mulai pemeriksaan dalam 4 langkah:',
    points: ['Pilih pasien terdaftar atau tambah pasien baru', 'Upload foto lapang pandang', 'Pilih sel: deteksi otomatis, lalu tambah atau rapikan kotaknya', 'Baca hasil, lalu setujui atau koreksi tiap sel'],
  },
  { target: 'nav-pasien', icon: 'users', title: 'Pasien', body: 'Data pasien dan seluruh riwayat pap smear masing-masing. Cari berdasarkan nama atau nomor rekam medis.' },
  { target: 'nav-riwayat', icon: 'time-past', title: 'Riwayat Pemeriksaan', body: 'Semua hasil yang tersimpan beserta status verifikasinya. Laporan bisa dicetak atau diunduh sebagai PDF dari sini.' },
  {
    target: 'nav-review',
    icon: 'list-check',
    title: 'Review & Evaluasi',
    body: 'Angka kuning menunjukkan pemeriksaan yang menunggu Anda. Sel dengan keyakinan model rendah selalu masuk ke sini.',
    points: ['Koreksi Anda otomatis masuk dataset feedback untuk melatih ulang model'],
  },
  { target: 'nav-profil', icon: 'settings', title: 'Profil & pengaturan', body: 'Ubah data profil, password, dan preferensi tampilan (misalnya heatmap bawaan). Tombol di sebelahnya untuk keluar.' },
  { target: 'nav-tutorial', icon: 'interrogation', title: 'Butuh panduan lagi?', body: 'Klik tombol ini kapan saja untuk mengulang tur.' },
]

type Rect = { top: number; left: number; width: number; height: number }

export function Tutorial() {
  const { tutorialOpen, closeTutorial, tutorialSeen, startTutorial, resetExam } = useApp()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [i, setI] = useState(0)
  const [rect, setRect] = useState<Rect | null>(null)
  const [done, setDone] = useState(false)

  // otomatis muncul pada login pertama dokter
  useEffect(() => {
    if (!tutorialSeen) {
      const t = window.setTimeout(startTutorial, 700)
      return () => window.clearTimeout(t)
    }
  }, [tutorialSeen, startTutorial])

  useEffect(() => {
    if (tutorialOpen) {
      setI(0)
      setDone(false)
    }
  }, [tutorialOpen])

  const step = STEPS[i]

  const measure = useCallback(() => {
    if (!step?.target) return setRect(null)
    const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`)
    const r = el?.getBoundingClientRect()
    if (!r || r.width === 0) return setRect(null)
    setRect({ top: r.top - 6, left: r.left - 6, width: r.width + 12, height: r.height + 12 })
  }, [step])

  useLayoutEffect(() => {
    if (!tutorialOpen) return
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [tutorialOpen, measure])

  useEffect(() => {
    if (!tutorialOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeTutorial()
      if (e.key === 'ArrowRight') next()
      if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1))
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  if (!tutorialOpen) return null

  const next = () => (i < STEPS.length - 1 ? setI(i + 1) : setDone(true))
  const first = user?.name.replace(/^dr\.\s*/, '').split(' ')[0] ?? 'Dokter'

  // posisi kartu: di kanan target (sidebar) atau di tengah layar
  const cardW = 360
  const pos = rect
    ? {
        left: Math.min(rect.left + rect.width + 18, window.innerWidth - cardW - 16),
        top: Math.max(16, Math.min(rect.top + rect.height / 2 - 110, window.innerHeight - 300)),
      }
    : null

  return createPortal(
    <div className="fixed inset-0 z-[90]" role="dialog" aria-modal="true" aria-label="Panduan PapScan">
      {/* lapisan gelap dengan lubang sorot */}
      {rect && !done ? (
        <div
          className="pointer-events-none absolute rounded-[18px] ring-2 ring-lime transition-all duration-500 ease-[cubic-bezier(.3,1.2,.4,1)]"
          style={{ ...rect, boxShadow: '0 0 0 9999px rgba(15,23,42,.55)' }}
        >
          <span className="absolute inset-0 animate-pulse-ring rounded-[18px]" />
        </div>
      ) : (
        <div className="absolute inset-0 animate-fade-in bg-ink/55 backdrop-blur-[2px]" />
      )}
      <div className="absolute inset-0" onClick={(e) => e.stopPropagation()} />

      {done ? (
        <div className="absolute left-1/2 top-1/2 w-[min(440px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 animate-rise rounded-panel bg-white p-8 text-center shadow-[0_24px_64px_-16px_rgba(15,23,42,.45)]">
          <span className="mx-auto grid h-16 w-16 animate-pop-in place-items-center rounded-full bg-lime text-ink">
            <Fi name="rocket-lunch" size={26} />
          </span>
          <h2 className="mt-5 text-[22px] font-semibold tracking-title">Siap, dr. {first}!</h2>
          <p className="mt-2 text-[14px] leading-relaxed text-ink-2">Anda sudah mengenal semua menu. Coba mulai pemeriksaan pertama Anda sekarang.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <Button variant="outline" onClick={closeTutorial}>
              Nanti saja
            </Button>
            <Button
              onClick={() => {
                closeTutorial()
                resetExam()
                navigate('/dokter/pemeriksaan-baru')
              }}
            >
              <Fi name="microscope" /> Mulai pemeriksaan
            </Button>
          </div>
        </div>
      ) : (
        <div
          key={i}
          className={cx(
            'absolute animate-rise rounded-[26px] bg-white p-6 shadow-[0_24px_64px_-16px_rgba(15,23,42,.45)]',
            !pos && 'left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2',
          )}
          style={pos ? { left: pos.left, top: pos.top, width: cardW } : { width: `min(${i === 0 ? 460 : cardW}px, calc(100vw - 32px))` }}
        >
          {pos && <span className="absolute -left-[7px] top-[104px] h-3.5 w-3.5 rotate-45 rounded-[3px] bg-white" />}
          <div className="flex items-center justify-between">
            <span className={cx('grid place-items-center rounded-[14px] bg-primary-soft text-primary', i === 0 ? 'h-14 w-14' : 'h-11 w-11')}>
              <Fi name={step.icon} size={i === 0 ? 24 : 19} />
            </span>
            <span className="rounded-pill bg-surface px-2.5 py-1 text-[12px] font-semibold text-ink-3">
              {i + 1} / {STEPS.length}
            </span>
          </div>
          <h2 className="mt-4 text-[19px] font-semibold tracking-title text-ink">{i === 0 ? `${step.title}, dr. ${first}` : step.title}</h2>
          <p className="mt-1.5 text-[14px] leading-relaxed text-ink-2">{step.body}</p>
          {step.points && (
            <ul className="mt-3 space-y-2">
              {step.points.map((p, k) => (
                <li key={p} className="flex items-start gap-2.5 text-[14px] text-ink">
                  <span className="mt-[1px] grid h-5 w-5 shrink-0 place-items-center rounded-full bg-lime-soft text-[11px] font-bold text-lime-ink">
                    {step.target === 'nav-periksa' ? k + 1 : <Fi name="check" size={10} />}
                  </span>
                  {p}
                </li>
              ))}
            </ul>
          )}
          {/* indikator langkah */}
          <div className="mt-5 flex gap-1.5">
            {STEPS.map((_, k) => (
              <button
                key={k}
                aria-label={`Langkah ${k + 1}`}
                onClick={() => setI(k)}
                className={cx('h-1.5 rounded-pill transition-all duration-300', k === i ? 'w-6 bg-primary' : k < i ? 'w-1.5 bg-primary/40' : 'w-1.5 bg-[#E2E8F0]')}
              />
            ))}
          </div>
          <div className="mt-5 flex items-center justify-between gap-2">
            <button onClick={closeTutorial} className="text-[14px] font-medium text-ink-3 hover:text-ink">
              Lewati tur
            </button>
            <div className="flex gap-2">
              {i > 0 && (
                <Button variant="outline" size="sm" onClick={() => setI(i - 1)}>
                  <Fi name="angle-small-left" /> Kembali
                </Button>
              )}
              <Button size="sm" onClick={next} data-autofocus>
                {i === 0 ? 'Mulai tur' : i === STEPS.length - 1 ? 'Selesai' : 'Lanjut'} <Fi name="angle-small-right" />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  )
}
