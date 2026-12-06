import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent as RPointerEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { Card, PageHeader } from '../../../components/ui/Card'
import { Stepper } from '../../../components/ui/Stepper'
import { Fi } from '../../../components/ui/Icon'
import { CellThumb, CropThumb, Toast } from '../../../components/ui/Misc'
import { cx } from '../../../lib/cx'
import { useToast } from '../../../lib/useToast'
import { useApp } from '../../../context/AppContext'
import { detectCells } from '../../../services/api'
import { errMsg } from '../../../services/http'
import type { PickedCell } from '../../../types'
import { EXAM_PATH, InfoBar, useExamDraft } from './shared'

const MIN_SIZE = 3
const MAX_SIZE = 30
const MAX_CELLS = 60

type Drag = { id: number; kind: 'move' | 'resize'; sx: number; sy: number; ox: number; oy: number; os: number; dirX: number; dirY: number; moved: boolean }

export default function PilihSel() {
  const draft = useExamDraft()
  const { setExam, model } = useApp()
  const nav = useNavigate()
  const toast = useToast()
  const p = draft.patient!
  const examId = draft.examId!
  const fields = draft.files.filter((f) => f.status === 'Valid')
  const [fi, setFi] = useState(0)
  const [mode, setMode] = useState<'auto' | 'manual'>('auto')
  const [cells, setCells] = useState<PickedCell[]>(() => {
    const ids = fields.map((f) => f.id)
    return draft.picked.filter((c) => ids.includes(c.field))
  })
  const [hover, setHover] = useState<number | null>(null)
  const [active, setActive] = useState<number | null>(null)
  const [detecting, setDetecting] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const tried = useRef(new Set<string>())
  const cellsRef = useRef(cells)
  cellsRef.current = cells

  // kotak yang sedang dikerjakan disimpan di draf saat pindah halaman
  useEffect(() => () => setExam((d) => ({ ...d, picked: cellsRef.current })), [setExam])

  const field = fields[fi]
  const aspect = field ? field.width / field.height : 4 / 3
  const fieldCells = cells.filter((c) => c.field === field?.id)
  const selected = cells.filter((c) => c.selected)
  const usedFields = new Set(selected.map((c) => c.field)).size
  const numbered = useMemo(() => cells.map((c, i) => ({ ...c, n: i + 1 })), [cells])
  const activeCell = numbered.find((c) => c.id === active) ?? null

  const update = useCallback((id: number, patch: Partial<PickedCell>) => {
    // kotak berubah → crop lama tidak berlaku lagi, dipotong ulang saat analisis
    setCells((cur) => cur.map((c) => (c.id === id ? { ...c, ...patch, img: undefined } : c)))
  }, [])
  const remove = useCallback((id: number) => {
    setCells((cur) => cur.filter((c) => c.id !== id))
    setActive((a) => (a === id ? null : a))
  }, [])
  const toggle = (id: number) => setCells((cur) => cur.map((c) => (c.id === id ? { ...c, selected: !c.selected } : c)))

  const clampPos = (x: number, y: number, size: number) => {
    const hw = size / 2
    const hh = (size * aspect) / 2
    return { x: Math.min(100 - hw, Math.max(hw, x)), y: Math.min(100 - hh, Math.max(hh, y)) }
  }

  /** Usulan kotak sel dari server (pengolahan citra klasik); dokter tetap memeriksa dan merapikan. */
  const autoDetect = async (force = true) => {
    setMode('auto')
    setActive(null)
    if (!field || detecting || cellsRef.current.some((c) => c.field === field.id && !c.manual)) return
    if (!force && tried.current.has(field.id)) return
    tried.current.add(field.id)
    setDetecting(true)
    try {
      const start = Math.max(0, ...cellsRef.current.map((c) => c.id)) + 1
      const found = await detectCells(examId, field.id, start)
      if (!found.length) toast.fire('Tidak ada sel yang terdeteksi otomatis. Tambahkan kotak dengan Crop manual.')
      setCells((cur) => {
        let id = Math.max(0, ...cur.map((c) => c.id)) + 1
        return [...cur, ...found.map((c) => ({ ...c, id: id++, selected: true, manual: false }))]
      })
    } catch (e) {
      toast.fire(errMsg(e))
    } finally {
      setDetecting(false)
    }
  }

  // lapang pandang yang belum punya kotak: langsung jalankan deteksi otomatis sekali
  useEffect(() => {
    if (mode === 'auto' && field && !cellsRef.current.some((c) => c.field === field.id)) autoDetect(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field?.id])

  const onImageClick = (e: MouseEvent<HTMLDivElement>) => {
    if (!field) return
    if (mode !== 'manual') return setActive(null)
    const r = e.currentTarget.getBoundingClientRect()
    const size = 8.5
    const pos = clampPos(((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100, size)
    const id = Math.max(0, ...cells.map((c) => c.id)) + 1
    setCells((cur) => [...cur, { id, field: field.id, ...pos, size, selected: true, manual: true }])
    setActive(id)
  }

  // ---- geser & ubah ukuran dengan pointer ----
  const startDrag = (e: RPointerEvent, c: PickedCell, kind: Drag['kind'], dirX = 1, dirY = 1) => {
    e.stopPropagation()
    e.preventDefault()
    setActive(c.id)
    drag.current = { id: c.id, kind, sx: e.clientX, sy: e.clientY, ox: c.x, oy: c.y, os: c.size, dirX, dirY, moved: false }
  }

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = drag.current
      const r = stage.current?.getBoundingClientRect()
      if (!d || !r) return
      const dx = ((e.clientX - d.sx) / r.width) * 100
      const dy = ((e.clientY - d.sy) / r.height) * 100
      if (Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 2) d.moved = true
      if (d.kind === 'move') {
        const pos = clampPos(d.ox + dx, d.oy + dy, d.os)
        update(d.id, pos)
      } else {
        // ubah ukuran simetris dari pusat; dy dikonversi ke satuan lebar
        const gx = dx * d.dirX
        const gy = ((e.clientY - d.sy) / r.width) * 100 * d.dirY
        const g = Math.abs(gx) > Math.abs(gy) ? gx : gy
        const size = Math.min(MAX_SIZE, Math.max(MIN_SIZE, d.os + g * 2))
        update(d.id, { size, ...clampPos(d.ox, d.oy, size) })
      }
    }
    const onUp = () => {
      drag.current = null
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  })

  // ---- keyboard: panah = geser, +/- = ukuran, Delete = hapus, Esc = lepas ----
  useEffect(() => {
    if (active === null) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'range') return
      const c = cells.find((x) => x.id === active)
      if (!c) return
      const step = e.shiftKey ? 2 : 0.5
      const mv: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
      if (mv[e.key]) {
        e.preventDefault()
        update(c.id, clampPos(c.x + mv[e.key][0], c.y + mv[e.key][1], c.size))
      } else if (e.key === '+' || e.key === '=') {
        const size = Math.min(MAX_SIZE, c.size + 0.5)
        update(c.id, { size, ...clampPos(c.x, c.y, size) })
      } else if (e.key === '-') {
        update(c.id, { size: Math.max(MIN_SIZE, c.size - 0.5) })
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        remove(c.id)
      } else if (e.key === 'Escape') setActive(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  const srcOf = (fid: string) => fields.find((f) => f.id === fid)?.preview ?? ''
  const aspectOf = (fid: string) => {
    const f = fields.find((x) => x.id === fid)
    return f ? f.width / f.height : 4 / 3
  }

  // server memotong kotak dari gambar asli resolusi penuh, jadi cukup kirim koordinatnya
  const tooMany = selected.length > MAX_CELLS
  const noModel = model?.mode === 'none'
  const analyze = () => {
    setExam((d) => ({ ...d, picked: cells, pendingAnalysis: true }))
    nav(EXAM_PATH.analyze)
  }

  const corners: { k: string; cls: string; dx: number; dy: number; cur: string }[] = [
    { k: 'tl', cls: '-left-[6px] -top-[6px]', dx: -1, dy: -1, cur: 'cursor-nwse-resize' },
    { k: 'tr', cls: '-right-[6px] -top-[6px]', dx: 1, dy: -1, cur: 'cursor-nesw-resize' },
    { k: 'bl', cls: '-bottom-[6px] -left-[6px]', dx: -1, dy: 1, cur: 'cursor-nesw-resize' },
    { k: 'br', cls: '-bottom-[6px] -right-[6px]', dx: 1, dy: 1, cur: 'cursor-nwse-resize' },
  ]

  return (
    <>
      <PageHeader title="Pemeriksaan Baru" sub="Pilih sel pada gambar lapang pandang, lalu jalankan analisis." />
      <Stepper current={2} />
      <InfoBar
        items={[
          { icon: 'user', label: 'Pasien', value: p.name },
          { icon: 'id-badge', label: 'No. rekam medis', value: p.id },
          { icon: 'cake-birthday', label: 'Usia', value: `${p.age} tahun` },
          { icon: 'picture', label: 'File', value: field?.name ?? '-' },
        ]}
        action={{ label: 'Ganti gambar', to: '/dokter/pemeriksaan-baru/upload-gambar', icon: 'picture' }}
      />

      <div className="grid items-stretch gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="card-title">
                Lapang pandang {fi + 1} dari {fields.length}
              </h2>
              {fields.length > 1 && (
                <span className="ml-1 flex gap-1">
                  <button aria-label="Lapang pandang sebelumnya" disabled={fi === 0} onClick={() => (setFi(fi - 1), setActive(null))} className="grid h-8 w-8 place-items-center rounded-full border border-line text-ink-2 hover:bg-surface disabled:opacity-40">
                    <Fi name="angle-small-left" />
                  </button>
                  <button aria-label="Lapang pandang berikutnya" disabled={fi >= fields.length - 1} onClick={() => (setFi(fi + 1), setActive(null))} className="grid h-8 w-8 place-items-center rounded-full border border-line text-ink-2 hover:bg-surface disabled:opacity-40">
                    <Fi name="angle-small-right" />
                  </button>
                </span>
              )}
            </div>
            <div className="inline-flex gap-1 rounded-pill bg-[#EEF0F4] p-1">
              <button
                onClick={() => autoDetect()}
                disabled={detecting}
                className={cx('inline-flex h-9 items-center gap-2 rounded-pill px-4 text-[14px] transition', mode === 'auto' ? 'bg-white font-semibold text-primary shadow-card' : 'text-ink-2 hover:text-ink')}
              >
                <Fi name={detecting ? 'spinner' : 'magic-wand'} size={14} className={detecting ? 'spin' : undefined} /> {detecting ? 'Mendeteksi…' : 'Deteksi otomatis'}
              </button>
              <button
                onClick={() => setMode('manual')}
                className={cx('inline-flex h-9 items-center gap-2 rounded-pill px-4 text-[14px] transition', mode === 'manual' ? 'bg-white font-semibold text-primary shadow-card' : 'text-ink-2 hover:text-ink')}
              >
                <Fi name="square-dashed" size={14} /> Crop manual
              </button>
            </div>
          </div>

          {field ? (
            <div
              ref={stage}
              onClick={onImageClick}
              className={cx('relative mt-4 touch-none select-none overflow-hidden rounded-[18px] bg-surface', mode === 'manual' && 'cursor-crosshair')}
              style={{ aspectRatio: `${aspect}` }}
            >
              <img src={field.preview} alt={`Lapang pandang ${field.name}`} className="absolute inset-0 h-full w-full object-cover" draggable={false} />
              {active !== null && <div className="pointer-events-none absolute inset-0 bg-ink/20 transition-opacity" />}
              {numbered
                .filter((c) => c.field === field.id)
                .map((c) => {
                  const isActive = c.id === active
                  return (
                    <div
                      key={c.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`Sel ${c.n}. Seret untuk menggeser.`}
                      onPointerDown={(e) => startDrag(e, c, 'move')}
                      onClick={(e) => e.stopPropagation()}
                      onFocus={() => setActive(c.id)}
                      onMouseEnter={() => setHover(c.id)}
                      onMouseLeave={() => setHover(null)}
                      className={cx(
                        'absolute -translate-x-1/2 -translate-y-1/2 cursor-move rounded-[4px] border-2 outline-none transition-shadow',
                        c.selected ? 'border-[#14B85A]' : 'border-dashed border-white/90',
                        isActive && 'z-10 border-lime shadow-[0_0_0_9999px_rgba(15,23,42,.0)] ring-2 ring-white',
                        hover === c.id && !isActive && 'ring-4 ring-[#14B85A]/30',
                      )}
                      style={{ left: `${c.x}%`, top: `${c.y}%`, width: `${c.size}%`, aspectRatio: '1' }}
                    >
                      <span className={cx('absolute -top-6 left-0 rounded-md px-1.5 text-[11px] font-semibold', isActive ? 'bg-lime text-ink' : c.selected ? 'bg-[#14B85A] text-white' : 'bg-white/90 text-ink')}>{c.n}</span>
                      {isActive && (
                        <>
                          {corners.map((h) => (
                            <span
                              key={h.k}
                              onPointerDown={(e) => startDrag(e, c, 'resize', h.dx, h.dy)}
                              className={cx('absolute h-3 w-3 rounded-[3px] border-2 border-ink bg-lime', h.cls, h.cur)}
                            />
                          ))}
                          <button
                            aria-label={`Hapus sel ${c.n}`}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation()
                              remove(c.id)
                            }}
                            className="absolute -right-3 -top-8 grid h-6 w-6 animate-pop-in place-items-center rounded-full bg-danger-fg text-white shadow-pop hover:brightness-110"
                          >
                            <Fi name="trash" size={11} />
                          </button>
                        </>
                      )}
                    </div>
                  )
                })}
              {mode === 'manual' && fieldCells.length === 0 && (
                <div className="pointer-events-none absolute inset-x-0 bottom-4 mx-auto w-fit rounded-pill bg-ink/80 px-4 py-2 text-[13px] text-white">Klik di tengah sel untuk menambah kotak</div>
              )}
            </div>
          ) : (
            <div className="mt-4 rounded-[16px] bg-surface p-10 text-center text-ink-3">Belum ada gambar valid. Upload gambar dulu.</div>
          )}

          {/* toolbar kotak aktif */}
          {activeCell ? (
            <div className="mt-4 flex animate-fade-in flex-wrap items-center gap-3 rounded-[18px] border border-line bg-surface px-4 py-3">
              <span className="inline-flex items-center gap-2 text-[14px] font-semibold text-ink">
                <span className="grid h-7 min-w-7 place-items-center rounded-md bg-lime px-1.5 text-[12px]">{activeCell.n}</span>
                Sel {activeCell.n}
              </span>
              <div className="flex flex-1 items-center gap-2.5">
                <button aria-label="Perkecil kotak" onClick={() => update(activeCell.id, { size: Math.max(MIN_SIZE, activeCell.size - 0.5) })} className="grid h-8 w-8 place-items-center rounded-full border border-line bg-white text-ink-2 hover:border-ink-4">
                  <Fi name="minus-small" size={14} />
                </button>
                <input
                  type="range"
                  min={MIN_SIZE}
                  max={MAX_SIZE}
                  step={0.5}
                  value={activeCell.size}
                  aria-label="Ukuran kotak"
                  onChange={(e) => {
                    const size = +e.target.value
                    update(activeCell.id, { size, ...clampPos(activeCell.x, activeCell.y, size) })
                  }}
                  className="h-1.5 min-w-[80px] flex-1 cursor-pointer accent-primary"
                />
                <button
                  aria-label="Perbesar kotak"
                  onClick={() => {
                    const size = Math.min(MAX_SIZE, activeCell.size + 0.5)
                    update(activeCell.id, { size, ...clampPos(activeCell.x, activeCell.y, size) })
                  }}
                  className="grid h-8 w-8 place-items-center rounded-full border border-line bg-white text-ink-2 hover:border-ink-4"
                >
                  <Fi name="plus-small" size={14} />
                </button>
                <span className="whitespace-nowrap text-[12px] text-ink-3">{Math.round((activeCell.size / 100) * (field?.width ?? 2048))} px</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => toggle(activeCell.id)}
                  title={activeCell.selected ? 'Jangan ikutkan sel ini dalam analisis' : 'Ikutkan dalam analisis'}
                  className="inline-flex h-9 items-center gap-1.5 rounded-pill border border-line bg-white px-3 text-[13px] font-semibold text-ink-2 hover:border-ink-4"
                >
                  <Fi name={activeCell.selected ? 'eye-crossed' : 'eye'} size={13} /> {activeCell.selected ? 'Lewati' : 'Ikutkan'}
                </button>
                <button onClick={() => remove(activeCell.id)} className="inline-flex h-9 items-center gap-1.5 rounded-pill bg-danger-bg px-3 text-[13px] font-semibold text-danger-fg hover:bg-danger-fg hover:text-white">
                  <Fi name="trash" size={13} /> Hapus
                </button>
                <button aria-label="Selesai mengedit" title="Selesai" onClick={() => setActive(null)} className="grid h-9 w-9 place-items-center rounded-full bg-ink text-white hover:bg-ink/90">
                  <Fi name="check" size={13} />
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-ink-3">
              {[
                ['cursor', mode === 'manual' ? 'Klik gambar untuk menambah kotak' : 'Klik kotak untuk mengedit'],
                ['arrows', 'Seret kotak untuk menggeser'],
                ['expand', 'Tarik sudut untuk ubah ukuran'],
                ['trash', 'Delete untuk menghapus'],
              ].map(([ic, t]) => (
                <span key={t} className="inline-flex items-center gap-1.5">
                  <Fi name={ic} size={12} /> {t}
                </span>
              ))}
            </div>
          )}
        </Card>

        <Card className="flex flex-col">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="card-title">Sel terdeteksi</h2>
              <p className="mt-0.5 text-[14px] text-ink-2">
                {selected.length} sel dari {usedFields} lapang pandang dipilih
              </p>
            </div>
            <span className="grid h-10 w-10 place-items-center rounded-[12px] bg-ok-bg text-[15px] font-bold text-ok-fg">{selected.length}</span>
          </div>
          <ul className="mt-4 max-h-[440px] flex-1 space-y-1.5 overflow-y-auto pr-1">
            {numbered.map((c) => {
              const isActive = c.id === active
              return (
                <li key={c.id}>
                  <div
                    onMouseEnter={() => setHover(c.id)}
                    onMouseLeave={() => setHover(null)}
                    className={cx(
                      'flex items-center gap-3 rounded-[14px] border px-2.5 py-2 transition',
                      isActive ? 'border-primary bg-primary-soft/60' : hover === c.id ? 'border-line bg-surface' : 'border-transparent',
                    )}
                  >
                    <input type="checkbox" checked={c.selected} onChange={() => toggle(c.id)} aria-label={`Analisis sel ${c.n}`} className="h-5 w-5 cursor-pointer" />
                    {c.img ? <CellThumb src={c.img} size={44} /> : <CropThumb src={srcOf(c.field)} x={c.x} y={c.y} sizePct={c.size} aspect={aspectOf(c.field)} />}
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block text-[15px] text-ink">Sel {c.n}</span>
                      <span className="text-[12px] text-ink-3">
                        LP {fields.findIndex((f) => f.id === c.field) + 1}
                        {c.manual && ' · manual'}
                      </span>
                    </span>
                    <button
                      aria-label={`Edit sel ${c.n}`}
                      title="Edit kotak"
                      onClick={() => {
                        const idx = fields.findIndex((f) => f.id === c.field)
                        if (idx >= 0) setFi(idx)
                        setActive(c.id)
                      }}
                      className="grid h-8 w-8 place-items-center rounded-full text-ink-3 transition hover:bg-primary-soft hover:text-primary"
                    >
                      <Fi name="pencil" size={13} />
                    </button>
                    <button aria-label={`Hapus sel ${c.n}`} title="Hapus" onClick={() => remove(c.id)} className="grid h-8 w-8 place-items-center rounded-full text-ink-3 transition hover:bg-danger-bg hover:text-danger-fg">
                      <Fi name="trash" size={13} />
                    </button>
                  </div>
                </li>
              )
            })}
            {numbered.length === 0 && <li className="py-6 text-center text-[14px] text-ink-3">Belum ada sel. Pakai deteksi otomatis atau crop manual.</li>}
          </ul>
          <div className="mt-4 border-t border-line pt-4">
            <Button className="h-12 w-full" disabled={selected.length === 0 || tooMany || noModel} onClick={analyze}>
              <Fi name="microscope" /> Analisis {selected.length} sel
            </Button>
            {(tooMany || noModel) && (
              <p className="mt-3 flex items-start gap-1.5 text-[12px] text-danger-fg">
                <Fi name="exclamation" size={12} className="mt-[2px]" />
                {noModel ? 'Model belum terpasang. Hubungi admin.' : `Maksimal ${MAX_CELLS} sel per analisis. Lewati sebagian sel dulu.`}
              </p>
            )}
            <p className="mt-3 text-[12px] leading-relaxed text-ink-3">
              Server memotong setiap kotak dari gambar asli, menjadikannya persegi, lalu mengubah ukurannya ke 224×224 piksel seperti data latih model (SIPaKMeD).
            </p>
          </div>
        </Card>
      </div>
      <Toast show={toast.show}>{toast.msg}</Toast>
    </>
  )
}
