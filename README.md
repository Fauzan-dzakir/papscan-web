# PapScan — Frontend

Website pendukung keputusan klinis untuk analisis pap smear berbasis CNN (dataset SIPaKMeD).
Frontend ini dibangun dengan **React 18 + Vite + TypeScript + Tailwind CSS + React Router**.
Semua data masih **mock** (belum terhubung ke backend / model CNN asli).

## Menjalankan

Butuh Node.js 18 atau lebih baru.

```bash
cd papscan-web
npm install
npm run dev        # http://localhost:5173
```

Perintah lain:

| Perintah            | Fungsi                                         |
| ------------------- | ---------------------------------------------- |
| `npm run typecheck` | Cek TypeScript tanpa build                     |
| `npm run build`     | Typecheck + build produksi ke `dist/`          |
| `npm run preview`   | Menyajikan hasil build (`dist/`) secara lokal  |

## Login demo

Buka `/login`, pilih peran, lalu klik Masuk (field sudah terisi; username & password apa pun diterima di mode mock):

- **Dokter**: `rina.lestari` (dr. Rina Lestari)
- **Admin**: `andi.saputra` (Andi Saputra)

Sesi disimpan di `localStorage` (`papscan.session`). Halaman dokter dan admin dilindungi sesuai peran.

## Peta halaman

**Publik**
- `/` landing page · `/login` · `/design-system` (token warna, tipografi, komponen)

**Dokter**
- `/dokter` dashboard
- Alur pemeriksaan: `/dokter/pemeriksaan-baru` → `/upload-gambar` → `/pilih-sel` → `/proses-analisis` → `/hasil-analisis` → `/finalisasi` → `/laporan`
- Pasien: `/dokter/pasien`, `/dokter/pasien/tambah`, `/dokter/pasien/:id`, `/dokter/pasien/:id/edit`
- Riwayat: `/dokter/riwayat`, `/dokter/riwayat/:id` (tambahkan `?cetak=1` untuk langsung mencetak)
- Review & evaluasi: `/dokter/review?tab=belum|rendah|dikoreksi`
- Profil & pengaturan: `/dokter/profil?tab=profil|keamanan|preferensi` (dibuka dari kartu profil di sidebar; `/dokter/pengaturan` dialihkan ke sini)
- Panduan langkah demi langkah: tombol **Panduan PapScan** di sidebar (khusus dokter; otomatis muncul saat login pertama)

**Admin**
- `/admin` dashboard
- Model: `/admin/model` → `/admin/feedback` (tinjau) → `/admin/model/latih-ulang` → `/admin/model/hasil-uji` (varian gagal: `?hasil=lebih-rendah`) → `/admin/model/aktivasi`
- `/admin/pengguna`, `/admin/profil` (batas confidence ada di tab Preferensi; `/admin/pengaturan` dialihkan ke sini)

Halaman alur pemeriksaan bisa dibuka langsung; bila belum ada draf, halaman memakai contoh pasien Siti Aminah (RM-00231).

## Struktur

```
src/
  assets/img/        foto & logo (dari folder asset)
  components/ui/     Button, Badge, Card, Form, Stepper, Icon (Flaticon), Dropdown/SearchField/IconAction, Overlay (Modal/Confirm/Success)
  components/layout/ AppLayout + Sidebar melayang (dokter / admin) + Tutorial
  components/landing/ Intro, FeatureShowcase, TrainingVisual, LearningCycle
  components/admin/  ModelPipeline (alur 4 tahap), ConfusionMatrix
  context/           AuthContext (sesi), AppContext (batas keyakinan, draf pemeriksaan, koreksi & status tinjauan, tutorial)
  lib/               helper jenis sel, gambar, util
  mocks/             data contoh pasien, pemeriksaan, analisis, admin
  services/api.ts    satu-satunya pintu ke data (fungsi async mock)
  pages/             public/, dokter/, admin/
```

Untuk menghubungkan ke backend nanti, cukup ganti isi fungsi di `src/services/api.ts`; halaman tidak membaca `src/mocks` secara langsung.

## Aturan domain yang diterapkan

- 5 jenis sel SIPaKMeD. Superficial-Intermediate & Parabasal = **Normal**; Metaplastic, Koilocytotic & Dyskeratotic = **Abnormal**.
- Pemeriksaan dinyatakan Abnormal bila minimal 1 sel abnormal.
- Batas keyakinan default **70%** (bisa diubah di Pengaturan); sel di bawahnya ditandai "Perlu ditinjau".
- Koreksi dokter masuk dataset feedback; latih ulang terbuka setelah **minimal 100 koreksi** terkumpul **dan** sudah ditinjau admin.
- Versi model baru hanya diaktifkan bila akurasinya lebih tinggi pada test set yang sama.

## Catatan

- Unduh PDF / Cetak memakai `window.print()`; hanya area laporan yang dicetak (pilih "Simpan sebagai PDF").
- Upload gambar memvalidasi format (BMP/JPG/PNG), ukuran maks. 20 MB, dan sisi terpanjang minimal 1024 px.
- Proses analisis, latih ulang, dan hasil uji adalah simulasi.
- Layout dioptimalkan untuk lebar 1280–1440 px; di bawah 1024 px sidebar berubah menjadi drawer.
- Ikon memakai paket `@flaticon/flaticon-uicons` (gaya regular/solid rounded) lewat komponen `<Fi name="..." />`.
- Animasi pembuka landing muncul sekali per sesi browser (`sessionStorage papscan.introSeen`); hapus kunci itu untuk melihatnya lagi.
- Untuk mengulang demo alur model admin, hapus `papscan.feedbackCount` dan `papscan.feedbackUsed` dari `localStorage`.
