import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ButtonLink } from '../../../components/ui/Button'
import { Card, PageHeader } from '../../../components/ui/Card'
import { ResultBadge } from '../../../components/ui/Badge'
import { Chip, Dropdown, IconAction, SearchField } from '../../../components/ui/Dropdown'
import { Fi } from '../../../components/ui/Icon'
import { Avatar, Pagination } from '../../../components/ui/Misc'
import { getPatients } from '../../../services/api'
import { useAuth } from '../../../context/AuthContext'
import { can } from '../../../lib/roles'
import { errMsg } from '../../../services/http'
import type { Patient } from '../../../types'

const PER = 8

export default function PasienList() {
  const canEdit = can.periksa(useAuth().user?.role)
  const [list, setList] = useState<Patient[]>([])
  const [q, setQ] = useState('')
  const [res, setRes] = useState('Semua')
  const [sort, setSort] = useState('Pemeriksaan terbaru')
  const [page, setPage] = useState(1)

  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    getPatients()
      .then(setList)
      .catch((e) => setError(errMsg(e)))
      .finally(() => setLoaded(true))
  }, [])

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    let r = list.filter((p) => (!s || p.name.toLowerCase().includes(s) || p.id.toLowerCase().includes(s)) && (res === 'Semua' || p.lastResult === res))
    r = [...r].sort((a, b) =>
      sort === 'Nama A–Z' ? a.name.localeCompare(b.name) : sort === 'No. rekam medis' ? b.id.localeCompare(a.id) : b.lastExamSort - a.lastExamSort || b.id.localeCompare(a.id),
    )
    return r
  }, [list, q, res, sort])

  const count = (r: string) => list.filter((p) => r === 'Semua' || p.lastResult === r).length
  const initials = (n: string) =>
    n
      .split(' ')
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase()

  const pages = Math.max(1, Math.ceil(filtered.length / PER))
  const rows = filtered.slice((page - 1) * PER, page * PER)
  useEffect(() => setPage(1), [q, res, sort])

  return (
    <>
      <PageHeader
        title="Pasien"
        sub="Data pasien dan riwayat pap smear masing-masing."
        actions={
          canEdit && (
            <ButtonLink to="/dokter/pasien/tambah" className="h-12 gap-2">
              <Fi name="user-add" size={16} /> Tambah pasien
            </ButtonLink>
          )
        }
      />
      <Card className="relative z-10 p-5">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_250px_250px]">
          <SearchField value={q} onChange={setQ} placeholder="Cari nama atau no. rekam medis…" />
          <Dropdown
            value={res}
            onChange={setRes}
            icon="filter"
            options={[
              { value: 'Semua', label: 'Semua hasil', icon: 'apps', count: count('Semua') },
              { value: 'Normal', label: 'Normal', icon: 'shield-check', tone: 'text-normal-fg', count: count('Normal') },
              { value: 'Abnormal', label: 'Abnormal', icon: 'triangle-warning', tone: 'text-abnormal-strong', count: count('Abnormal') },
              { value: 'Belum diperiksa', label: 'Belum diperiksa', icon: 'hourglass-end', count: count('Belum diperiksa') },
            ]}
          />
          <Dropdown
            value={sort}
            onChange={setSort}
            icon="sort-alt"
            align="right"
            options={[
              { value: 'Pemeriksaan terbaru', label: 'Pemeriksaan terbaru', icon: 'calendar-clock' },
              { value: 'Nama A–Z', label: 'Nama A–Z', icon: 'sort-alpha-down' },
              { value: 'No. rekam medis', label: 'No. rekam medis', icon: 'id-badge' },
            ]}
          />
        </div>
        {(q || res !== 'Semua') && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
            <span>{filtered.length} hasil</span>
            {q && (
              <Chip onClear={() => setQ('')} icon="search">
                “{q}”
              </Chip>
            )}
            {res !== 'Semua' && (
              <Chip onClear={() => setRes('Semua')} icon="filter">
                {res}
              </Chip>
            )}
          </div>
        )}
      </Card>

      <Card className="mt-5">
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead>
              <tr>
                <th>Pasien</th>
                <th>Usia</th>
                <th>No. HP</th>
                <th>Jumlah pemeriksaan</th>
                <th>Terakhir diperiksa</th>
                <th>Hasil terakhir</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className="transition-colors hover:bg-surface/70">
                  <td>
                    <Link to={`/dokter/pasien/${p.id}`} className="group flex items-center gap-3">
                      <Avatar initials={initials(p.name)} tone={p.lastResult === 'Abnormal' ? 'amber' : p.lastResult === 'Normal' ? 'blue' : 'violet'} size={38} />
                      <span>
                        <span className="block font-semibold group-hover:text-primary">{p.name}</span>
                        <span className="block text-[13px] text-ink-3">{p.id}</span>
                      </span>
                    </Link>
                  </td>
                  <td>{p.age} th</td>
                  <td className="whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      <Fi name="phone-call" size={13} className="text-ink-4" />
                      {p.phone}
                    </span>
                  </td>
                  <td>
                    <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-pill bg-[#EEF0F4] px-2 text-[13px] font-semibold">{p.examCount}</span>
                  </td>
                  <td className="whitespace-nowrap">{p.lastExam}</td>
                  <td>
                    <ResultBadge result={p.lastResult} />
                  </td>
                  <td>
                    <div className="flex gap-2">
                      <IconAction to={`/dokter/pasien/${p.id}`} icon="eye" label="Lihat detail" />
                      {canEdit && <IconAction to={`/dokter/pasien/${p.id}/edit`} icon="pencil" label="Edit data" tone="neutral" />}
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-ink-3">
                    {error || (!loaded ? 'Memuat…' : list.length ? 'Tidak ada pasien yang cocok.' : 'Belum ada pasien terdaftar.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-[14px] text-ink-2">
            Menampilkan {filtered.length ? (page - 1) * PER + 1 : 0}–{Math.min(page * PER, filtered.length)} dari {filtered.length} pasien
          </span>
          <Pagination page={page} pages={pages} onPage={setPage} />
        </div>
      </Card>
    </>
  )
}
