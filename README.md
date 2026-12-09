# PapScan

Website pendukung keputusan klinis untuk analisis pap smear berbasis CNN (dataset SIPaKMeD).
Dokter mengunggah gambar lapang pandang, memilih sel, lalu model mengklasifikasikan tiap sel ke 5 jenis
SIPaKMeD lengkap dengan heatmap Grad-CAM; dokter memverifikasi atau mengoreksi hasilnya dan mencetak laporan.

Repo ini berisi dua bagian:

| Bagian | Folder | Teknologi |
| --- | --- | --- |
| **Frontend** | `src/` (root repo) | React 18 + Vite + TypeScript + Tailwind CSS + React Router |
| **Backend** | `backend/` | Python + FastAPI + SQLAlchemy (SQLite) + PyTorch (CPU cukup) |

```
 Google Colab (GPU)              Server klinik (CPU cukup)                    Browser
 ──────────────────              ─────────────────────────                    ───────
 notebook 01–04 (VERSI=2)        backend/ (FastAPI, port 8000)                frontend React
   │ bobot S2_*_final.pt           ├─ data/papscan.db  (pasien, hasil, akun)    │
   │ pilihan_model.json            ├─ data/exams/…     (gambar, crop, heatmap)  │  /api/…  (cookie login)
   ▼                               ├─ models/v1.0/…    (bundle model)  ◄────────┤
 tools/import_model.py ──► bundle  └─ ml/ preprocess → model → Grad-CAM          │
                                                                                 │
 latih ulang: zip dataset koreksi ◄── POST /api/admin/retrain ◄──────────────────┘
```

Dokumentasi lebih rinci: [backend/README.md](backend/README.md) dan
[backend/INTEGRASI.md](backend/INTEGRASI.md) (cara memasang model dari Colab).

---

## Mulai cepat

Butuh **Node.js 18+** dan **Python 3.10+** (diuji dengan 3.14). Perintah di bawah untuk PowerShell (Windows).

### 1. Pasang backend (sekali saja)

```powershell
cd papscan-web/backend
py -3 -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

Di Linux/macOS pakai `python3 -m venv .venv` dan `source .venv/bin/activate`. Di Linux, pasang PyTorch versi CPU
dulu supaya tidak mengunduh CUDA (±2 GB):
`pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu`.

### 2. Buat akun

```powershell
# akun & pasien contoh untuk pengembangan (password semua akun: papscan1)
python tools/seed.py demo

# atau, untuk klinik: admin pertama (password diminta di terminal)
python tools/seed.py admin --username andi.saputra --name "Andi Saputra"
```

### 3. Pasang model

Ikuti [INTEGRASI.md → Langkah A](backend/INTEGRASI.md#langkah-a--pasang-bobot-model-dari-colab) untuk membuat
bundle dari hasil notebook Colab, ekstrak ke `backend/models/v1.0/`, lalu cek:

```powershell
python tools/check_bundle.py models/v1.0   # harus COCOK
```

Tanpa model, analisis ditolak dengan pesan jelas (HTTP 503). Untuk mencoba alur sebelum bobot ada, jalankan
dengan `PAPSCAN_ALLOW_DEMO=1`: hasilnya **acak** dan setiap sel diberi label "MODE DEMO".
**Jangan pakai mode demo di klinik.**

### 4. Jalankan

```powershell
# terminal 1: backend (http://localhost:8000, dokumentasi API di /api/docs)
cd papscan-web/backend
.venv\Scripts\activate
python run.py

# terminal 2: frontend (http://localhost:5173)
cd papscan-web
npm install
npm run dev
```

Saat pengembangan, Vite meneruskan semua permintaan `/api` ke `http://localhost:8000` (lihat `vite.config.ts`),
jadi cookie login ikut terkirim tanpa masalah CORS.

### 5. Produksi (satu alamat)

```powershell
cd papscan-web
npm run build                         # hasil ke dist/
cd backend
python run.py --host 0.0.0.0          # bisa dibuka komputer lain di jaringan klinik
```

Backend otomatis menyajikan folder `dist/` bila ada, jadi web dan API berada di satu alamat (http://&lt;ip-server&gt;:8000).
Cek status server di `/api/health` (harus `{"modelLoaded": true, "demo": false}`).

### Perintah lain

| Perintah | Lokasi | Fungsi |
| --- | --- | --- |
| `npm run typecheck` | root | cek TypeScript tanpa build |
| `npm run build` | root | typecheck + build produksi ke `dist/` |
| `npm run preview` | root | menyajikan hasil build secara lokal |
| `python run.py --reload` | `backend/` | restart otomatis saat kode diubah |
| `python -m pytest` | `backend/` | tes otomatis (pasang `requirements-dev.txt` dulu) |
| `python tools/seed.py demo\|admin` | `backend/` | isi awal database |
| `python tools/import_model.py …` | Colab / `backend/` | buat bundle model dari hasil notebook |
| `python tools/check_bundle.py models/<versi>` | `backend/` | pastikan model web = model notebook |

---

## Akun & peran

Login cukup username + kata sandi; menu yang terbuka mengikuti peran akun. Akun contoh dibuat oleh
`python tools/seed.py demo` (password `papscan1`); saat `npm run dev`, halaman login menampilkan tombol untuk
mengisi akun contoh tiap peran.

| Peran | Bisa | Akun contoh |
| --- | --- | --- |
| Dokter | semua alur klinis: pasien, pemeriksaan, verifikasi sel (setuju/koreksi), finalisasi, laporan, Review | `rina.lestari`, `bayu.w` |
| Analis lab | daftarkan pasien, buat pemeriksaan, upload, pilih sel, jalankan analisis; verifikasi tetap oleh dokter | `sari.w` |
| Kepala klinik | hanya membaca: dashboard, pasien, riwayat, laporan | `hadi.p` |
| Admin | pengguna, model (tinjau koreksi, latih ulang, aktivasi), batas confidence; tanpa akses data pasien | `andi.saputra` |

Hak akses dijaga di server, bukan hanya di menu. Akun baru atau yang sandinya direset admin wajib mengganti
sandi saat login pertama.

---

## Frontend

### Peta halaman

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

### Alur satu pemeriksaan (frontend ↔ backend)

| Halaman | Panggilan API | Yang terjadi di server |
| --- | --- | --- |
| Pilih Pasien | `POST /api/exams {patientId}` | pemeriksaan baru berstatus Draft, nomor `PS-2026-xxxx` |
| Upload Gambar | `POST /api/exams/{id}/images` (satu file per request) | cek format/ukuran/resolusi/ketajaman, simpan file asli |
| Pilih Sel | `POST /api/exams/{id}/images/{imageId}/detect` | usulan kotak sel; dokter menambah/menghapus kotak |
| Proses Analisis | `POST /api/exams/{id}/analyze {cells}` | crop dari gambar asli → 224×224 → model → Grad-CAM |
| Hasil Analisis | `PUT /api/exams/{id}/cells/{n}/evaluation` · `POST /api/exams/{id}/evaluations` (Setujui semua) | simpan setuju/koreksi, status ikut diperbarui |
| Finalisasi | `POST /api/exams/{id}/finalize {result, note}` | kesimpulan akhir dokter (Normal/Abnormal), status Terverifikasi/Dikoreksi, nomor laporan `LP-…` |
| Laporan / Riwayat | `GET /api/exams/{id}` | semua data laporan + URL gambar sel & heatmap |
| Ubah hasil (≤ 30 hari) | `POST /api/exams/{id}/revise {result, note, items}` | simpan perubahan sebagai satu revisi; nomor laporan tetap |

### Struktur frontend

```
src/
  assets/img/        foto & logo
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

---

## Backend

Server FastAPI untuk login per peran, data pasien, upload gambar lapang pandang, usulan kotak sel, analisis sel
dengan model CNN dari notebook Colab (+ heatmap Grad-CAM), evaluasi dokter, laporan, dan fitur admin (pengguna,
tinjauan koreksi, latih ulang, versi model). Semua data tetap di server klinik; backend tidak menghubungi layanan luar.

### Struktur backend

```
backend/
  run.py               jalankan server (uvicorn)
  app/
    main.py            aplikasi FastAPI (router, keamanan, sajikan frontend hasil build)
    config.py          pengaturan dari .env / variabel lingkungan
    db.py, models.py   koneksi & tabel database (SQLAlchemy; SQLite bawaan, bisa PostgreSQL)
    schemas.py         bentuk JSON (camelCase, sama dengan src/types.ts)
    security.py        login, sesi (cookie HttpOnly / Bearer), hak akses per peran
    services.py        logika bersama router: bentuk JSON, nomor otomatis, pengaturan, audit
    storage.py         lokasi file di disk (gambar asli, crop, heatmap)
    labels.py          5 jenis sel, kelompok Normal/Abnormal, label tanggal
    routers/           auth, patients, exams, review, admin, files, meta
    ml/
      preprocess.py    crop + pad_resize 224 + normalisasi (identik dengan notebook 01/03)
      predictor.py     muat bundle model (S2 / S4_ensemble / S3) dan prediksi
      gradcam.py       Grad-CAM (layer sama dengan notebook 05)
      explain.py       persen, heatmap PNG, teks alasan
      detector.py      usulan kotak sel (pengolahan citra klasik)
      quality.py       cek upload (format, ukuran, resolusi, ketajaman)
      registry.py      daftar versi model, aktivasi, rollback
  tools/
    import_model.py    buat bundle model dari hasil notebook Colab
    check_bundle.py    pastikan model di web memberi hasil yang sama dengan notebook
    seed.py            akun admin pertama / data contoh
  models/              bundle model (tidak masuk git)
  data/                database + gambar pemeriksaan (tidak masuk git)
  tests/               tes otomatis (pytest)
```

### Konfigurasi

Semua pengaturan opsional; salin `backend/.env.example` menjadi `backend/.env` bila perlu mengubahnya.
Yang paling sering diubah:

| Variabel | Bawaan | Fungsi |
| --- | --- | --- |
| `PAPSCAN_VERSI` | `2` | perlakuan metaplastic (1 = normal, 2 = abnormal, 3 = model 4 kelas); **harus sama** dengan VERSI notebook dan `groupOf()` di `src/lib/cells.ts` |
| `PAPSCAN_ALLOW_DEMO` | `0` | prediksi acak bila belum ada model; **wajib 0 di klinik** |
| `PAPSCAN_DATA_DIR` / `PAPSCAN_MODEL_DIR` | `data` / `models` | lokasi database + gambar dan bundle model |
| `PAPSCAN_MODEL` | (kosong) | paksa model tertentu di dalam bundle, mis. `S2_effnet_b0` |
| `PAPSCAN_DEVICE` / `PAPSCAN_TORCH_THREADS` | `auto` / `0` | perangkat & jumlah thread PyTorch |
| `PAPSCAN_UTC_OFFSET` | `7` | zona waktu label tanggal (7 WIB, 8 WITA, 9 WIT) |
| `PAPSCAN_SESSION_HOURS` / `PAPSCAN_REMEMBER_DAYS` | `12` / `30` | lama sesi login |
| `PAPSCAN_COOKIE_SECURE` | `0` | set `1` bila web dibuka lewat HTTPS |
| `PAPSCAN_CORS_ORIGINS` | `http://localhost:5173,…` | asal frontend yang diizinkan |
| `PAPSCAN_FRONTEND_DIST` | `../dist` | folder build frontend yang disajikan; kosongkan untuk mematikan |
| `PAPSCAN_MAX_UPLOAD_MB` / `PAPSCAN_MIN_SIDE_PX` | `20` / `1024` | batas upload gambar |
| `PAPSCAN_SHARPNESS_MIN` / `PAPSCAN_MAX_CELLS` | `5` / `60` | ambang buram & jumlah sel maksimum per analisis |
| `PAPSCAN_THRESHOLD` | `70` | batas keyakinan awal (%), bisa diubah admin |
| `PAPSCAN_MIN_FEEDBACK` | `100` | minimal koreksi untuk latih ulang |
| `PAPSCAN_STORAGE_MAX_GB` | `50` | batas penyimpanan gambar |

### Cara kerja analisis

1. Dokter memilih kotak sel (pusat x, y dan lebar dalam persen gambar). Server memotong kotak itu dari
   **gambar asli resolusi penuh**, bukan dari pratinjau browser.
2. Crop di-pad menjadi persegi dengan warna latar (median piksel tepi), di-resize bicubic ke 224×224, lalu
   dinormalisasi ImageNet — persis `pad_resize()` notebook 01 dan `eval_tf` notebook 03 (dicek otomatis oleh tes).
3. Model dari bundle menghasilkan probabilitas 5 kelas: **S2** (satu CNN), **S4_ensemble** (rata-rata beberapa CNN),
   atau **S3** (fitur CNN + SVM/LogReg). S1 tidak dipakai karena butuh kontur nukleus buatan ahli.
4. Grad-CAM pada layer konvolusi terakhir (sama dengan notebook 05) menjadi heatmap PNG transparan.
5. **Keyakinan** = probabilitas kelas teratas. Sel ditandai *perlu ditinjau* bila keyakinannya di bawah batas
   (bawaan 70%), atau bila model menebak normal tetapi peluang total kelas abnormal melewati
   **ambang skrining** dari notebook 04 (sensitivitas ≥ 95% pada data DEV).
6. **Alasan** disusun dari angka model: keputusan + persentase, lokasi area Grad-CAM, ciri morfologi kelas
   tersebut sebagai bahan cocokan, dan catatan bila model ragu.

Analisis berjalan di CPU: kira-kira 25–75 ms per sel (termasuk Grad-CAM) di laptop, jadi 20 sel selesai dalam
±0,5–1,5 detik; RAM puncak ±0,6–0,85 GB. Tidak perlu GPU.

### Keamanan & privasi

- Kata sandi disimpan sebagai hash PBKDF2-SHA256; login terkunci 5 menit setelah 5 kali salah.
- Sesi memakai cookie HttpOnly + SameSite=Lax (bukan `localStorage`), ditambah cek asal halaman untuk permintaan
  yang mengubah data. Ganti kata sandi atau menonaktifkan akun langsung mengakhiri sesi lain.
- Admin tidak bisa melihat data pasien maupun gambar lapang pandang; hanya crop sel yang dikoreksi dan nomor RM.
- Semua gambar disajikan lewat endpoint yang butuh login, dan respons API tidak disimpan cache browser.
- Aksi penting (login, analisis, evaluasi, finalisasi, ubah pengguna/model/threshold) dicatat di jejak audit.
- Upload model lewat web hanya menerima `.pt` + `.json` (dimuat dengan `weights_only=True`); bundle S3 (`.joblib`)
  harus dipasang manual oleh admin di server.

### Endpoint utama

"Klinik" = dokter, analis lab, dan kepala klinik. Detail lengkap tiap endpoint ada di `/api/docs` saat server berjalan.

| Endpoint | Peran | Fungsi |
| --- | --- | --- |
| `POST /api/auth/login` · `POST /api/auth/logout` · `GET/PATCH /api/auth/me` · `POST /api/auth/password` | semua | login, profil, ganti kata sandi |
| `GET /api/patients` · `GET /api/patients/{rm}` · `GET /api/patients/{rm}/exams` | klinik | data & riwayat pasien |
| `POST /api/patients` · `PATCH /api/patients/{rm}` · `GET /api/patients/next-rm` | dokter / analis | daftarkan & ubah pasien |
| `GET /api/exams` · `GET /api/exams/{id}` · `GET /api/exams/{id}/images` | klinik | daftar, detail/laporan |
| `POST /api/exams` · `DELETE /api/exams/{id}` | dokter / analis | buat (Draft), hapus Draft |
| `POST /api/exams/{id}/images` · `DELETE …/images/{imageId}` | dokter / analis | upload + cek kualitas gambar |
| `POST /api/exams/{id}/images/{imageId}/detect` | dokter / analis | usulan kotak sel |
| `POST /api/exams/{id}/analyze` | dokter / analis | crop → model → Grad-CAM |
| `PUT /api/exams/{id}/cells/{n}/evaluation` · `POST /api/exams/{id}/evaluations` | dokter | setuju / koreksi / batalkan (satu sel atau sekaligus) |
| `POST /api/exams/{id}/finalize` | dokter | kesimpulan akhir (Normal / Abnormal), nomor laporan |
| `POST /api/exams/{id}/revise` | dokter | ubah hasil final selama batas waktu (`PAPSCAN_EDIT_DAYS`, bawaan 30 hari) |
| `GET /api/dashboard` · `GET /api/review` | klinik / dokter | dashboard klinik, antrean Review & Evaluasi |
| `GET /api/model` · `GET/PUT /api/settings` · `GET /api/settings/impact` · `GET /api/health` | semua / admin | model aktif, batas keyakinan, status server |
| `/api/admin/users…` | admin | kelola pengguna |
| `/api/admin/stats` · `/active-users` · `/corrections/by-type` · `/feedback` · `/audit` | admin | dashboard admin |
| `/api/admin/corrections…` · `POST /api/admin/corrections/review` | admin | tinjau koreksi |
| `POST /api/admin/retrain` · `GET /api/admin/retrain/{job}/dataset` | admin | job latih ulang + zip dataset |
| `/api/admin/models…` (`sync`, `upload`, `{v}/test`, `{v}/activate`, `{v}/reject`) | admin | versi model |
| `GET /api/files/exams/{id}/{fields\|cells}/{file}` | klinik / admin (sel saja) | gambar |

### Tes

```powershell
cd backend
pip install -r requirements-dev.txt
python -m pytest
```

Tes mencakup preprocessing yang harus identik piksel demi piksel dengan notebook, Grad-CAM tiga arsitektur,
deteksi sel, alur dokter lengkap lewat HTTP, hak akses per peran, latih ulang sampai aktivasi versi baru,
penolakan zip berbahaya, serta alat impor & pengecekan model. Tes memakai bobot acak, jadi tidak butuh hasil training.

---

## Aturan domain

- 5 jenis sel SIPaKMeD. Superficial-Intermediate & Parabasal = **Normal**; Metaplastic, Koilocytotic & Dyskeratotic = **Abnormal**
  (mengikuti `PAPSCAN_VERSI=2`).
- Pemeriksaan dinyatakan Abnormal bila minimal 1 sel abnormal.
- Batas keyakinan default **70%** (bisa diubah admin); sel di bawahnya, atau sel yang ditebak normal tetapi
  lolos ambang skrining model, ditandai "Perlu ditinjau".
- Koreksi dokter masuk dataset feedback; latih ulang terbuka setelah **minimal 100 koreksi** terkumpul **dan** sudah ditinjau admin.
- Latih ulang dijalankan di Google Colab (butuh GPU): web menyiapkan zip dataset koreksi dan menerima bundle versi baru.
- Versi model baru hanya diaktifkan bila akurasinya lebih tinggi pada test set yang sama.

## Catatan

- Upload gambar dicek server: format (BMP/JPG/PNG), ukuran maks. 20 MB, dan sisi terpanjang minimal 1024 px.
- Unduh PDF / Cetak memakai `window.print()`; hanya area laporan yang dicetak (pilih "Simpan sebagai PDF").
- Folder `backend/data/` (data pasien) dan `backend/models/` (bobot model) tidak masuk git. Simpan bobot di Drive/server.
- Layout dioptimalkan untuk lebar 1280–1440 px; di bawah 1024 px sidebar berubah menjadi drawer.
- Ikon memakai paket `@flaticon/flaticon-uicons` (gaya regular/solid rounded) lewat komponen `<Fi name="..." />`.
- Animasi pembuka landing muncul sekali per sesi browser (`sessionStorage papscan.introSeen`); hapus kunci itu untuk melihatnya lagi.
