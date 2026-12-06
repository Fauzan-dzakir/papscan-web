"""Isi awal database.

    python tools/seed.py admin --username andi.saputra --name "Andi Saputra"
        Buat akun admin pertama (password diminta lewat terminal, tidak tampil di layar).

    python tools/seed.py demo
        Akun & pasien contoh untuk mencoba web (password semua akun: papscan1).
        Hanya untuk komputer pengembangan, JANGAN dipakai di server klinik.
"""
from __future__ import annotations

import argparse
import getpass
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import get_settings  # noqa: E402
from app.db import create_tables, init_engine, new_session  # noqa: E402
from app.models import Patient, User  # noqa: E402
from app.security import hash_password, password_problem  # noqa: E402

DEMO_PASSWORD = "papscan1"
DEMO_USERS = [   # sama dengan akun contoh di frontend (Login.tsx)
    ("dr. Rina Lestari", "rina.lestari", "dokter", "3321 0987 6543 2101"),
    ("dr. Bayu Wicaksono", "bayu.w", "dokter", None),
    ("Sari Wulandari", "sari.w", "analis", None),          # analis lab: menyiapkan pemeriksaan
    ("dr. Hadi Pranoto", "hadi.p", "kepala", None),        # kepala klinik: hanya membaca
    ("Andi Saputra", "andi.saputra", "admin", None),
]
DEMO_PATIENTS = [
    ("Siti Aminah", date(1988, 3, 12), "0812-3456-7801", "Jl. Kenanga 12, Surabaya", "Pil KB"),
    ("Dewi Kartika", date(1992, 7, 4), "0813-2233-4455", "Jl. Melati 3, Sidoarjo", "Tidak memakai"),
    ("Ayu Pratiwi", date(1985, 11, 23), "0857-1122-3344", "Jl. Mawar 8, Surabaya", "IUD"),
]


def open_db():
    s = get_settings()
    s.data_dir.mkdir(parents=True, exist_ok=True)
    init_engine(s.database_url)
    create_tables()
    return new_session()


def cmd_admin(args: argparse.Namespace) -> None:
    with open_db() as db:
        if db.query(User).filter(User.username == args.username).first():
            sys.exit(f"Nama pengguna {args.username} sudah ada.")
        pw = getpass.getpass("Password admin baru: ")
        if pw != getpass.getpass("Ulangi password: "):
            sys.exit("Password tidak sama.")
        problem = password_problem(pw)
        if problem:
            sys.exit(problem)
        db.add(User(name=args.name, username=args.username, role="admin", password_hash=hash_password(pw)))
        db.commit()
        print(f"Admin {args.username} dibuat. Login di web lalu tambahkan akun dokter dari menu Pengguna.")


def cmd_demo(_args: argparse.Namespace) -> None:
    with open_db() as db:
        made = []
        for name, username, role, str_no in DEMO_USERS:
            if not db.query(User).filter(User.username == username).first():
                db.add(User(name=name, username=username, role=role, str_number=str_no,
                            password_hash=hash_password(DEMO_PASSWORD)))
                made.append(username)
        if db.query(Patient).count() == 0:
            for seq, (name, born, phone, addr, kb) in enumerate(DEMO_PATIENTS, start=1):
                db.add(Patient(id=f"RM-{seq:05d}", seq=seq, name=name, birth_date=born, phone=phone, address=addr,
                               contraception=kb))
        db.commit()
        print("Akun contoh:", ", ".join(made) if made else "(sudah ada)")
        print(f"Password semua akun contoh: {DEMO_PASSWORD}  (ganti sebelum dipakai sungguhan)")


def main() -> None:
    ap = argparse.ArgumentParser(description="Isi awal database PapScan")
    sub = ap.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("admin", help="buat akun admin pertama")
    a.add_argument("--username", required=True)
    a.add_argument("--name", required=True)
    a.set_defaults(func=cmd_admin)
    d = sub.add_parser("demo", help="akun & pasien contoh (pengembangan)")
    d.set_defaults(func=cmd_demo)
    args = ap.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
