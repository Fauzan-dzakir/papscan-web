import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { Card, PageHeader } from '../../../components/ui/Card'
import { Field, Input, Radio, Select, Textarea } from '../../../components/ui/Form'
import { Crumbs } from '../../../components/ui/Misc'
import { createPatient, getPatient, peekNextRm, updatePatient } from '../../../services/api'
import { errMsg } from '../../../services/http'
import type { Patient } from '../../../types'

const empty = { name: '', birthDate: '', phone: '', address: '', hpht: '', contraception: 'Tidak memakai', hadPapBefore: false, note: '' }

export default function PasienForm() {
  const { id } = useParams()
  const edit = Boolean(id)
  const nav = useNavigate()
  const [orig, setOrig] = useState<Patient | null>(null)
  const [f, setF] = useState(empty)
  const [err, setErr] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [nextRm, setNextRm] = useState('')

  useEffect(() => {
    if (!id) {
      peekNextRm()
        .then(setNextRm)
        .catch(() => setNextRm(''))
      return
    }
    getPatient(id)
      .then((p) => {
        setOrig(p)
        setF({ name: p.name, birthDate: p.birthDate, phone: p.phone, address: p.address, hpht: p.hpht, contraception: p.contraception, hadPapBefore: p.hadPapBefore, note: p.note })
      })
      .catch((e) => setErr({ form: errMsg(e) }))
  }, [id])

  const set = <K extends keyof typeof empty>(k: K, v: (typeof empty)[K]) => setF((x) => ({ ...x, [k]: v }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const er: Record<string, string> = {}
    if (!f.name.trim()) er.name = 'Nama lengkap wajib diisi.'
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(f.birthDate)) er.birthDate = 'Format tanggal hh/bb/tttt.'
    setErr(er)
    if (Object.keys(er).length) return
    setBusy(true)
    try {
      // usia dihitung server dari tanggal lahir
      if (edit && id) {
        await updatePatient(id, f)
        nav(`/dokter/pasien/${id}`)
      } else {
        const p = await createPatient(f)
        nav(`/dokter/pasien/${p.id}`)
      }
    } catch (x) {
      setErr({ form: errMsg(x) })
      setBusy(false)
    }
  }

  const rm = edit ? (orig?.id ?? id) : nextRm || '…'

  return (
    <>
      <PageHeader
        crumbs={<Crumbs items={[{ label: 'Pasien', to: '/dokter/pasien' }, { label: edit ? `${orig?.name ?? ''} · Edit` : 'Tambah pasien' }]} />}
        title={edit ? 'Edit data pasien' : 'Tambah pasien'}
        sub={edit ? `Perbarui data ${orig?.name ?? ''} (${rm}).` : 'Isi data pasien baru sebelum pemeriksaan pap smear.'}
      />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_354px]">
        <Card>
          <form onSubmit={submit} noValidate>
            <h2 className="card-title">Data diri</h2>
            <div className="mt-4 grid gap-x-4 gap-y-5 md:grid-cols-2">
              <Field label="Nama lengkap" required htmlFor="nm">
                <Input id="nm" placeholder="Contoh: Siti Aminah" value={f.name} onChange={(e) => set('name', e.target.value)} aria-invalid={!!err.name} />
                {err.name && <p className="mt-1.5 text-[13px] text-danger-fg">{err.name}</p>}
              </Field>
              <Field label="No. rekam medis" htmlFor="rm" hint="Dibuat otomatis oleh sistem">
                <Input id="rm" value={rm} disabled className="bg-[#EEF0F4]" />
              </Field>
              <Field label="Tanggal lahir" required htmlFor="tl">
                <Input id="tl" placeholder="hh/bb/tttt" value={f.birthDate} onChange={(e) => set('birthDate', e.target.value)} aria-invalid={!!err.birthDate} />
                {err.birthDate && <p className="mt-1.5 text-[13px] text-danger-fg">{err.birthDate}</p>}
              </Field>
              <Field label="No. HP" htmlFor="hp">
                <Input id="hp" placeholder="08xx-xxxx-xxxx" value={f.phone} onChange={(e) => set('phone', e.target.value)} />
              </Field>
              <Field label="Alamat" htmlFor="al" className="md:col-span-2">
                <Textarea id="al" rows={2} placeholder="Alamat tempat tinggal" value={f.address} onChange={(e) => set('address', e.target.value)} />
              </Field>
            </div>

            <div className="my-5 h-px bg-line" />
            <h2 className="card-title">Informasi klinis</h2>
            <div className="mt-4 grid gap-x-4 gap-y-5 md:grid-cols-2">
              <Field label="Hari pertama haid terakhir" htmlFor="hpht">
                <Input id="hpht" placeholder="hh/bb/tttt" value={f.hpht} onChange={(e) => set('hpht', e.target.value)} />
              </Field>
              <Field label="Kontrasepsi" htmlFor="kb">
                <Select id="kb" value={f.contraception} onChange={(e) => set('contraception', e.target.value)}>
                  <option>Tidak memakai</option>
                  <option>IUD (spiral)</option>
                  <option>Pil KB</option>
                  <option>Suntik KB</option>
                  <option>Implan</option>
                  <option>Kondom</option>
                </Select>
              </Field>
            </div>
            <fieldset className="mt-6">
              <legend className="label">Pernah pap smear sebelumnya?</legend>
              <div className="flex flex-col gap-2.5 pl-0.5">
                <Radio name="pap" label="Pernah" checked={f.hadPapBefore} onChange={() => set('hadPapBefore', true)} />
                <Radio name="pap" label="Belum pernah" checked={!f.hadPapBefore} onChange={() => set('hadPapBefore', false)} />
              </div>
            </fieldset>
            <Field label="Catatan untuk dokter" htmlFor="cd" className="mt-6">
              <Textarea id="cd" rows={3} placeholder="Keluhan, riwayat penyakit, dll." value={f.note} onChange={(e) => set('note', e.target.value)} />
            </Field>
            {err.form && <p className="mt-5 text-[14px] text-danger-fg">{err.form}</p>}
            <div className="mt-5 flex gap-3">
              <Button type="submit" className="h-12" disabled={busy}>
                {edit ? 'Simpan perubahan' : 'Simpan pasien'}
              </Button>
              <Button variant="outline" className="h-12" onClick={() => nav(-1)}>
                Batal
              </Button>
            </div>
          </form>
        </Card>

        <div className="space-y-5">
          <Card>
            <h2 className="card-title">Catatan</h2>
            <p className="mt-3 text-[14px] leading-relaxed text-ink-2">
              Kolom bertanda <span className="text-danger-fg">*</span> wajib diisi. Nomor rekam medis dibuat otomatis dan tidak bisa diubah.
            </p>
            <p className="mt-2 text-[14px] leading-relaxed text-ink-2">
              Setelah disimpan, pasien bisa langsung dipilih di{' '}
              <Link to="/dokter/pemeriksaan-baru" className="text-primary hover:underline">
                Pemeriksaan Baru
              </Link>
              .
            </p>
          </Card>
          {edit && (
            <Card>
              <h2 className="card-title">Riwayat perubahan</h2>
              <p className="mt-2 text-[14px] text-ink-2">Terakhir diubah 2 Des 2026, 09.15 oleh dr. Rina Lestari.</p>
            </Card>
          )}
        </div>
      </div>
    </>
  )
}
