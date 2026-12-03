# -*- coding: utf-8 -*-
"""数据库访问层：SQLite 连接、建表、系统设置与操作日志。"""
import datetime
import os
import sqlite3
import threading
from contextlib import contextmanager

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.environ.get("DATA_DIR") or os.path.join(BASE_DIR, "data")
os.makedirs(DATA_DIR, exist_ok=True)
DB_PATH = os.path.join(DATA_DIR, "qhe.db")

TZ = datetime.timezone(datetime.timedelta(hours=8))
LOCK = threading.RLock()

DEFAULT_SETTINGS = {
    "site_name": "在途采购管理",
    "site_subtitle": "采购订单 · 在途跟踪",
    "logo": "",
    "warning_days": "3",
    "initialized": "0",
}


def local_today():
    return datetime.datetime.now(TZ).date()


def now_iso():
    return datetime.datetime.now(TZ).strftime("%Y-%m-%d %H:%M:%S")


SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'user',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    ip TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    doc_type TEXT NOT NULL DEFAULT '',
    doc_no TEXT NOT NULL DEFAULT '',
    purchase_date TEXT,
    supplier TEXT NOT NULL DEFAULT '',
    material_code TEXT NOT NULL DEFAULT '',
    material_name TEXT NOT NULL DEFAULT '',
    spec TEXT NOT NULL DEFAULT '',
    quantity REAL NOT NULL DEFAULT 0,
    delivery_date TEXT,
    requirement TEXT NOT NULL DEFAULT '',
    unit_price REAL,
    total_price REAL,
    inbound_qty REAL NOT NULL DEFAULT 0,
    remaining_qty REAL NOT NULL DEFAULT 0,
    pre_delivery TEXT NOT NULL DEFAULT '',
    return_date TEXT,
    return_no TEXT NOT NULL DEFAULT '',
    updated_delivery TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    created_by TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    updated_by TEXT NOT NULL DEFAULT '',
    deleted_at TEXT,
    deleted_by TEXT
);

CREATE TABLE IF NOT EXISTS logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    username TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL DEFAULT '',
    target TEXT NOT NULL DEFAULT '',
    detail TEXT NOT NULL DEFAULT '',
    ip TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_orders_deleted ON orders(deleted_at);
CREATE INDEX IF NOT EXISTS idx_orders_delivery ON orders(delivery_date);
CREATE INDEX IF NOT EXISTS idx_orders_doc_no ON orders(doc_no);
CREATE INDEX IF NOT EXISTS idx_logs_at ON logs(at);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
"""


def connect():
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    return conn


@contextmanager
def db():
    conn = connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db():
    with LOCK, db() as conn:
        conn.executescript(SCHEMA)
        for key, value in DEFAULT_SETTINGS.items():
            conn.execute(
                "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
                (key, value),
            )
        # 清理过期会话
        conn.execute(
            "DELETE FROM sessions WHERE expires_at < ?",
            (int(datetime.datetime.now().timestamp()),),
        )


def get_setting(key, default=""):
    with db() as conn:
        row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
        return row["value"] if row else default


def get_settings():
    with db() as conn:
        rows = conn.execute("SELECT key, value FROM settings").fetchall()
    data = dict(DEFAULT_SETTINGS)
    data.update({r["key"]: r["value"] for r in rows})
    return data


def set_settings(values):
    with LOCK, db() as conn:
        for key, value in values.items():
            conn.execute(
                "INSERT INTO settings (key, value) VALUES (?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (key, str(value)),
            )


def add_log(username, action, target="", detail="", ip=""):
    try:
        with db() as conn:
            conn.execute(
                "INSERT INTO logs (at, username, action, target, detail, ip) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (now_iso(), username or "", action or "", (target or "")[:300],
                 (detail or "")[:1000], ip or ""),
            )
    except Exception:
        # 日志失败不影响主流程
        pass
