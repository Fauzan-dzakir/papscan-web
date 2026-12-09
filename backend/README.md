# PapScan — Backend

Server untuk web PapScan: login per peran (dokter, analis lab, kepala klinik, admin), data pasien, upload gambar lapang pandang, usulan kotak sel,
analisis sel dengan model CNN dari notebook Colab (+ heatmap Grad-CAM), evaluasi dokter, laporan,
dan fitur admin (pengguna, tinjauan koreksi, latih ulang, versi model).

Dibuat dengan Python + FastAPI + SQLite + PyTorch (CPU cukup). Rencana menyambungkan frontend ada di
[INTEGRASI.md](INTEGRASI.md).

```
backend/
  app/
    main.py            aplikasi FastAPI (router, keamanan, sajikan frontend hasil build)
    config.py          pengaturan dari .env / variabel lingkungan
    models.py          tabel database
    schemas.py         bentuk JSON (camelCase, sama dengan src/types.ts)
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

## Pasang (sekali saja)

Butuh Python 3.10 atau lebih baru (diuji dengan 3.14). Di PowerShell:

```powershell
cd backend
py -3 -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

Di Linux, pasang PyTorch versi CPU dulu supaya tidak mengunduh CUDA (±2 GB):
`pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu`.

## Jalankan

1. **Buat akun.**
   - Untuk mencoba di komputer sendiri: `python tools/seed.py demo`
     → dokter `rina.lestari` & `bayu.w`, analis lab `sari.w`, kepala klinik `hadi.p`, admin `andi.saputra`,
     password `papscan1` (bisa dipilih cepat di halaman Login saat `npm run dev`),
     plus 3 pasien contoh.
   - Untuk klinik: `python tools/seed.py admin --username andi.saputra --name "Andi Saputra"`
     (password diminta di terminal), lalu tambahkan dokter dari menu Pengguna.
2. **Pasang model** dari Colab: ikuti [INTEGRASI.md → Langkah A](INTEGRASI.md#langkah-a--pasang-bobot-model-dari-colab),
   lalu cek dengan `python tools/check_bundle.py models/v1.0` (harus COCOK).
   Tanpa model, analisis ditolak dengan pesan jelas (HTTP 503).
   Untuk mencoba alur sebelum bobot ada, jalankan dengan `PAPSCAN_ALLOW_DEMO=1`: hasilnya **acak** dan
   setiap sel diberi label "MODE DEMO". Jangan pakai mode ini di klinik.
3. **Nyalakan server:** `python run.py`
   → API di http://localhost:8000, dokumentasi interaktif di http://localhost:8000/api/docs.
   Pakai `python run.py --host 0.0.0.0` supaya bisa dibuka komputer lain di jaringan klinik.
4. **Frontend:** saat pengembangan jalankan `npm run dev` di folder utama (dengan proxy `/api`, lihat INTEGRASI.md).
   Untuk dipakai sungguhan cukup `npm run build`: server ini otomatis menyajikan folder `dist/`, jadi web dan API
   berada di satu alamat.

Semua pengaturan (VERSI metaplastic, batas upload, zona waktu, dll.) ada di [.env.example](.env.example).
Salin menjadi `.env` bila perlu mengubahnya.

## Tes

```powershell
pip install -r requirements-dev.txt
python -m pytest
```

45 tes: preprocessing harus identik piksel demi piksel dengan notebook, Grad-CAM tiga arsitektur, deteksi sel
pada gambar contoh frontend, alur dokter lengkap lewat HTTP, hak akses, latih ulang sampai aktivasi versi baru,
penolakan zip berbahaya, dan alat impor + pengecekan model (`check_bundle.py`) dengan folder Colab tiruan. Tes memakai bobot acak
(tidak butuh hasil training).

## Cara kerja analisis

1. Dokter memilih kotak sel (pusat x, y dan lebar dalam persen gambar). Server memotong kotak itu dari
   **gambar asli resolusi penuh**, bukan dari pratinjau browser.
2. Crop di-pad menjadi persegi dengan warna latar (median piksel tepi), di-resize bicubic ke 224×224, lalu
   dinormalisasi ImageNet — persis `pad_resize()` notebook 01 dan `eval_tf` notebook 03 (dicek otomatis oleh tes).
3. Model dari bundle menghasilkan probabilitas 5 kelas: S2 (satu CNN), S4_ensemble (rata-rata beberapa CNN),
   atau S3 (fitur CNN + SVM/LogReg). S1 tidak bisa dipakai karena butuh kontur nukleus buatan ahli.
4. Grad-CAM pada layer konvolusi terakhir (sama dengan notebook 05) menjadi heatmap PNG transparan.
5. **Keyakinan** = probabilitas kelas teratas. Sel ditandai *perlu ditinjau* bila keyakinannya di bawah batas
   (bawaan 70%, diatur admin), atau bila model menebak kelas normal tetapi peluang total kelas abnormal melewati
   **ambang skrining** dari notebook 04 (`AMBANG`, sensitivitas ≥ 95% pada data DEV).
6. **Alasan** disusun jujur dari angka model: keputusan + persentase, lokasi area Grad-CAM, ciri morfologi kelas
   tersebut sebagai bahan cocokan (bukan hasil pengukuran sel), dan catatan bila model ragu.

Pengelompokan normal/abnormal mengikuti `PAPSCAN_VERSI` (bawaan 2 = metaplastic abnormal, sama dengan
`groupOf()` di `src/lib/cells.ts`).

## Kesimpulan dan perubahan hasil

- **Kesimpulan akhir pasien** (Normal / Abnormal) ditetapkan dokter saat finalisasi. Sarannya mengikuti hasil sel
  (abnormal bila minimal satu sel abnormal); dokter boleh menetapkan lain dengan alasan di catatan. API mengirim
  keduanya: `result` (kesimpulan dokter) dan `cellsResult` (menurut sel).
- **Setujui semua**: dokter menyetujui hasil model untuk banyak sel sekaligus (`POST …/evaluations`); tiap sel tetap
  bisa dibuka untuk diubah atau dikoreksi satu per satu.
- **Ubah hasil**: setelah diverifikasi, dokter masih bisa mengubah evaluasi sel, kesimpulan, dan catatan selama
  `PAPSCAN_EDIT_DAYS` hari (bawaan 30), mis. bila diagnosis berubah saat pasien kontrol. Perubahan disimpan
  sekaligus sebagai satu revisi (`POST …/revise`): nomor laporan dan tanggal verifikasi pertama tetap, laporan
  ditandai "Revisi ke-N", dan semuanya tercatat di jejak audit. Setelah batas waktu, hasil terkunci. Koreksi sel
  yang sudah masuk dataset latih ulang tidak bisa diubah lagi.
- Database lama otomatis mendapat kolom baru saat server dinyalakan (`db.upgrade_schema`), data lama tetap.

## Keamanan dan privasi

- Kata sandi disimpan sebagai hash PBKDF2-SHA256; login terkunci 5 menit setelah 5 kali salah.
- Sesi memakai cookie HttpOnly + SameSite=Lax (tidak bisa dibaca JavaScript), ditambah cek asal halaman untuk
  permintaan yang mengubah data. Ganti kata sandi atau menonaktifkan akun langsung mengakhiri sesi lain.
- Hak akses per peran:
  - **dokter**: semua alur klinis, termasuk verifikasi sel, finalisasi, ubah hasil (selama batas waktu), dan antrean Review;
  - **analis lab**: mendaftarkan pasien dan menyiapkan pemeriksaan (upload, pilih sel, analisis), tanpa verifikasi;
  - **kepala klinik**: hanya membaca (dashboard, pasien, riwayat, laporan);
  - **admin**: pengguna, model, dan pengaturan, tanpa akses data pasien maupun gambar lapang pandang; hanya crop
    sel yang dikoreksi (untuk meninjau koreksi) dan nomor RM.
- Login cukup username + kata sandi; halaman yang terbuka mengikuti peran akun.
- Semua gambar disajikan lewat endpoint yang butuh login. Respons API tidak disimpan cache browser.
- Aksi penting (login, analisis, evaluasi, finalisasi, ubah pengguna/model/threshold) dicatat di jejak audit.
- Semua data tetap di server klinik. Backend tidak menghubungi layanan luar.
- Upload model lewat web hanya menerima `.pt` + `.json` (dimuat dengan `weights_only=True`, aman dari pickle);
  bundle S3 (`.joblib`) harus dipasang manual oleh admin di server.

## Endpoint utama

| Endpoint | Peran | Fungsi |
|---|---|---|
| `POST /api/auth/login` · `POST /api/auth/logout` · `GET/PATCH /api/auth/me` · `POST /api/auth/password` | semua | login, profil, ganti kata sandi |
| `GET /api/patients` · `GET /api/patients/{rm}` · `GET /api/patients/{rm}/exams` | klinik | data & riwayat pasien |
| `POST /api/patients` · `PATCH /api/patients/{rm}` · `GET /api/patients/next-rm` | dokter / analis | daftarkan & ubah pasien |
| `GET /api/exams` · `GET /api/exams/{id}` · `GET /api/exams/{id}/images` | klinik | daftar, detail/laporan |
| `POST /api/exams` · `DELETE /api/exams/{id}` | dokter / analis | buat (Draft), hapus Draft |
| `POST /api/exams/{id}/images` · `DELETE …/images/{imageId}` | dokter / analis | upload + cek kualitas gambar |
| `POST /api/exams/{id}/images/{imageId}/detect` | dokter / analis | usulan kotak sel |
| `POST /api/exams/{id}/analyze` | dokter / analis | crop → model → Grad-CAM |
| `PUT /api/exams/{id}/cells/{n}/evaluation` | dokter | setuju / koreksi / batalkan satu sel |
| `POST /api/exams/{id}/evaluations` | dokter | evaluasi banyak sel sekaligus (Setujui semua) |
| `POST /api/exams/{id}/finalize` | dokter | kesimpulan akhir (Normal / Abnormal), nomor laporan |
| `POST /api/exams/{id}/revise` | dokter | ubah hasil final selama batas waktu (`PAPSCAN_EDIT_DAYS`) |
| `GET /api/dashboard` | klinik | dashboard klinik |
| `GET /api/review` | dokter | antrean Review & Evaluasi |
| `GET /api/model` · `GET/PUT /api/settings` · `GET /api/settings/impact` · `GET /api/health` | semua / admin | model aktif, batas keyakinan, perkiraan dampak, status server |
| `/api/admin/users…` | admin | kelola pengguna |
| `/api/admin/stats` · `/active-users` · `/corrections/by-type` · `/feedback` · `/audit` | admin | dashboard admin |
| `/api/admin/corrections…` · `POST /api/admin/corrections/review` | admin | tinjau koreksi |
| `POST /api/admin/retrain` · `GET /api/admin/retrain/{job}/dataset` | admin | job latih ulang + zip dataset |
| `/api/admin/models…` (`sync`, `upload`, `{v}/test`, `{v}/activate`, `{v}/reject`) | admin | versi model |
| `GET /api/files/exams/{id}/{fields\|cells}/{file}` | klinik / admin (sel saja) | gambar |

"Klinik" = dokter, analis lab, dan kepala klinik.

Detail lengkap tiap endpoint (kolom, contoh) ada di `/api/docs` saat server berjalan.
