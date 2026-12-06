import type { Role } from '../types'
import type { Tone } from '../components/ui/Badge'

type AvatarTone = 'green' | 'blue' | 'amber' | 'lime' | 'violet'

/** Tampilan & penjelasan tiap peran (dipakai di sidebar, profil, dan halaman Pengguna). */
export const ROLE_META: Record<Role, { label: string; icon: string; badge: Tone; avatar: AvatarTone; desc: string }> = {
  dokter: { label: 'Dokter', icon: 'user-md', badge: 'normal', avatar: 'blue', desc: 'Memeriksa pasien & memverifikasi hasil' },
  analis: { label: 'Analis Lab', icon: 'microscope', badge: 'ok', avatar: 'green', desc: 'Mendaftarkan pasien, upload gambar, memilih sel & menjalankan analisis' },
  kepala: { label: 'Kepala Klinik', icon: 'eye', badge: 'warn', avatar: 'amber', desc: 'Melihat dashboard, riwayat & laporan tanpa mengubah data' },
  admin: { label: 'Admin', icon: 'shield-check', badge: 'violet', avatar: 'violet', desc: 'Melatih ulang model & mengatur akun' },
}

export const ROLES: Role[] = ['dokter', 'analis', 'kepala', 'admin']

/** Awalan URL area aplikasi: admin di /admin; dokter, analis lab, dan kepala klinik di /dokter. */
export const areaOf = (r: Role | null | undefined) => (r === 'admin' ? 'admin' : 'dokter')

/** Halaman pertama setelah login. */
export const homeOf = (r: Role | null | undefined) => (r ? `/${areaOf(r)}` : '/login')

/** Hak akses di area klinik (server memeriksa hal yang sama). */
export const can = {
  /** daftarkan/ubah pasien, buat pemeriksaan, upload, pilih sel, jalankan analisis */
  periksa: (r: Role | null | undefined) => r === 'dokter' || r === 'analis',
  /** setuju/koreksi sel, finalisasi, antrean Review */
  verifikasi: (r: Role | null | undefined) => r === 'dokter',
}
