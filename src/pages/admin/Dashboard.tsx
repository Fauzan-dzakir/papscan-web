import { ButtonLink } from '../../components/ui/Button'
import { IconAction, PillAction } from '../../components/ui/Dropdown'
import { MIN_FEEDBACK, useModelFlow } from '../../components/admin/ModelFlow'
import { Card, PageHeader, StatCard } from '../../components/ui/Card'
import { Badge } from '../../components/ui/Badge'
import { Avatar, CellThumb } from '../../components/ui/Misc'
import { cx } from '../../lib/cx'
import { groupOf, fmtPct } from '../../lib/cells'
import { activeUsers, adminCorrections, adminStats, correctionsByType, modelVersions } from '../../mocks/admin'
import { useApp } from '../../context/AppContext'
import type { CellType } from '../../types'

const verBar: Record<string, string> = { Aktif: 'bg-primary text-white', Ditolak: 'bg-[#FDBA74] text-abnormal-fg', Diarsipkan: 'bg-[#CBD5E1] text-ink' }
const verBadge: Record<string, { tone: 'ok' | 'abnormal' | 'neutral'; label: string }> = {
  Aktif: { tone: 'ok', label: 'Aktif' },
  Ditolak: { tone: 'abnormal', label: 'Ditolak' },
  Diarsipkan: { tone: 'neutral', label: 'Diarsipkan' },
}

export default function AdminDashboard() {
  const { feedbackCount, activeVersion } = useApp()
  const flow = useModelFlow()
  const versions = [...modelVersions].reverse()
  const scale = (a: number) => ((a - 93) / (97 - 93)) * 100

  return (
    <>
      <PageHeader
        title="Dashboard admin"
        sub="Kondisi model, data koreksi, dan pengguna · Desember 2026"
        actions={
          <>
            <ButtonLink to="/admin/pengguna" variant="outline" className="h-12">
              Kelola pengguna
            </ButtonLink>
            <ButtonLink to="/admin/feedback" className="h-12">
              Tinjau feedback
            </ButtonLink>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard accent icon="brain" label="Model aktif" value={activeVersion} hint={`Akurasi uji ${activeVersion === 'v1.3' ? '96,4%' : '96,0%'} · sejak ${activeVersion === 'v1.3' ? '4 Des' : '14 Nov'}`} />
        <StatCard
          icon="comment-medical"
          label="Koreksi dokter"
          value={feedbackCount}
          hint={!flow.enough ? `${flow.need} lagi sebelum latih ulang (min. ${MIN_FEEDBACK})` : flow.reviewed ? `${flow.feedbackUsed} lolos tinjauan · siap latih ulang` : `Min. ${MIN_FEEDBACK} terpenuhi · menunggu tinjauan`}
        >
          <div className="mt-3 h-2 overflow-hidden rounded-pill bg-[#EEF0F4]">
            <div className="h-full rounded-pill bg-lime" style={{ width: `${Math.min(100, (feedbackCount / MIN_FEEDBACK) * 100)}%` }} />
          </div>
        </StatCard>
        <StatCard icon="microscope" label="Pemeriksaan di sistem" value={adminStats.examsInSystem} hint={`Bulan ini, oleh ${adminStats.doctors} dokter`} />
        <StatCard icon="database" label="Penyimpanan lokal" value={`${adminStats.storageGb.toLocaleString('id-ID')} GB`} hint={`Dari ${adminStats.storageMax} GB · ${adminStats.images.toLocaleString('id-ID')} gambar`}>
          <div className="mt-3 h-2 overflow-hidden rounded-pill bg-[#EEF0F4]">
            <div className="h-full rounded-pill bg-primary" style={{ width: `${(adminStats.storageGb / adminStats.storageMax) * 100}%` }} />
          </div>
        </StatCard>
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-[1fr_486px]">
        <Card>
          <div className="flex items-start justify-between">
            <div>
              <h2 className="card-title">Akurasi per versi model</h2>
              <p className="text-[13px] text-ink-3">Diuji pada 810 sel (20% data SIPaKMeD)</p>
            </div>
            <PillAction to="/admin/model" icon="brain" iconRight="arrow-small-right">
              Manajemen model
            </PillAction>
          </div>
          <div className="mt-4 space-y-3">
            {versions.map((v) => (
              <div key={v.version} className="grid grid-cols-[44px_1fr_92px] items-center gap-3">
                <span className="text-[14px] font-medium">{v.version}</span>
                <div className="h-9 rounded-[10px] bg-surface">
                  <div className={cx('flex h-full items-center justify-end rounded-[10px] px-3 text-[14px] font-semibold', verBar[v.status])} style={{ width: `${Math.max(scale(v.accuracy), 30)}%` }}>
                    {fmtPct(v.accuracy)}
                  </div>
                </div>
                <Badge tone={verBadge[v.status].tone} className="justify-center">
                  {verBadge[v.status].label}
                </Badge>
              </div>
            ))}
          </div>
          <div className="mt-5 rounded-[14px] border border-[#D9F08A] bg-lime-soft px-4 py-3 text-[14px] text-lime-ink">Versi baru hanya diaktifkan bila akurasinya lebih tinggi dari versi aktif.</div>
        </Card>

        <Card>
          <h2 className="card-title">Koreksi per jenis sel</h2>
          <p className="text-[13px] text-ink-3">Label akhir dari dokter, {feedbackCount} koreksi</p>
          <div className="mt-3 space-y-3">
            {correctionsByType.map((c) => (
              <div key={c.type}>
                <div className="flex justify-between text-[14px]">
                  <span>{c.type}</span>
                  <b className="font-semibold">{c.count} koreksi</b>
                </div>
                <div className="mt-1.5 h-[7px] overflow-hidden rounded-pill bg-[#EEF0F4]">
                  <div className={cx('h-full rounded-pill', groupOf(c.type as CellType) === 'Normal' ? 'bg-primary' : 'bg-abnormal-bar')} style={{ width: `${(c.count / 24) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_486px]">
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="card-title">Feedback menunggu tinjauan</h2>
            <PillAction to="/admin/feedback" icon="list-check" iconRight="arrow-small-right">
              Lihat semua
            </PillAction>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Sel</th>
                  <th>Model → dokter</th>
                  <th>Oleh</th>
                  <th>Tanggal</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {adminCorrections.slice(0, 3).map((c) => (
                  <tr key={c.id}>
                    <td>
                      <span className="flex items-center gap-2.5 whitespace-nowrap">
                        <CellThumb src={c.img} size={40} />
                        {c.rm} · Sel {c.cell}
                      </span>
                    </td>
                    <td className="leading-tight">
                      <span className="text-ink-3 line-through">{c.from.replace('-Intermediate', '')}</span> → <b className="font-semibold">{c.to}</b>
                    </td>
                    <td className="whitespace-nowrap">{c.doctor}</td>
                    <td className="whitespace-nowrap text-ink-2">{c.date.replace(' 2026', '')}</td>
                    <td className="text-right">
                      <IconAction to="/admin/feedback" icon="search-alt" label="Tinjau koreksi" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <div className="flex items-start justify-between">
            <div>
              <h2 className="card-title">Pengguna paling aktif</h2>
              <p className="text-[13px] text-ink-3">6 dokter · 1 admin terdaftar</p>
            </div>
            <PillAction to="/admin/pengguna" icon="users-alt" tone="neutral">
              Kelola
            </PillAction>
          </div>
          <ul className="mt-3 space-y-3">
            {activeUsers.map((u) => (
              <li key={u.name} className="flex items-center gap-3">
                <Avatar initials={u.initials} tone={u.tone} />
                <div className="leading-tight">
                  <div className="text-[14px] font-semibold">{u.name}</div>
                  <div className="text-[13px] text-ink-3">{u.exams} pemeriksaan · bulan ini</div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  )
}
