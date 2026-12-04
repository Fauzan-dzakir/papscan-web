import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { DEFAULT_THRESHOLD } from '../lib/cells'
import type { CellResult, Evaluation, Patient } from '../types'
import type { PickedCell } from '../mocks/analysis'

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
  formatOk: boolean
  sizeOk: boolean
  resOk: boolean
}

/** Status satu pemeriksaan yang sedang berjalan (alur dokter). */
export interface ExamDraft {
  patient: Patient | null
  files: UploadedFile[]
  picked: PickedCell[]
  results: CellResult[]
  evals: Record<number, Evaluation>
  conclusion: string
  note: string
  savedAt?: string
}

interface AppState {
  threshold: number
  setThreshold: (n: number) => void
  thresholdChangedAt: string
  showHeatmapDefault: boolean
  setShowHeatmapDefault: (b: boolean) => void
  // alur dokter
  exam: ExamDraft
  setExam: (fn: (d: ExamDraft) => ExamDraft) => void
  resetExam: () => void
  // admin
  /** jumlah koreksi dokter yang terkumpul sejak versi aktif */
  feedbackCount: number
  setFeedbackCount: (n: number) => void
  /** koreksi sudah ditinjau admin; null = belum, angka = jumlah koreksi yang dipakai */
  feedbackUsed: number | null
  setFeedbackUsed: (n: number | null) => void
  activeVersion: string
  setActiveVersion: (v: string) => void
  // tutorial dokter
  tutorialOpen: boolean
  tutorialSeen: boolean
  startTutorial: () => void
  closeTutorial: () => void
}

const emptyExam: ExamDraft = { patient: null, files: [], picked: [], results: [], evals: {}, conclusion: '', note: '' }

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
  const [threshold, setThresholdRaw] = usePersisted('papscan.threshold', DEFAULT_THRESHOLD)
  const [thresholdChangedAt, setChangedAt] = usePersisted('papscan.thresholdAt', '20 Nov 2026 oleh Andi Saputra (admin)')
  const [showHeatmapDefault, setShowHeatmapDefault] = usePersisted('papscan.heatmap', true)
  const [exam, setExamRaw] = useState<ExamDraft>(emptyExam)
  const [feedbackCount, setFeedbackCount] = usePersisted('papscan.feedbackCount', 104)
  const [feedbackUsed, setFeedbackUsed] = usePersisted<number | null>('papscan.feedbackUsed', null)
  const [activeVersion, setActiveVersion] = usePersisted('papscan.version', 'v1.2')
  const [tutorialSeen, setTutorialSeen] = usePersisted('papscan.tutorialSeen', false)
  const [tutorialOpen, setTutorialOpen] = useState(false)

  const setThreshold = (n: number) => {
    setThresholdRaw(n)
    setChangedAt('4 Des 2026 oleh Andi Saputra (admin)')
  }

  return (
    <Ctx.Provider
      value={{
        threshold,
        setThreshold,
        thresholdChangedAt,
        showHeatmapDefault,
        setShowHeatmapDefault,
        exam,
        setExam: (fn) => setExamRaw((d) => fn(d)),
        resetExam: () => setExamRaw(emptyExam),
        feedbackCount,
        setFeedbackCount,
        feedbackUsed,
        setFeedbackUsed,
        activeVersion,
        setActiveVersion,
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
