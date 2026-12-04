import { useSearchParams } from 'react-router-dom'
import { PillAction } from '../../components/ui/Dropdown'
import { Card, PageHeader } from '../../components/ui/Card'
import { Badge, ResultBadge } from '../../components/ui/Badge'
import { CellThumb } from '../../components/ui/Misc'
import { cx } from '../../lib/cx'
import { cells } from '../../lib/images'
import { corrected, lowConfidence, unverified } from '../../mocks/exams'
import { useApp } from '../../context/AppContext'

type Tab = 'belum' | 'rendah' | 'dikoreksi'

export default function Review() {
  const [sp, setSp] = useSearchParams()
  const tab = (sp.get('tab') as Tab) || 'belum'
  const { threshold, feedbackCount } = useApp()

  const tabs: { id: Tab; label: string; value: number; hint: string; color: string }[] = [
    { id: 'belum', label: 'Belum diverifikasi', value: unverified.length, hint: 'Pemeriksaan menunggu dokter', color: 'text-abnormal-fg' },
    { id: 'rendah', label: `Confidence rendah (< ${threshold}%)`, value: lowConfidence.length, hint: 'Sel yang model kurang yakin', color: 'text-abnormal-fg' },
    { id: 'dikoreksi', label: 'Sudah dikoreksi', value: 23, hint: 'Bulan ini', color: 'text-violet-fg' },
  ]

  return (
    <>
      <PageHeader title="Review & Evaluasi" sub="Hasil yang perlu dilihat lagi oleh dokter, dan koreksi yang sudah dibuat." />

      <div role="tablist" className="grid gap-4 md:grid-cols-3">
        {tabs.map((t) => {
          const on = tab === t.id
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={on}
              onClick={() => setSp({ tab: t.id })}
              className={cx('rounded-card border-2 p-5 text-left transition', on ? 'border-primary bg-primary-soft' : 'border-transparent bg-white shadow-card hover:border-line')}
            >
              <div className="text-[14px] text-ink-2">{t.label}</div>
              <div className={cx('mt-1 text-[30px] font-bold leading-none', t.color)}>{t.value}</div>
              <div className="mt-3 text-[13px] text-ink-3">{t.hint}</div>
            </button>
          )
        })}
      </div>

      {tab === 'rendah' && (
        <div className="mt-5 rounded-card border border-[#FDE68A] bg-[#FFFBEB] px-6 py-4 text-[14px] text-warn-fg">
          Sel di bawah <b>batas confidence {threshold}%</b> berarti model kurang yakin. Dokter wajib menentukan jenis selnya sendiri. Batas ini diatur oleh admin.
        </div>
      )}
      {tab === 'dikoreksi' && (
        <div className="mt-5 flex flex-wrap justify-between gap-2 rounded-card border border-[#DDD6FE] bg-[#F5F3FF] px-6 py-4 text-[14px] text-violet-fg">
          <span>
            Koreksi dokter otomatis masuk <b>dataset feedback</b> untuk melatih ulang model.
          </span>
          <span>{feedbackCount} koreksi terkumpul untuk latih ulang berikutnya (minimal 100)</span>
        </div>
      )}

      <Card className="mt-5">
        {tab === 'belum' && (
          <>
            <h2 className="card-title">Belum diverifikasi</h2>
            <p className="mt-0.5 text-[14px] text-ink-2">Pemeriksaan yang sudah dianalisis model tetapi belum diperiksa dokter. Urut dari yang paling lama.</p>
            <div className="mt-3 overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Dianalisis</th>
                    <th>Pasien</th>
                    <th>No. pemeriksaan</th>
                    <th>Hasil model</th>
                    <th>Sel abnormal</th>
                    <th>Confidence terendah</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {unverified.map((r) => (
                    <tr key={r.id}>
                      <td>{r.date}</td>
                      <td className="font-semibold">{r.patient}</td>
                      <td>{r.id}</td>
                      <td>
                        <ResultBadge result={r.result} />
                      </td>
                      <td>{r.abn}</td>
                      <td className={cx('font-semibold', r.low < threshold ? 'text-abnormal-strong' : '')}>{r.low}%</td>
                      <td>
                        <PillAction to={`/dokter/riwayat/${r.id}`} icon="search-alt" tone="solid">
                          Tinjau
                        </PillAction>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'rendah' && (
          <>
            <h2 className="card-title">Sel dengan confidence rendah</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Sel</th>
                    <th>Pasien</th>
                    <th>Tebakan utama</th>
                    <th>Confidence</th>
                    <th>Kemungkinan kedua</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {lowConfidence.map((r) => (
                    <tr key={r.exam + r.cell}>
                      <td className="py-3">
                        <span className="flex items-center gap-2.5">
                          <CellThumb src={cells[r.img]} size={44} />
                          Sel {r.cell}
                        </span>
                      </td>
                      <td>
                        <div>{r.patient}</div>
                        <div className="text-[13px] text-ink-3">{r.exam}</div>
                      </td>
                      <td>{r.guess}</td>
                      <td>
                        <span className="flex items-center gap-2">
                          <span className="h-2 w-[145px] overflow-hidden rounded-pill bg-[#EEF0F4]">
                            <span className="block h-full rounded-pill bg-warn-bar" style={{ width: `${r.conf}%` }} />
                          </span>
                          <b className="font-semibold text-abnormal-strong">{r.conf}%</b>
                        </span>
                      </td>
                      <td>{r.second}</td>
                      <td>
                        <PillAction to="/dokter/pemeriksaan-baru/hasil-analisis" icon="pencil">
                          Tentukan
                        </PillAction>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'dikoreksi' && (
          <>
            <h2 className="card-title">Sudah dikoreksi</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Tanggal</th>
                    <th>Pasien</th>
                    <th>Sel</th>
                    <th>Tebakan model → koreksi dokter</th>
                    <th>Dokter</th>
                    <th>Status data</th>
                  </tr>
                </thead>
                <tbody>
                  {corrected.map((r) => (
                    <tr key={r.date + r.patient}>
                      <td>{r.date}</td>
                      <td className="font-semibold">{r.patient}</td>
                      <td>Sel {r.cell}</td>
                      <td>
                        <span className="text-ink-3 line-through">{r.from}</span> → <b className="font-semibold">{r.to}</b>
                      </td>
                      <td>{r.doctor}</td>
                      <td>
                        <Badge tone={r.status === 'Masuk dataset' ? 'violet' : 'neutral'}>{r.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </>
  )
}
