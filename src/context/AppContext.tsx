import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { DEFAULT_THRESHOLD } from '../lib/cells'
import type { CellResult, Evaluation, ExamDetail, ExamStatus, FeedbackSummary, ModelInfo, Patient, PickedCell, Settings, UploadedFile } from '../types'
import { deleteExam, getExam, getFeedbackSummary, getModelInfo, getReviewQueues, getSettings, saveSettings } from '../services/api'
import { useAuth } from './AuthContext'

export type { UploadedFile }

/** Status satu pemeriksaan yang sedang berjalan (alur dokter). */
export interface ExamDraft {
  /** nomor pemeriksaan di server (PS-2026-xxxx); null = belum dibuat */
  examId: string | null
  /** Draft = belum dianalisis */
  status: ExamStatus | 'Draft' | null
  /** tanggal pemeriksaan dibuat, mis. '4 Des 2026' */
  date: string
  patient: Patient | null
  files: UploadedFile[]
  picked: PickedCell[]
  results: CellResult[]
  evals: Record<number, Evaluation>
  conclusion: string
  note: string
  analyzedAt?: string
  savedAt?: string
  reportId?: string | null
  modelMode?: string | null
  /** versi model yang menganalisis, mis. 'v1.2' */
  modelVersion?: string
  /** kotak sel sudah dipilih dan menunggu dianalisis (halaman Proses Analisis) */
  pendingAnalysis?: boolean
}

interface AppState {
  threshold: number
  /** admin: simpan batas keyakinan ke server */
  setThreshold: (n: number) => Promise<void>
  thresholdChangedAt: string
  settings: Settings | null
  /** minimal koreksi terpakai sebelum latih ulang */
  minFeedback: number
  showHeatmapDefault: boolean
  setShowHeatmapDefault: (b: boolean) => void
  /** model yang dipakai analisis sekarang (mode none = belum terpasang, demo = hasil acak) */
  model: ModelInfo | null
  activeVersion: string
  refreshModel: () => Promise<void>
  // alur dokter
  exam: ExamDraft
  setExam: (fn: (d: ExamDraft) => ExamDraft) => void
  /** kosongkan draf; pemeriksaan Draft (belum dianalisis) ikut dihapus di server */
  resetExam: () => void
  /** muat pemeriksaan dari server ke draf (lanjutkan evaluasi / pulihkan setelah refresh) */
  loadExam: (id: string, picked?: PickedCell[]) => Promise<ExamDraft>
  examLoading: boolean
  /** jumlah pemeriksaan yang belum diverifikasi (badge menu Review) */
  reviewCount: number
  refreshReviewCount: () => void
  // admin
  feedback: FeedbackSummary | null
  /** koreksi dokter di antrean putaran ini */
  feedbackCount: number
  /** null = belum (selesai) ditinjau admin; angka = jumlah koreksi yang dipakai */
  feedbackUsed: number | null
  refreshFeedback: () => Promise<void>
  // tutorial dokter
  tutorialOpen: boolean
  tutorialSeen: boolean
  startTutorial: () => void
  closeTutorial: () => void
}

export const emptyExam: ExamDraft = { examId: null, status: null, date: '', patient: null, files: [], picked: [], results: [], evals: {}, conclusion: '', note: '' }

/** Hanya nomor pemeriksaan + kotak sel yang disimpan di tab ini (bukan data pasien); sisanya diambil ulang dari server. */
const EXAM_KEY = 'papscan.exam'
const readStoredExam = (): { examId: string; picked: PickedCell[] } | null => {
  try {
    const raw = sessionStorage.getItem(EXAM_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

const label = (s: string | undefined | null) => (s && s !== '-' ? s : undefined)

export function draftFromDetail(d: ExamDetail, picked?: PickedCell[]): ExamDraft {
  const evals: Record<number, Evaluation> = {}
  for (const r of d.results) if (r.evaluation && r.evaluation.kind !== 'pending') evals[r.id] = r.evaluation
  const fromResults: PickedCell[] = d.results.map((r) => ({ id: r.id, field: r.field ?? '', x: r.x ?? 50, y: r.y ?? 50, size: r.size ?? 10, img: r.img, selected: true, manual: r.manual }))
  return {
    examId: d.id,
    status: d.status,
    date: d.date,
    patient: d.patient,
    files: d.images,
    picked: picked?.length ? picked : fromResults,
    results: d.results,
    evals,
    conclusion: d.conclusion,
    note: d.note,
    analyzedAt: label(d.analyzedAt),
    savedAt: label(d.savedAt),
    reportId: d.reportId,
    modelMode: d.modelMode,
    modelVersion: label(d.model),
  }
}

const Ctx = createContext<AppState | null>(null)

function usePersisted<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      return raw ? (JSON.parse(raw) as T) : initial
    } catch {
      return initial
    }
  })
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(v))
  }, [key, v])
  return [v, setV] as const
}

export function AppProvider({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth()
  const [settings, setSettings] = useState<Settings | null>(null)
  const [model, setModel] = useState<ModelInfo | null>(null)
  const [feedback, setFeedback] = useState<FeedbackSummary | null>(null)
  const [reviewCount, setReviewCount] = useState(0)
  const [showHeatmapDefault, setShowHeatmapDefault] = usePersisted('papscan.heatmap', true)
  const [exam, setExamRaw] = useState<ExamDraft>(emptyExam)
  const [examLoading, setExamLoading] = useState(() => !!readStoredExam())
  const [tutorialSeen, setTutorialSeen] = usePersisted('papscan.tutorialSeen', false)
  const [tutorialOpen, setTutorialOpen] = useState(false)
  const examRef = useRef(exam)
  examRef.current = exam

  // nilai yang dulu disimpan di browser sekarang berasal dari server
  useEffect(() => {
    for (const k of ['papscan.threshold', 'papscan.thresholdAt', 'papscan.feedbackCount', 'papscan.feedbackUsed', 'papscan.version']) localStorage.removeItem(k)
  }, [])

  const refreshModel = useCallback(async () => {
    try {
      setModel(await getModelInfo())
    } catch {
      // banner mode tidak tampil bila info model gagal diambil
    }
  }, [])
  const refreshFeedback = useCallback(async () => {
    try {
      setFeedback(await getFeedbackSummary())
    } catch {
      // angka feedback tetap yang lama
    }
  }, [])
  const roleRef = useRef(user?.role)
  roleRef.current = user?.role
  // antrean review hanya untuk dokter (peran lain tidak punya menu Review)
  const refreshReviewCount = useCallback(() => {
    if (roleRef.current !== 'dokter') return
    getReviewQueues()
      .then((q) => setReviewCount(q.unverified.length))
      .catch(() => undefined)
  }, [])

  const loadExam = useCallback(async (id: string, picked?: PickedCell[]) => {
    setExamLoading(true)
    try {
      const d = draftFromDetail(await getExam(id), picked)
      setExamRaw(d)
      return d
    } finally {
      setExamLoading(false)
    }
  }, [])

  // setelah login: ambil pengaturan & info model; pulihkan pemeriksaan yang sedang berjalan di tab ini
  const uid = user?.id
  const role = user?.role
  useEffect(() => {
    if (!ready) return
    if (!uid) {
      setSettings(null)
      setModel(null)
      setFeedback(null)
      setReviewCount(0)
      setExamRaw(emptyExam)
      sessionStorage.removeItem(EXAM_KEY)
      setExamLoading(false)
      return
    }
    getSettings()
      .then(setSettings)
      .catch(() => undefined)
    refreshModel()
    if (role === 'admin') {
      refreshFeedback()
      setExamLoading(false)
      return
    }
    refreshReviewCount()
    const stored = readStoredExam()
    if (stored?.examId && !examRef.current.examId) {
      loadExam(stored.examId, stored.picked).catch(() => sessionStorage.removeItem(EXAM_KEY))
    } else setExamLoading(false)
  }, [ready, uid, role, refreshModel, refreshFeedback, refreshReviewCount, loadExam])

  // simpan nomor pemeriksaan + kotak sel supaya refresh halaman tidak menghilangkan pekerjaan
  useEffect(() => {
    if (exam.examId) sessionStorage.setItem(EXAM_KEY, JSON.stringify({ examId: exam.examId, picked: exam.picked.map(({ img: _img, ...c }) => c) }))
    else if (!examLoading) sessionStorage.removeItem(EXAM_KEY)
  }, [exam.examId, exam.picked, examLoading])

  const setExam = useCallback((fn: (d: ExamDraft) => ExamDraft) => setExamRaw((d) => fn(d)), [])

  const setThreshold = async (n: number) => {
    setSettings(await saveSettings(n))
  }

  const resetExam = () => {
    const d = examRef.current
    if (d.examId && d.status === 'Draft') deleteExam(d.examId).catch(() => undefined)
    setExamRaw(emptyExam)
  }

  const feedbackCount = feedback?.total ?? 0
  const feedbackUsed = feedback && feedback.total > 0 && feedback.unreviewed === 0 ? feedback.used : null

  return (
    <Ctx.Provider
      value={{
        threshold: settings?.threshold ?? DEFAULT_THRESHOLD,
        setThreshold,
        thresholdChangedAt: settings?.thresholdChangedAt ?? '-',
        settings,
        minFeedback: settings?.minFeedback ?? feedback?.minFeedback ?? 100,
        showHeatmapDefault,
        setShowHeatmapDefault,
        model,
        activeVersion: model?.version ?? '-',
        refreshModel,
        exam,
        setExam,
        resetExam,
        loadExam,
        examLoading,
        reviewCount,
        refreshReviewCount,
        feedback,
        feedbackCount,
        feedbackUsed,
        refreshFeedback,
        tutorialOpen,
        tutorialSeen,
        startTutorial: () => setTutorialOpen(true),
        closeTutorial: () => {
          setTutorialOpen(false)
          setTutorialSeen(true)
        },
      }}
    >
      {children}
    </Ctx.Provider>
  )
}

export function useApp() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useApp harus di dalam AppProvider')
  return c
}
