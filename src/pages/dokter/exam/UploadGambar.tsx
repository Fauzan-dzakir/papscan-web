import { useEffect, useRef, useState, type DragEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, btnClass } from '../../../components/ui/Button'
import { Card, PageHeader } from '../../../components/ui/Card'
import { Badge } from '../../../components/ui/Badge'
import { Stepper } from '../../../components/ui/Stepper'
import { Fi } from '../../../components/ui/Icon'
import { Toast } from '../../../components/ui/Misc'
import { cx } from '../../../lib/cx'
import { useToast } from '../../../lib/useToast'
import { useApp, type UploadedFile } from '../../../context/AppContext'
import { deleteImage, uploadImage } from '../../../services/api'
import { errMsg } from '../../../services/http'
import { EXAM_PATH, InfoBar, useExamDraft } from './shared'

const MAX_MB = 20
const MIN_SIDE = 1024
const MAX_FILES = 20
const OK_EXT = ['bmp', 'jpg', 'jpeg', 'png']

/** Cek cepat di browser (format & ukuran) supaya file yang pasti ditolak tidak perlu dikirim. Keputusan akhir dari server. */
function quickReject(f: File): UploadedFile | null {
  const ext = f.name.split('.').pop()?.toLowerCase() ?? ''
  const formatOk = OK_EXT.includes(ext)
  const sizeMb = Math.round((f.size / 1024 / 1024) * 10) / 10
  const sizeOk = f.size <= MAX_MB * 1024 * 1024
  if (formatOk && sizeOk) return null
  return {
    id: crypto.randomUUID(),
    name: f.name,
    width: 0,
    height: 0,
    sizeMb,
    status: 'Ditolak',
    reason: !formatOk ? 'Format tidak didukung. Gunakan BMP, JPG, atau PNG.' : `Ukuran file melebihi ${MAX_MB} MB.`,
    sharp: true,
    formatOk,
    sizeOk,
    resOk: true,
  }
}

export default function UploadGambar() {
  const draft = useExamDraft()
  const { setExam } = useApp()
  const nav = useNavigate()
  const toast = useToast()
  const [files, setFiles] = useState<UploadedFile[]>(draft.files)
  const [uploading, setUploading] = useState<{ key: string; name: string }[]>([])
  const [drag, setDrag] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const p = draft.patient!
  const examId = draft.examId!

  // daftar file ikut disimpan di draf (dipakai langkah Pilih Sel)
  useEffect(() => {
    setExam((d) => ({ ...d, files }))
  }, [files, setExam])

  const addFiles = async (list: FileList | null) => {
    if (!list) return
    const room = MAX_FILES - files.filter((f) => f.status === 'Valid').length - uploading.length
    const all = Array.from(list)
    if (all.length > room) toast.fire(`Maksimal ${MAX_FILES} gambar per pemeriksaan. ${Math.max(0, room)} file pertama yang diupload.`)
    for (const f of all.slice(0, Math.max(0, room))) {
      const local = quickReject(f)
      if (local) {
        setFiles((cur) => [...cur, local])
        continue
      }
      const key = crypto.randomUUID()
      setUploading((u) => [...u, { key, name: f.name }])
      try {
        const res = await uploadImage(examId, f)
        setFiles((cur) => [...cur, res])
      } catch (e) {
        toast.fire(`${f.name}: ${errMsg(e)}`)
      } finally {
        setUploading((u) => u.filter((x) => x.key !== key))
      }
    }
  }

  const removeFile = async (f: UploadedFile) => {
    if (f.status === 'Valid') {
      try {
        await deleteImage(examId, f.id)
      } catch (e) {
        toast.fire(errMsg(e))
        return
      }
    }
    setFiles((l) => l.filter((x) => x.id !== f.id))
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDrag(false)
    addFiles(e.dataTransfer.files)
  }

  const valid = files.filter((f) => f.status === 'Valid')
  const n = files.length
  const blurry = files.filter((f) => f.status === 'Valid' && !f.sharp)
  const checks = [
    { icon: 'picture', ok: files.every((f) => f.formatOk), t: 'Format file didukung', d: `${files.filter((f) => f.formatOk).length} dari ${n} file` },
    { icon: 'database', ok: files.every((f) => f.sizeOk), t: `Ukuran file di bawah ${MAX_MB} MB`, d: `${files.filter((f) => f.sizeOk).length} dari ${n} file` },
    {
      icon: 'expand',
      ok: files.every((f) => f.resOk),
      t: `Resolusi minimal ${MIN_SIDE} px`,
      d: files.every((f) => f.resOk) ? `${n} dari ${n} file` : files.filter((f) => !f.resOk).map((f) => `${f.name} gagal (${f.width} × ${f.height} px)`).join(', '),
    },
    {
      icon: 'eye',
      ok: blurry.length === 0,
      t: 'Gambar cukup tajam',
      d: blurry.length ? `${blurry.map((f) => f.name).join(', ')} tampak buram. Boleh lanjut, tapi sebaiknya foto ulang.` : 'Tidak ada gambar buram',
    },
  ]
  const totalMb = files.reduce((a, f) => a + f.sizeMb, 0)
  const busy = uploading.length > 0

  const next = () => {
    setExam((d) => ({ ...d, files }))
    nav(EXAM_PATH.pick)
  }

  return (
    <>
      <PageHeader title="Pemeriksaan Baru" sub="Upload gambar lapang pandang dari mikroskop. Sistem mengecek setiap file sebelum dianalisis." />
      <Stepper current={1} />
      <InfoBar
        items={[
          { icon: 'user', label: 'Pasien', value: p.name },
          { icon: 'id-badge', label: 'No. rekam medis', value: p.id },
          { icon: 'cake-birthday', label: 'Usia', value: `${p.age} tahun` },
          { icon: 'calendar', label: 'Tanggal periksa', value: draft.date || '-' },
        ]}
        action={{ label: 'Ganti pasien', to: '/dokter/pemeriksaan-baru', icon: 'user-pen' }}
      />

      <div className="grid items-stretch gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        {/* area upload */}
        <Card className="flex flex-col">
          <input
            ref={input}
            type="file"
            multiple
            accept=".bmp,.jpg,.jpeg,.png"
            hidden
            onChange={(e) => {
              addFiles(e.target.files)
              e.target.value = ''
            }}
          />
          <div className="flex items-center justify-between">
            <h2 className="card-title">Upload gambar pap smear</h2>
            <span className="inline-flex items-center gap-1.5 text-[13px] text-ink-3">
              <Fi name="microscope" size={13} /> Perbesaran 40× disarankan
            </span>
          </div>
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDrag(true)
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={onDrop}
            onClick={() => input.current?.click()}
            className={cx(
              'group mt-4 flex flex-1 cursor-pointer flex-col items-center justify-center rounded-[22px] border-2 border-dashed px-6 py-10 text-center transition-all duration-200',
              drag ? 'scale-[1.01] border-primary bg-primary-soft' : 'border-[#CBD5E1] bg-[#FAFBFC] hover:border-primary/60 hover:bg-primary-soft/40',
            )}
          >
            <span className={cx('grid h-16 w-16 place-items-center rounded-[20px] bg-white text-primary shadow-card transition-transform duration-300', drag ? '-translate-y-1 scale-110' : 'group-hover:-translate-y-1')}>
              <Fi name="cloud-upload-alt" size={28} />
            </span>
            <div className="mt-4 text-[18px] font-semibold text-ink">{drag ? 'Lepaskan untuk mengupload' : 'Tarik gambar ke sini'}</div>
            <div className="mt-1 text-[14px] text-ink-3">atau klik untuk memilih file dari komputer</div>
            <span className={btnClass('primary', 'md', 'mt-4 pointer-events-none')}>
              <Fi name="folder-open" /> Pilih file
            </span>
            <div className="mt-5 flex flex-wrap justify-center gap-2 text-[12px] text-ink-3">
              {['BMP, JPG, PNG', `Sisi terpanjang ≥ ${MIN_SIDE} px`, `Maks ${MAX_MB} MB per file`].map((t) => (
                <span key={t} className="rounded-pill border border-line bg-white px-2.5 py-1">
                  {t}
                </span>
              ))}
            </div>
          </div>
        </Card>

        {/* pengecekan otomatis */}
        <Card className="flex flex-col">
          <h2 className="card-title">Pemeriksaan otomatis</h2>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[
              { v: valid.length, l: 'Valid', c: 'text-ok-fg bg-ok-bg/60' },
              { v: n - valid.length, l: 'Ditolak', c: 'text-danger-fg bg-danger-bg' },
              { v: `${totalMb.toLocaleString('id-ID', { maximumFractionDigits: 1 })}`, l: 'MB total', c: 'text-ink bg-surface' },
            ].map((s) => (
              <div key={s.l} className={cx('rounded-[14px] px-2 py-2.5', s.c)}>
                <div className="text-[20px] font-bold leading-none">{s.v}</div>
                <div className="mt-1 text-[12px] opacity-80">{s.l}</div>
              </div>
            ))}
          </div>
          <ul className="mt-4 space-y-2.5">
            {checks.map((c) => (
              <li key={c.t} className={cx('flex items-start gap-3 rounded-[14px] border px-3 py-2.5', c.ok ? 'border-line' : 'border-danger-line bg-danger-bg/60')}>
                <span className={cx('grid h-8 w-8 shrink-0 place-items-center rounded-[10px]', c.ok ? 'bg-primary-soft text-primary' : 'bg-[#FEE2E2] text-danger-fg')}>
                  <Fi name={c.icon} size={14} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium text-ink">{c.t}</div>
                  <div className="text-[12px] text-ink-3">{n ? c.d : '-'}</div>
                </div>
                <span className={cx('mt-1.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-white', c.ok ? 'bg-primary' : 'bg-danger-fg')}>
                  <Fi name={c.ok ? 'check' : 'exclamation'} size={9} />
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-auto pt-5">
            <Button className="h-12 w-full" disabled={valid.length === 0 || busy} onClick={next}>
              {busy ? (
                <>
                  <Fi name="spinner" className="spin" /> Mengupload {uploading.length} file…
                </>
              ) : (
                <>
                  Lanjut: pilih sel ({valid.length} gambar) <Fi name="arrow-small-right" size={18} />
                </>
              )}
            </Button>
            <p className="mt-2.5 text-center text-[12px] text-ink-3">File yang ditolak tidak ikut dianalisis.</p>
          </div>
        </Card>
      </div>

      {/* daftar file */}
      <Card className="mt-5">
        <div className="flex items-center justify-between">
          <h3 className="card-title">File diupload ({files.length + uploading.length})</h3>
          {files.some((f) => f.status === 'Ditolak') && (
            <button
              onClick={() => setFiles((l) => l.filter((x) => x.status === 'Valid'))}
              className="inline-flex items-center gap-1.5 rounded-pill bg-danger-bg px-3 py-1.5 text-[13px] font-semibold text-danger-fg transition hover:bg-danger-fg hover:text-white"
            >
              <Fi name="trash" size={13} /> Hapus file ditolak
            </button>
          )}
        </div>
        {files.length === 0 && !busy ? (
          <p className="mt-6 py-6 text-center text-[14px] text-ink-3">Belum ada file. Upload minimal satu gambar lapang pandang.</p>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {uploading.map((u) => (
              <div key={u.key} className="overflow-hidden rounded-[20px] border border-line bg-white">
                <div className="grid h-[120px] place-items-center bg-surface text-ink-3">
                  <Fi name="spinner" size={24} className="spin" />
                </div>
                <div className="px-4 py-3">
                  <div className="truncate text-[15px] font-semibold text-ink">{u.name}</div>
                  <div className="text-[13px] text-ink-3">Mengupload & memeriksa kualitas…</div>
                </div>
              </div>
            ))}
            {files.map((f) => {
              const bad = f.status === 'Ditolak'
              return (
                <div key={f.id} className={cx('group relative overflow-hidden rounded-[20px] border transition hover:shadow-pop', bad ? 'border-danger-line bg-danger-bg' : 'border-line bg-white')}>
                  <div className="relative h-[120px] overflow-hidden bg-surface">
                    {bad || !f.preview ? (
                      <div className={cx('grid h-full place-items-center', bad ? 'bg-[#FEE2E2] text-danger-fg' : 'text-ink-3')}>
                        <Fi name="picture" size={30} />
                      </div>
                    ) : (
                      <img src={f.preview} alt="" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                    )}
                    <span className="absolute left-3 top-3">
                      <Badge tone={bad ? 'danger' : 'ok'}>
                        <Fi name={bad ? 'exclamation' : 'check'} size={10} className="mr-1" />
                        {f.status}
                      </Badge>
                    </span>
                    <button
                      aria-label={`Hapus ${f.name}`}
                      onClick={() => removeFile(f)}
                      className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-white/90 text-ink-2 shadow-card transition hover:bg-danger-fg hover:text-white"
                    >
                      <Fi name="trash" size={13} />
                    </button>
                  </div>
                  <div className="px-4 py-3">
                    <div className="truncate text-[15px] font-semibold text-ink">{f.name}</div>
                    <div className="text-[13px] text-ink-3">
                      {f.width ? `${f.width} × ${f.height} px · ` : ''}
                      {f.sizeMb.toLocaleString('id-ID')} MB{!bad && (f.sharp ? ' · fokus baik' : ' · tampak buram')}
                    </div>
                    {bad && <div className="mt-1 text-[13px] text-danger-fg">{f.reason}</div>}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>
      <Toast show={toast.show}>{toast.msg}</Toast>
    </>
  )
}
