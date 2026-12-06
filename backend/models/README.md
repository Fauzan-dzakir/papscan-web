# Folder bundle model

Satu subfolder = satu versi model, dibuat oleh `tools/import_model.py`:

```
models/
  v1.0/
    bundle.json             info model, kelas, ambang skrining, metrik TEST
    S2_effnet_b0_final.pt   bobot dari notebook 03 (bisa lebih dari satu untuk S4_ensemble)
    check.json              sel TEST + probabilitas notebook, untuk tools/check_bundle.py
```

Setelah memasang versi baru, jalankan `python tools/check_bundle.py models/v1.0` dari folder backend.
Hasilnya harus **COCOK**, artinya model di web memberi probabilitas yang sama dengan notebook.

- Saat server menyala, versi baru otomatis terdaftar sebagai **Kandidat**. Bila belum ada model aktif,
  versi terbaru langsung diaktifkan.
- Versi baru setelah itu diaktifkan dari halaman Manajemen Model (atau `POST /api/admin/models/{versi}/activate`),
  hanya bila akurasinya lebih tinggi pada test set yang sama.
- Isi folder ini tidak masuk git (file bobot besar). Simpan cadangannya di Google Drive.
- Hanya pasang bundle dari sumber Anda sendiri: file `.joblib` (bundle S3) adalah pickle dan bisa menjalankan kode.
