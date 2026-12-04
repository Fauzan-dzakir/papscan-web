import { ButtonLink } from '../../components/ui/Button'
import { IconAction, PillAction } from '../../components/ui/Dropdown'
import { Fi } from '../../components/ui/Icon'
import { Card, PageHeader, StatCard } from '../../components/ui/Card'
import { ResultBadge } from '../../components/ui/Badge'
import { doctorDashboard as d } from '../../mocks/exams'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'

export default function DokterDashboard() {
  const { threshold, resetExam } = useApp()
  const { user } = useAuth()
  const max = Math.max(...d.weekly.map((w) => w.normal)) * 1.05
  const firstName = user?.name.replace(/^dr\.\s*/, '').split(' ')[0] ?? 'Rina'

  return (
    <>
      <PageHeader
        title="Dashboard"
        sub={`Halo dr. ${firstName}, ini ringkasan pemeriksaan Anda bulan ${d.month}`}
        actions={
          <ButtonLink to="/dokter/pemeriksaan-baru" onClick={resetExam} className="h-12 px-5">
            + Pemeriksaan Baru
          </ButtonLink>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard accent icon="microscope" label="Pemeriksaan bulan ini" value={d.examsThisMonth} hint={`+${d.examsDelta} dari bulan lalu`} />
        <StatCard icon="triangle-warning" iconTone="bg-abnormal-bg text-abnormal-strong" label="Hasil abnormal" value={d.abnormal} valueClass="text-abnormal-strong" hint={`${d.abnormalPct}% dari pemeriksaan`} />
        <StatCard icon="time-check" iconTone="bg-warn-bg text-warn-fg" label="Perlu ditinjau" value={d.needReview} valueClass="text-abnormal-strong" hint={`Keyakinan di bawah ${threshold}%`} />
        <StatCard icon="pencil" label="Koreksi dari Anda" value={d.corrections} valueClass="text-primary" hint="Membantu model belajar" />
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-[1fr_490px]">
        <Card>
          <h2 className="card-title">Hasil per minggu</h2>
          <div className="mt-1.5 flex gap-4 text-[13px] text-ink-2">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[2px] bg-primary" /> Normal
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[2px] bg-abnormal-bar" /> Abnormal
            </span>
          </div>
          <div className="mt-4 flex h-[190px] items-end justify-around border-b border-line px-4" role="img" aria-label="Grafik hasil per minggu">
            {d.weekly.map((w) => (
              <div key={w.label} className="group flex h-full items-end gap-1.5" title={`${w.label}: ${w.normal} normal, ${w.abnormal} abnormal`}>
                <div className="w-[22px] rounded-t-[3px] bg-primary transition-all group-hover:brightness-110" style={{ height: `${(w.normal / max) * 100}%` }} />
                <div className="w-[22px] rounded-t-[3px] bg-abnormal-bar transition-all group-hover:brightness-110" style={{ height: `${(w.abnormal / max) * 100}%` }} />
              </div>
            ))}
          </div>
          <div className="flex justify-around px-4 pt-2 text-[13px] text-ink-2">
            {d.weekly.map((w) => (
              <span key={w.label} className="w-[50px] whitespace-nowrap text-center">
                {w.label}
              </span>
            ))}
          </div>
        </Card>

        <Card>
          <h2 className="card-title">Jenis sel abnormal</h2>
          <div className="mt-3 space-y-3">
            {d.abnormalTypes.map((t) => (
              <div key={t.type}>
                <div className="flex justify-between text-[14px]">
                  <span className="text-ink">{t.type}</span>
                  <span className="font-semibold text-ink">{t.count} sel</span>
                </div>
                <div className="mt-1.5 h-[7px] overflow-hidden rounded-pill bg-[#EEF0F4]">
                  <div className="h-full rounded-pill bg-abnormal-bar" style={{ width: `${(t.count / 15) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
          <p className="mt-6 text-[13px] text-ink-3">Metaplastic ikut dihitung abnormal sesuai keputusan dokter.</p>
        </Card>
      </div>

      <Card className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-[13px] bg-abnormal-bg text-abnormal-strong">
              <Fi name="time-check" size={17} />
            </span>
            <div>
              <h2 className="card-title">Perlu ditinjau</h2>
              <div className="text-[13px] text-ink-3">{d.toReview.length} pemeriksaan dengan keyakinan di bawah {threshold}%</div>
            </div>
          </div>
          <PillAction to="/dokter/review" icon="list-check" iconRight="arrow-small-right">
            Lihat semua
          </PillAction>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="tbl">
            <thead>
              <tr>
                <th>Pasien</th>
                <th>Tanggal</th>
                <th>Hasil model</th>
                <th>Keyakinan</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {d.toReview.map((r) => (
                <tr key={r.rm}>
                  <td>
                    <div className="font-medium">{r.name}</div>
                    <div className="text-[13px] text-ink-3">{r.rm}</div>
                  </td>
                  <td>{r.date}</td>
                  <td>
                    <ResultBadge result={r.result} />
                  </td>
                  <td>
                    <span className="font-semibold text-abnormal-strong">{r.conf}%</span>
                    <span className="text-[13px] text-ink-3"> · di bawah batas {threshold}%</span>
                  </td>
                  <td className="text-right">
                    <div className="flex justify-end gap-2">
                      <IconAction to={`/dokter/riwayat/${r.exam}`} icon="eye" label="Lihat detail" tone="neutral" />
                      <PillAction to={`/dokter/riwayat/${r.exam}`} icon="search-alt" tone="solid">
                        Tinjau
                      </PillAction>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  )
}
