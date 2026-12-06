import { Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout, RoleGate } from './components/layout/AppLayout'
import { can } from './lib/roles'

import Landing from './pages/public/Landing'
import Login from './pages/public/Login'
import DesignSystem from './pages/public/DesignSystem'

import DokterDashboard from './pages/dokter/Dashboard'
import PilihPasien from './pages/dokter/exam/PilihPasien'
import UploadGambar from './pages/dokter/exam/UploadGambar'
import PilihSel from './pages/dokter/exam/PilihSel'
import ProsesAnalisis from './pages/dokter/exam/ProsesAnalisis'
import HasilAnalisis from './pages/dokter/exam/HasilAnalisis'
import Finalisasi from './pages/dokter/exam/Finalisasi'
import Laporan from './pages/dokter/exam/Laporan'
import { ExamGate } from './pages/dokter/exam/shared'
import PasienList from './pages/dokter/pasien/PasienList'
import PasienForm from './pages/dokter/pasien/PasienForm'
import PasienDetail from './pages/dokter/pasien/PasienDetail'
import Riwayat from './pages/dokter/riwayat/Riwayat'
import RiwayatDetail from './pages/dokter/riwayat/RiwayatDetail'
import Review from './pages/dokter/Review'
import Profil from './pages/shared/Profil'

import AdminDashboard from './pages/admin/Dashboard'
import ManajemenModel from './pages/admin/ManajemenModel'
import LatihUlang from './pages/admin/LatihUlang'
import HasilUji from './pages/admin/HasilUji'
import Aktivasi from './pages/admin/Aktivasi'
import Feedback from './pages/admin/Feedback'
import Pengguna from './pages/admin/Pengguna'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/design-system" element={<DesignSystem />} />

      {/* area klinik: dokter, analis lab, kepala klinik (hak tiap halaman dijaga RoleGate & server) */}
      <Route path="/dokter" element={<AppLayout area="dokter" />}>
        <Route index element={<DokterDashboard />} />
        <Route element={<RoleGate allow={can.periksa} />}>
          <Route path="pemeriksaan-baru" element={<PilihPasien />} />
          <Route path="pemeriksaan-baru/upload-gambar" element={<ExamGate need="exam"><UploadGambar /></ExamGate>} />
          <Route path="pemeriksaan-baru/pilih-sel" element={<ExamGate need="files"><PilihSel /></ExamGate>} />
          <Route path="pemeriksaan-baru/proses-analisis" element={<ExamGate need="analyze"><ProsesAnalisis /></ExamGate>} />
          <Route path="pasien/tambah" element={<PasienForm />} />
          <Route path="pasien/:id/edit" element={<PasienForm />} />
        </Route>
        <Route element={<RoleGate allow={can.verifikasi} />}>
          <Route path="pemeriksaan-baru/hasil-analisis" element={<ExamGate need="results"><HasilAnalisis /></ExamGate>} />
          <Route path="pemeriksaan-baru/finalisasi" element={<ExamGate need="results"><Finalisasi /></ExamGate>} />
          <Route path="pemeriksaan-baru/laporan" element={<ExamGate need="report"><Laporan /></ExamGate>} />
          <Route path="review" element={<Review />} />
        </Route>
        <Route path="pasien" element={<PasienList />} />
        <Route path="pasien/:id" element={<PasienDetail />} />
        <Route path="riwayat" element={<Riwayat />} />
        <Route path="riwayat/:id" element={<RiwayatDetail />} />
        <Route path="profil" element={<Profil role="dokter" />} />
        <Route path="pengaturan" element={<Navigate to="/dokter/profil?tab=preferensi" replace />} />
      </Route>

      <Route path="/admin" element={<AppLayout area="admin" />}>
        <Route index element={<AdminDashboard />} />
        <Route path="model" element={<ManajemenModel />} />
        <Route path="model/latih-ulang" element={<LatihUlang />} />
        <Route path="model/hasil-uji" element={<HasilUji />} />
        <Route path="model/aktivasi" element={<Aktivasi />} />
        <Route path="feedback" element={<Feedback />} />
        <Route path="pengguna" element={<Pengguna />} />
        <Route path="profil" element={<Profil role="admin" />} />
        <Route path="pengaturan" element={<Navigate to="/admin/profil?tab=preferensi" replace />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
