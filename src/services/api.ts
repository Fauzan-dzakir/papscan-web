/**
 * Lapisan data PapScan: setiap fungsi memanggil backend FastAPI (/api/…).
 * Saat pengembangan, Vite meneruskan /api ke http://localhost:8000 (lihat vite.config.ts);
 * setelah `npm run build`, backend menyajikan folder dist/ di alamat yang sama.
 */
import { api, send } from './http'
import type {
  ActiveUser,
  AdminStats,
  AnalyzeResponse,
  BulkEvaluationResponse,
  CellType,
  Correction,
  DoctorDashboard,
  DraftExam,
  Evaluation,
  EvaluationItem,
  EvaluationResponse,
  ExamDetail,
  ExamRecord,
  ExamStatus,
  FeedbackSummary,
  FinalizeResponse,
  Group,
  ModelInfo,
  ModelVersion,
  Patient,
  PickedCell,
  RetrainJob,
  RetrainStart,
  ReviseResponse,
  ReviewQueues,
  Settings,
  TestResult,
  ThresholdImpact,
  UploadedFile,
  User,
} from '../types'

const enc = encodeURIComponent

/* ---------- Akun ---------- */
/** Cukup username + kata sandi; server menentukan peran dari akunnya. */
export const login = (username: string, password: string, remember: boolean) =>
  api<{ user: User; expiresIn: number }>('/api/auth/login', send('POST', { username, password, remember }))
export const getMe = () => api<User>('/api/auth/me')
export const updateMe = (data: { name?: string; username?: string; str?: string }) => api<User>('/api/auth/me', send('PATCH', data))
export const changePassword = (old: string, next: string) => api<{ ok: true }>('/api/auth/password', send('POST', { old, new: next }))
export const logout = () => api<{ ok: true }>('/api/auth/logout', send('POST'))

/* ---------- Pasien ---------- */
export type PatientInput = Pick<Patient, 'name' | 'birthDate' | 'phone' | 'address' | 'hpht' | 'contraception' | 'hadPapBefore' | 'note'> & {
  /** dipakai server bila tanggal lahir kosong */
  age?: number
}

export const getPatients = (q = '') => api<Patient[]>(q.trim() ? `/api/patients?q=${enc(q.trim())}` : '/api/patients')
export const getPatient = (rm: string) => api<Patient>(`/api/patients/${enc(rm)}`)
export const peekNextRm = () => api<{ rm: string }>('/api/patients/next-rm').then((r) => r.rm)
export const createPatient = (data: PatientInput) => api<Patient>('/api/patients', send('POST', data))
export const updatePatient = (rm: string, data: Partial<PatientInput>) => api<Patient>(`/api/patients/${enc(rm)}`, send('PATCH', data))

/* ---------- Pemeriksaan ---------- */
export function getExams(opts: { status?: ExamStatus; patient?: string; mine?: boolean } = {}) {
  const q = new URLSearchParams()
  if (opts.status) q.set('status', opts.status)
  if (opts.patient) q.set('patient', opts.patient)
  if (opts.mine) q.set('mine', 'true')
  const s = q.toString()
  return api<ExamRecord[]>(s ? `/api/exams?${s}` : '/api/exams')
}
export const getExam = (id: string) => api<ExamDetail>(`/api/exams/${enc(id)}`)
/** Riwayat pap smear pasien: hanya pemeriksaan yang sudah final (terverifikasi / dikoreksi). */
export const getExamsByPatient = (rm: string) => api<ExamRecord[]>(`/api/patients/${enc(rm)}/exams`)
export const getDoctorDashboard = () => api<DoctorDashboard>('/api/dashboard')
export const getReviewQueues = () => api<ReviewQueues>('/api/review')

/** Mulai pemeriksaan baru (Draft) untuk pasien terpilih. */
export const createExam = (patientId: string) => api<DraftExam>('/api/exams', send('POST', { patientId }))
/** Batalkan pemeriksaan yang belum dianalisis. */
export const deleteExam = (id: string) => api<{ ok: true }>(`/api/exams/${enc(id)}`, send('DELETE'))

/** Upload satu gambar lapang pandang. Gambar yang gagal dicek dikembalikan berstatus Ditolak (tidak disimpan). */
export function uploadImage(examId: string, file: File) {
  const fd = new FormData()
  fd.append('file', file)
  return api<UploadedFile>(`/api/exams/${enc(examId)}/images`, send('POST', fd))
}
export const deleteImage = (examId: string, imageId: string) => api<{ ok: true }>(`/api/exams/${enc(examId)}/images/${enc(imageId)}`, send('DELETE'))

/** Usulan kotak sel otomatis untuk satu gambar. `start` = nomor id kotak pertama. */
export const detectCells = (examId: string, imageId: string, start: number) =>
  api<PickedCell[]>(`/api/exams/${enc(examId)}/images/${enc(imageId)}/detect?start=${start}`, send('POST'))

/** Server memotong tiap kotak dari gambar asli, pad menjadi persegi, resize 224×224, lalu menjalankan model + Grad-CAM. */
export const analyzeCells = (examId: string, cells: PickedCell[]) =>
  api<AnalyzeResponse>(
    `/api/exams/${enc(examId)}/analyze`,
    send('POST', { cells: cells.filter((c) => c.selected).map(({ field, x, y, size, manual }) => ({ field, x, y, size, manual: !!manual })) }),
  )

/** Setuju (agree), koreksi (corrected), atau batalkan evaluasi (pending) satu sel. */
export const evaluateCell = (examId: string, cell: number, ev: Evaluation) =>
  api<EvaluationResponse>(`/api/exams/${enc(examId)}/cells/${cell}/evaluation`, send('PUT', ev))

/** Evaluasi beberapa sel sekaligus (Setujui semua, atau membatalkannya). Semua tersimpan atau tidak sama sekali. */
export const evaluateCells = (examId: string, items: EvaluationItem[]) =>
  api<BulkEvaluationResponse>(`/api/exams/${enc(examId)}/evaluations`, send('POST', { items }))

/** Verifikasi akhir: `result` = kesimpulan dokter (Normal / Abnormal). */
export const finalizeExam = (examId: string, data: { result: Group; note: string }) =>
  api<FinalizeResponse>(`/api/exams/${enc(examId)}/finalize`, send('POST', data))

/** Ubah hasil yang sudah final (selama batas waktu perubahan). Semua perubahan disimpan sekaligus sebagai satu revisi. */
export const reviseExam = (examId: string, data: { result: Group; note: string; items: EvaluationItem[] }) =>
  api<ReviseResponse>(`/api/exams/${enc(examId)}/revise`, send('POST', { ...data, conclusion: '' }))

/* ---------- Pengaturan & model ---------- */
export const getSettings = () => api<Settings>('/api/settings')
export const saveSettings = (threshold: number) => api<Settings>('/api/settings', send('PUT', { threshold }))
export const getModelInfo = () => api<ModelInfo>('/api/model')
/** Admin: sebaran confidence sel yang dianalisis `days` hari terakhir. */
export const getThresholdImpact = (days = 30) => api<ThresholdImpact>(`/api/settings/impact?days=${days}`)

/* ---------- Admin ---------- */
export const getAdminStats = () => api<AdminStats>('/api/admin/stats')
export const getActiveUsers = () => api<ActiveUser[]>('/api/admin/active-users')
export const getCorrectionsByType = () => api<{ type: CellType; count: number }[]>('/api/admin/corrections/by-type')
export const getFeedbackSummary = () => api<FeedbackSummary>('/api/admin/feedback')
/** Koreksi dokter di antrean putaran ini (includeUsed = termasuk yang sudah dipakai versi lama). */
export const getAdminCorrections = (includeUsed = false) => api<Correction[]>(`/api/admin/corrections${includeUsed ? '?include_used=true' : ''}`)
export const patchCorrection = (id: string, data: { use?: boolean; doubt?: string | null }) =>
  api<Correction>(`/api/admin/corrections/${enc(id)}`, send('PATCH', data))
/** Simpan tinjauan admin; semua koreksi di antrean ditandai sudah ditinjau. */
export const reviewCorrections = (decisions: { id: string; use: boolean }[]) =>
  api<FeedbackSummary>('/api/admin/corrections/review', send('POST', { decisions }))

/** Buat job latih ulang + zip dataset feedback (pelatihan dijalankan di Colab). */
export const startRetraining = () => api<RetrainStart>('/api/admin/retrain', send('POST'))
export const getRetrainJobs = () => api<RetrainJob[]>('/api/admin/retrain')
export const cancelRetraining = (jobId: string) => api<RetrainJob>(`/api/admin/retrain/${enc(jobId)}/cancel`, send('POST'))

export const getModelVersions = () => api<ModelVersion[]>('/api/admin/models')
export const syncModelVersions = () => api<ModelVersion[]>('/api/admin/models/sync', send('POST'))
export function uploadModel(file: File) {
  const fd = new FormData()
  fd.append('file', file)
  return api<ModelVersion>('/api/admin/models/upload', send('POST', fd))
}
export const getTestResult = (version: string) => api<TestResult>(`/api/admin/models/${enc(version)}/test`)
export const activateModel = (version: string, rollback = false) => api<ModelVersion>(`/api/admin/models/${enc(version)}/activate`, send('POST', { rollback }))
export const rejectModel = (version: string) => api<ModelVersion>(`/api/admin/models/${enc(version)}/reject`, send('POST'))

export const getUsers = () => api<User[]>('/api/admin/users')
/** password kosong → server membuat sandi sementara (dikirim sekali di tempPassword). */
export const addUser = (u: Pick<User, 'name' | 'username' | 'role'> & { password?: string; str?: string }) =>
  api<{ user: User; tempPassword?: string }>('/api/admin/users', send('POST', u))
export const updateUser = (id: string, data: Partial<Pick<User, 'name' | 'username' | 'role' | 'str'>> & { password?: string }) =>
  api<User>(`/api/admin/users/${enc(id)}`, send('PATCH', data))
/** Aktifkan / nonaktifkan akun; mengembalikan daftar pengguna terbaru. */
export const toggleUser = (id: string) => api<User[]>(`/api/admin/users/${enc(id)}/toggle`, send('POST'))
