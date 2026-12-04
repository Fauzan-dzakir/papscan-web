import type { ExamRecord } from '../types'

const e = (
  id: string,
  patientId: string,
  patientName: string,
  date: string,
  dateSort: number,
  cells: number,
  result: ExamRecord['result'],
  status: ExamRecord['status'],
  doctor: string,
  time = '09.12',
): ExamRecord => ({ id, patientId, patientName, date, dateSort, time, cells, result, status, doctor, model: 'v1.2' })

export const exams: ExamRecord[] = [
  e('PS-2026-0412', 'RM-00231', 'Siti Aminah', '4 Des 2026', 20261204, 5, 'Abnormal', 'Dikoreksi', 'dr. Rina Lestari', '14.05'),
  e('PS-2026-0413', 'RM-00247', 'Yuliana Putri', '4 Des 2026', 20261204, 5, 'Normal', 'Menunggu verifikasi', '-'),
  e('PS-2026-0411', 'RM-00231', 'Siti Aminah', '3 Des 2026', 20261203, 5, 'Abnormal', 'Perlu ditinjau', '-'),
  e('PS-2026-0410', 'RM-00230', 'Maria Ulfa', '3 Des 2026', 20261203, 7, 'Normal', 'Menunggu verifikasi', '-'),
  e('PS-2026-0409', 'RM-00201', 'Rahayu Ningsih', '3 Des 2026', 20261203, 8, 'Abnormal', 'Perlu ditinjau', '-'),
  e('PS-2026-0408', 'RM-00204', 'Indah Permata', '3 Des 2026', 20261203, 5, 'Normal', 'Menunggu verifikasi', '-'),
  e('PS-2026-0407', 'RM-00228', 'Dewi Kartika', '2 Des 2026', 20261202, 4, 'Normal', 'Perlu ditinjau', '-'),
  e('PS-2026-0406', 'RM-00206', 'Wulan Sari', '2 Des 2026', 20261202, 6, 'Abnormal', 'Perlu ditinjau', '-'),
  e('PS-2026-0405', 'RM-00226', 'Ratna Sari', '2 Des 2026', 20261202, 6, 'Abnormal', 'Terverifikasi', 'dr. Rina Lestari'),
  e('PS-2026-0402', 'RM-00228', 'Dewi Kartika', '1 Des 2026', 20261201, 4, 'Normal', 'Menunggu verifikasi', '-'),
  e('PS-2026-0400', 'RM-00219', 'Ayu Pratiwi', '1 Des 2026', 20261201, 5, 'Abnormal', 'Perlu ditinjau', '-'),
  e('PS-2026-0398', 'RM-00219', 'Ayu Pratiwi', '29 Nov 2026', 20261129, 5, 'Abnormal', 'Menunggu verifikasi', '-'),
  e('PS-2026-0396', 'RM-00215', 'Lina Marlina', '30 Nov 2026', 20261130, 8, 'Normal', 'Dikoreksi', 'dr. Rina Lestari'),
  e('PS-2026-0395', 'RM-00211', 'Nur Hidayah', '29 Nov 2026', 20261129, 5, 'Normal', 'Terverifikasi', 'dr. Bayu Wicaksono'),
  e('PS-2026-0394', 'RM-00208', 'Fitri Handayani', '29 Nov 2026', 20261129, 6, 'Abnormal', 'Terverifikasi', 'dr. Bayu Wicaksono'),
  e('PS-2026-0390', 'RM-00198', 'Sri Wahyuni', '28 Nov 2026', 20261128, 6, 'Abnormal', 'Dikoreksi', 'dr. Bayu Wicaksono'),
  e('PS-2026-0381', 'RM-00195', 'Eka Safitri', '25 Nov 2026', 20261125, 5, 'Abnormal', 'Dikoreksi', 'dr. Rina Lestari'),
  e('PS-2026-0360', 'RM-00192', 'Ani Rahmawati', '18 Nov 2026', 20261118, 4, 'Normal', 'Dikoreksi', 'dr. Bayu Wicaksono'),
  e('PS-2026-0342', 'RM-00189', 'Tari Oktaviani', '12 Nov 2026', 20261112, 5, 'Abnormal', 'Dikoreksi', 'dr. Rina Lestari'),
  e('PS-2026-0188', 'RM-00231', 'Siti Aminah', '10 Jun 2026', 20260610, 6, 'Abnormal', 'Terverifikasi', 'dr. Rina Lestari'),
  e('PS-2025-0521', 'RM-00231', 'Siti Aminah', '2 Des 2025', 20251202, 4, 'Normal', 'Terverifikasi', 'dr. Bayu Wicaksono'),
  e('PS-2025-0013', 'RM-00231', 'Siti Aminah', '9 Jan 2025', 20250109, 5, 'Normal', 'Terverifikasi', 'dr. Bayu Wicaksono'),
]

/** Antrean "Belum diverifikasi" di Review & Evaluasi. */
export const unverified = [
  { date: '29 Nov 2026', patient: 'Ayu Pratiwi', id: 'PS-2026-0398', result: 'Abnormal', abn: '2 dari 5', low: 64 },
  { date: '1 Des 2026', patient: 'Dewi Kartika', id: 'PS-2026-0402', result: 'Normal', abn: '0 dari 4', low: 81 },
  { date: '2 Des 2026', patient: 'Maria Ulfa', id: 'PS-2026-0405', result: 'Normal', abn: '0 dari 7', low: 77 },
  { date: '2 Des 2026', patient: 'Wulan Sari', id: 'PS-2026-0406', result: 'Abnormal', abn: '1 dari 6', low: 69 },
  { date: '3 Des 2026', patient: 'Indah Permata', id: 'PS-2026-0408', result: 'Normal', abn: '0 dari 5', low: 86 },
  { date: '3 Des 2026', patient: 'Rahayu Ningsih', id: 'PS-2026-0409', result: 'Abnormal', abn: '3 dari 8', low: 72 },
  { date: '4 Des 2026', patient: 'Yuliana Putri', id: 'PS-2026-0413', result: 'Normal', abn: '0 dari 5', low: 90 },
] as const

/** Sel di bawah batas confidence. */
export const lowConfidence = [
  { cell: 2, img: 'dysk', patient: 'Ayu Pratiwi', exam: 'PS-2026-0398', guess: 'Dyskeratotic', conf: 64, second: 'Metaplastic (25%)' },
  { cell: 4, img: 'meta', patient: 'Wulan Sari', exam: 'PS-2026-0406', guess: 'Metaplastic', conf: 69, second: 'Parabasal (22%)' },
  { cell: 1, img: 'koilo', patient: 'Rahayu Ningsih', exam: 'PS-2026-0409', guess: 'Koilocytotic', conf: 61, second: 'Superficial-Intermediate (30%)' },
  { cell: 6, img: 'parabasal', patient: 'Rahayu Ningsih', exam: 'PS-2026-0409', guess: 'Parabasal', conf: 55, second: 'Metaplastic (38%)' },
] as const

/** Koreksi yang sudah dibuat dokter. */
export const corrected = [
  { date: '4 Des 2026', patient: 'Siti Aminah', cell: 3, from: 'Dyskeratotic', to: 'Metaplastic', doctor: 'dr. Rina', status: 'Masuk dataset' },
  { date: '30 Nov 2026', patient: 'Lina Marlina', cell: 5, from: 'Koilocytotic', to: 'Superficial-Intermediate', doctor: 'dr. Rina', status: 'Masuk dataset' },
  { date: '28 Nov 2026', patient: 'Sri Wahyuni', cell: 2, from: 'Parabasal', to: 'Metaplastic', doctor: 'dr. Bayu', status: 'Masuk dataset' },
  { date: '25 Nov 2026', patient: 'Eka Safitri', cell: 1, from: 'Dyskeratotic', to: 'Koilocytotic', doctor: 'dr. Rina', status: 'Masuk dataset' },
  { date: '18 Nov 2026', patient: 'Ani Rahmawati', cell: 4, from: 'Metaplastic', to: 'Parabasal', doctor: 'dr. Bayu', status: 'Dipakai di v1.2' },
  { date: '12 Nov 2026', patient: 'Tari Oktaviani', cell: 3, from: 'Superficial-Intermediate', to: 'Koilocytotic', doctor: 'dr. Rina', status: 'Dipakai di v1.2' },
] as const

export const doctorDashboard = {
  month: 'Desember 2026',
  examsThisMonth: 128,
  examsDelta: 12,
  abnormal: 23,
  abnormalPct: 18,
  needReview: 7,
  corrections: 9,
  weekly: [
    { label: 'Minggu 1', normal: 28, abnormal: 7 },
    { label: 'Minggu 2', normal: 34, abnormal: 9 },
    { label: 'Minggu 3', normal: 24, abnormal: 5 },
    { label: 'Minggu 4', normal: 19, abnormal: 4 },
  ],
  abnormalTypes: [
    { type: 'Koilocytotic', count: 15 },
    { type: 'Metaplastic', count: 12 },
    { type: 'Dyskeratotic', count: 8 },
  ],
  toReview: [
    { name: 'Siti Aminah', rm: 'RM-00231', date: '3 Des 2026', result: 'Abnormal', conf: 58, exam: 'PS-2026-0411' },
    { name: 'Dewi Kartika', rm: 'RM-00228', date: '2 Des 2026', result: 'Normal', conf: 62, exam: 'PS-2026-0407' },
    { name: 'Ayu Pratiwi', rm: 'RM-00219', date: '1 Des 2026', result: 'Abnormal', conf: 66, exam: 'PS-2026-0400' },
  ],
} as const
