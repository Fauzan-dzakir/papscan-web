"""Jalankan server PapScan.

    python run.py                 # hanya komputer ini (http://localhost:8000)
    python run.py --host 0.0.0.0  # bisa dibuka komputer lain di jaringan klinik
    python run.py --reload        # restart otomatis saat kode diubah (pengembangan)
"""
from __future__ import annotations

import argparse
import logging
from pathlib import Path

import uvicorn


def main() -> None:
    ap = argparse.ArgumentParser(description="Server backend PapScan")
    ap.add_argument("--host", default="127.0.0.1", help="0.0.0.0 = terima koneksi dari jaringan klinik")
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--reload", action="store_true", help="restart otomatis saat kode berubah")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    shown = "localhost" if args.host in ("127.0.0.1", "0.0.0.0") else args.host
    print(f"PapScan API berjalan di http://{shown}:{args.port}  (dokumentasi: http://{shown}:{args.port}/api/docs)")
    uvicorn.run("app.main:app", host=args.host, port=args.port, reload=args.reload,
                app_dir=str(Path(__file__).resolve().parent), log_level="info")


if __name__ == "__main__":
    main()
