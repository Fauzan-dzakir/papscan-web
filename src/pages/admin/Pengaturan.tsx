import { useEffect, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Badge } from '../../components/ui/Badge'
import { Toast } from '../../components/ui/Misc'
import { cx } from '../../lib/cx'
import { DEFAULT_THRESHOLD } from '../../lib/cells'
import { useToast } from '../../lib/useToast'
import { useApp } from '../../context/AppContext'
import { getThresholdImpact } from '../../services/api'
import { errMsg } from '../../services/http'
import type { ThresholdImpact } from '../../types'

const MIN = 50
const MAX = 95
const SAMPLES = [92, 72, 65, 58]

/** Panel batas confidence (tab "Pengaturan sistem" di halaman Profil admin) */
export default function AdminPengaturan() {
  const { threshold, setThreshold, thresholdChangedAt } = useApp()
  const [v, setV] = useState(threshold)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const [impact, setImpact] = useState<ThresholdImpact | null>(null)
  const [impactErr, setImpactErr] = useState('')
  const toast = useToast()
  const pct = ((v - MIN) / (MAX - MIN)) * 100

  // nilai dari server bisa datang setelah panel tampil
  useEffect(() => setV(threshold), [threshold])

  useEffect(() => {
    getThresholdImpact()
      .then(setImpact)
      .catch((e) => setImpactErr(errMsg(e)))
  }, [])

  // sel ditinjau bila confidence < batas, ditambah sel yang lolos ambang skrining
  const n = impact ? impact.flagged + impact.byConfidence.slice(0, v).reduce((a, b) => a + b, 0) : 0

  const save = async () => {
    setSaving(true)
    setErr('')
    try {
      await setThreshold(v)
      toast.fire(`Batas confidence disimpan: ${v}%`)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card>
          <h2 className="card-title">Batas confidence</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
            Confidence adalah seberapa yakin model terhadap tebakannya. Kalau confidence sebuah sel <b className="text-ink">di bawah batas ini</b>, sel itu ditandai{' '}
            <Badge tone="warn" size="sm">
              Perlu ditinjau
            </Badge>{' '}
            dan dokter wajib menentukan jenis selnya sendiri.
          </p>

          <div className="mt-6 flex items-end justify-between">
            <span className="text-[14px] font-medium">Batas saat ini</span>
            <span className="text-[30px] font-bold leading-none text-primary">{v}%</span>
          </div>
          <div className="relative mt-4 h-6">
            <div className="absolute top-1/2 h-1.5 w-full -translate-y-1/2 rounded-pill bg-[#E2E8F0]" />
            <div className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-pill bg-primary" style={{ width: `${pct}%` }} />
            <div className="pointer-events-none absolute top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-primary bg-white shadow-card" style={{ left: `${pct}%` }} />
            <input
              type="range"
              min={MIN}
              max={MAX}
              step={1}
              value={v}
              onChange={(e) => setV(+e.target.value)}
              aria-label="Batas confidence"
              className="absolute inset-0 h-6 w-full cursor-pointer opacity-0"
            />
          </div>
          <div className="mt-2 flex justify-between text-[13px] text-ink-3">
            <span>{MIN}%</span>
            <span>Lebih sedikit sel ditinjau</span>
            <span>Lebih banyak sel ditinjau</span>
            <span>{MAX}%</span>
          </div>

          <div className="mt-5 text-[14px] font-medium">Pilih cepat</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {[60, 65, 70, 75, 80].map((q) => (
              <button
                key={q}
                onClick={() => setV(q)}
                className={cx('h-11 min-w-[66px] rounded-[14px] border px-4 text-[15px] font-semibold transition', v === q ? 'border-2 border-primary bg-primary-soft text-primary' : 'border-line text-ink-2 hover:border-ink-4')}
              >
                {q}%
              </button>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap gap-3 border-t border-line pt-5">
            <Button className="h-12" onClick={save} disabled={saving || v === threshold}>
              Simpan batas
            </Button>
            <Button variant="outline" className="h-12" onClick={() => setV(DEFAULT_THRESHOLD)}>
              Kembalikan ke bawaan ({DEFAULT_THRESHOLD}%)
            </Button>
          </div>
          {err && <p className="mt-4 text-[13px] text-danger-fg">{err}</p>}
          <p className="mt-4 text-[13px] text-ink-3">Terakhir diubah {thresholdChangedAt}. Berlaku untuk analisis dan antrean review semua dokter.</p>
        </Card>

        <div className="space-y-5">
          <Card>
            <h2 className="card-title">Perkiraan dampak</h2>
            {!impact ? (
              <p className={impactErr ? 'mt-1 text-[13px] text-danger-fg' : 'mt-1 text-[13px] text-ink-3'}>{impactErr || 'Memuat…'}</p>
            ) : impact.total === 0 ? (
              <p className="mt-1 text-[13px] text-ink-2">Belum ada sel yang dianalisis dalam {impact.days} hari terakhir, jadi dampaknya belum bisa diperkirakan.</p>
            ) : (
              <>
                <p className="mt-1 text-[13px] text-ink-2">
                  Dihitung dari {impact.total.toLocaleString('id-ID')} sel yang dianalisis {impact.days} hari terakhir.
                </p>
                <div className="mt-3 text-[30px] font-bold leading-none text-abnormal-fg">{n.toLocaleString('id-ID')} sel</div>
                <p className="mt-2 text-[14px] text-ink-2">
                  akan ditandai perlu ditinjau ({((n / impact.total) * 100).toFixed(1).replace('.', ',')}% dari semua sel)
                  {impact.flagged > 0 && `, termasuk ${impact.flagged.toLocaleString('id-ID')} sel yang ditandai skrining (tidak tergantung batas ini)`}
                </p>
              </>
            )}
          </Card>
          <Card>
            <h2 className="card-title">Contoh dengan batas {v}%</h2>
            <ul className="mt-2">
              {SAMPLES.map((s) => (
                <li key={s} className="flex items-center justify-between border-b border-line py-3 text-[14px]">
                  <span>
                    Sel dengan confidence <b>{s}%</b>
                  </span>
                  {s >= v ? (
                    <Badge tone="ok" size="sm">
                      Lolos
                    </Badge>
                  ) : (
                    <Badge tone="warn" size="sm">
                      Perlu ditinjau
                    </Badge>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
      <Toast show={toast.show}>{toast.msg}</Toast>
    </>
  )
}
