export type Role = 'dokter' | 'admin'

export type CellType =
  | 'Superficial-Intermediate'
  | 'Parabasal'
  | 'Metaplastic'
  | 'Koilocytotic'
  | 'Dyskeratotic'

export type Group = 'Normal' | 'Abnormal'

export type ExamStatus = 'Perlu ditinjau' | 'Menunggu verifikasi' | 'Terverifikasi' | 'Dikoreksi'

export interface User {
  id: string
  name: string
  username: string
  role: Role
  initials: string
  status: 'Aktif' | 'Nonaktif'
  lastLogin: string
  str?: string
  since: string
}

export interface Patient {
  id: string // RM-xxxxx
  name: string
  age: number
  birthDate: string
  phone: string
  address: string
  hpht: string
  contraception: string
  hadPapBefore: boolean
  note: string
  examCount: number
  lastExam: string // label tanggal
  lastExamSort: number
  lastResult: Group | 'Belum diperiksa'
  registered: string
}

export interface CellResult {
  id: number
  img: string
  predicted: CellType
  confidence: number // 0-100
  probs: Record<CellType, number>
  reason: string
  heat: { x: number; y: number; r: number } // persen
}

export type Evaluation =
  | { kind: 'pending' }
  | { kind: 'agree' }
  | { kind: 'corrected'; to: CellType; note: string }

export interface ExamRecord {
  id: string // PS-2026-xxxx
  patientId: string
  patientName: string
  date: string
  dateSort: number
  time: string
  cells: number
  result: Group
  status: ExamStatus
  doctor: string
  model: string
}

export interface ModelVersion {
  version: string
  trainedAt: string
  data: string
  accuracy: number
  status: 'Aktif' | 'Diarsipkan' | 'Ditolak'
}

export interface Correction {
  id: string
  rm: string
  cell: number
  img: string
  from: CellType
  to: CellType
  doctor: string
  date: string
  note: string
  use: boolean
  doubt?: string
}
