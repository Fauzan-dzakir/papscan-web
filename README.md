# PapScan — Frontend

Website pendukung keputusan klinis untuk analisis pap smear berbasis CNN (dataset SIPaKMeD).
Frontend ini dibangun dengan **React 18 + Vite + TypeScript + Tailwind CSS + React Router**.
Data berasal dari backend FastAPI di folder `backend/` (model CNN asli, database SQLite).

## Menjalankan

Butuh Node.js 18 atau lebih baru, dan backend yang menyala (lihat `backend/README.md`).

```powershell
# terminal 1: backend (http://localhost:8000)
cd papscan-web/backend
.venv\Scripts\activate
python run.py

# terminal 2: frontend (http://localhost:5173)
cd papscan-web
npm install
npm run dev
```

Saat pengembangan, Vite meneruskan semua permintaan `/api` ke `http://localhost:8000` (lihat `vite.config.ts`).
Setelah `npm run build`, backend menyajikan folder `dist/` di alamat yang sama (http://localhost:8000).

Perintah lain:

| Perintah            | Fungsi                                         |
| ------------------- | ---------------------------------------------- |
| `npm run typecheck` | Cek TypeScript tanpa build                     |
| `npm run build`     | Typecheck + build produksi ke `dist/`          |
| `npm run preview`   | Menyajikan hasil build (`dist/`) secara lokal  |

## Akun & peran

Akun dibuat di backend: `python tools/seed.py demo` (akun contoh untuk pengembangan, password `papscan1`) atau
`python tools/seed.py admin --username … --name "…"` (admin pertama untuk dipakai sungguhan; akun lain lalu
dibuat admin dari menu Pengguna).

Login cukup username + kata sandi; menu yang terbuka mengikuti peran akun:

| Peran | Bisa | Akun contoh |
| --- | --- | --- |
| Dokter | semua alur klinis: pasien, pemeriksaan, verifikasi sel (setuju/koreksi), finalisasi, laporan, Review | `rina.lestari`, `bayu.w` |
| Analis lab | daftarkan pasien, buat pemeriksaan, upload, pilih sel, jalankan analisis; verifikasi tetap oleh dokter | `sari.w` |
| Kepala klinik | hanya membaca: dashboard, pasien, riwayat, laporan | `hadi.p` |
| Admin | pengguna, model (tinjau koreksi, latih ulang, aktivasi), batas confidence; tanpa akses data pasien | `andi.saputra` |

Saat `npm run dev`, halaman login menampilkan tombol untuk mengisi akun contoh tiap peran.

Sesi disimpan server dalam cookie HttpOnly (bukan `localStorage`). Setiap peran hanya bisa membuka halaman dan API
miliknya (dijaga di server); akun baru atau yang sandinya direset admin wajib mengganti sandi saat login pertama.

## Peta halaman

**Publik**
- `/` landing page · `/login` · `/design-system` (token warna, tipografi, komponen)

**Klinik** (dokter, analis lab, kepala klinik; menu menyesuaikan peran)
- `/dokter` dashboard
- Alur pemeriksaan: `/dokter/pemeriksaan-baru` → `/upload-gambar` → `/pilih-sel` → `/proses-analisis` → `/hasil-analisis` → `/finalisasi` → `/laporan`
- Pasien: `/dokter/pasien`, `/dokter/pasien/tambah`, `/dokter/pasien/:id`, `/dokter/pasien/:id/edit`
- Riwayat: `/dokter/riwayat`, `/dokter/riwayat/:id` (tambahkan `?cetak=1` untuk langsung mencetak)
- Review & evaluasi: `/dokter/review?tab=belum|rendah|dikoreksi`
- Profil & pengaturan: `/dokter/profil?tab=profil|keamanan|preferensi` (dibuka dari kartu profil di sidebar; `/dokter/pengaturan` dialihkan ke sini)
- Panduan langkah demi langkah: tombol **Panduan PapScan** di sidebar (khusus dokter; otomatis muncul saat login pertama)

**Admin**
- `/admin` dashboard
- Model: `/admin/model` → `/admin/feedback` (tinjau) → `/admin/model/latih-ulang` → `/admin/model/hasil-uji?versi=…` → `/admin/model/aktivasi`
- `/admin/pengguna`, `/admin/profil` (batas confidence ada di tab Preferensi; `/admin/pengaturan` dialihkan ke sini)

Halaman alur pemeriksaan butuh pemeriksaan yang sedang berjalan; bila belum ada, halaman kembali ke langkah yang sesuai.
Pemeriksaan yang belum selesai bisa dilanjutkan setelah refresh atau dari Riwayat.

## Struktur

```
src/
  assets/img/        foto & logo (dari folder asset)
  components/ui/     Button, Badge, Card, Form, Stepper, Icon (Flaticon), Dropdown/SearchField/IconAction, Overlay (Modal/Confirm/Success)
  components/layout/ AppLayout + Sidebar melayang (dokter / admin) + Tutorial
  components/landing/ Intro, FeatureShowcase, TrainingVisual, LearningCycle
  components/admin/  ModelPipeline (alur 4 tahap), ConfusionMatrix
  context/           AuthContext (sesi), AppContext (batas keyakinan, draf pemeriksaan, koreksi & status tinjauan, tutorial)
  lib/               helper jenis sel, gambar, tanggal, nama model, util
  services/http.ts   fetch ke backend (cookie sesi, pesan error dari server)
  services/api.ts    satu-satunya pintu ke data (memanggil /api/…)
  types.ts           bentuk data, sama dengan JSON dari backend
  pages/             public/, dokter/, admin/
```

## Aturan domain yang diterapkan

- 5 jenis sel SIPaKMeD. Superficial-Intermediate & Parabasal = **Normal**; Metaplastic, Koilocytotic & Dyskeratotic = **Abnormal**.
- Pemeriksaan dinyatakan Abnormal bila minimal 1 sel abnormal.
- Batas keyakinan default **70%** (bisa diubah admin di Pengaturan); sel di bawahnya, atau sel yang ditebak normal tetapi
  lolos ambang skrining model, ditandai "Perlu ditinjau".
- Koreksi dokter masuk dataset feedback; latih ulang terbuka setelah **minimal 100 koreksi** terkumpul **dan** sudah ditinjau admin.
- Versi model baru hanya diaktifkan bila akurasinya lebih tinggi pada test set yang sama.

## Catatan

- Unduh PDF / Cetak memakai `window.print()`; hanya area laporan yang dicetak (pilih "Simpan sebagai PDF").
- Upload gambar dicek server: format (BMP/JPG/PNG), ukuran maks. 20 MB, dan sisi terpanjang minimal 1024 px.
- Analisis memakai model aktif di server: tiap kotak sel dipotong dari gambar asli, dijadikan persegi, diubah ke 224×224,
  lalu diklasifikasi beserta heatmap Grad-CAM.
- Latih ulang dijalankan di Google Colab (butuh GPU); web menyiapkan dataset koreksi dan menerima bundle versi baru.
- Layout dioptimalkan untuk lebar 1280–1440 px; di bawah 1024 px sidebar berubah menjadi drawer.
- Ikon memakai paket `@flaticon/flaticon-uicons` (gaya regular/solid rounded) lewat komponen `<Fi name="..." />`.
- Animasi pembuka landing muncul sekali per sesi browser (`sessionStorage papscan.introSeen`); hapus kunci itu untuk melihatnya lagi.
