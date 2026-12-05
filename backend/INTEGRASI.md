# Rencana integrasi model ke web PapScan

Dokumen ini menjelaskan cara menyambungkan **model dari notebook Colab** dan **frontend React** ke backend
di folder ini. Backend sudah jadi dan sudah dites (45 tes otomatis + uji server sungguhan). Frontend
belum diubah sama sekali: semua perubahan frontend di bawah masih berupa rencana.

## Gambaran besar

```
 Google Colab (GPU)                       Server klinik (CPU cukup)                     Browser dokter/admin
 ───────────────────                      ─────────────────────────                     ────────────────────
 notebook 01–04 (VERSI=2)                 backend/ (FastAPI)                            frontend React
   │ bobot S2_*_final.pt                    ├─ data/papscan.db   (pasien, hasil, akun)    │
   │ preds/test_*.csv                       ├─ data/exams/…      (gambar, crop, heatmap)  │  /api/…  (cookie login)
   │ pilihan_model.json                     ├─ models/v1.0/…     (bundle model)  ◄───────┤
   ▼                                        └─ ml/ preprocess → model → Grad-CAM          │
 tools/import_model.py ──► bundle v1.0 ──► models/  (salin folder / unggah zip di web)    │
                                                                                          │
 latih ulang: zip dataset koreksi ◄──────── POST /api/admin/retrain ◄─────────────────────┘
```

Alur satu pemeriksaan setelah tersambung:

| Halaman | Panggilan API | Yang terjadi di server |
|---|---|---|
| Pilih Pasien | `POST /api/exams {patientId}` | pemeriksaan baru berstatus Draft, nomor `PS-2026-xxxx` |
| Upload Gambar | `POST /api/exams/{id}/images` (satu file per request) | cek format/ukuran/resolusi/ketajaman, simpan file asli |
| Pilih Sel | `POST /api/exams/{id}/images/{imageId}/detect` | usulan kotak sel; dokter menambah/menghapus kotak |
| Proses Analisis | `POST /api/exams/{id}/analyze {cells}` | crop dari gambar asli → 224×224 → model → Grad-CAM |
| Hasil Analisis | `PUT /api/exams/{id}/cells/{n}/evaluation` | simpan setuju/koreksi, status ikut diperbarui |
| Finalisasi | `POST /api/exams/{id}/finalize` | status Terverifikasi/Dikoreksi, nomor laporan `LP-…` |
| Laporan / Riwayat | `GET /api/exams/{id}` | semua data laporan + URL gambar sel & heatmap |

---

## Langkah A — Pasang bobot model dari Colab

Backend tidak bisa menganalisis tanpa bobot hasil training. Di komputer ini dan di Google Drive yang
tersambung belum ditemukan file `S2_*_final.pt`, jadi langkah ini harus dijalankan setelah notebook selesai.

1. Di Colab, jalankan notebook **01 → 03 → 04 dengan `VERSI = 2`** (metaplastic dihitung abnormal, sama dengan
   `groupOf()` di frontend dan `PAPSCAN_VERSI` bawaan backend). **Nilai bawaan di notebook 02–06 masih
   `VERSI = 1`**: ubah di sel konfigurasi paling atas (bagian "VERSI PERLAKUAN METAPLASTIC") pada notebook 03
   dan 04 sebelum menjalankannya. Notebook 04 menulis `hasil_v2/tables/pilihan_model.json`
   (MODEL_FINAL, BEST_S2, AMBANG).
2. Unggah `backend/tools/import_model.py` ke Drive, misalnya `MyDrive/PapSmear_ML/tools/`, lalu di sel Colab:

   ```python
   !python /content/drive/MyDrive/PapSmear_ML/tools/import_model.py \
       --src /content/drive/MyDrive/PapSmear_ML --versi 2 --version v1.0 \
       --out /content/drive/MyDrive/PapSmear_ML/bundles --zip
   ```

   Alat ini memilih `MODEL_FINAL` (bila S1, otomatis diganti `BEST_S2` karena S1 butuh kontur buatan ahli),
   menyalin bobot yang dibutuhkan, menghitung ulang akurasi/confusion matrix dari `preds/test_<model>.csv`,
   mengambil ambang skrining `AMBANG[model]`, lalu mengecek bobot bisa dimuat ke arsitektur yang sama.
   Pakai `--model S2_effnet_b0` bila ingin model paling ringan. Alat ini juga menyisipkan `check.json`:
   10 sel TEST per kelas dari `cache_224.npy` (hasil notebook 01) beserta probabilitas notebook.
3. Unduh `bundles/v1.0.zip`, ekstrak ke `backend/models/` sehingga ada `backend/models/v1.0/bundle.json`.
4. Pastikan model di web sama dengan model di notebook. Dari folder `backend`:

   ```powershell
   python tools/check_bundle.py models/v1.0
   ```

   Hasilnya harus **COCOK**. Selisih probabilitas kecil (biasanya < 0,01) wajar karena notebook memakai
   float16 di GPU. Bila **TIDAK COCOK**, jangan dipakai: cek VERSI notebook dan buat ulang bundle-nya.
5. Nyalakan ulang server. Versi pertama otomatis aktif. (Setelah halaman admin tersambung, cukup unggah
   zip-nya di Manajemen Model, lalu jalankan langkah 4 pada folder `backend/models/v1.0`.)
   Cek: `http://localhost:8000/api/health` harus `{"modelLoaded": true, "demo": false}`.

Catatan:
- `--versi` harus sama dengan `PAPSCAN_VERSI`. Bila berbeda, backend tetap jalan tetapi mematikan ambang
  skrining dan menampilkan peringatan di `/api/admin/stats`.
- Bundle **S3** (fitur CNN + SVM/LogReg) berisi file `.joblib`: tidak bisa diunggah lewat web (pickle bisa
  menjalankan kode) dan versi scikit-learn di server harus sama dengan di Colab. Salin foldernya manual.
- Kecepatan di CPU laptop ini (14 thread), termasuk Grad-CAM: EfficientNet-B0 ±25 ms/sel, ResNet50 ±60 ms/sel,
  DenseNet121 ±55 ms/sel, S4_ensemble ±75 ms/sel, jadi 20 sel ±0,5–1,5 detik. Dibatasi 2 thread (gambaran server
  kecil 2 vCPU; CPU cloud bisa lebih lambat): ±75 / 290 / 235 / 345 ms/sel, jadi 20 sel ±1,5–7 detik.
  RAM puncak proses server saat analisis ±0,6–0,85 GB, jadi server dengan RAM 2 GB sudah cukup. Tidak perlu GPU.

## Langkah B — Sambungkan frontend saat pengembangan

### B1. Proxy Vite

Supaya browser menganggap web dan API satu alamat (cookie login ikut terkirim, termasuk saat memuat `<img>`
gambar sel yang dilindungi login), tambahkan proxy di `vite.config.ts`:

```ts
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:8000' } },
})
```

Jalankan dua terminal: `python run.py` di `backend/` dan `npm run dev` di folder utama.

### B2. Pembantu fetch

File baru `src/services/http.ts`:

```ts
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const isForm = init.body instanceof FormData
  const res = await fetch(path, {
    credentials: 'same-origin',
    ...init,
    headers: { ...(init.body && !isForm ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
  })
  if (res.status === 401) window.dispatchEvent(new Event('papscan:sesi-berakhir'))
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(res.status, data?.detail ?? `Permintaan gagal (${res.status})`)
  return data as T
}

export const send = (method: string, body?: unknown): RequestInit =>
  ({ method, body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body) })
```

Semua pesan error dari backend sudah berbahasa Indonesia di kolom `detail`, jadi bisa langsung ditampilkan
(misalnya di toast atau di bawah tombol).

### B3. Ganti isi `src/services/api.ts`

Nama fungsi boleh tetap, isinya diganti fetch. Peta lengkapnya:

| Fungsi sekarang | Endpoint | Catatan |
|---|---|---|
| `login(role, username)` | `POST /api/auth/login {username, password, role, remember}` | tambah parameter password; respons `{user, expiresIn}` |
| — | `GET /api/auth/me`, `POST /api/auth/logout`, `POST /api/auth/password` | pulihkan sesi saat web dibuka, keluar, ganti sandi |
| `getPatients()` / `getPatient(id)` | `GET /api/patients[?q=]` / `GET /api/patients/{rm}` | bentuk sama dengan `Patient` |
| `peekNextRm()` | `GET /api/patients/next-rm` → `{rm}` | sekarang async |
| `createPatient(data)` / `updatePatient(id, data)` | `POST /api/patients` / `PATCH /api/patients/{rm}` | `birthDate` HH/BB/TTTT; boleh kirim `age` bila tanggal lahir kosong |
| `getExams()` | `GET /api/exams` | `ExamRecord[]`, tanpa Draft |
| `getExam(id)` | `GET /api/exams/{id}` | `ExamDetail` (lihat bagian D) |
| `getExamsByPatient(rm)` | `GET /api/patients/{rm}/exams` | hanya yang final |
| `getDoctorDashboard()` | `GET /api/dashboard` | bentuk sama dengan `doctorDashboard` |
| `getReviewQueues()` | `GET /api/review` | `img` sekarang URL |
| — | `POST /api/exams {patientId}` | **baru**: buat pemeriksaan, simpan `examId` di draft |
| — | `POST /api/exams/{id}/images` (FormData `file`) / `DELETE …/images/{imageId}` | **baru**: upload & hapus gambar |
| `getFields()` | dari hasil upload (`id, name, preview, width, height`) | tidak perlu endpoint sendiri |
| `detectCells()` | `POST /api/exams/{id}/images/{imageId}/detect?start=<id berikut>` | per gambar |
| `analyzeCells(cells)` | `POST /api/exams/{id}/analyze {cells: [{field, x, y, size, manual}]}` | respons `{results, status, modelMode, …}` |
| `saveCorrection(p)` | `PUT /api/exams/{id}/cells/{n}/evaluation {kind: 'corrected', to, note}` | `kind: 'agree'` untuk Setuju, `'pending'` untuk batal |
| `finalizeExam(p)` | `POST /api/exams/{id}/finalize {conclusion, note}` | respons `{reportId, status, savedAt, verifiedBy}` |
| `getModelVersions()` | `GET /api/admin/models` | `setModelVersions` dihapus, ganti endpoint activate/reject |
| `getAdminCorrections()` / `getCorrectionsByType()` | `GET /api/admin/corrections` / `…/corrections/by-type` | |
| `getActiveUsers()` / `getAdminStats()` | `GET /api/admin/active-users` / `GET /api/admin/stats` | stats juga berisi model aktif & ringkasan feedback |
| `getTestResult(variant)` | `GET /api/admin/models/{versi}/test` | `perClass` berubah bentuk (bagian D) |
| `startRetraining()` | `POST /api/admin/retrain` | `{jobId, count, datasetUrl}` |
| `getUsers()` / `addUser(u)` / `toggleUser(id)` | `GET/POST /api/admin/users`, `POST /api/admin/users/{id}/toggle` | `addUser` respons `{user, tempPassword?}` |
| — | `GET/PUT /api/settings`, `GET /api/model`, `GET /api/admin/feedback`, `POST /api/admin/corrections/review`, `POST /api/admin/models/upload`, `POST /api/admin/models/{v}/activate`, `POST /api/admin/models/{v}/reject` | **baru** |

Contoh beberapa fungsi:

```ts
export const getPatients = () => api<Patient[]>('/api/patients')
export const createExam = (patientId: string) => api<ExamRecord>('/api/exams', send('POST', { patientId }))
export function uploadImage(examId: string, file: File) {
  const fd = new FormData()
  fd.append('file', file)
  return api<UploadedFile>(`/api/exams/${examId}/images`, send('POST', fd))
}
export const analyzeCells = (examId: string, cells: PickedCell[]) =>
  api<AnalyzeResponse>(`/api/exams/${examId}/analyze`, send('POST', {
    cells: cells.filter((c) => c.selected).map(({ field, x, y, size, manual }) => ({ field, x, y, size, manual: !!manual })),
  }))
export const evaluateCell = (examId: string, cell: number, ev: Evaluation) =>
  api(`/api/exams/${examId}/cells/${cell}/evaluation`, send('PUT', ev))
```

## Langkah C — Perubahan per halaman

**Login & AuthContext**
- Kirim password ke `login()`. Saat aplikasi dibuka, panggil `GET /api/auth/me` untuk memulihkan sesi (cookie);
  jangan simpan password atau token di localStorage. Tombol keluar → `POST /api/auth/logout`.
- Dengarkan event `papscan:sesi-berakhir` (dari `http.ts`) → arahkan ke halaman login.
- Bila `user.mustChangePassword` bernilai true (akun baru / sandi direset admin), arahkan ke ganti sandi.

**AppContext**
- `threshold` & `thresholdChangedAt` dari `GET /api/settings`; `setThreshold` → `PUT /api/settings` (admin).
- `feedbackCount` / `feedbackUsed` dari `GET /api/admin/feedback` (`total`, `used`); `activeVersion` dari
  `GET /api/model` atau `/api/admin/stats`. Hapus penyimpanan localStorage untuk nilai-nilai ini.
- `ExamDraft` ditambah `examId: string | null`. `files[].id` = id gambar dari server, `picked[].field` = id gambar.

**Pilih Pasien** — setelah pasien dipilih/dibuat: `createExam(patientId)`, simpan `examId`. Tombol batal pada
pemeriksaan yang belum dianalisis → `DELETE /api/exams/{id}`.

**Upload Gambar** — kirim tiap file ke `uploadImage()` dan tampilkan hasil server (`status`, `reason`,
`sharp`). Cek di browser boleh tetap ada untuk umpan balik cepat, tetapi keputusan akhir dari server.
Resolusi minimal bawaan 1024 px (sisi terpanjang), bisa diubah `PAPSCAN_MIN_SIDE_PX`.

**Pilih Sel** — daftar lapang pandang dari gambar yang valid (`{id, file: name, src: preview, w: width, h: height}`).
Tombol deteksi otomatis memanggil `detect` per gambar. **Hapus crop 160 px di browser** (`toDataURL` di
`PilihSel.tsx`): cukup kirim koordinat kotak, server memotong dari gambar asli resolusi penuh.

**Proses Analisis** — satu panggilan `analyzeCells()`. Langkah-langkah animasi boleh tetap. Bila server
membalas 503 (model belum terpasang), tampilkan pesannya.

**Hasil Analisis**
- Pakai `examId` dari draft (hapus `'PS-2026-0412'` yang ditulis langsung).
- Tombol **Setuju sekarang disimpan** (`kind: 'agree'`), koreksi → `kind: 'corrected'`, batal → `kind: 'pending'`.
- Heatmap: tampilkan PNG Grad-CAM asli di atas gambar sel. Gambar sel (`img`) dan heatmap sama-sama 224×224
  pada bingkai yang sama, jadi cukup ditumpuk:

  ```tsx
  <div className="relative">
    <img src={r.img} alt={`Sel ${r.id}`} className="block h-full w-full rounded-[12px]" />
    {r.heatmap ? (
      <img src={r.heatmap} alt="" className={cx('absolute inset-0 h-full w-full transition-opacity duration-500',
        heat ? 'opacity-100' : 'opacity-0')} />
    ) : (/* gradien lama dari r.heat sebagai cadangan */ null)}
  </div>
  ```
- Tampilkan penanda bila `flagged` (lolos ambang skrining walau tebakan normal) dan pakai `lowConfidence`
  dari server.

**Finalisasi** — `finalizeExam(examId, {conclusion, note})`; nomor laporan & waktu simpan dari respons.

**Laporan, Riwayat Detail** — `GET /api/exams/{id}` sebagai ganti mock. Gambar sel dari `results[].img`.

**Dashboard dokter** — `GET /api/dashboard` (bentuk sama). `examsDelta` bisa negatif: ubah teks
`+${d.examsDelta} dari bulan lalu` supaya tanda minus tidak menjadi "+-3".

**Review & Evaluasi** — `GET /api/review`. Kolom `img` sekarang URL: ganti `cells[r.img]` menjadi `r.img`.

**Admin**
- Dashboard: `/api/admin/stats`, `/api/admin/active-users`, `/api/admin/corrections/by-type`, `/api/admin/models`.
- Feedback: daftar dari `/api/admin/corrections`; tombol simpan tinjauan → `POST /api/admin/corrections/review
  {decisions: [{id, use}]}`. Angka total/dipakai/dibuang dari `/api/admin/feedback` (hapus konstanta
  `HIDDEN_DISCARDED`, `byType`, `byDoctor` di `Feedback.tsx`).
- Manajemen Model → Latih Ulang → Hasil Uji → Aktivasi: lihat Langkah E. Status `Kandidat` perlu ditampilkan.
- Pengaturan: threshold lewat `/api/settings`.
- Pengguna: kata sandi awal bawaan `'papscan'` (7 karakter) ditolak karena minimal 8 karakter. Kosongkan
  kolomnya supaya server membuat sandi sementara (dikirim sekali di `tempPassword`) atau pakai ≥ 8 karakter.

**Banner mode** — panggil `GET /api/model` sekali setelah login. `mode: 'demo'` → banner merah "MODE DEMO —
hasil acak, bukan model". `mode: 'none'` → tombol analisis dinonaktifkan dengan pesan "Model belum terpasang".

**Teks yang perlu diperbaiki** (tidak sesuai model sebenarnya):
- "VGG-19" di `ProsesAnalisis.tsx:64`, `ManajemenModel.tsx:121`, `LatihUlang.tsx:59,255` → nama dari `GET /api/model`
  (misalnya EfficientNet-B0 / ensemble 3 CNN).
- "80×80" di `PilihSel.tsx:429`, `HasilAnalisis.tsx:479`, `ManajemenModel.tsx:121`, `Stepper.tsx:13`,
  `Landing.tsx:56,180,272`, `LandingExtras.tsx:356`, `services/api.ts:56` → model memakai crop yang
  di-pad menjadi persegi lalu di-resize ke **224×224**.

## D. Kontrak data (tipe TypeScript)

Contoh JSON nyata dari backend sudah dicek dengan `tsc --strict` terhadap `src/types.ts` dan bentuk mock
(`doctorDashboard`, antrean review, `adminStats`, `PickedCell`, `Field`, `UploadedFile`, dll.). Semuanya cocok,
kecuali dua perbedaan yang disengaja:

1. `ModelVersion.status` bisa bernilai `'Kandidat'` (versi baru yang belum diputuskan) → tambahkan ke tipe.
2. `perClass` di Hasil Uji sekarang `{ type, active, candidate }` (bukan `v12`/`v13` yang ditulis langsung),
   supaya berlaku untuk nama versi apa pun.

Tambahan opsional di `types.ts` (kolom ekstra yang sudah dikirim backend):

```ts
export interface CellResult {
  // … kolom lama tetap
  heatmap?: string | null   // URL PNG Grad-CAM (null bila peta datar)
  crop?: string             // crop resolusi asli
  field?: string; x?: number; y?: number; size?: number; manual?: boolean
  pAbnormal?: number        // peluang total kelas abnormal (%)
  flagged?: boolean         // lolos ambang skrining sensitivitas tinggi
  lowConfidence?: boolean
  evaluation?: Evaluation
  finalType?: CellType
}
export interface AnalyzeResponse {
  examId: string; status: ExamStatus; result: Group; modelVersion: string
  modelMode: 'model' | 'demo'; modelName: string; threshold: number; thresholdAbnormal: number | null
  analysisMs: number; results: CellResult[]
}
export interface ExamDetail extends ExamRecord {
  patient: Patient; fields: { id: string; file: string; src: string; w: number; h: number }[]
  results: CellResult[]; conclusion: string; note: string; reportId: string | null
  analyzedAt: string; savedAt: string; analysisSeconds: number | null; threshold: number
  modelMode: string | null; modelAccuracy: number | null; verifiedBy: string | null
}
```

## E. Latih ulang dengan koreksi dokter

Server tidak punya GPU, jadi pelatihan tetap di Colab. Halaman Latih Ulang yang sekarang menampilkan grafik
epoch simulasi sebaiknya diganti daftar langkah berikut beserta status job (`GET /api/admin/retrain`).

1. Dokter mengoreksi sel. Koreksi masuk antrean **setelah pemeriksaannya difinalisasi**.
2. Admin meninjau di halaman Feedback (buang yang meragukan) lalu menyimpan tinjauan.
3. Bila koreksi terpakai ≥ 100 (`PAPSCAN_MIN_FEEDBACK`), tombol latih ulang → `POST /api/admin/retrain`.
   Server membuat zip berisi crop resolusi asli + `labels.csv` (label dokter, tebakan model lama, catatan)
   + `manifest.json`. Unduh dari `datasetUrl`.
4. Di Colab, tambahkan sel feedback **hanya ke DEV, jangan ke TEST** — TEST harus tetap sama supaya akurasi
   versi baru bisa dibandingkan dengan versi aktif (backend menolak aktivasi bila `test_set_id` berbeda).
   Sketsa untuk notebook 01, setelah sel pembagian split (sel 17); **sesuaikan dengan kolom lain yang dibuat
   notebook** (misalnya `bg_r/bg_g/bg_b`, `md5`) dan cek di Colab:

   ```python
   import zipfile
   FB = '/content/drive/MyDrive/PapSmear_ML/feedback/train-20261205-101500.zip'
   zipfile.ZipFile(FB).extractall(os.path.join(LOCAL_DIR, 'feedback'))
   fb = pd.read_csv(os.path.join(LOCAL_DIR, 'feedback', 'labels.csv'))
   fb_meta = pd.DataFrame({'id': 'fb_' + fb.exam + '_' + fb.cell.astype(str), 'kelas': fb.label,
                           'group': 'fb_' + fb.exam,            # satu pemeriksaan = satu group (cegah bocor antar fold)
                           'file': 'feedback/' + fb.file, 'split': 'dev'})
   fb_meta['label'] = fb_meta.kelas.map({k: i for i, k in enumerate(KELAS)})
   grup = sorted(fb_meta.group.unique())
   fb_meta['fold'] = fb_meta.group.map({g: i % 5 for i, g in enumerate(grup)})
   meta = pd.concat([meta, fb_meta], ignore_index=True)        # TEST tidak berubah
   ```
5. Jalankan ulang 03 dan 04, lalu buat bundle dengan nomor job dari web:
   `import_model.py --src … --versi 2 --version v1.1 --job train-20261205-101500 --zip`.
6. Unggah zip di Manajemen Model, cek dengan `python tools/check_bundle.py models/v1.1` (harus COCOK)
   → `GET /api/admin/models/v1.1/test` untuk halaman Hasil Uji →
   aktifkan (`POST …/activate`) bila akurasinya lebih tinggi, atau tolak (`POST …/reject`; koreksinya kembali
   ke antrean). Versi lama tetap tersimpan dan bisa dipulihkan dengan `{"rollback": true}`.

Hal yang perlu diwaspadai: crop dari mikroskop klinik bisa berbeda warna/pembesaran dari SIPaKMeD
(*domain shift*); label koreksi bisa keliru (itulah gunanya tinjauan admin); dan akurasi di TEST SIPaKMeD
belum tentu sama dengan akurasi di gambar klinik. Sebaiknya kumpulkan juga sedikit gambar klinik berlabel
dokter sebagai test set lokal terpisah.

## F. Dipakai di klinik

1. `npm run build` di folder utama → `dist/`. Backend otomatis menyajikannya, jadi cukup satu alamat
   `http://<ip-server>:8000` dan tidak perlu CORS.
2. `python tools/seed.py admin …` untuk admin pertama. Pastikan `PAPSCAN_ALLOW_DEMO=0`.
3. `python run.py --host 0.0.0.0`. Agar menyala otomatis saat komputer hidup, daftarkan sebagai service
   (misalnya NSSM atau Task Scheduler di Windows).
4. Bila dibuka dari komputer lain, pasang HTTPS lewat reverse proxy (misalnya Caddy) dan set
   `PAPSCAN_COOKIE_SECURE=1`.
5. Cadangkan folder `backend/data/` (database + gambar) dan `backend/models/` secara rutin, idealnya saat server
   berhenti atau dengan perintah backup SQLite.
6. Bila skema database berubah di kemudian hari, tambahkan Alembic untuk migrasi (sekarang tabel dibuat
   otomatis saat server pertama kali menyala).

## G. Batasan yang perlu diketahui

- **Deteksi sel otomatis** memakai pengolahan citra klasik (warna terhadap latar, inti gelap, watershed).
  Hasilnya usulan yang harus dicek dokter: sel yang bertumpuk bisa tergabung dan sel radang kecil sengaja
  dilewati. Pengembangan berikutnya: melatih detektor (misalnya YOLO) memakai 966 gambar cluster SIPaKMeD
  (folder "Dataset ML" di Drive tampaknya hanya berisi folder CROPPED, jadi mungkin perlu mengunduh versi
  lengkap) — cek dulu apakah kontur `.dat` bisa dipetakan ke koordinat gambar cluster untuk dijadikan kotak label.
- **Kotak sel** sebaiknya memuat satu sel utuh dengan sedikit latar, mirip crop SIPaKMeD tempat model dilatih.
- **Grad-CAM** menunjukkan area yang paling memengaruhi keputusan model, bukan bukti diagnosis. Teks alasan
  disusun dari probabilitas model + ciri morfologi kelas sebagai bahan cocokan, bukan hasil pengukuran sel.
- Model dilatih pada SIPaKMeD saja. Sebelum dipakai untuk pasien sungguhan perlu validasi pada gambar klinik
  setempat; keputusan akhir tetap pada dokter.

## H. Urutan kerja yang disarankan

1. Jalankan backend + `seed.py demo` + `PAPSCAN_ALLOW_DEMO=1`, pasang proxy Vite dan `http.ts`, sambungkan login.
2. Alur dokter: pasien → pemeriksaan → upload → pilih sel → analisis → evaluasi → finalisasi → laporan.
3. Dashboard dokter, Review & Evaluasi, Riwayat.
4. Halaman admin (pengguna, pengaturan, feedback, versi model).
5. Pasang bundle model asli dari Colab (Langkah A), matikan mode demo, coba dengan gambar klinik.
6. Build dan pasang di komputer klinik (bagian F).
