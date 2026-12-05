"""Aplikasi FastAPI PapScan.

Jalankan: `python run.py` (atau `uvicorn app.main:app`). Dokumentasi API interaktif: /api/docs
Bila folder ../dist (hasil `npm run build`) ada, frontend ikut disajikan dari server ini (satu alamat, tanpa CORS).
"""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import get_settings
from .db import create_tables, init_engine, new_session
from .ml.registry import ModelManager
from .routers import admin, auth, exams, files, meta, patients, review
from .security import COOKIE_NAME

log = logging.getLogger("papscan")
UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}


@asynccontextmanager
async def lifespan(app: FastAPI):
    s = get_settings()
    s.data_dir.mkdir(parents=True, exist_ok=True)
    s.model_dir.mkdir(parents=True, exist_ok=True)
    init_engine(s.database_url)
    create_tables()
    models = ModelManager(s)
    with new_session() as db:
        models.sync(db)
        models.load_active(db)
    app.state.models = models
    info = models.info()
    if info["mode"] == "model":
        log.info("model aktif: %s (%s)", info["version"], info.get("name"))
    elif info["mode"] == "demo":
        log.warning("MODE DEMO: belum ada model asli, hasil analisis acak.")
    else:
        log.warning("belum ada model: analisis akan ditolak (503). %s", info.get("error") or "")
    yield


def _validation_message(errors: list[dict]) -> str:
    if not errors:
        return "Data yang dikirim tidak valid."
    first = errors[0]
    loc = ".".join(str(x) for x in first.get("loc", ()) if x not in ("body", "query", "path"))
    return f"Data tidak valid pada '{loc}': {first.get('msg', '')}" if loc else f"Data tidak valid: {first.get('msg', '')}"


def create_app() -> FastAPI:
    s = get_settings()
    app = FastAPI(title="PapScan API", version="1.0.0", lifespan=lifespan, docs_url="/api/docs",
                  openapi_url="/api/openapi.json", redoc_url=None,
                  description="Backend analisis sel pap smear (PapScan). Semua endpoint butuh login kecuali "
                              "/api/health dan /api/auth/login.")

    app.add_middleware(CORSMiddleware, allow_origins=list(s.cors_origins), allow_credentials=True,
                       allow_methods=["*"], allow_headers=["*"])

    @app.middleware("http")
    async def guard(request: Request, call_next):  # noqa: ANN001, ANN202
        # Lapisan tambahan anti-CSRF: permintaan pengubah data yang memakai cookie harus datang dari
        # alamat frontend sendiri. (Cookie juga SameSite=Lax, jadi situs lain tidak bisa mengirimnya.)
        if (request.method in UNSAFE and request.url.path.startswith("/api/") and COOKIE_NAME in request.cookies
                and not request.headers.get("authorization", "").lower().startswith("bearer ")):
            origin = request.headers.get("origin") or request.headers.get("referer")
            if origin:
                o = urlsplit(origin)
                if o.netloc != request.headers.get("host", "") and f"{o.scheme}://{o.netloc}" not in s.cors_origins:
                    return JSONResponse({"detail": "Permintaan ditolak: asal halaman tidak dikenal."}, status_code=403)
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "same-origin")
        response.headers.setdefault("X-Frame-Options", "DENY")
        if request.url.path.startswith("/api/") and "cache-control" not in response.headers:
            response.headers["Cache-Control"] = "no-store"     # data pasien jangan disimpan cache browser
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_error(_request: Request, exc: RequestValidationError):  # noqa: ANN202
        errors = [{"loc": [str(x) for x in e.get("loc", ())], "msg": str(e.get("msg", "")), "type": e.get("type")}
                  for e in exc.errors()]
        return JSONResponse({"detail": _validation_message(errors), "errors": errors}, status_code=422)

    for r in (auth, patients, exams, review, admin, files, meta):
        app.include_router(r.router)

    if s.frontend_dist is not None:
        dist = s.frontend_dist.resolve()
        if (dist / "assets").is_dir():
            app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

        @app.get("/{path:path}", include_in_schema=False)
        def spa(path: str):  # noqa: ANN202
            if path.startswith("api/") or path == "api":
                raise HTTPException(404, "Endpoint tidak ditemukan.")
            f = (dist / path).resolve()
            if path and dist in f.parents and f.is_file():
                return FileResponse(f)
            return FileResponse(dist / "index.html", headers={"Cache-Control": "no-cache"})

    return app


app = create_app()
