import { useEffect, useMemo, useState, type InputHTMLAttributes } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { PageHeader } from '../../../components/ui/Card'
import { ResultBadge } from '../../../components/ui/Badge'
import { Field, Input, Textarea } from '../../../components/ui/Form'
import { Stepper } from '../../../components/ui/Stepper'
import { Avatar, Toast } from '../../../components/ui/Misc'
import { Fi } from '../../../components/ui/Icon'
import { Dropdown, SearchField } from '../../../components/ui/Dropdown'
import { cx } from '../../../lib/cx'
import { useToast } from '../../../lib/useToast'
import { emptyExam, useApp } from '../../../context/AppContext'
import { createExam, createPatient, deleteExam, getPatients, peekNextRm } from '../../../services/api'
import { errMsg } from '../../../services/http'
import type { Patient } from '../../../types'
import { EXAM_PATH } from './shared'

const ageFrom = (ddmmyyyy: string) => {
  const m = ddmmyyyy.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!m) return 0
  const b = new Date(+m[3], +m[2] - 1, +m[1])
  const now = new Date()
  let a = now.getFullYear() - b.getFullYear()
  if (now < new Date(now.getFullYear(), b.getMonth(), b.getDate())) a--
  return a
}

const initials = (name: string) =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()

type Mode = 'lama' | 'baru'
type History = 'Pertama kali' | 'Pernah, hasil normal' | 'Pernah, hasil abnormal'

function IconInput({ icon, ...p }: { icon: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="group relative">
      <Fi name={icon} size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3 transition-colors group-focus-within:text-primary" />
      <Input {...p} className="pl-10" />
    </div>
  )
}

export default function PilihPasien() {
  const { exam, setExam } = useApp()
  const nav = useNavigate()
  const toast = useToast()
  const [mode, setMode] = useState<Mode>('lama')
  const [list, setList] = useState<Patient[]>([])
  const [q, setQ] = useState('')
  const [selected, setSelected] = useState<string | null>(exam.patient?.id ?? null)
  const [form, setForm] = useState<{ name: string; birth: string; phone: string; history: History; note: string }>({
    name: '',
    birth: '',
    phone: '',
    history: 'Pertama kali',
    note: '',
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [nextRm, setNextRm] = useState('')

  useEffect(() => {
    getPatients()
      .then(setList)
      .catch((e) => setErr(errMsg(e)))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (mode === 'baru')
      peekNextRm()
        .then(setNextRm)
        .catch(() => setNextRm(''))
  }, [mode])

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    const base = s ? list.filter((p) => p.name.toLowerCase().includes(s) || p.id.toLowerCase().includes(s)) : list
    return base.slice(0, 7)
  }, [list, q])

  const chosen = list.find((p) => p.id === selected) ?? null
  const age = ageFrom(form.birth)

  /** Buat pemeriksaan baru (Draft) di server. Draft lama yang belum dianalisis untuk pasien lain dihapus. */
  const go = async (p: Patient) => {
    setErr('')
    if (exam.examId && exam.status === 'Draft' && exam.patient?.id === p.id) {
      nav(EXAM_PATH.upload)
      return
    }
    setBusy(true)
    try {
      const e = await createExam(p.id)
      if (exam.examId && exam.status === 'Draft') deleteExam(exam.examId).catch(() => undefined)
      setExam(() => ({ ...emptyExam, examId: e.id, status: 'Draft', date: e.date, patient: p }))
      nav(EXAM_PATH.upload)
    } catch (e) {
      setErr(errMsg(e))
      setBusy(false)
    }
  }

  const saveAndGo = async () => {
    if (!form.name.trim() || !/^\d{2}\/\d{2}\/\d{4}$/.test(form.birth)) {
      setErr('Isi nama lengkap dan tanggal lahir (HH/BB/TTTT).')
      return
    }
    setErr('')
    setBusy(true)
    try {
      const p = await createPatient({
        name: form.name.trim(),
        birthDate: form.birth,
        phone: form.phone,
        address: '',
        hpht: '',
        contraception: 'Tidak memakai',
        hadPapBefore: form.history !== 'Pertama kali',
        note: form.note,
      })
      setList((l) => [p, ...l])
      toast.fire(`Pasien ${p.name} tersimpan sebagai ${p.id}`)
      window.setTimeout(() => go(p), 500)
    } catch (e) {
      setErr(errMsg(e))
      setBusy(false)
    }
  }

  const canGo = mode === 'lama' ? !!chosen : !!form.name.trim() && /^\d{2}\/\d{2}\/\d{4}$/.test(form.birth)

  const options: { v: Mode; icon: string; title: string; desc: string }[] = [
    { v: 'lama', icon: 'users', title: 'Pasien terdaftar', desc: loading ? 'Memuat…' : `${list.length} pasien di database` },
    { v: 'baru', icon: 'user-add', title: 'Pasien baru', desc: 'Daftarkan lalu langsung periksa' },
  ]

  return (
    <>
      <PageHeader title="Pemeriksaan Baru" sub="Pilih pasien yang akan diperiksa, atau daftarkan pasien baru." />
      <Stepper current={0} />

      <section className="card overflow-hidden">
        {/* opsi di atas + tombol di kanan */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line px-6 py-5">
          <div role="radiogroup" aria-label="Jenis pasien" className="grid w-full gap-3 sm:w-auto sm:grid-cols-2">
            {options.map((o) => {
              const on = mode === o.v
              return (
                <button
                  key={o.v}
                  role="radio"
                  aria-checked={on}
                  onClick={() => setMode(o.v)}
                  className={cx(
                    'flex min-w-[250px] items-center gap-3 rounded-[18px] border-2 px-4 py-3 text-left transition-all duration-200',
                    on ? 'border-primary bg-primary-soft/70 shadow-[0_6px_18px_-10px_rgba(47,91,234,.7)]' : 'border-line bg-white hover:border-[#C7D2FE]',
                  )}
                >
                  <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-[13px] transition-colors', on ? 'bg-primary text-white' : 'bg-[#EEF0F4] text-ink-3')}>
                    <Fi name={o.icon} size={17} solid={on} />
                  </span>
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className={cx('block text-[15px] font-semibold', on ? 'text-primary-dark' : 'text-ink')}>{o.title}</span>
                    <span className="block text-[13px] text-ink-3">{o.desc}</span>
                  </span>
                  <span className={cx('grid h-5 w-5 place-items-center rounded-full border-2 transition', on ? 'border-primary bg-primary text-white' : 'border-[#CBD5E1]')}>
                    {on && <Fi name="check" size={9} />}
                  </span>
                </button>
              )
            })}
          </div>
          <Button className="h-12 px-6" disabled={!canGo || busy} onClick={() => (mode === 'lama' ? chosen && go(chosen) : saveAndGo())}>
            {busy ? <Fi name="spinner" className="spin" /> : null}
            {mode === 'lama' ? 'Lanjut: upload gambar' : 'Simpan & lanjut'}
            <Fi name="arrow-small-right" size={18} />
          </Button>
        </div>

        {err && (
          <p role="alert" className="mx-6 mt-4 flex items-center gap-1.5 rounded-[12px] bg-danger-bg px-3 py-2 text-[13px] text-danger-fg">
            <Fi name="exclamation" size={13} /> {err}
          </p>
        )}
        <div key={mode} className="grid animate-fade-in xl:grid-cols-[minmax(0,1fr)_330px]">
          {mode === 'lama' ? (
            <>
              <div className="p-6">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h2 className="card-title">Pilih pasien</h2>
                    <p className="text-[13px] text-ink-3">Klik baris untuk memilih. Diurutkan dari pemeriksaan terbaru.</p>
                  </div>
                  <SearchField value={q} onChange={setQ} placeholder="Cari nama atau no. rekam medis" className="w-full sm:w-[320px]" />
                </div>
                <ul className="mt-4 space-y-2">
                  {filtered.map((p) => {
                    const on = selected === p.id
                    return (
                      <li key={p.id}>
                        <button
                          onClick={() => setSelected(p.id)}
                          aria-pressed={on}
                          className={cx(
                            'flex w-full items-center gap-4 rounded-[16px] border px-4 py-3 text-left transition-all duration-150',
                            on ? 'border-primary bg-primary-soft/60' : 'border-transparent bg-surface hover:border-line hover:bg-white',
                          )}
                        >
                          <span className={cx('grid h-5 w-5 shrink-0 place-items-center rounded-full border-2', on ? 'border-primary' : 'border-[#CBD5E1]')}>
                            {on && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
                          </span>
                          <Avatar initials={initials(p.name)} tone={on ? 'blue' : 'violet'} size={38} />
                          <span className="min-w-0 flex-1 leading-tight">
                            <span className="block truncate text-[15px] font-semibold text-ink">{p.name}</span>
                            <span className="block text-[13px] text-ink-3">
                              {p.id} · {p.age} th
                            </span>
                          </span>
                          <span className="hidden w-[150px] text-[13px] text-ink-2 md:block">
                            <span className="flex items-center gap-1.5">
                              <Fi name="calendar" size={12} className="text-ink-4" /> {p.lastExam}
                            </span>
                          </span>
                          <span className="w-[120px] text-right">
                            <ResultBadge result={p.lastResult} />
                          </span>
                        </button>
                      </li>
                    )
                  })}
                  {filtered.length === 0 && (
                    <li className="rounded-[16px] border border-dashed border-line px-4 py-10 text-center">
                      <Fi name="user-slash" size={26} className="text-ink-4" />
                      <p className="mt-2 text-[14px] text-ink-2">{loading ? 'Memuat daftar pasien…' : q ? `Pasien “${q}” tidak ditemukan.` : 'Belum ada pasien terdaftar.'}</p>
                      <button onClick={() => setMode('baru')} className="mt-3 inline-flex items-center gap-1.5 rounded-pill bg-primary-soft px-3.5 py-2 text-[13px] font-semibold text-primary hover:bg-primary hover:text-white">
                        <Fi name="user-add" size={13} /> Daftarkan sebagai pasien baru
                      </button>
                    </li>
                  )}
                </ul>
              </div>

              {/* ringkasan pasien terpilih */}
              <aside className="border-t border-line bg-surface p-6 xl:border-l xl:border-t-0">
                <div className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">Pasien dipilih</div>
                {chosen ? (
                  <div key={chosen.id} className="animate-rise">
                    <div className="mt-4 flex items-center gap-3">
                      <Avatar initials={initials(chosen.name)} tone="blue" size={52} />
                      <div className="min-w-0 leading-tight">
                        <div className="truncate text-[18px] font-semibold text-ink">{chosen.name}</div>
                        <div className="text-[13px] text-ink-3">{chosen.id}</div>
                      </div>
                    </div>
                    <dl className="mt-5 space-y-3 text-[14px]">
                      {[
                        ['cake-birthday', 'Usia', `${chosen.age} tahun`],
                        ['phone-call', 'No. HP', chosen.phone || '-'],
                        ['microscope', 'Jumlah pemeriksaan', `${chosen.examCount} kali`],
                        ['calendar', 'Terakhir diperiksa', chosen.lastExam],
                      ].map(([ic, k, v]) => (
                        <div key={k} className="flex items-center gap-3">
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-white text-ink-3 shadow-card">
                            <Fi name={ic} size={13} />
                          </span>
                          <dt className="flex-1 text-ink-3">{k}</dt>
                          <dd className="font-semibold text-ink">{v}</dd>
                        </div>
                      ))}
                    </dl>
                    <div className="mt-5 flex items-center justify-between rounded-[14px] bg-white px-4 py-3 shadow-card">
                      <span className="text-[13px] text-ink-2">Hasil terakhir</span>
                      <ResultBadge result={chosen.lastResult} />
                    </div>
                  </div>
                ) : (
                  <div className="mt-8 text-center text-[14px] text-ink-3">
                    <Fi name="user" size={28} className="text-ink-4" />
                    <p className="mt-2">Belum ada pasien yang dipilih.</p>
                  </div>
                )}
              </aside>
            </>
          ) : (
            <>
              <div className="p-6">
                <h2 className="card-title">Data pasien baru</h2>
                <p className="text-[13px] text-ink-3">Kolom bertanda * wajib diisi.</p>
                <div className="mt-5 grid gap-x-4 gap-y-5 md:grid-cols-2">
                  <Field label="Nama lengkap" required htmlFor="nm" className="md:col-span-2">
                    <IconInput icon="user" id="nm" placeholder="Nama sesuai KTP" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
                  </Field>
                  <Field label="Tanggal lahir" required htmlFor="tl" hint={age > 0 ? `Usia ${age} tahun` : 'Format HH/BB/TTTT'}>
                    <IconInput icon="calendar" id="tl" placeholder="HH/BB/TTTT" value={form.birth} onChange={(e) => setForm({ ...form, birth: e.target.value })} />
                  </Field>
                  <Field label="No. HP" htmlFor="hp">
                    <IconInput icon="phone-call" id="hp" placeholder="08xx" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                  </Field>
                  <div className="md:col-span-2">
                    <Dropdown<History>
                      label="Riwayat pap smear"
                      value={form.history}
                      onChange={(v) => setForm({ ...form, history: v })}
                      options={[
                        { value: 'Pertama kali', label: 'Pertama kali', icon: 'sparkles', tone: 'text-primary' },
                        { value: 'Pernah, hasil normal', label: 'Pernah, hasil normal', icon: 'check', tone: 'text-normal-fg' },
                        { value: 'Pernah, hasil abnormal', label: 'Pernah, hasil abnormal', icon: 'exclamation', tone: 'text-abnormal-strong' },
                      ]}
                    />
                  </div>
                  <Field label="Catatan klinis (opsional)" htmlFor="ct" className="md:col-span-2">
                    <Textarea id="ct" placeholder="Keluhan, riwayat HPV, dll." value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
                  </Field>
                </div>
              </div>
              <aside className="border-t border-line bg-surface p-6 xl:border-l xl:border-t-0">
                <div className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">Pratinjau</div>
                <div className="mt-4 rounded-[18px] bg-white p-4 shadow-card">
                  <div className="flex items-center gap-3">
                    <Avatar initials={form.name.trim() ? initials(form.name) : '?'} tone="lime" size={48} />
                    <div className="min-w-0 leading-tight">
                      <div className={cx('truncate text-[16px] font-semibold', form.name.trim() ? 'text-ink' : 'text-ink-4')}>{form.name.trim() || 'Nama pasien'}</div>
                      <div className="text-[13px] text-ink-3">{age > 0 ? `${age} tahun` : 'Usia -'}</div>
                    </div>
                  </div>
                  <div className="mt-4 flex items-center justify-between rounded-[12px] bg-surface px-3 py-2.5 text-[13px]">
                    <span className="flex items-center gap-1.5 text-ink-3">
                      <Fi name="id-badge" size={13} /> No. rekam medis
                    </span>
                    <b className="font-semibold text-ink">{nextRm || '…'}</b>
                  </div>
                </div>
                <ul className="mt-5 space-y-3 text-[13px] text-ink-2">
                  <li className="flex gap-2.5">
                    <Fi name="info" size={14} className="mt-[1px] text-primary" /> Nomor rekam medis dibuat otomatis setelah disimpan.
                  </li>
                  <li className="flex gap-2.5">
                    <Fi name="arrow-small-right" size={14} className="mt-[1px] text-primary" /> Setelah disimpan, Anda langsung masuk ke langkah upload gambar.
                  </li>
                </ul>
              </aside>
            </>
          )}
        </div>
      </section>
      <Toast show={toast.show}>{toast.msg}</Toast>
    </>
  )
}
