import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, btnClass } from '../../../components/ui/Button'
import { Card, PageHeader } from '../../../components/ui/Card'
import { Stepper } from '../../../components/ui/Stepper'
import { Fi } from '../../../components/ui/Icon'
import { CellThumb, CropThumb, Toast } from '../../../components/ui/Misc'
import { ConfirmDialog } from '../../../components/ui/Overlay'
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
/** ukuran kotak baru bila lapang pandang belum punya kotak (persen lebar gambar) */
const DEFAULT_SIZE = 8.5
/** gerakan pointer lebih pendek dari ini dihitung klik, bukan menggambar kotak */
const CLICK_PX = 6

type Drag = { id: number; kind: 'move' | 'resize'; sx: number; sy: number; ox: number; oy: number; os: number; dirX: number; dirY: number; moved: boolean }
/** kotak yang sedang digambar dengan alat Tambah kotak (piksel, relatif terhadap gambar yang tampil) */
type Draw = { x0: number; y0: number; x1: number; y1: number; w: number; h: number }
type Box = Pick<PickedCell, 'x' | 'y' | 'size'>
type Tool = 'edit' | 'add'

const TOOLS: { k: Tool; icon: string; label: string; title: string }[] = [
  { k: 'edit', icon: 'cursor', label: 'Edit kotak', title: 'Pilih, geser, dan ubah ukuran kotak' },
  { k: 'add', icon: 'square-plus', label: 'Tambah kotak', title: 'Klik di tengah sel atau seret untuk menambah kotak, termasuk di atas kotak lain' },
]

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/**
 * Dua kotak menandai sel yang sama bila pusat masing-masing ada di dalam kotak yang lain.
 * Kotak kecil untuk sel tetangga yang terletak di dalam kotak besar tidak dihitung sama.
 */
function sameCell(a: Box, b: Box, aspect: number) {
  const dx = Math.abs(a.x - b.x)
  const dy = Math.abs(a.y - b.y) / aspect // y dalam persen tinggi → satuan persen lebar, sama dengan size
  return Math.max(dx, dy) < Math.min(a.size, b.size) / 2
}

export default function PilihSel() {
  const draft = useExamDraft()
  const { setExam, model } = useApp()
  const nav = useNavigate()
  const toast = useToast(4500)
  const p = draft.patient!
  const examId = draft.examId!
  const fields = draft.files.filter((f) => f.status === 'Valid')
  const [fi, setFi] = useState(0)
  /** alat di atas gambar: edit = pilih, geser & ubah ukuran kotak; add = klik/seret untuk menambah kotak */
  const [tool, setTool] = useState<Tool>('edit')
  const [cells, setCells] = useState<PickedCell[]>(() => {
    const ids = fields.map((f) => f.id)
    return draft.picked.filter((c) => ids.includes(c.field))
  })
  const [hover, setHover] = useState<number | null>(null)
  const [active, setActive] = useState<number | null>(null)
  const [detecting, setDetecting] = useState(false)
  const [draw, setDraw] = useState<Draw | null>(null)
  const [askRedetect, setAskRedetect] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const drawRef = useRef<Draw | null>(null)
  const skipClick = useRef(false)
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
  const autoOnField = fieldCells.some((c) => !c.manual)
  // kotak baru dari klik dibuat seukuran kotak lain di lapang pandang ini (median), jadi jarang perlu diubah
  const sizePool = fieldCells.length ? fieldCells : cells
  const clickSize = sizePool.length ? Math.min(MAX_SIZE, Math.max(MIN_SIZE, median(sizePool.map((c) => c.size)))) : DEFAULT_SIZE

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

  /**
   * Usulan kotak sel dari server (pengolahan citra klasik); dokter tetap memeriksa, merapikan, dan menambah kotak.
   * `replace` = deteksi ulang: kotak otomatis lama di lapang pandang ini diganti. Kotak tambahan dokter selalu tetap,
   * dan sel yang sudah punya kotak tidak diusulkan lagi.
   */
  const detect = async (replace = false) => {
    setAskRedetect(false)
    if (!field || detecting) return
    const fid = field.id
    const asp = aspect
    tried.current.add(fid)
    setActive(null)
    setDetecting(true)
    try {
      const found = await detectCells(examId, fid, Math.max(0, ...cellsRef.current.map((c) => c.id)) + 1)
      const cur = cellsRef.current
      const keep = replace ? cur.filter((c) => c.field !== fid || c.manual) : cur
      const own = keep.filter((c) => c.field === fid)
      const fresh = found.filter((f) => !own.some((c) => sameCell(c, f, asp)))
      let id = Math.max(0, ...keep.map((c) => c.id)) + 1
      const added = fresh.map((c) => ({ ...c, id: id++, field: fid, selected: true, manual: false }))
      // deteksi ulang: kotak otomatis kembali ke urutan lamanya, jadi nomor sel tidak bergeser
      const at = replace ? cur.findIndex((c) => c.field === fid && !c.manual) : -1
      const next = at >= 0 ? [...keep.slice(0, at), ...added, ...keep.slice(at)] : [...keep, ...added]
      cellsRef.current = next
      setCells(next)
      if (!found.length) {
        setTool('add')
        toast.fire('Tidak ada sel yang terdeteksi otomatis. Klik di tengah sel untuk menambah kotak.')
      } else if (!fresh.length) toast.fire('Semua sel hasil deteksi sudah punya kotak.')
      else toast.fire(`${fresh.length} sel terdeteksi otomatis. Ada yang terlewat? Pakai Tambah kotak.`)
    } catch (e) {
      toast.fire(errMsg(e))
    } finally {
      setDetecting(false)
    }
  }

  // lapang pandang yang belum punya kotak: deteksi otomatis langsung dijalankan sekali
  useEffect(() => {
    if (field && !detecting && !tried.current.has(field.id) && !cellsRef.current.some((c) => c.field === field.id)) detect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field?.id, detecting])

  const chooseTool = (t: Tool) => {
    setTool(t)
    if (t === 'add') setActive(null)
  }

  /** Kotak dari alat Tambah kotak: klik = kotak seukuran sel lain berpusat di titik klik; seret = persegi dari titik awal ke pointer. */
  const boxFromDraw = (d: Draw): Box => {
    const dx = d.x1 - d.x0
    const dy = d.y1 - d.y0
    const side = Math.max(Math.abs(dx), Math.abs(dy))
    if (side < CLICK_PX) return { size: clickSize, ...clampPos((d.x0 / d.w) * 100, (d.y0 / d.h) * 100, clickSize) }
    const size = Math.min(MAX_SIZE, Math.max(MIN_SIZE, (side / d.w) * 100))
    const cx = d.x0 + ((Math.sign(dx) || 1) * side) / 2
    const cy = d.y0 + ((Math.sign(dy) || 1) * side) / 2
    return { size, ...clampPos((cx / d.w) * 100, (cy / d.h) * 100, size) }
  }

  const addBox = (b: Box) => {
    if (!field) return
    const id = Math.max(0, ...cellsRef.current.map((c) => c.id)) + 1
    const next = [...cellsRef.current, { id, field: field.id, ...b, selected: true, manual: true }]
    cellsRef.current = next
    setCells(next)
    setActive(id)
  }

  // alat Tambah kotak: tekan di mana saja pada gambar, termasuk di atas kotak lain (kotak lain tidak menangkap pointer)
  const onStagePointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (tool !== 'add' || e.button !== 0) return
    e.preventDefault()
    const r = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    setActive(null)
    drawRef.current = { x0: x, y0: y, x1: x, y1: y, w: r.width, h: r.height }
    setDraw(drawRef.current)
  }

  const onStageClick = () => {
    if (skipClick.current) return void (skipClick.current = false)
    if (tool === 'edit') setActive(null)
  }

  // pratinjau kotak yang sedang digambar (klik tanpa seret tidak perlu pratinjau)
  const preview = draw && Math.max(Math.abs(draw.x1 - draw.x0), Math.abs(draw.y1 - draw.y0)) >= CLICK_PX ? boxFromDraw(draw) : null

  // ---- geser & ubah ukuran dengan pointer ----
  const startDrag = (e: RPointerEvent, c: PickedCell, kind: Drag['kind'], dirX = 1, dirY = 1) => {
    e.stopPropagation()
    e.preventDefault()
    setActive(c.id)
    drag.current = { id: c.id, kind, sx: e.clientX, sy: e.clientY, ox: c.x, oy: c.y, os: c.size, dirX, dirY, moved: false }
  }

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const r = stage.current?.getBoundingClientRect()
      const dr = drawRef.current
      if (dr && r) {
        drawRef.current = { ...dr, x1: Math.min(r.width, Math.max(0, e.clientX - r.left)), y1: Math.min(r.height, Math.max(0, e.clientY - r.top)) }
        setDraw(drawRef.current)
        return
      }
      const d = drag.current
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
    const onUp = (e: PointerEvent) => {
      const dr = drawRef.current
      if (dr) {
        drawRef.current = null
        setDraw(null)
        if (e.type === 'pointerup') addBox(boxFromDraw(dr))
      }
      if (drag.current?.moved) {
        // kotak diseret lalu dilepas di luar kotak: klik yang menyusul jangan sampai melepas pilihan kotak
        skipClick.current = true
        window.setTimeout(() => (skipClick.current = false), 0)
      }
      drag.current = null
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  })

  // ---- keyboard: panah = geser, +/- = ukuran, Delete = hapus, Esc = lepas / selesai menambah kotak ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (askRedetect) return
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'range') return
      const c = cells.find((x) => x.id === active)
      if (!c) {
        if (e.key !== 'Escape') return
        if (drawRef.current) {
          drawRef.current = null
          setDraw(null)
        } else if (tool === 'add') setTool('edit')
        return
      }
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
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => (autoOnField ? setAskRedetect(true) : detect())}
                disabled={detecting || !field}
                title={autoOnField ? 'Ganti kotak otomatis di lapang pandang ini dengan hasil deteksi ulang' : 'Cari sel otomatis di lapang pandang ini'}
                className={btnClass('outline', 'sm', 'h-11 gap-2')}
              >
                <Fi name={detecting ? 'spinner' : autoOnField ? 'refresh' : 'magic-wand'} size={14} className={detecting ? 'spin' : undefined} />
                {detecting ? 'Mendeteksi…' : autoOnField ? 'Deteksi ulang' : 'Deteksi otomatis'}
              </button>
              <div role="group" aria-label="Alat kotak sel" className="inline-flex gap-1 rounded-pill bg-[#EEF0F4] p-1">
                {TOOLS.map((t) => (
                  <button
                    key={t.k}
                    type="button"
                    aria-pressed={tool === t.k}
                    title={t.title}
                    onClick={() => chooseTool(t.k)}
                    className={cx('inline-flex h-9 items-center gap-2 rounded-pill px-4 text-[14px] transition', tool === t.k ? 'bg-white font-semibold text-primary shadow-card' : 'text-ink-2 hover:text-ink')}
                  >
                    <Fi name={t.icon} size={14} /> {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {field ? (
            <div
              ref={stage}
              onPointerDown={onStagePointerDown}
              onClick={onStageClick}
              className={cx('relative mt-4 touch-none select-none overflow-hidden rounded-[18px] bg-surface', tool === 'add' && 'cursor-crosshair')}
              style={{ aspectRatio: `${aspect}` }}
            >
              <img src={field.preview} alt={`Lapang pandang ${field.name}`} className="absolute inset-0 h-full w-full object-cover" draggable={false} />
              {active !== null && tool === 'edit' && <div className="pointer-events-none absolute inset-0 bg-ink/20 transition-opacity" />}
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
                        // saat menambah kotak, kotak lain tembus klik supaya sel yang tertutup kotak tetap bisa diberi kotak
                        tool === 'add' && !isActive && 'pointer-events-none',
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
              {preview && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-[4px] border-2 border-dashed border-[#14B85A] bg-[#14B85A]/10"
                  style={{ left: `${preview.x}%`, top: `${preview.y}%`, width: `${preview.size}%`, aspectRatio: '1' }}
                />
              )}
              {tool === 'add' && fieldCells.length === 0 && !draw && (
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
              {(tool === 'add'
                ? [
                    ['cursor', 'Klik di tengah sel untuk menambah kotak'],
                    ['square-dashed', 'Atau seret untuk menggambar kotak'],
                    ['cross-small', 'Esc untuk selesai menambah'],
                  ]
                : [
                    ['cursor', 'Klik kotak untuk mengedit'],
                    ['arrows', 'Seret kotak untuk menggeser'],
                    ['expand', 'Tarik sudut untuk ubah ukuran'],
                    ['trash', 'Delete untuk menghapus'],
                  ]
              ).map(([ic, t]) => (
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
                        setTool('edit')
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
            {numbered.length === 0 && <li className="py-6 text-center text-[14px] text-ink-3">Belum ada sel. Pakai Deteksi otomatis atau Tambah kotak.</li>}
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
      <ConfirmDialog
        open={askRedetect}
        onClose={() => setAskRedetect(false)}
        onConfirm={() => detect(true)}
        icon="refresh"
        title="Deteksi ulang lapang pandang ini?"
        sub="Kotak hasil deteksi otomatis di lapang pandang ini diganti dengan hasil deteksi ulang, jadi perubahan pada kotak-kotak itu (digeser, diubah ukurannya, atau dihapus) hilang. Kotak yang Anda tambahkan sendiri tetap ada."
        confirmLabel="Ya, deteksi ulang"
      />
    </>
  )
}
