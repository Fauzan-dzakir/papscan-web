import { cells, img } from '../lib/images'
import type { CellResult, CellType } from '../types'

export interface Field {
  id: string
  file: string
  src: string
  /** ukuran asli gambar (px) */
  w: number
  h: number
}

export interface PickedCell {
  id: number
  field: string
  /** posisi pusat dan lebar kotak, dalam persen dari lebar/tinggi gambar */
  x: number
  y: number
  size: number
  img?: string
  selected: boolean
  manual?: boolean
}

export const fields: Field[] = [
  { id: 'f1', file: '001.bmp', src: img.smear001, w: 2048, h: 1536 },
  { id: 'f2', file: '002.bmp', src: img.smear002, w: 2048, h: 1536 },
]

export const detectedCells: PickedCell[] = [
  { id: 1, field: 'f1', x: 58.6, y: 89.5, size: 8.3, img: cells.koilo, selected: true },
  { id: 2, field: 'f1', x: 61.7, y: 12.7, size: 11.7, img: cells.superficial, selected: true },
  { id: 3, field: 'f1', x: 43.0, y: 46.5, size: 8.3, img: cells.dysk, selected: true },
  { id: 4, field: 'f2', x: 45.3, y: 32.4, size: 8.9, img: cells.parabasal, selected: true },
  { id: 5, field: 'f2', x: 71.6, y: 87.5, size: 16.3, img: cells.meta, selected: true },
]

const probs = (si: number, pa: number, me: number, ko: number, dy: number): Record<CellType, number> => ({
  'Superficial-Intermediate': si,
  Parabasal: pa,
  Metaplastic: me,
  Koilocytotic: ko,
  Dyskeratotic: dy,
})

export const sampleResults: CellResult[] = [
  {
    id: 1,
    img: cells.koilo,
    predicted: 'Koilocytotic',
    confidence: 88,
    probs: probs(1, 1, 7, 88, 3),
    reason:
      'Ada rongga terang (halo perinuklear) yang luas di sekitar inti, inti membesar dan tampak gelap (hiperkromatik). Pola ini khas sel koilosit akibat infeksi HPV.',
    heat: { x: 52, y: 50, r: 30 },
  },
  {
    id: 2,
    img: cells.superficial,
    predicted: 'Superficial-Intermediate',
    confidence: 94,
    probs: probs(94, 3, 2, 1, 0),
    reason:
      'Sitoplasma lebar dan pipih dengan inti kecil yang padat (piknotik). Bentuk poligonal dan perbandingan inti-sitoplasma kecil, khas sel superfisial.',
    heat: { x: 50, y: 50, r: 22 },
  },
  {
    id: 3,
    img: cells.dysk,
    predicted: 'Dyskeratotic',
    confidence: 58,
    probs: probs(3, 4, 27, 8, 58),
    reason:
      'Sitoplasma berwarna oranye terang (tanda keratinisasi dini) dengan inti vesikular. Namun keyakinan rendah: bentuk sel yang bulat dan seragam juga mirip sel Metaplastic (27%), jadi perlu dicek dokter.',
    heat: { x: 52, y: 52, r: 26 },
  },
  {
    id: 4,
    img: cells.parabasal,
    predicted: 'Parabasal',
    confidence: 91,
    probs: probs(2, 91, 5, 1, 1),
    reason:
      'Sel kecil dan bulat dengan inti besar di tengah serta sitoplasma kebiruan yang padat. Perbandingan inti-sitoplasma tinggi, khas sel parabasal yang belum matang.',
    heat: { x: 50, y: 48, r: 26 },
  },
  {
    id: 5,
    img: cells.meta,
    predicted: 'Metaplastic',
    confidence: 83,
    probs: probs(2, 9, 83, 4, 2),
    reason:
      'Sitoplasma kehijauan dengan batas tegas dan tonjolan (processus) di tepinya, inti bulat di tengah. Pola ini khas sel metaplastik skuamosa.',
    heat: { x: 48, y: 55, r: 28 },
  },
]

/** Untuk sel hasil crop manual: buat tebakan contoh yang konsisten. */
export function mockResultFor(id: number, image: string): CellResult {
  const pool: CellType[] = ['Superficial-Intermediate', 'Parabasal', 'Metaplastic', 'Koilocytotic', 'Dyskeratotic']
  const t = pool[id % pool.length]
  const conf = 62 + ((id * 17) % 33)
  const rest = 100 - conf
  const pr = probs(0, 0, 0, 0, 0)
  pool.forEach((c, i) => (pr[c] = c === t ? conf : Math.round(rest / 4 + (i % 2 ? 1 : -1))))
  return {
    id,
    img: image,
    predicted: t,
    confidence: conf,
    probs: pr,
    reason: 'Crop manual dari dokter. Model menilai bentuk inti dan warna sitoplasma pada area yang dipilih.',
    heat: { x: 50, y: 50, r: 26 },
  }
}
