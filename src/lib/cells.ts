import type { CellType, Group } from '../types'

export const CELL_TYPES: CellType[] = [
  'Superficial-Intermediate',
  'Parabasal',
  'Metaplastic',
  'Koilocytotic',
  'Dyskeratotic',
]

/** Metaplastic dihitung Abnormal atas keputusan dokter, agar selalu ditinjau. */
export const groupOf = (t: CellType): Group =>
  t === 'Superficial-Intermediate' || t === 'Parabasal' ? 'Normal' : 'Abnormal'

export const DEFAULT_THRESHOLD = 70

export const fmtPct = (n: number, digits = 1) =>
  n.toLocaleString('id-ID', { minimumFractionDigits: digits, maximumFractionDigits: digits }) + '%'

export const SHORT: Record<CellType, string> = {
  'Superficial-Intermediate': 'S-I',
  Parabasal: 'Para',
  Metaplastic: 'Meta',
  Koilocytotic: 'Koilo',
  Dyskeratotic: 'Dysk',
}
