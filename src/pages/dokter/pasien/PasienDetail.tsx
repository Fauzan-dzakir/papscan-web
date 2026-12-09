import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button, ButtonLink } from '../../../components/ui/Button'
import { Card, PageHeader } from '../../../components/ui/Card'
import { ResultBadge, StatusBadge } from '../../../components/ui/Badge'
import { Crumbs } from '../../../components/ui/Misc'
import { Fi } from '../../../components/ui/Icon'
import { cx } from '../../../lib/cx'
import { IconAction } from '../../../components/ui/Dropdown'
import { createExam, getExamsByPatient, getPatient } from '../../../services/api'
import { errMsg } from '../../../services/http'
import { EXAM_PATH } from '../exam/shared'
import { emptyExam, useApp } from '../../../context/AppContext'
import { useAuth } from '../../../context/AuthContext'
import { can } from '../../../lib/roles'
import type { ExamRecord, Patient } from '../../../types'

/** Ringkasan sel pemeriksaan terakhir; kesimpulan dokter bisa berbeda dari hasil sel. */
function lastSummary(e: ExamRecord) {
  const n = e.abnormal ?? 0
  const cells = n ? `${n} dari ${e.cells} sel abnormal (${(e.abnormalTypes ?? []).join(', ')}).` : `Semua ${e.cells} sel normal.`
  const differs = (e.result === 'Abnormal') !== n > 0
  return differs ? `${cells} Kesimpulan ditetapkan dokter.` : cells
}

export default function PasienDetail() {
  const canEdit = can.periksa(useAuth().user?.role)
  const { id = '' } = useParams()
  const [p, setP] = useState<Patient | null>(null)
  const [ex, setEx] = useState<ExamRecord[]>([])
  const [error, setError] = useState('')
  const [starting, setStarting] = useState(false)
  const { resetExam, setExam } = useApp()
  const nav = useNavigate()

  useEffect(() => {
    setError('')
    getPatient(id)
      .then(setP)
      .catch((e) => setError(errMsg(e)))
    getExamsByPatient(id)
      .then(setEx)
      .catch(() => setEx([]))
  }, [id])

  if (!p) return <div className={error ? 'py-20 text-center text-danger-fg' : 'py-20 text-center text-ink-3'}>{error || 'Memuat data pasien…'}</div>

  const normal = ex.filter((e) => e.result === 'Normal').length
  const abn = ex.filter((e) => e.result === 'Abnormal').length
  const corr = ex.filter((e) => e.status === 'Dikoreksi').length
  const last = ex[0]

  const startExam = async () => {
    setStarting(true)
    setError('')
    try {
      const e = await createExam(p.id)
      resetExam()
      setExam(() => ({ ...emptyExam, examId: e.id, status: 'Draft', date: e.date, patient: p }))
      nav(EXAM_PATH.upload)
    } catch (e) {
      setError(errMsg(e))
      setStarting(false)
    }
  }

  return (
    <>
      <PageHeader
        crumbs={<Crumbs items={[{ label: 'Pasien', to: '/dokter/pasien' }, { label: p.name }]} />}
        title={p.name}
        sub={`${p.id} · ${p.age} tahun · terdaftar sejak ${p.registered}`}
        actions={
          canEdit && (
            <>
              <ButtonLink to={`/dokter/pasien/${p.id}/edit`} variant="outline" className="h-12">
                Edit data
              </ButtonLink>
              <Button className="h-12" onClick={startExam} disabled={starting}>
                Pemeriksaan baru untuk pasien ini
              </Button>
            </>
          )
        }
      />
      {error && (
        <p role="alert" className="mb-5 rounded-[14px] bg-danger-bg px-4 py-3 text-[14px] text-danger-fg">
          {error}
        </p>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[380px_minmax(0,1fr)]">
        <Card>
          <h2 className="card-title">Data pasien</h2>
          <dl className="mt-3 grid grid-cols-[100px_minmax(0,1fr)] gap-y-2 text-[14px]">
            {[
              ['Tanggal lahir', p.birthDate || '-'],
              ['No. HP', p.phone || '-'],
              ['Alamat', p.address.split(',').slice(0, 2).join(',') || '-'],
              ['HPHT', p.hpht || '-'],
              ['Kontrasepsi', p.contraception],
              ['Catatan', p.note || '-'],
            ].map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-ink-3">{k}</dt>
                <dd className="font-medium text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>

        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-4">
            {[
              ['Total pemeriksaan', ex.length, 'text-ink'],
              ['Normal', normal, 'text-normal-fg'],
              ['Abnormal', abn, 'text-abnormal-fg'],
              ['Dikoreksi dokter', corr, 'text-violet-fg'],
            ].map(([l, v, c]) => (
              <div key={l as string} className="card p-5">
                <div className="text-[14px] text-ink-2">{l}</div>
                <div className={`mt-1 text-[30px] font-bold leading-none ${c}`}>{v}</div>
              </div>
            ))}
          </div>
          {last && (
            <div
              className={cx(
                'flex items-center gap-4 rounded-card border px-6 py-5',
                last.result === 'Abnormal' ? 'border-[#FDBA8C] bg-[#FFF7ED] text-abnormal-fg' : 'border-[#BFDBFE] bg-[#EFF6FF] text-normal-fg',
              )}
            >
              <span
                className={cx(
                  'grid h-14 w-14 shrink-0 place-items-center rounded-[18px] text-white shadow-pop',
                  last.result === 'Abnormal' ? 'bg-[linear-gradient(135deg,#F97316,#C2410C)]' : 'bg-[linear-gradient(135deg,#3B82F6,#1D4ED8)]',
                )}
              >
                <Fi name={last.result === 'Abnormal' ? 'triangle-warning' : 'shield-check'} size={24} />
              </span>
              <div className="min-w-0">
                <div className="text-[12px] font-bold uppercase tracking-[.12em]">Kesimpulan terakhir pasien</div>
                <div className="text-[26px] font-bold leading-tight tracking-title">{last.result === 'Abnormal' ? 'ABNORMAL' : 'NORMAL'}</div>
                <p className="mt-0.5 text-[14px]">
                  {lastSummary(last)} {last.result === 'Abnormal' ? 'Disarankan tindak lanjut (mis. kolposkopi) sesuai keputusan dokter.' : 'Lanjutkan skrining rutin sesuai jadwal.'}
                </p>
                <p className="mt-1 text-[13px] opacity-80">
                  {last.id} · {last.date} · diverifikasi {last.doctor}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      <Card className="mt-5">
        <h2 className="card-title">Riwayat pap smear</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="tbl">
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>No. pemeriksaan</th>
                <th>Jumlah sel</th>
                <th>Hasil</th>
                <th>Status</th>
                <th>Dokter</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {ex.map((e) => (
                <tr key={e.id}>
                  <td>{e.date}</td>
                  <td className="font-medium">{e.id}</td>
                  <td>{e.cells} sel</td>
                  <td>
                    <ResultBadge result={e.result} />
                  </td>
                  <td>
                    <StatusBadge status={e.status} />
                  </td>
                  <td>{e.doctor}</td>
                  <td>
                    <IconAction to={`/dokter/riwayat/${e.id}`} icon="eye" label="Lihat hasil" />
                  </td>
                </tr>
              ))}
              {ex.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-ink-3">
                    Belum ada pemeriksaan.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  )
}
