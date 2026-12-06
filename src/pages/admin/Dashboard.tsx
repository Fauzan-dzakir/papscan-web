import { useEffect, useState } from 'react'
import { ButtonLink } from '../../components/ui/Button'
import { IconAction, PillAction } from '../../components/ui/Dropdown'
import { useModelFlow } from '../../components/admin/ModelFlow'
import { Card, PageHeader, StatCard } from '../../components/ui/Card'
import { Badge } from '../../components/ui/Badge'
import { Fi } from '../../components/ui/Icon'
import { Avatar, CellThumb } from '../../components/ui/Misc'
import { cx } from '../../lib/cx'
import { groupOf, fmtPct } from '../../lib/cells'
import { BULAN_PANJANG } from '../../lib/date'
import { useApp } from '../../context/AppContext'
import { getActiveUsers, getAdminCorrections, getAdminStats, getModelVersions } from '../../services/api'
import { errMsg } from '../../services/http'
import type { ActiveUser, AdminStats, CellType, Correction, ModelVersion } from '../../types'

const verBar: Record<string, string> = { Aktif: 'bg-primary text-white', Kandidat: 'bg-lime text-ink', Ditolak: 'bg-[#FDBA74] text-abnormal-fg', Diarsipkan: 'bg-[#CBD5E1] text-ink' }
const verBadge: Record<string, { tone: 'ok' | 'abnormal' | 'neutral' | 'primary'; label: string }> = {
  Aktif: { tone: 'ok', label: 'Aktif' },
  Kandidat: { tone: 'primary', label: 'Kandidat' },
  Ditolak: { tone: 'abnormal', label: 'Ditolak' },
  Diarsipkan: { tone: 'neutral', label: 'Diarsipkan' },
}

export default function AdminDashboard() {
  const { feedbackCount, refreshFeedback } = useApp()
  const flow = useModelFlow()
  const [stats, setStats] = useState<AdminStats | null>(null)
  const [activeUsers, setActiveUsers] = useState<ActiveUser[]>([])
  const [pending, setPending] = useState<Correction[]>([])
  const [versions, setVersions] = useState<ModelVersion[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    getAdminStats()
      .then(setStats)
      .catch((e) => setError(errMsg(e)))
    getActiveUsers()
      .then(setActiveUsers)
      .catch(() => undefined)
    getAdminCorrections()
      .then((l) => setPending(l.filter((c) => !c.reviewed)))
      .catch(() => undefined)
    getModelVersions()
      .then((l) => setVersions([...l].reverse()))
      .catch(() => undefined)
    refreshFeedback()
  }, [refreshFeedback])

  const now = new Date()
  const accs = versions.map((v) => v.accuracy)
  const lo = Math.min(93, ...accs.map((a) => Math.floor(a) - 1))
  const hi = Math.max(97, ...accs.map((a) => Math.ceil(a)))
  const scale = (a: number) => ((a - lo) / (hi - lo)) * 100
  const nTest = versions.find((v) => v.status === 'Aktif')?.nTest
  const byType = stats?.feedback.byType ?? []
  const maxType = Math.max(1, ...byType.map((c) => c.count))

  return (
    <>
      <PageHeader
        title="Dashboard admin"
        sub={`Kondisi model, data koreksi, dan pengguna · ${BULAN_PANJANG[now.getMonth()]} ${now.getFullYear()}`}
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
      {error && (
        <p role="alert" className="mb-5 flex items-center gap-1.5 rounded-[14px] bg-danger-bg px-4 py-3 text-[14px] text-danger-fg">
          <Fi name="exclamation" size={13} /> {error}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          accent
          icon="brain"
          label="Model aktif"
          value={stats?.activeVersion ?? '—'}
          hint={stats ? (stats.activeVersion ? `Akurasi uji ${fmtPct(stats.activeAccuracy ?? 0)} · sejak ${stats.activeSince}` : 'Belum ada model aktif') : 'Memuat…'}
        />
        <StatCard
          icon="comment-medical"
          label="Koreksi dokter"
          value={feedbackCount}
          hint={!flow.enough ? `${flow.need} lagi sebelum latih ulang (min. ${flow.min})` : flow.reviewed ? `${flow.feedbackUsed} lolos tinjauan · siap latih ulang` : `Min. ${flow.min} terpenuhi · menunggu tinjauan`}
        >
          <div className="mt-3 h-2 overflow-hidden rounded-pill bg-[#EEF0F4]">
            <div className="h-full rounded-pill bg-lime" style={{ width: `${Math.min(100, ((feedbackCount - flow.discarded) / flow.min) * 100)}%` }} />
          </div>
        </StatCard>
        <StatCard icon="microscope" label="Pemeriksaan di sistem" value={stats?.examsInSystem ?? '—'} hint={stats ? `Semua waktu · ${stats.doctors} dokter aktif` : ''} />
        <StatCard
          icon="database"
          label="Penyimpanan lokal"
          value={stats ? `${stats.storageGb.toLocaleString('id-ID')} GB` : '—'}
          hint={stats ? `Dari ${stats.storageMax.toLocaleString('id-ID')} GB · ${stats.images.toLocaleString('id-ID')} gambar` : ''}
        >
          <div className="mt-3 h-2 overflow-hidden rounded-pill bg-[#EEF0F4]">
            <div className="h-full rounded-pill bg-primary" style={{ width: `${stats ? Math.min(100, (stats.storageGb / stats.storageMax) * 100) : 0}%` }} />
          </div>
        </StatCard>
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1fr)_486px]">
        <Card>
          <div className="flex items-start justify-between">
            <div>
              <h2 className="card-title">Akurasi per versi model</h2>
              <p className="text-[13px] text-ink-3">{nTest ? `Diuji pada ${nTest} sel test set yang sama` : 'Akurasi pada test set'}</p>
            </div>
            <PillAction to="/admin/model" icon="brain" iconRight="arrow-small-right">
              Manajemen model
            </PillAction>
          </div>
          <div className="mt-4 space-y-3">
            {versions.length === 0 && <p className="text-[14px] text-ink-3">Belum ada versi model terpasang.</p>}
            {versions.map((v) => (
              <div key={v.version} className="grid grid-cols-[44px_minmax(0,1fr)_92px] items-center gap-3">
                <span className="text-[14px] font-medium">{v.version}</span>
                <div className="h-9 rounded-[10px] bg-surface">
                  <div className={cx('flex h-full items-center justify-end rounded-[10px] px-3 text-[14px] font-semibold', verBar[v.status])} style={{ width: `${Math.min(100, Math.max(scale(v.accuracy), 30))}%` }}>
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
            {stats && byType.length === 0 && <p className="text-[14px] text-ink-3">Belum ada koreksi dari pemeriksaan yang sudah final.</p>}
            {byType.map((c) => (
              <div key={c.type}>
                <div className="flex justify-between text-[14px]">
                  <span>{c.type}</span>
                  <b className="font-semibold">{c.count} koreksi</b>
                </div>
                <div className="mt-1.5 h-[7px] overflow-hidden rounded-pill bg-[#EEF0F4]">
                  <div className={cx('h-full rounded-pill', groupOf(c.type as CellType) === 'Normal' ? 'bg-primary' : 'bg-abnormal-bar')} style={{ width: `${(c.count / maxType) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_486px]">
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
                {pending.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-ink-3">
                      Tidak ada koreksi yang menunggu tinjauan.
                    </td>
                  </tr>
                )}
                {pending.slice(0, 3).map((c) => (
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
              <p className="text-[13px] text-ink-3">{stats ? `${stats.doctors} dokter aktif · 30 hari terakhir` : '30 hari terakhir'}</p>
            </div>
            <PillAction to="/admin/pengguna" icon="users-alt" tone="neutral">
              Kelola
            </PillAction>
          </div>
          <ul className="mt-3 space-y-3">
            {activeUsers.length === 0 && <li className="text-[14px] text-ink-3">Belum ada pemeriksaan dalam 30 hari terakhir.</li>}
            {activeUsers.map((u) => (
              <li key={u.name} className="flex items-center gap-3">
                <Avatar initials={u.initials} tone={u.tone} />
                <div className="leading-tight">
                  <div className="text-[14px] font-semibold">{u.name}</div>
                  <div className="text-[13px] text-ink-3">{u.exams} pemeriksaan · 30 hari terakhir</div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  )
}
