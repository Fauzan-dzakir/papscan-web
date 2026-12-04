import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Badge, ResultBadge, StatusBadge } from '../../components/ui/Badge'
import { Card, StatCard } from '../../components/ui/Card'
import { Checkbox, Field, Input, Radio, Segmented, Select, Textarea } from '../../components/ui/Form'
import { Logo } from '../../components/ui/Logo'
import { Stepper } from '../../components/ui/Stepper'
import { Pagination, Tabs } from '../../components/ui/Misc'

const colors = [
  ['Primary', '#2F5BEA'],
  ['Primary gelap', '#1D3FC4'],
  ['Primary lembut', '#EEF2FF'],
  ['Lime', '#C6F135'],
  ['Lime lembut', '#F4FBDC'],
  ['Ink', '#0F172A'],
  ['Kanvas', '#EEF0F4'],
  ['Surface', '#F6F7F9'],
  ['Normal bg', '#DBEAFE'],
  ['Normal teks', '#1E40AF'],
  ['Abnormal bg', '#FFEDD5'],
  ['Abnormal teks', '#9A3412'],
]

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <Card className="mt-5">
    <h2 className="card-title">{title}</h2>
    <div className="mt-4">{children}</div>
  </Card>
)

export default function DesignSystem() {
  const [seg, setSeg] = useState<'dokter' | 'admin'>('dokter')
  const [tab, setTab] = useState<'a' | 'b' | 'c'>('a')
  const [page, setPage] = useState(1)
  const [step, setStep] = useState(1)

  return (
    <div className="mx-auto max-w-[1180px] px-4 py-8">
      <div className="flex items-center justify-between">
        <Logo />
        <Link to="/" className="link text-[15px]">
          ← Beranda
        </Link>
      </div>
      <h1 className="page-title mt-8">Design system v2 · Soft cards</h1>
      <p className="page-sub">Kartu putih membulat di atas kanvas abu muda. Biru kobalt sebagai warna utama, lime sebagai pendamping. Oranye hanya untuk hasil Abnormal.</p>

      <Section title="Warna">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {colors.map(([n, c]) => (
            <div key={n}>
              <div className="h-16 rounded-[16px] border border-line" style={{ background: c }} />
              <div className="mt-2 text-[14px] font-medium">{n}</div>
              <div className="text-[13px] text-ink-3">{c}</div>
            </div>
          ))}
          <div className="col-span-2">
            <div className="h-16 rounded-[16px] bg-accent" />
            <div className="mt-2 text-[14px] font-medium">Gradien aksen</div>
            <div className="text-[13px] text-ink-3">135deg, #2F5BEA → #1D3FC4 60% → #172A8F</div>
          </div>
        </div>
      </Section>

      <Section title="Tipografi · Inter">
        <div className="space-y-2">
          <div className="page-title">Judul halaman 30/600</div>
          <div className="card-title">Judul kartu 17/600</div>
          <p className="text-[15px] text-ink-2">Teks isi 15/400 · ink-2</p>
          <p className="text-[13px] text-ink-3">Keterangan 13/400 · ink-3</p>
        </div>
      </Section>

      <Section title="Tombol (pill)">
        <div className="flex flex-wrap gap-3">
          <Button>Primary</Button>
          <Button variant="lime">Lime</Button>
          <Button variant="ink">Ink</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="outline-primary">Outline primary</Button>
          <Button variant="outline-danger">Koreksi</Button>
          <Button variant="danger">Simpan koreksi</Button>
          <Button variant="muted" disabled>
            Terkunci
          </Button>
        </div>
      </Section>

      <Section title="Badge">
        <div className="flex flex-wrap gap-2">
          <ResultBadge result="Normal" />
          <ResultBadge result="Abnormal" />
          <StatusBadge status="Perlu ditinjau" />
          <StatusBadge status="Menunggu verifikasi" />
          <StatusBadge status="Terverifikasi" />
          <StatusBadge status="Dikoreksi" />
          <Badge tone="violet">Khusus admin</Badge>
          <Badge tone="lime">Model v1.2</Badge>
        </div>
      </Section>

      <Section title="Input">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Nama lengkap" required htmlFor="a">
            <Input id="a" placeholder="Contoh: Siti Aminah" />
          </Field>
          <Field label="Kontrasepsi" htmlFor="b">
            <Select id="b">
              <option>Tidak memakai</option>
              <option>IUD (spiral)</option>
            </Select>
          </Field>
          <Field label="Catatan" htmlFor="c" className="md:col-span-2">
            <Textarea id="c" placeholder="Keluhan, riwayat HPV, dll." />
          </Field>
          <div className="flex flex-col gap-3">
            <Checkbox label="Tampilkan heatmap" defaultChecked />
            <Radio name="r" label="Pernah" defaultChecked />
            <Radio name="r" label="Belum pernah" />
          </div>
          <div className="space-y-3">
            <Segmented
              value={seg}
              onChange={setSeg}
              options={[
                { value: 'dokter', label: 'Dokter' },
                { value: 'admin', label: 'Admin' },
              ]}
            />
            <Tabs
              value={tab}
              onChange={setTab}
              items={[
                { value: 'a', label: 'Belum diverifikasi' },
                { value: 'b', label: 'Confidence rendah' },
                { value: 'c', label: 'Sudah dikoreksi' },
              ]}
            />
          </div>
        </div>
      </Section>

      <Section title="Stepper ikon dengan garis progres">
        <Stepper current={step} />
        <div className="flex gap-2">
          {[0, 1, 2, 3].map((i) => (
            <Button key={i} size="sm" variant={i === step ? 'primary' : 'outline'} onClick={() => setStep(i)}>
              Langkah {i + 1}
            </Button>
          ))}
        </div>
      </Section>

      <Section title="Kartu KPI">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard accent label="Pemeriksaan bulan ini" value="128" hint="+12 dari bulan lalu" />
          <StatCard label="Hasil abnormal" value="23" valueClass="text-abnormal-strong" hint="18% dari pemeriksaan" />
          <StatCard label="Perlu ditinjau" value="7" valueClass="text-abnormal-strong" hint="Keyakinan di bawah 70%" />
          <StatCard label="Koreksi dari Anda" value="9" valueClass="text-primary" hint="Membantu model belajar" />
        </div>
      </Section>

      <Section title="Tabel & paginasi">
        <table className="tbl">
          <thead>
            <tr>
              <th>Pasien</th>
              <th>Tanggal</th>
              <th>Hasil</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <div className="font-medium">Siti Aminah</div>
                <div className="text-[13px] text-ink-3">RM-00231</div>
              </td>
              <td>3 Des 2026</td>
              <td>
                <ResultBadge result="Abnormal" />
              </td>
            </tr>
          </tbody>
        </table>
        <div className="mt-4">
          <Pagination page={page} pages={3} onPage={setPage} />
        </div>
      </Section>
    </div>
  )
}
