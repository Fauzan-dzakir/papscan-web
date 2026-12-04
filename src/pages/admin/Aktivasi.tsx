import { useEffect, useState } from 'react'
import { ButtonLink } from '../../components/ui/Button'
import { Card, PageHeader } from '../../components/ui/Card'
import { StatusBadge } from '../../components/ui/Badge'
import { Check } from '../../components/ui/Icon'
import { fmtPct } from '../../lib/cells'
import { useAuth } from '../../context/AuthContext'
import { useApp } from '../../context/AppContext'
import { getModelVersions } from '../../services/api'
import { AdminBadge } from './ManajemenModel'
import type { ModelVersion } from '../../types'

export default function Aktivasi() {
  const { user } = useAuth()
  const { activeVersion } = useApp()
  const [versions, setVersions] = useState<ModelVersion[]>([])
  useEffect(() => {
    getModelVersions().then(setVersions)
  }, [])
  const v = versions.find((x) => x.status === 'Aktif')

  return (
    <>
      <PageHeader title="Manajemen Model" badge={<AdminBadge />} sub="Versi model aktif telah diganti." />
      <Card className="flex flex-col items-center px-6 py-10 text-center">
        <span className="grid h-16 w-16 place-items-center rounded-full bg-primary text-white">
          <Check size={28} strokeWidth={3} />
        </span>
        <h2 className="mt-5 text-[24px] font-bold text-ink">Model {activeVersion} sekarang aktif</h2>
        <p className="mt-3 max-w-[500px] text-[15px] leading-relaxed text-ink-2">
          Analisis berikutnya memakai {activeVersion}. Versi v1.2 tetap disimpan dan bisa dikembalikan kapan saja dari halaman Manajemen Model.
        </p>
        <div className="mt-6 grid w-full max-w-[760px] gap-3 text-left sm:grid-cols-4">
          {[
            ['Diaktifkan oleh', user?.name ?? 'Andi Saputra'],
            ['Waktu', '4 Des 2026, 14.40'],
            ['Akurasi uji', v ? `${fmtPct(v.accuracy)} (+0,4%)` : '96,4% (+0,4%)'],
            ['Koreksi dokter', 'Mulai lagi dari 0'],
          ].map(([k, val]) => (
            <div key={k} className="rounded-[16px] bg-surface px-4 py-3.5">
              <div className="text-[13px] text-ink-3">{k}</div>
              <div className="mt-0.5 text-[16px] font-semibold text-ink">{val}</div>
            </div>
          ))}
        </div>
        <div className="mt-6 flex gap-3">
          <ButtonLink to="/admin/model" className="h-12">
            Ke Manajemen Model
          </ButtonLink>
          <ButtonLink to="/admin" variant="outline" className="h-12">
            Ke dashboard
          </ButtonLink>
        </div>
      </Card>

      <Card className="mt-5">
        <h2 className="card-title">Riwayat versi model</h2>
        <table className="tbl mt-3">
          <thead>
            <tr>
              <th>Versi</th>
              <th>Data latih</th>
              <th>Akurasi</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {versions.map((x) => (
              <tr key={x.version}>
                <td className="font-semibold">{x.version}</td>
                <td>{x.data}</td>
                <td className="font-semibold">{fmtPct(x.accuracy)}</td>
                <td>
                  <StatusBadge status={x.status} label={x.status === 'Ditolak' ? 'Ditolak: akurasi lebih rendah' : x.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  )
}
