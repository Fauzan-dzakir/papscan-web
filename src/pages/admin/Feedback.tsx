import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, ButtonLink } from '../../components/ui/Button'
import { PageHeader, StatCard } from '../../components/ui/Card'
import { Dropdown, PillAction, SearchField } from '../../components/ui/Dropdown'
import { Fi } from '../../components/ui/Icon'
import { ConfirmDialog, SuccessDialog } from '../../components/ui/Overlay'
import { CellThumb } from '../../components/ui/Misc'
import { PipelineStrip } from '../../components/admin/ModelFlow'
import { cx } from '../../lib/cx'
import { CELL_TYPES, groupOf } from '../../lib/cells'
import { useApp } from '../../context/AppContext'
import { getAdminCorrections, reviewCorrections, startRetraining } from '../../services/api'
import { errMsg } from '../../services/http'
import type { Correction } from '../../types'
import { AdminBadge } from './ManajemenModel'

const PAGE = 6
const TONES = ['bg-ok-bg text-ok-fg', 'bg-primary-soft text-primary-dark', 'bg-warn-bg text-warn-fg', 'bg-violet-bg text-violet-fg']
const initialsOf = (name: string) =>
  name
    .replace(/^dr\.?\s*/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

type StatusFilter = 'semua' | 'dipakai' | 'dibuang' | 'ragu'

export default function Feedback() {
  const [list, setList] = useState<Correction[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saveErr, setSaveErr] = useState('')
  const [starting, setStarting] = useState(false)
  const [startErr, setStartErr] = useState('')
  const [q, setQ] = useState('')
  const [type, setType] = useState('Semua jenis')
  const [doc, setDoc] = useState('Semua dokter')
  const [status, setStatus] = useState<StatusFilter>('semua')
  const [shown, setShown] = useState(PAGE)
  const [confirm, setConfirm] = useState(false)
  const [saved, setSaved] = useState(false)
  const { feedback, feedbackUsed, minFeedback, model, refreshFeedback } = useApp()
  const nav = useNavigate()
  const TOTAL = list.length

  useEffect(() => {
    getAdminCorrections()
      .then(setList)
      .catch((e) => setError(errMsg(e)))
      .finally(() => setLoaded(true))
    refreshFeedback()
  }, [refreshFeedback])

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    return list.filter(
      (c) =>
        (!s || c.rm.toLowerCase().includes(s) || c.note.toLowerCase().includes(s)) &&
        (type === 'Semua jenis' || c.to === type) &&
        (doc === 'Semua dokter' || c.doctor === doc) &&
        (status === 'semua' || (status === 'dipakai' ? c.use : status === 'dibuang' ? !c.use : !!c.doubt)),
    )
  }, [list, q, type, doc, status])

  useEffect(() => setShown(PAGE), [q, type, doc, status])

  const offList = list.filter((c) => !c.use).length
  const discarded = offList
  const used = TOTAL - discarded
  const doubts = list.filter((c) => c.doubt).length
  const usedPct = TOTAL ? used / TOTAL : 0
  const ready = used >= minFeedback

  // ringkasan dari daftar koreksi di antrean
  const byType = CELL_TYPES.map((t) => [t, list.filter((c) => c.to === t).length] as const)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
  const maxType = Math.max(1, ...byType.map(([, n]) => n))
  const doctors = [...new Set(list.map((c) => c.doctor))]
  const doctorOf = (name: string) => {
    const i = doctors.indexOf(name)
    return { initials: feedback?.byDoctor.find((d) => d.name === name)?.initials ?? initialsOf(name), tone: TONES[Math.max(0, i) % TONES.length] }
  }
  const byDoctor = doctors.map((name) => ({ name, ...doctorOf(name), n: list.filter((c) => c.doctor === name).length })).sort((a, b) => b.n - a.n)

  const setUse = (id: string, use: boolean) => {
    setList((l) => l.map((c) => (c.id === id ? { ...c, use } : c)))
    setDirty(true)
  }
  const bulk = (use: boolean) => {
    const ids = new Set(filtered.map((c) => c.id))
    setList((l) => l.map((c) => (ids.has(c.id) ? { ...c, use } : c)))
    setDirty(true)
  }

  /** Semua koreksi di antrean ditandai sudah ditinjau; yang dibuang tidak ikut latih ulang. */
  const save = async () => {
    setBusy(true)
    setSaveErr('')
    try {
      await reviewCorrections(list.map((c) => ({ id: c.id, use: c.use })))
      setList((l) => l.map((c) => ({ ...c, reviewed: true })))
      setDirty(false)
      await refreshFeedback()
      setConfirm(false)
      setStartErr('')
      setSaved(true)
    } catch (e) {
      setSaveErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const retrain = async () => {
    setStarting(true)
    setStartErr('')
    try {
      await startRetraining()
      await refreshFeedback()
      nav('/admin/model/latih-ulang')
    } catch (e) {
      setStartErr(errMsg(e))
      setStarting(false)
    }
  }

  const tabs: { v: StatusFilter; label: string; icon: string; n: number }[] = [
    { v: 'semua', label: 'Semua', icon: 'apps', n: list.length },
    { v: 'dipakai', label: 'Dipakai', icon: 'check', n: list.filter((c) => c.use).length },
    { v: 'dibuang', label: 'Dibuang', icon: 'trash', n: offList },
    { v: 'ragu', label: 'Meragukan', icon: 'exclamation', n: doubts },
  ]

  if (!loaded || error)
    return (
      <>
        <PageHeader title="Tinjau Data Feedback" badge={<AdminBadge />} />
        <div className={cx('card px-6 py-16 text-center', error ? 'text-danger-fg' : 'text-ink-3')}>{error || 'Memuat koreksi…'}</div>
      </>
    )

  if (TOTAL === 0)
    return (
      <>
        <PageHeader title="Tinjau Data Feedback" badge={<AdminBadge />} />
        <div className="card flex flex-col items-center px-6 py-16 text-center">
          <span className="grid h-16 w-16 place-items-center rounded-[20px] bg-primary-soft text-primary">
            <Fi name="comment-medical" size={26} />
          </span>
          <h2 className="mt-4 text-[20px] font-semibold">Belum ada koreksi baru</h2>
          <p className="mt-1 max-w-[420px] text-[14px] text-ink-2">Koreksi dokter dari pemeriksaan yang sudah difinalisasi dan belum dipakai latih ulang akan muncul di sini.</p>
          <ButtonLink to="/admin/model" variant="outline" className="mt-5 h-11">
            Kembali ke Manajemen Model
          </ButtonLink>
        </div>
      </>
    )

  return (
    <>
      <PageHeader
        title="Tinjau Data Feedback"
        badge={<AdminBadge />}
        sub={`${TOTAL} koreksi dokter yang belum dipakai latih ulang. Pilih koreksi yang layak dipakai.`}
        actions={
          dirty ? (
            <span className="inline-flex items-center gap-2 rounded-pill bg-warn-bg px-3.5 py-2 text-[13px] font-semibold text-warn-fg">
              <Fi name="exclamation" size={14} /> Perubahan belum disimpan
            </span>
          ) : (
            feedbackUsed !== null && (
              <span className="inline-flex items-center gap-2 rounded-pill bg-ok-bg px-3.5 py-2 text-[13px] font-semibold text-ok-fg">
                <Fi name="badge-check" size={14} /> Tinjauan tersimpan · {feedbackUsed} dipakai
              </span>
            )
          )
        }
      />

      <PipelineStrip current={1} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard accent icon="comment-medical" label="Total koreksi" value={TOTAL} hint="Belum dipakai latih ulang" />
        <StatCard icon="check" iconTone="bg-primary-soft text-primary" label="Dipakai" value={used} valueClass="text-primary" hint={`${Math.round(usedPct * 100)}% dari total`} />
        <StatCard icon="trash" iconTone="bg-abnormal-bg text-abnormal-strong" label="Dibuang" value={discarded} valueClass="text-abnormal-strong" hint="Tidak ikut latih ulang" />
        <StatCard icon="exclamation" iconTone="bg-warn-bg text-warn-fg" label="Perlu perhatian" value={doubts} valueClass="text-warn-fg" hint="Ditandai meragukan" />
      </div>

      <div className="mt-5 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="card p-5">
          {/* toolbar */}
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_220px_190px]">
            <SearchField value={q} onChange={setQ} placeholder="Cari no. RM atau catatan…" className="md:col-span-2 xl:col-span-1" />
            <Dropdown
              value={type}
              onChange={setType}
              icon="microscope"
              options={[
                { value: 'Semua jenis', label: 'Semua jenis', icon: 'apps', count: list.length },
                ...CELL_TYPES.map((t) => ({
                  value: t as string,
                  label: t,
                  icon: groupOf(t) === 'Abnormal' ? 'triangle-warning' : 'shield-check',
                  tone: groupOf(t) === 'Abnormal' ? 'text-abnormal-strong' : 'text-normal-fg',
                  count: list.filter((c) => c.to === t).length,
                })),
              ]}
            />
            <Dropdown
              value={doc}
              onChange={setDoc}
              icon="user-md"
              align="right"
              options={[
                { value: 'Semua dokter', label: 'Semua dokter', icon: 'users' },
                ...doctors.map((d) => ({ value: d, label: d, icon: 'user-md', count: list.filter((c) => c.doctor === d).length })),
              ]}
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <div role="tablist" className="flex flex-wrap gap-1.5 rounded-pill bg-surface p-1">
              {tabs.map((t) => (
                <button
                  key={t.v}
                  role="tab"
                  aria-selected={status === t.v}
                  onClick={() => setStatus(t.v)}
                  className={cx(
                    'inline-flex h-9 items-center gap-1.5 rounded-pill px-3.5 text-[13px] font-semibold transition',
                    status === t.v ? 'bg-ink text-white shadow-card' : 'text-ink-2 hover:bg-white hover:text-ink',
                  )}
                >
                  <Fi name={t.icon} size={12} />
                  {t.label}
                  <span className={cx('rounded-pill px-1.5 text-[11.5px]', status === t.v ? 'bg-white/15' : 'bg-[#E5E7EB]')}>{t.n}</span>
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <PillAction icon="check-double" onClick={() => bulk(true)} disabled={!filtered.length}>
                Pakai semua ({filtered.length})
              </PillAction>
              <PillAction icon="trash" tone="danger" onClick={() => bulk(false)} disabled={!filtered.length}>
                Buang semua
              </PillAction>
            </div>
          </div>

          {/* daftar koreksi */}
          <div className="mt-4 grid gap-3.5 md:grid-cols-2">
            {filtered.slice(0, shown).map((c, i) => (
              <article
                key={c.id}
                style={{ animationDelay: `${i * 40}ms` }}
                className={cx(
                  'group flex animate-[fade-up_.35s_ease_both] flex-col rounded-[22px] border p-4 transition-all duration-200',
                  !c.use ? 'border-dashed border-[#CBD5E1] bg-surface/70' : c.doubt ? 'border-[#FCD34D] bg-[#FFFBEB]' : 'border-line bg-white hover:-translate-y-0.5 hover:shadow-pop',
                )}
              >
                <div className="flex gap-3.5">
                  <div className="relative">
                    <CellThumb src={c.img} size={84} className={cx('rounded-[16px] transition', !c.use && 'opacity-60 grayscale')} />
                    <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-pill bg-ink px-2 py-[1px] text-[10.5px] font-bold text-white">Sel {c.cell}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-[12.5px] text-ink-3">
                      <span className="font-semibold">{c.rm}</span>
                      <span>{c.date}</span>
                    </div>
                    <div className="mt-2 space-y-1.5">
                      <div className="flex items-center gap-2 text-[12.5px]">
                        <span className="w-[46px] shrink-0 text-ink-4">Model</span>
                        <span className="truncate rounded-pill bg-[#EEF0F4] px-2 py-[1px] text-ink-3 line-through">{c.from}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[12.5px]">
                        <span className="w-[46px] shrink-0 text-ink-4">Dokter</span>
                        <span
                          className={cx(
                            'inline-flex items-center gap-1 truncate rounded-pill px-2 py-[2px] text-[13px] font-semibold',
                            groupOf(c.to) === 'Abnormal' ? 'bg-abnormal-bg text-abnormal-fg' : 'bg-normal-bg text-normal-fg',
                          )}
                        >
                          <Fi name="arrow-small-right" size={12} />
                          {c.to}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <p className="mt-4 flex gap-2 text-[13.5px] leading-snug text-ink">
                  <Fi name="quote-right" size={12} className="mt-1 shrink-0 text-ink-4" />
                  {c.note}
                </p>

                {c.doubt && (
                  <p className="mt-3 flex gap-2 rounded-[12px] bg-warn-bg px-3 py-2 text-[12.5px] leading-snug text-warn-fg">
                    <Fi name="exclamation" size={12} className="mt-0.5 shrink-0" />
                    {c.doubt}
                  </p>
                )}

                <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                  <span className="flex items-center gap-2 text-[12.5px] text-ink-2">
                    <span className={cx('grid h-7 w-7 place-items-center rounded-full text-[11px] font-bold', doctorOf(c.doctor).tone)}>{doctorOf(c.doctor).initials}</span>
                    {c.doctor}
                  </span>
                  <div className="flex rounded-pill bg-[#EEF0F4] p-0.5" role="radiogroup" aria-label={`Pakai koreksi ${c.rm} sel ${c.cell}`}>
                    <button
                      role="radio"
                      aria-checked={c.use}
                      onClick={() => setUse(c.id, true)}
                      className={cx('inline-flex h-8 items-center gap-1 rounded-pill px-3 text-[12.5px] font-semibold transition', c.use ? 'bg-primary text-white shadow-card' : 'text-ink-3 hover:text-ink')}
                    >
                      <Fi name="check" size={11} /> Pakai
                    </button>
                    <button
                      role="radio"
                      aria-checked={!c.use}
                      onClick={() => setUse(c.id, false)}
                      className={cx('inline-flex h-8 items-center gap-1 rounded-pill px-3 text-[12.5px] font-semibold transition', !c.use ? 'bg-abnormal-strong text-white shadow-card' : 'text-ink-3 hover:text-ink')}
                    >
                      <Fi name="trash" size={11} /> Buang
                    </button>
                  </div>
                </div>
              </article>
            ))}
            {filtered.length === 0 && (
              <div className="col-span-full flex flex-col items-center py-12 text-center text-ink-3">
                <Fi name="search" size={22} />
                <p className="mt-2">Tidak ada koreksi pada filter ini.</p>
              </div>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[13.5px] text-ink-2">
              Menampilkan {Math.min(shown, filtered.length)} dari {filtered.length} koreksi
            </span>
            {shown < filtered.length && (
              <PillAction icon="angle-small-down" tone="neutral" onClick={() => setShown((s) => s + PAGE)}>
                Muat lebih banyak
              </PillAction>
            )}
          </div>
        </section>

        {/* ringkasan + simpan */}
        <aside className="space-y-5 xl:sticky xl:top-6">
          <section className="card p-6">
            <h2 className="card-title">Ringkasan tinjauan</h2>
            <div className="mt-4 flex items-center gap-5">
              <Donut value={usedPct} />
              <div className="space-y-2 text-[13.5px]">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-primary" /> <b className="font-semibold">{used}</b> dipakai
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#FDBA74]" /> <b className="font-semibold">{discarded}</b> dibuang
                </div>
                {model?.data && <div className="text-[12.5px] text-ink-3">+ data latih asli: {model.data}</div>}
              </div>
            </div>

            <div className="mt-6 text-[13px] font-semibold text-ink-2">Koreksi per jenis sel</div>
            <div className="mt-2.5 space-y-2.5">
              {byType.length === 0 && <p className="text-[13px] text-ink-3">Belum ada.</p>}
              {byType.map(([t, n]) => (
                <div key={t}>
                  <div className="flex justify-between text-[13px]">
                    <span>{t}</span>
                    <b className="font-semibold">{n}</b>
                  </div>
                  <div className="mt-1 h-[6px] overflow-hidden rounded-pill bg-[#EEF0F4]">
                    <div className="h-full origin-left animate-[grow_.8s_ease-out_both] rounded-pill bg-primary" style={{ width: `${(n / maxType) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 text-[13px] font-semibold text-ink-2">Kontributor</div>
            <div className="mt-2 space-y-2">
              {byDoctor.map((d) => (
                <div key={d.name} className="flex items-center gap-2.5 rounded-[14px] bg-surface px-3 py-2">
                  <span className={cx('grid h-8 w-8 place-items-center rounded-full text-[11px] font-bold', d.tone)}>{d.initials}</span>
                  <span className="flex-1 text-[13.5px] font-medium">{d.name}</span>
                  <span className="text-[13px] font-semibold text-ink-2">{d.n} koreksi</span>
                </div>
              ))}
            </div>
          </section>

          <section className="card bg-[linear-gradient(160deg,#fff,#F4FBDC)] p-6">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-lime-ink">
              <Fi name="info" size={13} /> Catatan
            </div>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
              {byType.length > 1 ? `Koreksi terbanyak pada ${byType[0][0]} dan ${byType[1][0]}. ` : ''}Latih ulang butuh minimal {minFeedback} koreksi yang dipakai; sekarang {used}.
            </p>
            <Button className="mt-4 h-12 w-full gap-2" onClick={() => setConfirm(true)}>
              <Fi name="disk" size={15} /> Simpan tinjauan
            </Button>
          </section>
        </aside>
      </div>

      <ConfirmDialog
        open={confirm}
        onClose={() => !busy && setConfirm(false)}
        onConfirm={save}
        busy={busy}
        icon="list-check"
        tone="primary"
        title="Simpan hasil tinjauan?"
        sub="Koreksi yang dipakai akan diekspor sebagai dataset feedback dan hanya ditambahkan ke data latih saat latih ulang."
        confirmLabel="Simpan tinjauan"
      >
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-[16px] bg-primary-soft p-3.5">
            <div className="text-[26px] font-bold leading-none text-primary">{used}</div>
            <div className="mt-1 text-[12.5px] text-primary-dark">koreksi dipakai</div>
          </div>
          <div className="rounded-[16px] bg-abnormal-bg p-3.5">
            <div className="text-[26px] font-bold leading-none text-abnormal-strong">{discarded}</div>
            <div className="mt-1 text-[12.5px] text-abnormal-fg">koreksi dibuang</div>
          </div>
        </div>
        {list.some((c) => c.doubt && c.use) && (
          <p className="mt-3 flex gap-2 rounded-[12px] bg-warn-bg px-3 py-2 text-[13px] text-warn-fg">
            <Fi name="exclamation" size={13} className="mt-0.5" /> Masih ada koreksi meragukan yang ikut dipakai.
          </p>
        )}
        {saveErr && <p className="mt-3 text-[13px] text-danger-fg">{saveErr}</p>}
      </ConfirmDialog>

      <SuccessDialog
        open={saved}
        onClose={() => setSaved(false)}
        title="Tinjauan tersimpan"
        sub={
          ready
            ? `${used} koreksi siap dipakai. Buat dataset latih ulang sekarang atau nanti dari Manajemen Model.`
            : `${used} koreksi dipakai. Latih ulang butuh minimal ${minFeedback} koreksi, jadi kumpulkan ${minFeedback - used} lagi.`
        }
        actions={
          <>
            <Button variant="outline" onClick={() => nav('/admin/model')}>
              Ke Manajemen Model
            </Button>
            {ready && (
              <Button className="gap-2" onClick={retrain} disabled={starting}>
                <Fi name={starting ? 'spinner' : 'play'} size={13} className={starting ? 'spin' : undefined} /> Mulai latih ulang
              </Button>
            )}
          </>
        }
      >
        {startErr && <p className="text-[13px] text-danger-fg">{startErr}</p>}
      </SuccessDialog>
    </>
  )
}

function Donut({ value }: { value: number }) {
  const r = 38
  const c = 2 * Math.PI * r
  return (
    <div className="relative grid h-[100px] w-[100px] shrink-0 place-items-center">
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="#FDBA74" strokeWidth="12" />
        <circle cx="50" cy="50" r={r} fill="none" stroke="#2F5BEA" strokeWidth="12" strokeDasharray={c} strokeDashoffset={c * (1 - value)} className="transition-[stroke-dashoffset] duration-700" />
      </svg>
      <div className="text-center">
        <div className="text-[19px] font-bold leading-none">{Math.round(value * 100)}%</div>
        <div className="text-[11px] text-ink-3">dipakai</div>
      </div>
    </div>
  )
}
