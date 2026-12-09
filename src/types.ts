/** analis = analis lab, kepala = kepala klinik */
export type Role = 'dokter' | 'analis' | 'kepala' | 'admin'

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
  /** akun baru / sandi direset admin: wajib ganti sandi dulu */
  mustChangePassword?: boolean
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
  /** URL PNG Grad-CAM (null bila peta datar) */
  heatmap?: string | null
  /** crop resolusi asli */
  crop?: string
  field?: string
  x?: number
  y?: number
  size?: number
  manual?: boolean
  /** peluang total kelas abnormal (%) */
  pAbnormal?: number
  /** lolos ambang skrining sensitivitas tinggi walau tebakan normal */
  flagged?: boolean
  lowConfidence?: boolean
  evaluation?: Evaluation
  finalType?: CellType
  /** koreksinya sudah masuk dataset latih ulang: evaluasi sel ini tidak bisa diubah lagi */
  locked?: boolean
}

export type Evaluation =
  | { kind: 'pending' }
  | { kind: 'agree' }
  | { kind: 'corrected'; to: CellType; note: string }

/** Evaluasi satu sel dalam permintaan massal (Setujui semua / ubah hasil). */
export type EvaluationItem = Evaluation & { n: number }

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
  createdAt?: string
  /** jumlah & jenis sel abnormal (jenis akhir setelah evaluasi dokter) */
  abnormal?: number
  abnormalTypes?: CellType[]
}

export interface ModelVersion {
  version: string
  trainedAt: string
  data: string
  accuracy: number
  /** Kandidat = versi baru yang belum diputuskan admin */
  status: 'Kandidat' | 'Aktif' | 'Diarsipkan' | 'Ditolak'
  modelName?: string
  nTest?: number | null
  correct?: number | null
  missed?: number | null
  macroF1?: number | null
  thresholdAbnormal?: number | null
  activatedAt?: string
  loaded?: boolean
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
  examId?: string
  reviewed?: boolean
  usedInVersion?: string | null
}

/* ---------- alur pemeriksaan ---------- */

/** Gambar lapang pandang yang diupload (hasil cek server). */
export interface UploadedFile {
  id: string
  name: string
  width: number
  height: number
  sizeMb: number
  preview?: string
  status: 'Valid' | 'Ditolak'
  reason?: string
  sharp: boolean
  sharpness?: number
  formatOk: boolean
  sizeOk: boolean
  resOk: boolean
}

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
  score?: number
}

export interface AnalyzeResponse {
  examId: string
  status: ExamStatus
  result: Group
  modelVersion: string
  modelMode: 'model' | 'demo'
  modelName: string
  threshold: number
  thresholdAbnormal: number | null
  analysisMs: number
  results: CellResult[]
}

export interface EvaluationResponse {
  cell: CellResult
  examStatus: ExamStatus
  pending: number
  corrected: number
}

export interface BulkEvaluationResponse {
  /** sel yang berubah */
  cells: CellResult[]
  changed: number[]
  examStatus: ExamStatus
  pending: number
  corrected: number
}

export interface FinalizeResponse {
  ok: boolean
  examId: string
  reportId: string
  status: ExamStatus
  result: Group
  savedAt: string
  verifiedBy: string
}

export interface ReviseResponse extends FinalizeResponse {
  /** false = tidak ada yang berbeda (tidak dicatat sebagai revisi) */
  changed: boolean
  revision: number
  revisedAt: string
  revisedBy: string | null
}

/** Pemeriksaan yang baru dibuat (belum dianalisis). */
export type DraftExam = Omit<ExamRecord, 'status' | 'result'> & { status: 'Draft'; result: null }

export interface ExamDetail extends Omit<ExamRecord, 'status' | 'result'> {
  status: ExamStatus | 'Draft'
  result: Group | null
  patient: Patient
  fields: Field[]
  images: UploadedFile[]
  results: CellResult[]
  conclusion: string
  note: string
  reportId: string | null
  analyzedAt: string
  finalizedAt: string
  savedAt: string
  analysisSeconds: number | null
  threshold: number
  modelMode: string | null
  modelAccuracy: number | null
  verifiedBy: string | null
  /** hasil menurut sel saja (abnormal bila minimal 1 sel abnormal); `result` = kesimpulan dokter bila sudah final */
  cellsResult: Group | null
  /** sudah final dan masih dalam batas waktu perubahan */
  editable: boolean
  /** label batas waktu perubahan, '-' bila belum final */
  editableUntil: string
  editDaysLeft: number | null
  /** lama batas waktu perubahan (hari) */
  editDays: number
  revisedAt: string
  revisedBy: string | null
  /** berapa kali hasil final diubah */
  revision: number
}

/* ---------- pengaturan & model ---------- */

export interface Settings {
  threshold: number
  thresholdChangedAt: string
  versi: number
  normalTypes: CellType[]
  abnormalTypes: CellType[]
  minFeedback: number
  /** hasil final masih bisa diubah dokter selama N hari sejak diverifikasi */
  editDays?: number
}

/** Sebaran confidence sel yang dianalisis beberapa hari terakhir (perkiraan dampak batas confidence). */
export interface ThresholdImpact {
  days: number
  total: number
  /** sel yang lolos ambang skrining: selalu ditinjau, berapa pun batasnya */
  flagged: number
  /** indeks 0–100 = confidence; isi = jumlah sel yang tidak flagged */
  byConfidence: number[]
}

/** Model yang dipakai analisis sekarang. mode none = belum ada model terpasang. */
export interface ModelInfo {
  mode: 'model' | 'demo' | 'none'
  version: string | null
  name?: string
  backbones?: string[]
  camBackbone?: string | null
  classes?: CellType[]
  device?: string
  thresholdAbnormal?: number | null
  accuracy?: number | null
  trainedAt?: string | null
  data?: string | null
  versi?: number
  threshold?: number
  error?: string | null
  warning?: string | null
}

/* ---------- dashboard & review dokter ---------- */

export interface DoctorDashboard {
  month: string
  examsThisMonth: number
  examsDelta: number
  abnormal: number
  abnormalPct: number
  needReview: number
  corrections: number
  weekly: { label: string; normal: number; abnormal: number }[]
  abnormalTypes: { type: CellType; count: number }[]
  toReview: { name: string; rm: string; date: string; result: Group; conf: number; exam: string }[]
  threshold: number
}

export interface ReviewQueues {
  unverified: { date: string; patient: string; id: string; result: Group; abn: string; low: number; status: ExamStatus }[]
  lowConfidence: { cell: number; img: string; patient: string; exam: string; guess: CellType; conf: number; second: string; flagged: boolean }[]
  corrected: { date: string; patient: string; cell: number; from: CellType; to: CellType; doctor: string; status: string; exam: string }[]
  threshold: number
}

/* ---------- admin ---------- */

export interface FeedbackSummary {
  total: number
  reviewed: number
  unreviewed: number
  used: number
  discarded: number
  doubts: number
  minFeedback: number
  ready: boolean
  byType: { type: CellType; count: number }[]
  byDoctor: { name: string; initials: string; n: number }[]
}

export interface AdminStats {
  storageGb: number
  storageMax: number
  images: number
  examsInSystem: number
  doctors: number
  activeVersion: string | null
  activeAccuracy: number | null
  activeSince: string
  model: ModelInfo
  feedback: FeedbackSummary
}

export interface ActiveUser {
  name: string
  initials: string
  exams: number
  tone: 'green' | 'blue' | 'amber' | 'lime' | 'violet'
}

export interface TestResult {
  version: string
  status: ModelVersion['status']
  accuracy: number
  correct: number | null
  missed: number | null
  nTest: number | null
  macroF1: number | null
  classes: CellType[]
  perClass: { type: CellType; active: number | null; candidate: number | null }[]
  matrix: number[][] | null
  /** normal vs abnormal pada ambang skrining (persen; TP/FN/TN/FP = jumlah sel) */
  binary: { threshold: number | null; sensitivity: number; specificity: number; TP: number; FN: number; TN: number; FP: number } | null
  activeVersion: string | null
  activeAccuracy: number | null
  activeMissed: number | null
  sameTestSet: boolean
  canActivate: boolean
  reason: string
}

export interface RetrainJob {
  jobId: string
  createdAt: string
  /** menunggu_model | selesai | dibatalkan | ditolak */
  status: string
  count: number
  resultVersion: string | null
  datasetUrl: string
}

export interface RetrainStart {
  jobId: string
  count: number
  perClass: Partial<Record<CellType, number>>
  mode: 'colab'
  datasetUrl: string
  totalEpochs: null
}
