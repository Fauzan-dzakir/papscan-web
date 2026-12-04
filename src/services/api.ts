/**
 * Lapisan data PapScan.
 * Saat ini semua fungsi mengembalikan data contoh dari src/mocks.
 * Nanti cukup ganti isi tiap fungsi dengan fetch ke backend lokal klinik,
 * misalnya: return (await fetch('/api/patients')).json()
 */
import { patients } from '../mocks/patients'
import { exams, unverified, lowConfidence, corrected, doctorDashboard } from '../mocks/exams'
import { sampleResults, mockResultFor, detectedCells, fields, type PickedCell } from '../mocks/analysis'
import { users, modelVersions, adminCorrections, correctionsByType, activeUsers, testResults, adminStats } from '../mocks/admin'
import type { CellResult, CellType, Patient, User } from '../types'

const wait = <T,>(data: T, ms = 120): Promise<T> => new Promise((r) => setTimeout(() => r(data), ms))
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v))

/* ---------- Pasien ---------- */
let patientStore: Patient[] = clone(patients)
let nextRm = 248

export const getPatients = () => wait(clone(patientStore))
export const getPatient = (id: string) => wait(clone(patientStore.find((p) => p.id === id) ?? null))
export const peekNextRm = () => `RM-${String(nextRm).padStart(5, '0')}`

export async function createPatient(data: Omit<Patient, 'id' | 'examCount' | 'lastExam' | 'lastExamSort' | 'lastResult' | 'registered'>) {
  const p: Patient = {
    ...data,
    id: peekNextRm(),
    examCount: 0,
    lastExam: '-',
    lastExamSort: 0,
    lastResult: 'Belum diperiksa',
    registered: '4 Des 2026',
  }
  nextRm++
  patientStore = [p, ...patientStore]
  return wait(clone(p))
}

export async function updatePatient(id: string, data: Partial<Patient>) {
  patientStore = patientStore.map((p) => (p.id === id ? { ...p, ...data } : p))
  return wait(clone(patientStore.find((p) => p.id === id)!))
}

/* ---------- Pemeriksaan ---------- */
export const getExams = () => wait(clone(exams))
export const getExam = (id: string) => wait(clone(exams.find((e) => e.id === id) ?? exams[0]))
/** Riwayat pap smear pasien: hanya pemeriksaan yang sudah final (terverifikasi / dikoreksi). */
export const getExamsByPatient = (rm: string) =>
  wait(clone(exams.filter((e) => e.patientId === rm && (e.status === 'Terverifikasi' || e.status === 'Dikoreksi'))))
export const getDoctorDashboard = () => wait(clone(doctorDashboard))
export const getReviewQueues = () => wait(clone({ unverified, lowConfidence, corrected }))

export const getFields = () => wait(clone(fields))
export const detectCells = () => wait(clone(detectedCells) as PickedCell[], 300)

/** Kirim crop sel 80×80 ke model CNN. Mengembalikan tebakan, keyakinan, dan heatmap. */
export async function analyzeCells(cells: PickedCell[]): Promise<CellResult[]> {
  const res = cells.map((c, i) => {
    const known = sampleResults.find((r) => r.id === c.id && !c.manual)
    return known ? { ...known, id: i + 1 } : { ...mockResultFor(c.id, c.img ?? ''), id: i + 1 }
  })
  return wait(clone(res), 200)
}

export async function saveCorrection(payload: { examId: string; cell: number; from: CellType; to: CellType; note: string }) {
  return wait({ ok: true, ...payload })
}

export async function finalizeExam(payload: { patientId: string; conclusion: string; note: string }) {
  return wait({ ok: true, reportId: 'LP-2026-12-0231', ...payload })
}

/* ---------- Admin ---------- */
let versionStore = clone(modelVersions)
export const getModelVersions = () => wait(clone(versionStore))
export const setModelVersions = (v: typeof versionStore) => {
  versionStore = clone(v)
}
export const getAdminCorrections = () => wait(clone(adminCorrections))
export const getCorrectionsByType = () => wait(clone(correctionsByType))
export const getActiveUsers = () => wait(clone(activeUsers))
export const getAdminStats = () => wait(clone(adminStats))
export const getTestResult = (variant: 'better' | 'worse') => wait(clone(testResults[variant]))

/** Mulai latih ulang. Backend nanti mengembalikan job id untuk dipantau progresnya. */
export const startRetraining = () => wait({ jobId: 'train-v1.3', totalEpochs: 30 })

let userStore: User[] = clone(users)
export const getUsers = () => wait(clone(userStore))
export async function addUser(u: Pick<User, 'name' | 'username' | 'role'>) {
  const initials = u.name
    .replace(/^dr\.\s*/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? '')
    .join('')
  const nu: User = { ...u, id: 'u' + (userStore.length + 1), initials, status: 'Aktif', lastLogin: 'Belum pernah', since: 'Des 2026' }
  userStore = [...userStore, nu]
  return wait(clone(nu))
}
export async function toggleUser(id: string) {
  userStore = userStore.map((u) => (u.id === id ? { ...u, status: u.status === 'Aktif' ? 'Nonaktif' : 'Aktif' } : u))
  return wait(clone(userStore))
}

export async function login(role: 'dokter' | 'admin', username: string) {
  const u = userStore.find((x) => x.username === username && x.role === role) ?? userStore.find((x) => x.role === role)!
  return wait(clone(u), 250)
}
