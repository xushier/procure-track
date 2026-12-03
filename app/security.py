# -*- coding: utf-8 -*-
"""认证与密码安全：PBKDF2 哈希、会话 Cookie、权限依赖。"""
import datetime
import hashlib
import hmac
import secrets

from fastapi import Depends, HTTPException, Request

from . import db

SESSION_COOKIE = "qhe_session"
SESSION_DAYS = 7
ITERATIONS = 260000


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), bytes.fromhex(salt), ITERATIONS
    )
    return f"pbkdf2_sha256${ITERATIONS}${salt}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algorithm, iterations, salt, expected = stored.split("$", 3)
        if algorithm != "pbkdf2_sha256":
            return False
        digest = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), bytes.fromhex(salt), int(iterations)
        )
        return hmac.compare_digest(digest.hex(), expected)
    except Exception:
        return False


def create_session(user_id: int, ip: str = "") -> str:
    token = secrets.token_urlsafe(32)
    expires_at = int(
        (datetime.datetime.now() + datetime.timedelta(days=SESSION_DAYS)).timestamp()
    )
    with db.db() as conn:
        conn.execute(
            "INSERT INTO sessions (token, user_id, created_at, expires_at, ip) "
            "VALUES (?, ?, ?, ?, ?)",
            (token, user_id, db.now_iso(), expires_at, ip or ""),
        )
    return token


def delete_session(token: str):
    if not token:
        return
    with db.db() as conn:
        conn.execute("DELETE FROM sessions WHERE token = ?", (token,))


def clear_user_sessions(user_id: int, keep_token: str = ""):
    with db.db() as conn:
        if keep_token:
            conn.execute(
                "DELETE FROM sessions WHERE user_id = ? AND token <> ?",
                (user_id, keep_token),
            )
        else:
            conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))


def current_user(request: Request) -> dict:
    token = request.cookies.get(SESSION_COOKIE, "")
    if not token:
        raise HTTPException(status_code=401, detail="请先登录")
    with db.db() as conn:
        row = conn.execute(
            "SELECT u.id, u.username, u.display_name, u.role, u.is_active, u.created_at, "
            "u.last_login_at, s.expires_at "
            "FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?",
            (token,),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=401, detail="登录状态已失效，请重新登录")
    if int(row["expires_at"]) < int(datetime.datetime.now().timestamp()):
        delete_session(token)
        raise HTTPException(status_code=401, detail="登录已过期，请重新登录")
    if not row["is_active"]:
        raise HTTPException(status_code=401, detail="账号已停用，请联系管理员")
    return {
        "id": row["id"],
        "username": row["username"],
        "display_name": row["display_name"] or row["username"],
        "role": row["role"],
        "created_at": row["created_at"],
        "last_login_at": row["last_login_at"],
    }


def require_admin(user: dict = Depends(current_user)) -> dict:
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="需要管理员权限")
    return user


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else ""
