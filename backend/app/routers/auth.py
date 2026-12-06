"""Login, logout, profil sendiri, ganti kata sandi."""
from __future__ import annotations

import math

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..models import User
from ..schemas import LoginIn, LoginOut, PasswordIn, ProfileIn, UserOut
from ..security import (COOKIE_NAME, create_session, delete_other_sessions, delete_session, get_current_user,
                        hash_password, login_limiter, password_problem, token_from_request, verify_password)
from ..services import audit, user_out

router = APIRouter(prefix="/api/auth", tags=["akun"])


@router.post("/login", response_model=LoginOut, response_model_exclude_none=True)
def login(body: LoginIn, response: Response, db: Session = Depends(get_db)):
    key = body.username.strip().lower()
    wait = login_limiter.check(key)
    if wait:
        raise HTTPException(429, f"Terlalu banyak percobaan masuk. Coba lagi dalam {math.ceil(wait / 60)} menit.")
    user = db.query(User).filter(func.lower(User.username) == key).first()
    if user is None or not verify_password(body.password, user.password_hash):
        login_limiter.fail(key)
        raise HTTPException(401, "Nama pengguna atau kata sandi salah.")
    if not user.active:
        raise HTTPException(403, "Akun dinonaktifkan. Hubungi admin.")
    if body.role and body.role != user.role:
        raise HTTPException(403, f"Akun ini terdaftar sebagai {user.role}. Pilih peran {user.role.capitalize()} untuk masuk.")
    login_limiter.success(key)
    token, age = create_session(db, user, body.remember)
    response.set_cookie(COOKIE_NAME, token, max_age=age if body.remember else None, httponly=True, samesite="lax",
                        secure=get_settings().cookie_secure, path="/")
    audit(db, user, "login")
    db.commit()
    return LoginOut(user=user_out(user), expires_in=age, token=token if body.want_token else None)


@router.post("/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    token = token_from_request(request)
    if token:
        delete_session(db, token)
    response.delete_cookie(COOKIE_NAME, path="/")
    return {"ok": True}


@router.get("/me", response_model=UserOut, response_model_exclude_none=True)
def me(user: User = Depends(get_current_user)):
    return user_out(user)


@router.patch("/me", response_model=UserOut, response_model_exclude_none=True)
def update_me(body: ProfileIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    data = body.model_dump(exclude_unset=True)
    if "username" in data and data["username"].lower() != user.username.lower():
        taken = db.query(User).filter(func.lower(User.username) == data["username"].lower()).first()
        if taken:
            raise HTTPException(409, "Nama pengguna sudah dipakai.")
        user.username = data["username"]
    if data.get("name"):
        user.name = data["name"].strip()
    if "str_number" in data:
        user.str_number = (data["str_number"] or "").strip() or None
    audit(db, user, "ubah_profil", "user", user.id)
    db.commit()
    return user_out(user)


@router.post("/password")
def change_password(body: PasswordIn, request: Request, user: User = Depends(get_current_user),
                    db: Session = Depends(get_db)):
    if not verify_password(body.old, user.password_hash):
        raise HTTPException(400, "Password lama salah.")
    problem = password_problem(body.new)
    if problem:
        raise HTTPException(400, problem)
    user.password_hash = hash_password(body.new)
    user.must_change_password = False
    delete_other_sessions(db, user, token_from_request(request))    # keluarkan sesi di perangkat lain
    audit(db, user, "ganti_password", "user", user.id)
    db.commit()
    return {"ok": True}
