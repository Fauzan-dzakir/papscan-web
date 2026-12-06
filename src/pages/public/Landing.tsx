import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Logo } from '../../components/ui/Logo'
import { ButtonLink } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { ExpandCards, type ExpandItem } from '../../components/landing/ExpandCards'
import { ArrowRight, Fi } from '../../components/ui/Icon'
import { cells, fitur, img, jenis } from '../../lib/images'
import { Intro, Reveal, FeatureShowcase, TrainingVisual, LearningCycle } from '../../components/landing/LandingExtras'
import { cx } from '../../lib/cx'
import { useAuth } from '../../context/AuthContext'

const NAV = [
  { id: 'cara-kerja', label: 'Cara kerja' },
  { id: 'jenis-sel', label: 'Jenis sel' },
  { id: 'fitur', label: 'Fitur' },
  { id: 'tentang-model', label: 'Tentang model' },
  { id: 'pelatihan-model', label: 'Pelatihan model' },
]

function useScrollSpy(ids: string[]) {
  const [active, setActive] = useState(ids[0])
  useEffect(() => {
    const obs = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (vis[0]) setActive(vis[0].target.id)
      },
      { rootMargin: '-35% 0px -55% 0px' },
    )
    ids.forEach((id) => {
      const el = document.getElementById(id)
      if (el) obs.observe(el)
    })
    return () => obs.disconnect()
  }, [ids])
  return active
}

const Eyebrow = ({ children, tone }: { children: ReactNode; tone: 'dark' | 'light' }) => (
  <span
    className={cx(
      'inline-flex rounded-pill px-3 py-1 text-[13px] font-semibold',
      tone === 'dark' ? 'bg-lime/15 text-lime' : 'bg-primary-soft text-primary-dark',
    )}
  >
    {children}
  </span>
)

const StepNum = ({ n }: { n: number }) => <span className="grid h-10 w-10 place-items-center rounded-full bg-lime text-[16px] font-bold text-ink">{n}</span>

const steps: ExpandItem[] = [
  ['Pilih pasien', 'Data pasien', 'Cari pasien yang sudah terdaftar atau tambah pasien baru. Nomor rekam medis dibuat otomatis.', img.tabungDarah],
  ['Upload gambar', 'Lapang pandang', 'Upload foto pap smear dari mikroskop. Sistem mengecek format, ukuran, resolusi, dan ketajaman gambar.', img.smear001],
  ['Pilih sel', 'Crop 224×224', 'Tandai sel yang mau diperiksa. Setiap sel dipotong otomatis dari gambar asli lalu diubah menjadi 224×224 piksel.', img.selParabasal],
  ['Model menganalisis', 'CNN', 'Model menebak jenis tiap sel lengkap dengan persentase keyakinan dan heatmap yang menunjukkan alasannya.', img.mikroskop],
  ['Dokter memverifikasi', 'Keputusan dokter', 'Dokter setuju atau mengoreksi tiap tebakan. Koreksi masuk dataset untuk melatih ulang model.', img.penelitiPipet],
].map(([title, tag, desc, image], i) => ({
  key: title,
  image,
  title,
  corner: <StepNum n={i + 1} />,
  expanded: (
    <div className="pt-1.5">
      <span className="inline-flex rounded-pill bg-white/15 px-2.5 py-0.5 text-[13px] font-semibold text-white backdrop-blur">{tag}</span>
      <p className="mt-3 max-w-[420px] text-[15px] leading-relaxed text-white/85">{desc}</p>
    </div>
  ),
}))

const cellTypes = [
  {
    name: 'Superficial-Intermediate',
    group: 'Normal',
    image: jenis.superficial.full,
    thumb: jenis.superficial.thumb,
    desc: 'Sel dewasa dari lapisan atas epitel. Paling sering ditemukan pada pap smear normal.',
    bullets: ['Sitoplasma lebar dan pipih', 'Inti kecil dan padat', 'Bentuk poligonal'],
  },
  {
    name: 'Parabasal',
    group: 'Normal',
    image: jenis.parabasal.full,
    thumb: jenis.parabasal.thumb,
    desc: 'Sel muda dari lapisan bawah epitel, bentuknya kecil dan bulat.',
    bullets: ['Bentuk bulat atau oval', 'Inti relatif besar', 'Sitoplasma padat kebiruan'],
  },
  {
    name: 'Metaplastic',
    group: 'Abnormal',
    image: jenis.metaplastic.full,
    thumb: jenis.metaplastic.thumb,
    desc: 'Sel peralihan di zona transformasi. Dihitung Abnormal atas keputusan dokter agar selalu ditinjau.',
    bullets: ['Batas sel tegas', 'Sitoplasma kehijauan', 'Sering mirip Parabasal'],
  },
  {
    name: 'Koilocytotic',
    group: 'Abnormal',
    image: jenis.koilocytotic.full,
    thumb: jenis.koilocytotic.thumb,
    desc: 'Ada rongga terang di sekitar inti. Ciri khas infeksi HPV.',
    bullets: ['Rongga terang di sekitar inti', 'Inti membesar, kadang ganda', 'Terkait HPV'],
  },
  {
    name: 'Dyskeratotic',
    group: 'Abnormal',
    image: jenis.dyskeratotic.full,
    thumb: jenis.dyskeratotic.thumb,
    desc: 'Sel yang mengalami keratinisasi dini, sitoplasma oranye terang.',
    bullets: ['Sitoplasma oranye terang', 'Inti kecil, kadang piknotik', 'Sering berkelompok'],
  },
]

const cellItems: ExpandItem[] = cellTypes.map((c) => {
  const badge = (
    <Badge tone={c.group === 'Normal' ? 'normal' : 'abnormal'} className="mt-2.5">
      {c.group}
    </Badge>
  )
  return {
    key: c.name,
    image: c.image,
    title: c.name,
    corner: <img src={c.thumb} alt="" className="h-[70px] w-[70px] rounded-[16px] border-2 border-white object-cover shadow-pop" />,
    collapsedExtra: badge,
    expanded: (
      <div>
        {badge}
        <p className="mt-3 max-w-[380px] text-[15px] leading-relaxed text-white/90">{c.desc}</p>
        <ul className="mt-3 space-y-1.5">
          {c.bullets.map((b) => (
            <li key={b} className="flex items-center gap-2.5 text-[14px] text-white/90">
              <span className="h-1.5 w-1.5 rounded-full bg-lime" />
              {b}
            </li>
          ))}
        </ul>
      </div>
    ),
  }
})

const features = [
  {
    icon: 'bulb',
    tone: 'bg-primary-soft text-primary-dark',
    title: 'Hasil dengan alasan',
    desc: 'Setiap hasil disertai penjelasan ciri sel dan heatmap area yang diperhatikan model.',
    points: ['Heatmap per sel', 'Probabilitas 5 jenis sel', 'Tanda sel berkeyakinan rendah'],
    shot: fitur[0],
  },
  {
    icon: 'pencil',
    tone: 'bg-abnormal-bg text-abnormal-fg',
    title: 'Koreksi oleh dokter',
    desc: 'Kalau hasil salah, dokter memilih jenis sel yang benar. Koreksi masuk ke dataset feedback.',
    points: ['Setujui atau koreksi tiap sel', 'Catatan untuk tim ML', 'Langsung masuk dataset feedback'],
    shot: fitur[1],
  },
  {
    icon: 'refresh',
    tone: 'bg-lime-soft text-lime-ink',
    title: 'Model belajar ulang',
    desc: 'Admin melatih ulang model dari koreksi dokter. Versi baru hanya dipakai kalau lebih akurat.',
    points: ['Grafik akurasi per epoch', 'Uji di test set yang sama', 'Versi lama tetap bisa dikembalikan'],
    shot: fitur[2],
  },
  {
    icon: 'document',
    tone: 'bg-violet-bg text-violet-fg',
    title: 'Riwayat & laporan',
    desc: 'Semua pemeriksaan tersimpan per pasien dan bisa dicetak atau diunduh sebagai PDF.',
    points: ['Riwayat per pasien', 'Status verifikasi dokter', 'Cetak / unduh PDF'],
    shot: fitur[3],
  },
]

const layers = [
  { k: 'Input', t: 'Gambar sel', d: '224×224 piksel, 3 warna' },
  { k: 'Lapisan 1', t: 'Konvolusi', d: 'Mengenali tepi dan tekstur' },
  { k: 'Lapisan 2', t: 'Pooling', d: 'Merangkum ciri penting' },
  { k: 'Lapisan 3', t: 'Lapisan penuh', d: 'Menggabungkan semua ciri' },
  { k: 'Output', t: 'Softmax', d: 'Peluang 5 jenis sel' },
]

const outputs = [
  ['Koilocytotic', 88],
  ['Metaplastic', 7],
  ['Dyskeratotic', 3],
  ['Parabasal', 1],
  ['Superficial-Intermediate', 1],
] as const

export default function Landing() {
  const active = useScrollSpy(NAV.map((n) => n.id))
  const { role } = useAuth()
  const enter = role ? (role === 'admin' ? '/admin' : '/dokter') : '/login'
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])

  return (
    <div className="min-h-screen bg-canvas px-2 pb-2 pt-2 sm:px-4 sm:pt-4">
      <Intro />
      {/* Header pill: berbayang agar terpisah jelas dari konten di belakangnya */}
      <header
        className={cx(
          'sticky top-2 z-40 flex h-[70px] items-center justify-between rounded-[30px] border pl-7 pr-3.5 transition-all duration-300 sm:top-4',
          scrolled
            ? 'border-white/60 bg-white/85 shadow-[0_18px_40px_-16px_rgba(15,23,42,.35),0_2px_6px_rgba(15,23,42,.06)] backdrop-blur-xl'
            : 'border-line/70 bg-white shadow-[0_10px_30px_-14px_rgba(15,23,42,.22),0_1px_3px_rgba(15,23,42,.06)]',
        )}
      >
        <Logo height={32} />
        <nav className="hidden items-center gap-0.5 rounded-pill bg-[#EEF0F4] p-1 lg:flex">
          {NAV.map((n) => (
            <a
              key={n.id}
              href={`#${n.id}`}
              className={cx('rounded-pill px-4 py-2 text-[15px] transition', active === n.id ? 'bg-white font-semibold text-ink shadow-card' : 'text-ink-2 hover:text-ink')}
            >
              {n.label}
            </a>
          ))}
        </nav>
        <ButtonLink to={enter} variant="ink" className="h-11 px-5">
          Masuk
        </ButtonLink>
      </header>

      {/* Hero bento */}
      <section className="mt-4 grid gap-4 lg:grid-cols-[1fr_502px]">
        <div className="relative min-h-[560px] overflow-hidden rounded-panel lg:h-[640px]">
          <img src={img.patologi} alt="Dokter memeriksa sampel di laboratorium" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#1F2E8C]/90 via-[#2A3DA6]/70 to-[#3A4FB8]/30" />
          <div className="relative flex h-full flex-col justify-center px-8 py-14 sm:px-14">
            <span className="w-fit rounded-pill bg-lime px-3 py-1 text-[14px] font-semibold text-ink">Alat bantu skrining kanker serviks</span>
            <h1 className="mt-6 max-w-[580px] text-[44px] font-bold leading-[1.04] tracking-[-0.03em] text-white sm:text-[58px]">
              Baca pap smear lebih cepat, dengan <span className="text-lime">alasan yang jelas.</span>
            </h1>
            <p className="mt-6 max-w-[490px] text-[18px] leading-[1.6] text-white/90">
              PapScan memeriksa sel serviks dari gambar pap smear, menentukan Normal atau Abnormal, lalu menunjukkan alasannya. Setiap koreksi dokter membuat model makin akurat.
            </p>
            <div className="mt-10 flex flex-wrap gap-3">
              <ButtonLink to={enter} variant="lime" className="h-[52px] px-7 text-[16px]">
                Masuk ke PapScan
              </ButtonLink>
              <a href="#cara-kerja" className="inline-flex h-[52px] items-center rounded-pill border border-white/50 px-7 text-[16px] font-semibold text-white transition hover:bg-white/10">
                Lihat cara kerja
              </a>
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-rows-[370px_254px]">
          <div className="relative min-h-[300px] overflow-hidden rounded-panel sm:col-span-2">
            <img src={img.smear001} alt="Gambar lapang pandang pap smear" className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/10 to-transparent" />
            <div className="absolute right-5 top-5 flex items-center gap-2.5 rounded-pill bg-white py-1.5 pl-1.5 pr-4 shadow-pop">
              <img src={cells.koilo} alt="" className="h-9 w-9 rounded-full object-cover" />
              <span className="text-[15px] font-semibold text-ink">Koilocytotic</span>
              <Badge tone="abnormal">Abnormal</Badge>
              <span className="text-[15px] font-semibold text-ink">88%</span>
            </div>
            <div className="absolute bottom-5 left-5 right-5 text-white">
              <div className="text-[13px] text-white/85">Dari gambar lapang pandang</div>
              <div className="mt-0.5 text-[20px] font-semibold">Tiap sel dipotong, diubah ke 224×224, lalu dianalisis</div>
            </div>
          </div>
          <div className="flex min-h-[220px] flex-col justify-between rounded-panel bg-lime p-6">
            <span className="w-fit rounded-pill bg-ink/10 px-2.5 py-1 text-[13px] font-semibold text-ink">Model v1.2</span>
            <div>
              <div className="text-[48px] font-bold leading-none tracking-title text-ink">95,9%</div>
              <div className="mt-2 text-[14px] text-ink-2">akurasi pada 762 sel uji</div>
            </div>
          </div>
          <div className="relative min-h-[220px] overflow-hidden rounded-panel">
            <img src={img.mikroskop} alt="Mikroskop" className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/25 to-transparent" />
            <div className="absolute bottom-6 left-6 right-6 text-white">
              <div className="text-[48px] font-bold leading-none tracking-title">4.049</div>
              <div className="mt-2 text-[14px] text-white/85">sel SIPaKMeD untuk melatih dan menguji model</div>
            </div>
          </div>
        </div>
      </section>

      {/* Cara kerja */}
      <section id="cara-kerja" className="relative mt-4 scroll-mt-28 overflow-hidden rounded-panel bg-[#1B2C8E] px-6 py-16 sm:px-12 lg:px-24 lg:py-20">
        <img src={img.penelitiPipet} alt="" className="absolute inset-0 h-full w-full object-cover opacity-[0.12] blur-[2px]" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#1B2C8E]/70 via-[#1E3299]/80 to-[#2741B8]/90" />
        <div className="relative">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <Eyebrow tone="dark">Cara kerja</Eyebrow>
              <h2 className="mt-4 text-[34px] font-semibold tracking-title text-white sm:text-[40px]">Lima langkah sampai hasil terverifikasi</h2>
            </div>
            <p className="max-w-[340px] text-[15px] leading-relaxed text-white/75">Arahkan kursor ke salah satu langkah untuk melihat penjelasannya.</p>
          </div>
          <div className="mt-10">
            <ExpandCards items={steps} height={440} />
          </div>
        </div>
      </section>

      {/* 5 jenis sel */}
      <section id="jenis-sel" className="mt-4 scroll-mt-28 rounded-panel bg-white px-6 py-16 shadow-card sm:px-12 lg:px-24 lg:py-20">
        <Eyebrow tone="light">Dataset SIPaKMeD</Eyebrow>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-6">
          <div>
            <h2 className="text-[34px] font-semibold tracking-title text-ink sm:text-[40px]">5 jenis sel yang dikenali</h2>
            <p className="mt-3 max-w-[610px] text-[17px] leading-relaxed text-ink-2">
              Dua jenis dihitung <b className="font-semibold text-normal-fg">Normal</b>, tiga jenis dihitung <b className="font-semibold text-abnormal-fg">Abnormal</b>. Arahkan kursor ke kartu untuk melihat ciri tiap sel.
            </p>
          </div>
          <div className="flex gap-2">
            <Badge tone="normal">Normal</Badge>
            <Badge tone="abnormal">Abnormal</Badge>
          </div>
        </div>
        <div className="mt-10">
          <ExpandCards items={cellItems} height={440} overlay="from-[#1A1446]/90 via-[#1A1446]/30 to-transparent" />
        </div>
      </section>

      {/* Fitur */}
      <section id="fitur" className="mt-4 scroll-mt-28 rounded-panel bg-white px-6 py-16 shadow-card sm:px-12 lg:py-[72px]">
        <div className="mx-auto max-w-[1180px]">
          <Reveal>
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div>
                <Eyebrow tone="light">Fitur</Eyebrow>
                <h2 className="mt-4 text-[34px] font-semibold tracking-title text-ink sm:text-[40px]">Yang bisa dilakukan</h2>
                <p className="mt-3 max-w-[560px] text-[17px] leading-relaxed text-ink-2">Lihat langsung tampilan PapScan. Pilih salah satu fitur untuk melihat layarnya.</p>
              </div>
              <div className="flex gap-2">
                {features.map((f) => (
                  <span key={f.title} className={cx('grid h-10 w-10 place-items-center rounded-[12px]', f.tone)}>
                    <Fi name={f.icon} size={16} />
                  </span>
                ))}
              </div>
            </div>
          </Reveal>
          <FeatureShowcase items={features} />
        </div>
      </section>

      {/* Tentang model */}
      <section id="tentang-model" className="mt-4 scroll-mt-28 rounded-panel bg-[#111A2E] px-6 py-16 sm:px-12 lg:py-20">
        <div className="mx-auto max-w-[1088px]">
          <div className="grid items-center gap-10 lg:grid-cols-[1fr_472px]">
            <div>
              <Eyebrow tone="dark">Tentang model</Eyebrow>
              <h2 className="mt-4 text-[34px] font-semibold leading-[1.12] tracking-title text-white sm:text-[40px]">Model CNN yang belajar dari data ahli sitologi</h2>
              <p className="mt-4 text-[17px] leading-relaxed text-white/75">
                Convolutional Neural Network (CNN) membaca gambar sel lapis demi lapis, dari ciri sederhana sampai ciri yang kompleks, lalu memberi peluang untuk tiap jenis sel.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {[
                ['4.049', 'gambar sel untuk melatih dan menguji model'],
                ['5', 'jenis sel yang dikenali'],
                ['95,9%', 'akurasi data uji (v1.2)'],
                ['70%', 'batas confidence bawaan'],
              ].map(([v, l]) => (
                <div key={l} className="rounded-[22px] border border-white/10 bg-white/[0.04] p-6">
                  <div className="text-[38px] font-bold leading-none tracking-title text-lime">{v}</div>
                  <div className="mt-3 text-[14px] text-white/75">{l}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-6 rounded-card border border-white/10 bg-white/[0.03] p-6">
            <div className="text-[15px] font-semibold text-white">Alur di dalam model</div>
            <div className="mt-5 flex flex-col items-stretch gap-3 md:flex-row md:items-center">
              {layers.map((l, i) => (
                <div key={l.t} className="flex flex-1 items-center gap-3 md:contents">
                  <div className={cx('flex-1 rounded-[18px] p-4', i === layers.length - 1 ? 'bg-lime text-ink' : 'border border-white/10 bg-white/[0.04] text-white')}>
                    <div className={cx('text-[12px] font-semibold uppercase tracking-wide', i === layers.length - 1 ? 'text-ink/70' : 'text-white/55')}>{l.k}</div>
                    <div className="mt-1 text-[17px] font-semibold">{l.t}</div>
                    <div className={cx('mt-0.5 text-[13px]', i === layers.length - 1 ? 'text-ink/75' : 'text-white/65')}>{l.d}</div>
                  </div>
                  {i < layers.length - 1 && <ArrowRight size={18} className="hidden shrink-0 text-lime md:block" />}
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-[616px_1fr]">
            <div className="flex flex-col gap-6 rounded-card border border-white/10 bg-white/[0.03] p-6 sm:flex-row sm:items-center">
              <img src={cells.koilo} alt="Contoh sel Koilocytotic" className="h-[150px] w-[150px] shrink-0 rounded-[22px] object-cover" />
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <span className="text-[15px] font-semibold text-white">Contoh keluaran model</span>
                  <Badge tone="abnormal">Abnormal</Badge>
                </div>
                <div className="mt-3 space-y-2">
                  {outputs.map(([n, v], i) => (
                    <div key={n} className="grid grid-cols-[1fr_148px_44px] items-center gap-3 text-[14px]">
                      <span className={i === 0 ? 'font-semibold text-white' : 'text-white/75'}>{n}</span>
                      <span className="h-2 overflow-hidden rounded-pill bg-white/10">
                        <span className={cx('block h-full rounded-pill', i === 0 ? 'bg-lime' : 'bg-white/35')} style={{ width: `${Math.max(v, 3)}%` }} />
                      </span>
                      <span className={cx('text-right font-semibold', i === 0 ? 'text-lime' : 'text-white/85')}>{v}%</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="relative min-h-[240px] overflow-hidden rounded-card">
              <img src={img.penelitiPipet} alt="Peneliti di laboratorium" className="absolute inset-0 h-full w-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#14205A]/90 via-[#14205A]/40 to-transparent" />
              <div className="absolute bottom-6 left-6 right-6 text-white">
                <div className="text-[19px] font-semibold">Alat bantu, bukan pengganti dokter</div>
                <p className="mt-1.5 text-[14px] leading-relaxed text-white/85">Keputusan diagnosis tetap di tangan dokter. Sel di bawah batas confidence wajib ditinjau.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pelatihan model */}
      <section id="pelatihan-model" className="mt-4 scroll-mt-28 rounded-panel bg-white px-6 py-16 shadow-card sm:px-12 lg:py-20">
        <div className="mx-auto max-w-[1088px]">
          <Reveal>
            <Eyebrow tone="light">Pelatihan model</Eyebrow>
            <h2 className="mt-4 text-[34px] font-semibold tracking-title text-ink sm:text-[40px]">Bagaimana model dilatih</h2>
            <p className="mt-3 max-w-[640px] text-[17px] leading-relaxed text-ink-2">Model belajar dari ribuan contoh sel yang sudah diberi label oleh ahli, lalu diuji dengan sel yang belum pernah dilihatnya.</p>
          </Reveal>

          <TrainingVisual />

          <Reveal className="mt-4 grid gap-4 lg:grid-cols-[500px_1fr]">
            <div className="rounded-card bg-surface p-6">
              <div className="flex items-center justify-between">
                <h3 className="text-[19px] font-semibold text-ink">Pembagian 4.049 sel</h3>
                <span className="text-[13px] text-ink-3">81 : 19</span>
              </div>
              <div className="mt-3 flex h-11 overflow-hidden rounded-[12px] text-[14px] font-semibold">
                <div className="flex items-center bg-primary px-4 text-white" style={{ width: '81%' }}>
                  Data latih · 3.287 sel
                </div>
                <div className="flex flex-1 items-center bg-lime px-3 text-ink">Uji · 762</div>
              </div>
              <p className="mt-3 text-[13px] leading-snug text-ink-3">Data uji disimpan terpisah dan tidak pernah dipakai saat latihan, supaya akurasinya jujur.</p>
              <div className="my-4 h-px bg-line" />
              <div className="flex items-center justify-between">
                <h3 className="text-[19px] font-semibold text-ink">Akurasi tiap versi</h3>
                <span className="text-[13px] text-ink-3">skala 93–97%</span>
              </div>
              <div className="mt-4 space-y-2.5">
                {[{ v: 'v1.2', label: 'SIPaKMeD · aktif', acc: '95,9%', w: 73, cls: 'bg-primary text-white' }].map((r) => (
                  <div key={r.v} className="grid grid-cols-[40px_1fr] items-center gap-3">
                    <span className="text-[14px] font-semibold text-ink">{r.v}</span>
                    <div className="h-[34px] rounded-[10px] bg-white">
                      <div className={cx('flex h-full items-center justify-between rounded-[10px] px-3 text-[13px] font-medium', r.cls)} style={{ width: `${r.w}%` }}>
                        <span className="truncate">{r.label}</span>
                        <span className="font-semibold">{r.acc}</span>
                      </div>
                    </div>
                  </div>
                ))}
                <div className="grid grid-cols-[40px_1fr] items-center gap-3">
                  <span className="text-[14px] font-semibold text-ink-4">baru</span>
                  <div className="flex h-[34px] items-center rounded-[10px] border border-dashed border-[#CBD5E1] px-3 text-[13px] text-ink-3">
                    <span className="truncate">Dilatih ulang dari koreksi dokter · aktif bila lebih akurat</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-card border border-[#DDF1A0] bg-lime-soft p-6">
              <h3 className="text-[20px] font-semibold text-ink">Terus belajar dari dokter</h3>
              <p className="mt-1 text-[14px] text-lime-ink">Setelah dipakai, model diperbarui dari koreksi dokter. Siklus ini terus berulang.</p>
              <LearningCycle />
            </div>
          </Reveal>
        </div>
      </section>

      {/* CTA */}
      <section className="relative mt-4 overflow-hidden rounded-panel bg-primary-dark px-6 py-14 sm:px-12 lg:py-[72px]">
        <img src={img.gedungFkk} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#1D3FC4]/95 via-[#2F5BEA]/85 to-[#1D3FC4]/75" />
        <div className="relative mx-auto flex max-w-[1088px] flex-wrap items-center justify-between gap-6">
          <div>
            <h2 className="text-[30px] font-semibold tracking-title text-white sm:text-[34px]">Siap mulai pemeriksaan?</h2>
            <p className="mt-2 text-[17px] text-white/85">Masuk dengan akun dokter atau admin. Belum punya akun? Hubungi admin klinik.</p>
          </div>
          <ButtonLink to={enter} variant="lime" className="h-[52px] px-7 text-[16px]">
            Masuk ke PapScan
          </ButtonLink>
        </div>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-4 px-6 py-7 sm:px-6">
        <Logo height={24} />
        <p className="text-[14px] text-ink-3">
          Sistem analisis pap smear berbasis CNN · Dataset SIPaKMeD · Model aktif v1.2 ·{' '}
          <Link to="/design-system" className="hover:text-primary">
            Design system
          </Link>
        </p>
      </footer>
    </div>
  )
}
