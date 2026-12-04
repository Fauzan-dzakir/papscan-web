import { cells } from '../lib/images'
import type { Correction, ModelVersion, User } from '../types'

export const users: User[] = [
  { id: 'u1', name: 'Andi Saputra', username: 'andi.admin', role: 'admin', initials: 'AS', status: 'Aktif', lastLogin: 'Hari ini, 14.40', since: 'Jan 2025' },
  { id: 'u2', name: 'dr. Rina Lestari', username: 'rina.lestari', role: 'dokter', initials: 'RL', status: 'Aktif', lastLogin: 'Hari ini, 14.05', str: '3321 0987 6543 2101', since: 'Jan 2025' },
  { id: 'u3', name: 'dr. Bayu Wicaksono', username: 'bayu.w', role: 'dokter', initials: 'BW', status: 'Aktif', lastLogin: 'Kemarin, 16.20', since: 'Jan 2025' },
  { id: 'u4', name: 'dr. Maya Anggraini', username: 'maya.a', role: 'dokter', initials: 'MA', status: 'Aktif', lastLogin: '1 Des 2026', since: 'Mar 2025' },
  { id: 'u5', name: 'Dimas Pratama', username: 'dimas.ml', role: 'admin', initials: 'DP', status: 'Aktif', lastLogin: '28 Nov 2026', since: 'Feb 2025' },
  { id: 'u6', name: 'dr. Hendra Gunawan', username: 'hendra.g', role: 'dokter', initials: 'HG', status: 'Nonaktif', lastLogin: '2 Sep 2026', since: 'Apr 2025' },
]

export const modelVersions: ModelVersion[] = [
  { version: 'v1.2', trainedAt: '14 Nov 2026', data: 'SIPaKMeD + 112 koreksi', accuracy: 96.0, status: 'Aktif' },
  { version: 'v1.1', trainedAt: '20 Okt 2026', data: 'SIPaKMeD + 41 koreksi', accuracy: 95.1, status: 'Ditolak' },
  { version: 'v1.0', trainedAt: '1 Sep 2026', data: 'SIPaKMeD (4.049 sel)', accuracy: 95.4, status: 'Diarsipkan' },
]

export const adminCorrections: Correction[] = [
  { id: 'c1', rm: 'RM-00226', cell: 3, img: cells.dysk, from: 'Dyskeratotic', to: 'Metaplastic', doctor: 'dr. Rina', date: '2 Des 2026', note: 'Sitoplasma tidak oranyeofilik, bentuk bulat seragam.', use: true },
  { id: 'c2', rm: 'RM-00215', cell: 2, img: cells.parabasal, from: 'Metaplastic', to: 'Parabasal', doctor: 'dr. Rina', date: '30 Nov 2026', note: 'Sel kecil, inti vesikular besar, tanpa vakuola.', use: true },
  {
    id: 'c3', rm: 'RM-00211', cell: 5, img: cells.superficial, from: 'Superficial-Intermediate', to: 'Koilocytotic', doctor: 'dr. Bayu', date: '29 Nov 2026', note: 'Ada halo perinuklear tipis.', use: false,
    doubt: 'Meragukan: dr. Rina menilai sel serupa sebagai Superficial-Intermediate.',
  },
  { id: 'c4', rm: 'RM-00208', cell: 1, img: cells.koilo, from: 'Superficial-Intermediate', to: 'Koilocytotic', doctor: 'dr. Bayu', date: '29 Nov 2026', note: 'Rongga perinuklear besar, inti hiperkromatik.', use: true },
  { id: 'c5', rm: 'RM-00201', cell: 4, img: cells.meta, from: 'Parabasal', to: 'Metaplastic', doctor: 'dr. Rina', date: '27 Nov 2026', note: 'Batas sel tegas, bentuk hampir bulat.', use: true },
  { id: 'c6', rm: 'RM-00198', cell: 2, img: cells.dysk, from: 'Metaplastic', to: 'Dyskeratotic', doctor: 'dr. Bayu', date: '26 Nov 2026', note: 'Sitoplasma oranye terang, keratinisasi dini.', use: true },
  { id: 'c7', rm: 'RM-00195', cell: 1, img: cells.extra, from: 'Dyskeratotic', to: 'Koilocytotic', doctor: 'dr. Rina', date: '25 Nov 2026', note: 'Halo perinuklear jelas, inti ganda.', use: true },
  { id: 'c8', rm: 'RM-00192', cell: 4, img: cells.parabasal, from: 'Metaplastic', to: 'Parabasal', doctor: 'dr. Bayu', date: '18 Nov 2026', note: 'Bentuk bulat, sitoplasma padat.', use: true },
]

export const correctionsByType = [
  { type: 'Koilocytotic', count: 24 },
  { type: 'Metaplastic', count: 21 },
  { type: 'Dyskeratotic', count: 17 },
  { type: 'Parabasal', count: 13 },
  { type: 'Superficial-Intermediate', count: 11 },
] as const

export const activeUsers = [
  { name: 'dr. Rina Lestari', initials: 'RL', exams: 42, tone: 'green' },
  { name: 'dr. Bayu Setiawan', initials: 'BS', exams: 31, tone: 'blue' },
  { name: 'dr. Sari Wulandari', initials: 'SW', exams: 28, tone: 'amber' },
  { name: 'dr. Hendra Putra', initials: 'HP', exams: 27, tone: 'lime' },
] as const

/** Hasil uji latih ulang. Baris = label sebenarnya, kolom = tebakan model. */
export const testResults = {
  better: {
    accuracy: 96.4,
    correct: 781,
    missed: 9,
    perClass: [97.5, 96.9, 94.4, 93.8, 97.5].map((v12, i) => ({ v12, v13: [98.1, 96.9, 95.7, 94.4, 96.9][i] })),
    matrix: [
      [159, 0, 1, 2, 0],
      [0, 157, 4, 0, 1],
      [1, 4, 155, 1, 1],
      [3, 0, 1, 153, 5],
      [0, 1, 1, 3, 157],
    ],
  },
  worse: {
    accuracy: 95.1,
    correct: 770,
    missed: 15,
    perClass: [97.5, 96.9, 94.4, 93.8, 97.5].map((v12, i) => ({ v12, v13: [96.9, 95.7, 93.8, 92.6, 96.3][i] })),
    matrix: [
      [157, 1, 2, 2, 0],
      [1, 155, 5, 0, 1],
      [2, 6, 152, 1, 1],
      [4, 1, 2, 150, 5],
      [1, 1, 2, 2, 156],
    ],
  },
}

export const adminStats = {
  storageGb: 2.4,
  storageMax: 50,
  images: 1284,
  examsInSystem: 128,
  doctors: 6,
}
