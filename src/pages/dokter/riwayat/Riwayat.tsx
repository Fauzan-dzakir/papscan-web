import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, PageHeader } from '../../../components/ui/Card'
import { ResultBadge, StatusBadge } from '../../../components/ui/Badge'
import { Chip, Dropdown, IconAction, SearchField } from '../../../components/ui/Dropdown'
import { Fi } from '../../../components/ui/Icon'
import { Pagination } from '../../../components/ui/Misc'
import { getExams } from '../../../services/api'
import { errMsg } from '../../../services/http'
import { recentPeriods } from '../../../lib/date'
import type { ExamRecord } from '../../../types'

const STATUSES = [
  { value: 'Perlu ditinjau', icon: 'time-check', tone: 'text-abnormal-strong' },
  { value: 'Menunggu verifikasi', icon: 'hourglass-end', tone: 'text-warn-fg' },
  { value: 'Terverifikasi', icon: 'badge-check', tone: 'text-ok-fg' },
  { value: 'Dikoreksi', icon: 'pencil', tone: 'text-violet-fg' },
]

const PER = 8
const PERIODS = recentPeriods()

export default function Riwayat() {
  const [list, setList] = useState<ExamRecord[]>([])
  const [q, setQ] = useState('')
  const [period, setPeriod] = useState('3 bulan terakhir')
  const [res, setRes] = useState('Semua')
  const [status, setStatus] = useState('Semua status')
  const [page, setPage] = useState(1)

  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    getExams()
      .then(setList)
      .catch((e) => setError(errMsg(e)))
      .finally(() => setLoaded(true))
  }, [])

  const filtered = useMemo(() => {
    const per = PERIODS.find((p) => p.label === period)!
    const s = q.trim().toLowerCase()
    return list
      .filter(
        (e) =>
          e.dateSort >= per.from &&
          e.dateSort <= per.to &&
          (!s || e.patientName.toLowerCase().includes(s) || e.patientId.toLowerCase().includes(s)) &&
          (res === 'Semua' || e.result === res) &&
          (status === 'Semua status' || e.status === status),
      )
      .sort((a, b) => b.dateSort - a.dateSort || b.id.localeCompare(a.id))
  }, [list, q, period, res, status])

  useEffect(() => setPage(1), [q, period, res, status])
  const pages = Math.max(1, Math.ceil(filtered.length / PER))
  const rows = filtered.slice((page - 1) * PER, page * PER)

  return (
    <>
      <PageHeader title="Riwayat Pemeriksaan" sub="Semua hasil tersimpan, lengkap dengan status verifikasi dokter." />
      <Card className="relative z-10 p-5">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_220px_190px_230px]">
          <SearchField value={q} onChange={setQ} placeholder="Cari nama atau no. rekam medis…" />
          <Dropdown value={period} onChange={setPeriod} icon="calendar" options={PERIODS.map((p) => ({ value: p.label, label: p.label, icon: 'calendar-day' }))} />
          <Dropdown
            value={res}
            onChange={setRes}
            icon="filter"
            options={[
              { value: 'Semua', label: 'Semua hasil', icon: 'apps' },
              { value: 'Normal', label: 'Normal', icon: 'shield-check', tone: 'text-normal-fg' },
              { value: 'Abnormal', label: 'Abnormal', icon: 'triangle-warning', tone: 'text-abnormal-strong' },
            ]}
          />
          <Dropdown
            value={status}
            onChange={setStatus}
            icon="badge-check"
            align="right"
            options={[
              { value: 'Semua status', label: 'Semua status', icon: 'apps', count: list.length },
              ...STATUSES.map((s) => ({ ...s, value: s.value, label: s.value, count: list.filter((e) => e.status === s.value).length })),
            ]}
          />
        </div>
        {(q || res !== 'Semua' || status !== 'Semua status') && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
            <span>{filtered.length} hasil</span>
            {q && (
              <Chip icon="search" onClear={() => setQ('')}>
                “{q}”
              </Chip>
            )}
            {res !== 'Semua' && (
              <Chip icon="filter" onClear={() => setRes('Semua')}>
                {res}
              </Chip>
            )}
            {status !== 'Semua status' && (
              <Chip icon="badge-check" onClear={() => setStatus('Semua status')}>
                {status}
              </Chip>
            )}
          </div>
        )}
      </Card>

      <Card className="mt-5 p-5">
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead>
              <tr>
                <th>Pasien</th>
                <th>Tanggal</th>
                <th>Sel dianalisis</th>
                <th>Hasil</th>
                <th>Status</th>
                <th>Diperiksa oleh</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className="hover:bg-surface/60">
                  <td>
                    <Link to={`/dokter/riwayat/${e.id}`} className="group block">
                      <div className="font-medium group-hover:text-primary">{e.patientName}</div>
                      <div className="text-[13px] text-ink-3">
                        {e.patientId} · {e.id}
                      </div>
                    </Link>
                  </td>
                  <td className="whitespace-nowrap">{e.date}</td>
                  <td className="whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      <Fi name="microscope" size={13} className="text-ink-4" />
                      {e.cells} sel
                    </span>
                  </td>
                  <td>
                    <ResultBadge result={e.result} />
                  </td>
                  <td>
                    <StatusBadge status={e.status} />
                  </td>
                  <td>{e.doctor === '-' ? '-' : e.doctor.replace(/ \S+$/, '')}</td>
                  <td>
                    <div className="flex justify-end gap-2">
                      <IconAction to={`/dokter/riwayat/${e.id}`} icon="eye" label="Lihat detail" />
                      <IconAction to={`/dokter/riwayat/${e.id}?cetak=1`} icon="file-pdf" label="Unduh PDF" tone="neutral" />
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className={error ? 'py-10 text-center text-danger-fg' : 'py-10 text-center text-ink-3'}>
                    {error || (loaded ? 'Tidak ada pemeriksaan pada filter ini.' : 'Memuat…')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-[14px] text-ink-2">
            Menampilkan {rows.length} dari {filtered.length} pemeriksaan
          </span>
          <Pagination page={page} pages={pages} onPage={setPage} />
        </div>
      </Card>
    </>
  )
}
