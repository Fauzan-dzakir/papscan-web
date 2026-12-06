"""Login, sesi, dan hak akses per peran.

- Kata sandi disimpan sebagai hash PBKDF2-SHA256 (600.000 iterasi, bawaan Python, tanpa paket tambahan).
- Setelah login, browser menerima cookie HttpOnly `papscan_session` (tidak bisa dibaca JavaScript,
  ikut terkirim otomatis termasuk saat memuat <img>). Klien lain (skrip, Swagger) boleh memakai
  header `Authorization: Bearer <token>`.
- Di database hanya disimpan hash token, jadi bocornya database tidak membocorkan sesi aktif.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import threading
import time
from datetime import timedelta

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from .config import get_settings
from .db import get_db
from .models import SessionToken, User, utcnow

COOKIE_NAME = "papscan_session"


# ---------- kata sandi ----------

def hash_password(password: str) -> str:
    iterations = get_settings().pbkdf2_iterations
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return "pbkdf2_sha256${}${}${}".format(
        iterations, base64.b64encode(salt).decode(), base64.b64encode(digest).decode())


def verify_password(password: str, stored: str) -> bool:
    try:
        algo, iterations, salt_b64, digest_b64 = stored.split("$")
        if algo != "pbkdf2_sha256":
            return False
        digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"),
                                     base64.b64decode(salt_b64), int(iterations))
        return hmac.compare_digest(digest, base64.b64decode(digest_b64))
    except (ValueError, TypeError):
        return False


def password_problem(password: str) -> str | None:
    if len(password) < 8:
        return "Kata sandi minimal 8 karakter."
    return None


# ---------- sesi ----------

def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_session(db: Session, user: User, remember: bool = False) -> tuple[str, int]:
    """Buat sesi baru. Mengembalikan (token, umur dalam detik)."""
    s = get_settings()
    age = timedelta(days=s.remember_days) if remember else timedelta(hours=s.session_hours)
    token = secrets.token_urlsafe(32)
    now = utcnow()
    db.query(SessionToken).filter(SessionToken.expires_at < now).delete()   # bersihkan sesi kedaluwarsa
    db.add(SessionToken(token_hash=_hash_token(token), user_id=user.id, created_at=now, expires_at=now + age))
    user.last_login_at = now
    db.commit()
    return token, int(age.total_seconds())


def delete_session(db: Session, token: str) -> None:
    db.query(SessionToken).filter(SessionToken.token_hash == _hash_token(token)).delete()
    db.commit()


def delete_other_sessions(db: Session, user: User, keep_token: str | None) -> None:
    """Keluarkan semua sesi pengguna kecuali sesi `keep_token` (dipakai setelah ganti kata sandi)."""
    q = db.query(SessionToken).filter(SessionToken.user_id == user.id)
    if keep_token:
        q = q.filter(SessionToken.token_hash != _hash_token(keep_token))
    q.delete(synchronize_session=False)


def token_from_request(request: Request) -> str | None:
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        return auth[7:].strip() or None
    return request.cookies.get(COOKIE_NAME)


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = token_from_request(request)
    if not token:
        raise HTTPException(401, "Silakan masuk terlebih dahulu.")
    sess = db.get(SessionToken, _hash_token(token))
    if sess is None or sess.expires_at < utcnow():
        raise HTTPException(401, "Sesi berakhir. Silakan masuk lagi.")
    if not sess.user.active:
        raise HTTPException(403, "Akun dinonaktifkan. Hubungi admin.")
    return sess.user


def require_role(*roles: str):
    def checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(403, "Anda tidak punya akses ke fitur ini.")
        return user
    return checker


ROLES = ("dokter", "analis", "kepala", "admin")
require_dokter = require_role("dokter")                      # verifikasi: evaluasi sel, finalisasi, antrean review
require_periksa = require_role("dokter", "analis")           # daftarkan pasien, upload, pilih sel, analisis
require_klinik = require_role("dokter", "analis", "kepala")  # baca data pasien & pemeriksaan
require_admin = require_role("admin")
require_any = require_role(*ROLES)


# ---------- batas percobaan login ----------

class LoginLimiter:
    """Kunci sementara setelah beberapa kali salah kata sandi (per nama pengguna)."""

    def __init__(self, max_fail: int = 5, window_s: int = 600, lock_s: int = 300):
        self.max_fail, self.window_s, self.lock_s = max_fail, window_s, lock_s
        self._fails: dict[str, list[float]] = {}
        self._locked: dict[str, float] = {}
        self._lock = threading.Lock()

    def check(self, key: str) -> int:
        """0 bila boleh mencoba, atau sisa detik terkunci."""
        with self._lock:
            until = self._locked.get(key, 0)
            return max(0, int(until - time.time()))

    def fail(self, key: str) -> None:
        now = time.time()
        with self._lock:
            hist = [t for t in self._fails.get(key, []) if now - t < self.window_s] + [now]
            self._fails[key] = hist
            if len(hist) >= self.max_fail:
                self._locked[key] = now + self.lock_s
                self._fails[key] = []

    def success(self, key: str) -> None:
        with self._lock:
            self._fails.pop(key, None)
            self._locked.pop(key, None)


login_limiter = LoginLimiter()
