"""Bentuk data JSON yang keluar-masuk API.

Nama kolom memakai camelCase supaya sama dengan tipe TypeScript di frontend (src/types.ts):
User, Patient, ExamRecord, CellResult, ModelVersion, Correction. Kolom tambahan (misalnya
`heatmap`, `pAbnormal`) aman diabaikan frontend lama.
"""
from __future__ import annotations

from typing import Literal

RoleName = Literal["dokter", "analis", "kepala", "admin"]   # analis = analis lab, kepala = kepala klinik

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

CellTypeLit = Literal["Superficial-Intermediate", "Parabasal", "Metaplastic", "Koilocytotic", "Dyskeratotic"]
GroupLit = Literal["Normal", "Abnormal"]
StatusLit = Literal["Draft", "Perlu ditinjau", "Menunggu verifikasi", "Terverifikasi", "Dikoreksi"]


class Api(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


# ---------- akun ----------

class UserOut(Api):
    id: str
    name: str
    username: str
    role: RoleName
    initials: str
    status: Literal["Aktif", "Nonaktif"]
    last_login: str
    str_number: str | None = Field(default=None, alias="str")
    since: str
    must_change_password: bool = False


class LoginIn(Api):
    username: str = Field(min_length=1, max_length=60)
    password: str = Field(min_length=1, max_length=200)
    role: RoleName | None = None
    remember: bool = False
    want_token: bool = False      # True: token ikut dikirim di body (untuk skrip/Swagger). Web cukup pakai cookie.


class LoginOut(Api):
    user: UserOut
    expires_in: int
    token: str | None = None


class ProfileIn(Api):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    username: str | None = Field(default=None, min_length=3, max_length=60, pattern=r"^[A-Za-z0-9._-]+$")
    str_number: str | None = Field(default=None, alias="str", max_length=40)


class PasswordIn(Api):
    old: str
    new: str = Field(max_length=200)


class UserIn(Api):
    name: str = Field(min_length=1, max_length=120)
    username: str = Field(min_length=3, max_length=60, pattern=r"^[A-Za-z0-9._-]+$")
    role: RoleName
    password: str | None = Field(default=None, max_length=200)     # kosong → server membuat password sementara
    str_number: str | None = Field(default=None, alias="str", max_length=40)


class UserPatch(Api):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    username: str | None = Field(default=None, min_length=3, max_length=60, pattern=r"^[A-Za-z0-9._-]+$")
    role: RoleName | None = None
    password: str | None = Field(default=None, max_length=200)
    str_number: str | None = Field(default=None, alias="str", max_length=40)


# ---------- pasien ----------

class PatientIn(Api):
    name: str = Field(min_length=1, max_length=120)
    birth_date: str = Field(default="", max_length=10)       # HH/BB/TTTT
    age: int | None = Field(default=None, ge=0, le=130)      # dipakai bila tanggal lahir kosong
    phone: str = Field(default="", max_length=30)
    address: str = Field(default="", max_length=255)
    hpht: str = Field(default="", max_length=20)
    contraception: str = Field(default="Tidak memakai", max_length=60)
    had_pap_before: bool = False
    note: str = Field(default="", max_length=2000)


class PatientPatch(Api):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    birth_date: str | None = Field(default=None, max_length=10)
    age: int | None = Field(default=None, ge=0, le=130)
    phone: str | None = Field(default=None, max_length=30)
    address: str | None = Field(default=None, max_length=255)
    hpht: str | None = Field(default=None, max_length=20)
    contraception: str | None = Field(default=None, max_length=60)
    had_pap_before: bool | None = None
    note: str | None = Field(default=None, max_length=2000)


class PatientOut(Api):
    id: str
    name: str
    age: int
    birth_date: str
    phone: str
    address: str
    hpht: str
    contraception: str
    had_pap_before: bool
    note: str
    exam_count: int
    last_exam: str
    last_exam_sort: int
    last_result: Literal["Normal", "Abnormal", "Belum diperiksa"]
    registered: str


# ---------- pemeriksaan ----------

class ExamCreateIn(Api):
    patient_id: str


class ExamRecordOut(Api):
    id: str
    patient_id: str
    patient_name: str
    date: str
    date_sort: int
    time: str
    cells: int
    result: GroupLit | None
    status: StatusLit
    doctor: str
    model: str
    created_at: str | None = None
    abnormal: int = 0                         # jumlah sel abnormal (jenis akhir setelah evaluasi dokter)
    abnormal_types: list[CellTypeLit] = Field(default_factory=list)


class ImageOut(Api):
    """Sama dengan UploadedFile di AppContext.tsx, ditambah `sharpness`."""
    id: str
    name: str
    width: int
    height: int
    size_mb: float
    preview: str | None = None
    status: Literal["Valid", "Ditolak"]
    reason: str | None = None
    sharp: bool
    sharpness: float = 0.0
    format_ok: bool
    size_ok: bool
    res_ok: bool


class FieldOut(Api):
    """Sama dengan Field di src/types.ts."""
    id: str
    file: str
    src: str
    w: int
    h: int


class DetectedCellOut(Api):
    """Sama dengan PickedCell di src/types.ts."""
    id: int
    field: str
    x: float
    y: float
    size: float
    selected: bool = True
    manual: bool = False
    score: float = 0.0


class AnalyzeCellIn(Api):
    field: str = Field(max_length=32)            # id gambar (dari upload)
    x: float = Field(ge=0, le=100)
    y: float = Field(ge=0, le=100)
    size: float = Field(gt=0, le=100)
    manual: bool = False


class AnalyzeIn(Api):
    cells: list[AnalyzeCellIn] = Field(min_length=1)


class Heat(Api):
    x: float
    y: float
    r: float


class EvaluationOut(Api):
    kind: Literal["pending", "agree", "corrected"]
    to: CellTypeLit | None = None
    note: str = ""


class CellResultOut(Api):
    """Sama dengan CellResult di src/types.ts, ditambah data lokasi, heatmap, dan evaluasi."""
    id: int
    img: str
    predicted: CellTypeLit
    confidence: int
    probs: dict[str, int]
    reason: str
    heat: Heat
    heatmap: str | None = None
    crop: str
    field: str
    x: float
    y: float
    size: float
    manual: bool
    p_abnormal: int
    flagged: bool
    low_confidence: bool
    evaluation: EvaluationOut
    final_type: CellTypeLit
    group: GroupLit
    final_group: GroupLit
    locked: bool = False                      # koreksinya sudah masuk dataset latih ulang: evaluasi terkunci


class AnalyzeOut(Api):
    exam_id: str
    status: StatusLit
    result: GroupLit
    model_version: str
    model_mode: Literal["model", "demo"]
    model_name: str
    threshold: int
    threshold_abnormal: float | None
    analysis_ms: int
    results: list[CellResultOut]


class EvaluationIn(Api):
    kind: Literal["agree", "corrected", "pending"]
    to: CellTypeLit | None = None
    note: str = Field(default="", max_length=1000)


class EvaluationResultOut(Api):
    cell: CellResultOut
    exam_status: StatusLit
    pending: int
    corrected: int


class EvaluationItemIn(EvaluationIn):
    n: int = Field(ge=1)                      # nomor sel di pemeriksaan


class BulkEvaluationIn(Api):
    """Evaluasi beberapa sel sekaligus, mis. "Setujui semua" atau membatalkannya."""
    items: list[EvaluationItemIn] = Field(min_length=1, max_length=200)


class BulkEvaluationOut(Api):
    cells: list[CellResultOut]                # sel yang berubah
    changed: list[int]
    exam_status: StatusLit
    pending: int
    corrected: int


class FinalizeIn(Api):
    # kesimpulan akhir dokter; kosong = mengikuti hasil sel (abnormal bila minimal 1 sel abnormal)
    result: GroupLit | None = None
    conclusion: str = Field(default="", max_length=200)      # teks bebas lama (opsional)
    note: str = Field(default="", max_length=4000)


class ReviseIn(Api):
    """Ubah hasil yang sudah final (masih dalam batas waktu perubahan). Perubahan disimpan sekaligus."""
    result: GroupLit
    note: str = Field(default="", max_length=4000)
    conclusion: str = Field(default="", max_length=200)
    items: list[EvaluationItemIn] = Field(default_factory=list, max_length=200)


class FinalizeOut(Api):
    ok: bool
    exam_id: str
    report_id: str
    status: StatusLit
    result: GroupLit
    saved_at: str
    verified_by: str


class ReviseOut(FinalizeOut):
    changed: bool                             # False = tidak ada yang berbeda, tidak dicatat sebagai revisi
    revision: int
    revised_at: str
    revised_by: str | None


class ExamDetailOut(ExamRecordOut):
    patient: PatientOut
    fields: list[FieldOut]
    images: list[ImageOut]
    results: list[CellResultOut]
    conclusion: str
    note: str
    report_id: str | None
    analyzed_at: str
    finalized_at: str
    saved_at: str
    analysis_seconds: float | None
    threshold: int
    model_mode: str | None
    model_accuracy: float | None
    verified_by: str | None
    cells_result: GroupLit | None             # hasil menurut sel saja (abnormal bila minimal 1 sel abnormal)
    editable: bool                            # final dan masih dalam batas waktu perubahan
    editable_until: str                       # label batas waktu perubahan ("-" bila belum final)
    edit_days_left: int | None
    edit_days: int
    revised_at: str
    revised_by: str | None
    revision: int


# ---------- pengaturan & admin ----------

class SettingsOut(Api):
    threshold: int
    threshold_changed_at: str
    versi: int
    normal_types: list[str]
    abnormal_types: list[str]
    min_feedback: int
    edit_days: int = 30                       # hasil final masih bisa diubah dokter selama N hari


class SettingsIn(Api):
    threshold: int = Field(ge=50, le=99)


class CorrectionOut(Api):
    """Sama dengan Correction di src/types.ts, ditambah status tinjauan."""
    id: str
    rm: str
    cell: int
    img: str
    from_type: str = Field(alias="from")
    to: str
    doctor: str
    date: str
    note: str
    use: bool
    doubt: str | None = None
    exam_id: str
    reviewed: bool
    used_in_version: str | None = None


class CorrectionPatch(Api):
    use: bool | None = None
    doubt: str | None = Field(default=None, max_length=300)


class ReviewDecision(Api):
    id: str
    use: bool


class ReviewIn(Api):
    decisions: list[ReviewDecision] = Field(default_factory=list)


class ModelVersionOut(Api):
    """Sama dengan ModelVersion di src/types.ts (+ status Kandidat untuk versi yang belum diputuskan)."""
    version: str
    trained_at: str
    data: str
    accuracy: float
    status: Literal["Kandidat", "Aktif", "Diarsipkan", "Ditolak"]
    model_name: str
    n_test: int | None = None
    correct: int | None = None
    missed: int | None = None
    macro_f1: float | None = None
    threshold_abnormal: float | None = None
    activated_at: str = "-"
    loaded: bool = False


class ActivateIn(Api):
    rollback: bool = False


class UserCreatedOut(Api):
    user: UserOut
    temp_password: str | None = None      # hanya dikirim sekali bila password dibuat server
