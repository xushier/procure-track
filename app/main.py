# -*- coding: utf-8 -*-
"""在途采购管理系统 —— API 与静态页面服务。"""
import datetime
import io
import math
import os
import re
import sqlite3
import tempfile
import uuid
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import (
    Depends,
    FastAPI,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
)
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import db, excel_io, security

APP_VERSION = "1.1.5"
APP_BUILD = "2026-12-03"
BASE_DIR = db.BASE_DIR
STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
CHANGELOG = [
    {
        "version": "1.1.5",
        "date": "2026-12-03",
        "title": "确认操作修复",
        "items": [
            "修复确认弹窗点击“确认”后仍按取消处理的问题，恢复备份、删除等确认操作现在会正常执行",
        ],
    },
    {
        "version": "1.1.4",
        "date": "2026-12-03",
        "title": "恢复逻辑加固",
        "items": [
            "恢复改为整库文件替换，并自动清理旧的 wal/shm 文件",
            "恢复前校验备份中的订单数量，空备份直接拒绝，避免误清空现有数据",
        ],
    },
    {
        "version": "1.1.3",
        "date": "2026-12-03",
        "title": "恢复体验优化",
        "items": [
            "备份恢复完成后显示恢复的订单数量，备份为空时会明确提示",
            "恢复时自动合并 WAL 日志，避免数据滞留在 wal 文件中",
        ],
    },
    {
        "version": "1.1.2",
        "date": "2026-12-03",
        "title": "部署调整",
        "items": [
            "移除内置初始化数据，首次启动数据库为空，可通过备份恢复或 Excel 导入初始化",
        ],
    },
    {
        "version": "1.1.1",
        "date": "2026-12-03",
        "title": "界面细节修复",
        "items": [
            "修复交期止日期面板靠近右侧时被截断的问题，面板自动改为右对齐",
            "下拉选中项增加背景高亮，与悬停状态一致",
            "修复侧边栏折叠后仍显示文字的问题，折叠态仅保留图标",
        ],
    },
    {
        "version": "1.1.0",
        "date": "2026-12-03",
        "title": "交互体验优化",
        "items": [
            "订单表单支持可搜索下拉与自由创建：单据类型、单据编号、供应商、物料编码 / 名称、规格型号",
            "侧边栏支持折叠，并随明暗主题自动切换配色",
            "采购台账新增列显隐设置，支持懒加载（默认）与分页模式切换",
            "全部下拉选择与日期选择升级为自定义组件，支持搜索、键盘操作与日历面板",
        ],
    },
    {
        "version": "1.0.0",
        "date": "2026-12-03",
        "title": "首个正式版本",
        "items": [
            "采购订单台账：筛选、全文搜索、多列排序与分页",
            "Excel 导入（追加 / 覆盖）与当前筛选结果导出",
            "自动计算总价（单价 × 采购数量）与剩余入库数量（采购数量 − 累计入库数量）",
            "交期预警：可配置 N 天，临期与逾期订单整行高亮",
            "回收站：软删除、恢复与彻底删除",
            "多用户与角色权限，管理员可新增、编辑、停用账号",
            "操作日志审计，覆盖登录、数据变更、导入导出与备份恢复",
            "数据库一键备份与恢复",
            "站点名称 / Logo 自定义，明暗模式与多主题色",
            "响应式界面，适配桌面与移动端",
        ],
    }
]

SORT_COLUMNS = {
    "id": "id",
    "doc_type": "doc_type",
    "doc_no": "doc_no",
    "purchase_date": "purchase_date",
    "supplier": "supplier",
    "material_code": "material_code",
    "material_name": "material_name",
    "spec": "spec",
    "quantity": "quantity",
    "delivery_date": "delivery_date",
    "unit_price": "unit_price",
    "total_price": "total_price",
    "inbound_qty": "inbound_qty",
    "remaining_qty": "remaining_qty",
    "created_at": "created_at",
    "updated_at": "updated_at",
}

ORDER_INSERT_SQL = """
INSERT INTO orders (
    doc_type, doc_no, purchase_date, supplier, material_code, material_name, spec,
    quantity, delivery_date, requirement, unit_price, total_price, inbound_qty,
    remaining_qty, pre_delivery, return_date, return_no, updated_delivery,
    created_at, created_by, updated_at, updated_by
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
"""


# ---------------------------------------------------------------------------
# 启动初始化
# ---------------------------------------------------------------------------
def ensure_admin():
    with db.db() as conn:
        count = conn.execute("SELECT COUNT(*) AS c FROM users").fetchone()["c"]
        if count:
            return
        password = os.environ.get("INITIAL_ADMIN_PASSWORD", "admin123")
        conn.execute(
            "INSERT INTO users (username, password_hash, display_name, role, is_active, created_at) "
            "VALUES (?, ?, ?, 'admin', 1, ?)",
            ("admin", security.hash_password(password), "系统管理员", db.now_iso()),
        )
    db.add_log("系统", "系统初始化", "admin", "创建默认管理员账号 admin")


def insert_orders(conn, orders, username):
    timestamp = db.now_iso()
    payload = []
    for order in orders:
        payload.append(
            (
                order.get("doc_type", ""),
                order.get("doc_no", ""),
                order.get("purchase_date"),
                order.get("supplier", ""),
                order.get("material_code", ""),
                order.get("material_name", ""),
                order.get("spec", ""),
                order.get("quantity", 0),
                order.get("delivery_date"),
                order.get("requirement", ""),
                order.get("unit_price"),
                order.get("total_price"),
                order.get("inbound_qty", 0),
                order.get("remaining_qty", 0),
                order.get("pre_delivery", ""),
                order.get("return_date"),
                order.get("return_no", ""),
                order.get("updated_delivery", ""),
                timestamp,
                username,
                timestamp,
                username,
            )
        )
    if payload:
        conn.executemany(ORDER_INSERT_SQL, payload)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    db.init_db()
    ensure_admin()
    yield


app = FastAPI(title="在途采购管理 API", version=APP_VERSION, lifespan=lifespan)


@app.middleware("http")
async def disable_static_cache(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/static/") or request.url.path == "/":
        response.headers["Cache-Control"] = "no-store"
    return response


# ---------------------------------------------------------------------------
# 通用工具
# ---------------------------------------------------------------------------
class LoginIn(BaseModel):
    username: str
    password: str


class PasswordIn(BaseModel):
    old_password: str
    new_password: str


class OrderIn(BaseModel):
    doc_type: str = ""
    doc_no: str = ""
    purchase_date: Optional[str] = None
    supplier: str = ""
    material_code: str = ""
    material_name: str = ""
    spec: str = ""
    quantity: float = 0
    delivery_date: Optional[str] = None
    requirement: str = ""
    unit_price: Optional[float] = None
    inbound_qty: float = 0
    pre_delivery: str = ""
    return_date: Optional[str] = None
    return_no: str = ""
    updated_delivery: str = ""


class UserCreate(BaseModel):
    username: str
    password: str
    display_name: str = ""
    role: str = "user"


class UserUpdate(BaseModel):
    display_name: Optional[str] = None
    role: Optional[str] = None
    is_active: Optional[bool] = None
    password: Optional[str] = None


class SettingsIn(BaseModel):
    site_name: str
    site_subtitle: str = ""
    logo: str = ""
    warning_days: int = 3


def clean_text(value, limit=300):
    return (value or "").strip()[:limit]


def clean_date(value, label):
    if value is None:
        return None
    text = str(value).strip()
    if not text:
        return None
    try:
        return datetime.date.fromisoformat(text).isoformat()
    except ValueError:
        raise HTTPException(status_code=400, detail=f"{label}格式不正确，应为 YYYY-MM-DD")


def normalize_order(payload: OrderIn):
    quantity = float(payload.quantity or 0)
    inbound = float(payload.inbound_qty or 0)
    if not math.isfinite(quantity) or quantity < 0:
        raise HTTPException(status_code=400, detail="采购数量必须为非负数字")
    if not math.isfinite(inbound) or inbound < 0:
        raise HTTPException(status_code=400, detail="累计入库数量必须为非负数字")
    price = payload.unit_price
    if price is not None:
        price = float(price)
        if not math.isfinite(price) or price < 0:
            raise HTTPException(status_code=400, detail="单价必须为非负数字")
    quantity = round(quantity, 4)
    inbound = round(inbound, 4)
    return {
        "doc_type": clean_text(payload.doc_type, 50),
        "doc_no": clean_text(payload.doc_no, 100),
        "purchase_date": clean_date(payload.purchase_date, "采购日期"),
        "supplier": clean_text(payload.supplier, 200),
        "material_code": clean_text(payload.material_code, 100),
        "material_name": clean_text(payload.material_name, 200),
        "spec": clean_text(payload.spec, 200),
        "quantity": quantity,
        "delivery_date": clean_date(payload.delivery_date, "交货日期"),
        "requirement": clean_text(payload.requirement, 1000),
        "unit_price": price,
        "total_price": round(price * quantity, 2) if price is not None else None,
        "inbound_qty": inbound,
        "remaining_qty": round(quantity - inbound, 2),
        "pre_delivery": clean_text(payload.pre_delivery, 100),
        "return_date": clean_date(payload.return_date, "退货日期"),
        "return_no": clean_text(payload.return_no, 100),
        "updated_delivery": clean_text(payload.updated_delivery, 100),
    }


def get_warning_days():
    try:
        days = int(db.get_settings().get("warning_days", "3"))
    except (TypeError, ValueError):
        days = 3
    return min(max(days, 1), 365)


def order_status(order, today, warning_date):
    if float(order["remaining_qty"] or 0) <= 0:
        return "completed"
    delivery = order["delivery_date"]
    if not delivery:
        return "normal"
    if delivery < today:
        return "overdue"
    if delivery <= warning_date:
        return "warning"
    return "normal"


def serialize_order(row, today, warning_date):
    order = dict(row)
    order["status"] = order_status(row, today, warning_date)
    days_left = None
    if row["delivery_date"]:
        try:
            days_left = (
                datetime.date.fromisoformat(row["delivery_date"]) - datetime.date.fromisoformat(today)
            ).days
        except ValueError:
            days_left = None
    order["days_left"] = days_left
    return order


def build_order_filters(q, doc_type, supplier, status, date_from, date_to):
    where = ["deleted_at IS NULL"]
    params = []
    terms = [term for term in re.split(r"\s+", (q or "").strip()) if term][:5]
    for term in terms:
        like = f"%{term}%"
        where.append(
            "(doc_no LIKE ? OR material_code LIKE ? OR material_name LIKE ? OR spec LIKE ? "
            "OR supplier LIKE ? OR requirement LIKE ? OR doc_type LIKE ? OR return_no LIKE ?)"
        )
        params.extend([like] * 8)
    if doc_type:
        where.append("doc_type = ?")
        params.append(doc_type)
    if supplier:
        where.append("supplier = ?")
        params.append(supplier)

    warning_days = get_warning_days()
    today = db.local_today().isoformat()
    warning_date = (db.local_today() + datetime.timedelta(days=warning_days)).isoformat()

    if status == "unfinished":
        where.append("remaining_qty > 0")
    elif status == "completed":
        where.append("remaining_qty <= 0")
    elif status == "overdue":
        where.append(
            "remaining_qty > 0 AND delivery_date IS NOT NULL AND delivery_date <> '' "
            "AND delivery_date < ?"
        )
        params.append(today)
    elif status == "warning":
        where.append(
            "remaining_qty > 0 AND delivery_date IS NOT NULL AND delivery_date <> '' "
            "AND delivery_date >= ? AND delivery_date <= ?"
        )
        params.extend([today, warning_date])
    elif status == "normal":
        where.append(
            "remaining_qty > 0 AND (delivery_date IS NULL OR delivery_date = '' "
            "OR delivery_date > ?)"
        )
        params.append(warning_date)

    for value, clause in (
        (date_from, "delivery_date IS NOT NULL AND delivery_date <> '' AND delivery_date >= ?"),
        (date_to, "delivery_date IS NOT NULL AND delivery_date <> '' AND delivery_date <= ?"),
    ):
        if value:
            try:
                datetime.date.fromisoformat(value)
            except ValueError:
                continue
            where.append(clause)
            params.append(value)

    return " AND ".join(where), params, warning_days, today, warning_date


def fetch_order_stats(conn, where, params, today, warning_date):
    row = conn.execute(
        f"""
        SELECT COUNT(*) AS total,
               SUM(CASE WHEN remaining_qty > 0 THEN 1 ELSE 0 END) AS unfinished,
               SUM(CASE WHEN remaining_qty > 0 AND delivery_date IS NOT NULL
                         AND delivery_date <> '' AND delivery_date < ? THEN 1 ELSE 0 END) AS overdue,
               SUM(CASE WHEN remaining_qty > 0 AND delivery_date IS NOT NULL
                         AND delivery_date <> '' AND delivery_date >= ?
                         AND delivery_date <= ? THEN 1 ELSE 0 END) AS warning,
               SUM(CASE WHEN remaining_qty <= 0 THEN 1 ELSE 0 END) AS completed,
               COALESCE(SUM(total_price), 0) AS amount,
               COALESCE(SUM(quantity), 0) AS quantity
        FROM orders WHERE {where}
        """,
        [today, today, warning_date] + params,
    ).fetchone()
    return {
        "total": int(row["total"] or 0),
        "unfinished": int(row["unfinished"] or 0),
        "overdue": int(row["overdue"] or 0),
        "warning": int(row["warning"] or 0),
        "completed": int(row["completed"] or 0),
        "amount": round(float(row["amount"] or 0), 2),
        "quantity": round(float(row["quantity"] or 0), 2),
    }


def fetch_order_options(conn):
    def values(field, limit=1000):
        return [
            row[field]
            for row in conn.execute(
                f"SELECT DISTINCT {field} FROM orders "
                f"WHERE deleted_at IS NULL AND {field} <> '' "
                f"ORDER BY {field} LIMIT {limit}"
            ).fetchall()
        ]

    return {
        "doc_types": values("doc_type"),
        "doc_nos": values("doc_no"),
        "suppliers": values("supplier"),
        "material_codes": values("material_code"),
        "material_names": values("material_name"),
        "specs": values("spec"),
    }


def public_settings():
    settings = db.get_settings()
    return {
        "site_name": settings.get("site_name", "在途采购管理"),
        "site_subtitle": settings.get("site_subtitle", ""),
        "logo": settings.get("logo", ""),
        "warning_days": get_warning_days(),
    }


def get_order_row(conn, order_id):
    return conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()


def active_admin_count(conn, exclude_id=None):
    if exclude_id is None:
        row = conn.execute(
            "SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND is_active = 1"
        ).fetchone()
    else:
        row = conn.execute(
            "SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND is_active = 1 AND id <> ?",
            (exclude_id,),
        ).fetchone()
    return int(row["c"])


# ---------------------------------------------------------------------------
# 认证
# ---------------------------------------------------------------------------
@app.post("/api/login")
def login(payload: LoginIn, request: Request, response: Response):
    username = (payload.username or "").strip()
    ip = security.client_ip(request)
    with db.db() as conn:
        user = conn.execute(
            "SELECT * FROM users WHERE username = ?", (username,)
        ).fetchone()
    if not user or not security.verify_password(payload.password or "", user["password_hash"]):
        db.add_log(username or "未知", "登录失败", "登录", "用户名或密码错误", ip)
        raise HTTPException(status_code=401, detail="用户名或密码错误")
    if not user["is_active"]:
        db.add_log(username, "登录失败", "登录", "账号已停用", ip)
        raise HTTPException(status_code=403, detail="账号已停用，请联系管理员")

    token = security.create_session(user["id"], ip)
    with db.db() as conn:
        conn.execute(
            "UPDATE users SET last_login_at = ? WHERE id = ?",
            (db.now_iso(), user["id"]),
        )
    db.add_log(username, "登录", "登录", "登录成功", ip)
    response.set_cookie(
        security.SESSION_COOKIE,
        token,
        max_age=security.SESSION_DAYS * 24 * 3600,
        httponly=True,
        samesite="lax",
        path="/",
    )
    return {
        "user": {
            "id": user["id"],
            "username": user["username"],
            "display_name": user["display_name"] or user["username"],
            "role": user["role"],
            "last_login_at": user["last_login_at"],
        }
    }


@app.post("/api/logout")
def logout(request: Request, response: Response):
    token = request.cookies.get(security.SESSION_COOKIE, "")
    user = None
    try:
        user = security.current_user(request)
    except HTTPException:
        pass
    security.delete_session(token)
    response.delete_cookie(security.SESSION_COOKIE, path="/")
    if user:
        db.add_log(user["username"], "退出登录", "登录", "", security.client_ip(request))
    return {"ok": True}


@app.get("/api/me")
def me(user: dict = Depends(security.current_user)):
    return {"user": user}


@app.post("/api/me/password")
def change_password(
    payload: PasswordIn,
    request: Request,
    user: dict = Depends(security.current_user),
):
    if len(payload.new_password or "") < 6:
        raise HTTPException(status_code=400, detail="新密码至少需要 6 位")
    with db.db() as conn:
        row = conn.execute(
            "SELECT password_hash FROM users WHERE id = ?", (user["id"],)
        ).fetchone()
    if not row or not security.verify_password(payload.old_password or "", row["password_hash"]):
        raise HTTPException(status_code=400, detail="原密码不正确")
    with db.db() as conn:
        conn.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (security.hash_password(payload.new_password), user["id"]),
        )
    token = request.cookies.get(security.SESSION_COOKIE, "")
    security.clear_user_sessions(user["id"], keep_token=token)
    db.add_log(user["username"], "修改密码", "账号", "修改了登录密码", security.client_ip(request))
    return {"ok": True}


# ---------------------------------------------------------------------------
# 公共信息
# ---------------------------------------------------------------------------
@app.get("/api/meta")
def meta():
    data = public_settings()
    data.update(
        {
            "version": APP_VERSION,
            "build": APP_BUILD,
            "changelog": CHANGELOG,
            "today": db.local_today().isoformat(),
        }
    )
    return data


# ---------------------------------------------------------------------------
# 订单数据
# ---------------------------------------------------------------------------
@app.get("/api/orders")
def list_orders(
    q: str = "",
    doc_type: str = "",
    supplier: str = "",
    status: str = "",
    date_from: str = "",
    date_to: str = "",
    sort: str = "id",
    order: str = "asc",
    page: int = 1,
    page_size: int = 20,
    user: dict = Depends(security.current_user),
):
    page_size = page_size if page_size in (10, 20, 50, 100, 200) else 20
    page = max(int(page or 1), 1)
    where, params, warning_days, today, warning_date = build_order_filters(
        q, doc_type, supplier, status, date_from, date_to
    )
    column = SORT_COLUMNS.get(sort, "id")
    direction = "DESC" if str(order).lower() == "desc" else "ASC"
    tie = "" if column == "id" else ", id ASC"

    with db.db() as conn:
        total = conn.execute(
            f"SELECT COUNT(*) AS c FROM orders WHERE {where}", params
        ).fetchone()["c"]
        pages = max(1, math.ceil(total / page_size))
        page = min(page, pages)
        rows = conn.execute(
            f"SELECT * FROM orders WHERE {where} ORDER BY {column} {direction}{tie} "
            "LIMIT ? OFFSET ?",
            params + [page_size, (page - 1) * page_size],
        ).fetchall()
        stats = fetch_order_stats(conn, where, params, today, warning_date)
        options = fetch_order_options(conn)

    return {
        "items": [serialize_order(row, today, warning_date) for row in rows],
        "total": int(total),
        "page": page,
        "pages": pages,
        "page_size": page_size,
        "stats": stats,
        "options": options,
        "warning_days": warning_days,
        "today": today,
    }


@app.get("/api/orders/export")
def export_orders(
    request: Request,
    q: str = "",
    doc_type: str = "",
    supplier: str = "",
    status: str = "",
    date_from: str = "",
    date_to: str = "",
    sort: str = "id",
    order: str = "asc",
    user: dict = Depends(security.current_user),
):
    where, params, _days, _today, _warning = build_order_filters(
        q, doc_type, supplier, status, date_from, date_to
    )
    column = SORT_COLUMNS.get(sort, "id")
    direction = "DESC" if str(order).lower() == "desc" else "ASC"
    tie = "" if column == "id" else ", id ASC"
    with db.db() as conn:
        rows = conn.execute(
            f"SELECT * FROM orders WHERE {where} ORDER BY {column} {direction}{tie}",
            params,
        ).fetchall()
    stream = excel_io.build_orders_workbook(rows)
    db.add_log(
        user["username"],
        "导出数据",
        "采购订单",
        f"导出 {len(rows)} 条订单",
        security.client_ip(request),
    )
    filename = f"purchase-orders-{datetime.datetime.now().strftime('%Y%m%d-%H%M%S')}.xlsx"
    return StreamingResponse(
        stream,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.post("/api/orders")
def create_order(
    payload: OrderIn,
    request: Request,
    user: dict = Depends(security.current_user),
):
    data = normalize_order(payload)
    timestamp = db.now_iso()
    with db.LOCK, db.db() as conn:
        cursor = conn.execute(
            """
            INSERT INTO orders (
                doc_type, doc_no, purchase_date, supplier, material_code, material_name, spec,
                quantity, delivery_date, requirement, unit_price, total_price, inbound_qty,
                remaining_qty, pre_delivery, return_date, return_no, updated_delivery,
                created_at, created_by, updated_at, updated_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                data["doc_type"], data["doc_no"], data["purchase_date"], data["supplier"],
                data["material_code"], data["material_name"], data["spec"], data["quantity"],
                data["delivery_date"], data["requirement"], data["unit_price"],
                data["total_price"], data["inbound_qty"], data["remaining_qty"],
                data["pre_delivery"], data["return_date"], data["return_no"],
                data["updated_delivery"], timestamp, user["username"], timestamp,
                user["username"],
            ),
        )
        order_id = cursor.lastrowid
        row = get_order_row(conn, order_id)
    db.add_log(
        user["username"],
        "新增订单",
        data["doc_no"] or data["material_name"] or str(order_id),
        f"{data['material_name']} · 数量 {data['quantity']}",
        security.client_ip(request),
    )
    warning_days = get_warning_days()
    today = db.local_today().isoformat()
    warning_date = (db.local_today() + datetime.timedelta(days=warning_days)).isoformat()
    return {"ok": True, "id": order_id, "order": serialize_order(row, today, warning_date)}


@app.put("/api/orders/{order_id}")
def update_order(
    order_id: int,
    payload: OrderIn,
    request: Request,
    user: dict = Depends(security.current_user),
):
    data = normalize_order(payload)
    with db.LOCK, db.db() as conn:
        row = get_order_row(conn, order_id)
        if not row or row["deleted_at"]:
            raise HTTPException(status_code=404, detail="订单不存在或已删除")
        conn.execute(
            """
            UPDATE orders SET
                doc_type = ?, doc_no = ?, purchase_date = ?, supplier = ?,
                material_code = ?, material_name = ?, spec = ?, quantity = ?,
                delivery_date = ?, requirement = ?, unit_price = ?, total_price = ?,
                inbound_qty = ?, remaining_qty = ?, pre_delivery = ?, return_date = ?,
                return_no = ?, updated_delivery = ?, updated_at = ?, updated_by = ?
            WHERE id = ?
            """,
            (
                data["doc_type"], data["doc_no"], data["purchase_date"], data["supplier"],
                data["material_code"], data["material_name"], data["spec"], data["quantity"],
                data["delivery_date"], data["requirement"], data["unit_price"],
                data["total_price"], data["inbound_qty"], data["remaining_qty"],
                data["pre_delivery"], data["return_date"], data["return_no"],
                data["updated_delivery"], db.now_iso(), user["username"], order_id,
            ),
        )
        row = get_order_row(conn, order_id)
    db.add_log(
        user["username"],
        "修改订单",
        data["doc_no"] or data["material_name"] or str(order_id),
        f"{data['material_name']} · 数量 {data['quantity']}",
        security.client_ip(request),
    )
    warning_days = get_warning_days()
    today = db.local_today().isoformat()
    warning_date = (db.local_today() + datetime.timedelta(days=warning_days)).isoformat()
    return {"ok": True, "order": serialize_order(row, today, warning_date)}


@app.delete("/api/orders/{order_id}")
def delete_order(
    order_id: int,
    request: Request,
    user: dict = Depends(security.current_user),
):
    with db.LOCK, db.db() as conn:
        row = get_order_row(conn, order_id)
        if not row or row["deleted_at"]:
            raise HTTPException(status_code=404, detail="订单不存在或已在回收站")
        conn.execute(
            "UPDATE orders SET deleted_at = ?, deleted_by = ? WHERE id = ?",
            (db.now_iso(), user["username"], order_id),
        )
    db.add_log(
        user["username"],
        "删除订单",
        row["doc_no"] or row["material_name"] or str(order_id),
        f"{row['material_name']} 已移入回收站",
        security.client_ip(request),
    )
    return {"ok": True}


@app.post("/api/orders/{order_id}/restore")
def restore_order(
    order_id: int,
    request: Request,
    user: dict = Depends(security.current_user),
):
    with db.LOCK, db.db() as conn:
        row = get_order_row(conn, order_id)
        if not row:
            raise HTTPException(status_code=404, detail="订单不存在")
        if not row["deleted_at"]:
            return {"ok": True}
        conn.execute(
            "UPDATE orders SET deleted_at = NULL, deleted_by = NULL WHERE id = ?",
            (order_id,),
        )
    db.add_log(
        user["username"],
        "恢复订单",
        row["doc_no"] or row["material_name"] or str(order_id),
        "从回收站恢复",
        security.client_ip(request),
    )
    return {"ok": True}


@app.delete("/api/orders/{order_id}/purge")
def purge_order(
    order_id: int,
    request: Request,
    user: dict = Depends(security.require_admin),
):
    with db.LOCK, db.db() as conn:
        row = get_order_row(conn, order_id)
        if not row or not row["deleted_at"]:
            raise HTTPException(status_code=404, detail="回收站中未找到该订单")
        conn.execute("DELETE FROM orders WHERE id = ?", (order_id,))
    db.add_log(
        user["username"],
        "彻底删除",
        row["doc_no"] or row["material_name"] or str(order_id),
        "从回收站彻底删除订单",
        security.client_ip(request),
    )
    return {"ok": True}


@app.get("/api/trash")
def list_trash(
    q: str = "",
    page: int = 1,
    page_size: int = 20,
    user: dict = Depends(security.current_user),
):
    page_size = page_size if page_size in (10, 20, 50, 100, 200) else 20
    page = max(int(page or 1), 1)
    where = ["deleted_at IS NOT NULL"]
    params = []
    terms = [term for term in re.split(r"\s+", (q or "").strip()) if term][:5]
    for term in terms:
        like = f"%{term}%"
        where.append(
            "(doc_no LIKE ? OR material_code LIKE ? OR material_name LIKE ? OR spec LIKE ? "
            "OR supplier LIKE ? OR requirement LIKE ?)"
        )
        params.extend([like] * 6)
    where_sql = " AND ".join(where)
    with db.db() as conn:
        total = conn.execute(
            f"SELECT COUNT(*) AS c FROM orders WHERE {where_sql}", params
        ).fetchone()["c"]
        pages = max(1, math.ceil(total / page_size))
        page = min(page, pages)
        rows = conn.execute(
            f"SELECT * FROM orders WHERE {where_sql} ORDER BY deleted_at DESC, id DESC "
            "LIMIT ? OFFSET ?",
            params + [page_size, (page - 1) * page_size],
        ).fetchall()
    warning_days = get_warning_days()
    today = db.local_today().isoformat()
    warning_date = (db.local_today() + datetime.timedelta(days=warning_days)).isoformat()
    return {
        "items": [serialize_order(row, today, warning_date) for row in rows],
        "total": int(total),
        "page": page,
        "pages": pages,
        "page_size": page_size,
    }


@app.post("/api/trash/empty")
def empty_trash(
    request: Request,
    user: dict = Depends(security.require_admin),
):
    with db.LOCK, db.db() as conn:
        count = conn.execute(
            "SELECT COUNT(*) AS c FROM orders WHERE deleted_at IS NOT NULL"
        ).fetchone()["c"]
        conn.execute("DELETE FROM orders WHERE deleted_at IS NOT NULL")
    db.add_log(
        user["username"],
        "清空回收站",
        "回收站",
        f"彻底删除 {count} 条订单",
        security.client_ip(request),
    )
    return {"ok": True, "count": count}


@app.post("/api/orders/import")
async def import_orders(
    request: Request,
    file: UploadFile = File(...),
    mode: str = Form("append"),
    user: dict = Depends(security.current_user),
):
    filename = (file.filename or "").lower()
    if not filename.endswith((".xlsx", ".xlsm")):
        raise HTTPException(status_code=400, detail="仅支持 .xlsx / .xlsm 文件")
    if mode == "replace" and user["role"] != "admin":
        raise HTTPException(status_code=403, detail="仅管理员可以执行覆盖导入")
    content = await file.read()
    if len(content) > 20 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="文件大小不能超过 20MB")
    try:
        orders, skipped = excel_io.parse_orders_file(content)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not orders:
        raise HTTPException(status_code=400, detail="未解析到有效订单数据，请检查表头与内容")
    with db.LOCK, db.db() as conn:
        if mode == "replace":
            conn.execute("DELETE FROM orders")
        insert_orders(conn, orders, user["username"])
    db.add_log(
        user["username"],
        "覆盖导入" if mode == "replace" else "导入数据",
        "采购订单",
        f"导入 {len(orders)} 条订单，跳过 {skipped} 行",
        security.client_ip(request),
    )
    return {"ok": True, "imported": len(orders), "skipped": skipped, "mode": mode}


# ---------------------------------------------------------------------------
# 用户管理
# ---------------------------------------------------------------------------
@app.get("/api/users")
def list_users(user: dict = Depends(security.require_admin)):
    with db.db() as conn:
        rows = conn.execute(
            "SELECT id, username, display_name, role, is_active, created_at, last_login_at "
            "FROM users ORDER BY id ASC"
        ).fetchall()
    return {"items": [dict(row) for row in rows]}


@app.post("/api/users")
def create_user(
    payload: UserCreate,
    request: Request,
    user: dict = Depends(security.require_admin),
):
    username = (payload.username or "").strip()
    if not re.fullmatch(r"[\w.@\-\u4e00-\u9fa5]{2,32}", username):
        raise HTTPException(
            status_code=400, detail="用户名需为 2-32 位，可包含中英文、数字、下划线、点、@ 或 -"
        )
    if len(payload.password or "") < 6:
        raise HTTPException(status_code=400, detail="密码至少需要 6 位")
    role = payload.role if payload.role in ("admin", "user") else "user"
    try:
        with db.LOCK, db.db() as conn:
            conn.execute(
                "INSERT INTO users (username, password_hash, display_name, role, is_active, created_at) "
                "VALUES (?, ?, ?, ?, 1, ?)",
                (
                    username,
                    security.hash_password(payload.password),
                    clean_text(payload.display_name, 50) or username,
                    role,
                    db.now_iso(),
                ),
            )
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=400, detail="用户名已存在") from exc
    db.add_log(
        user["username"],
        "新增用户",
        username,
        f"角色：{'管理员' if role == 'admin' else '普通用户'}",
        security.client_ip(request),
    )
    return {"ok": True}


@app.put("/api/users/{user_id}")
def update_user(
    user_id: int,
    payload: UserUpdate,
    request: Request,
    user: dict = Depends(security.require_admin),
):
    with db.LOCK, db.db() as conn:
        target = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if not target:
            raise HTTPException(status_code=404, detail="用户不存在")

        new_role = target["role"]
        new_active = int(target["is_active"])
        if payload.role is not None:
            if payload.role not in ("admin", "user"):
                raise HTTPException(status_code=400, detail="角色不合法")
            new_role = payload.role
        if payload.is_active is not None:
            new_active = 1 if payload.is_active else 0
        if user_id == user["id"] and not new_active:
            raise HTTPException(status_code=400, detail="不能停用当前登录账号")
        was_active_admin = target["role"] == "admin" and int(target["is_active"]) == 1
        loses_admin = new_role != "admin" or not new_active
        if was_active_admin and loses_admin and active_admin_count(conn, user_id) == 0:
            raise HTTPException(status_code=400, detail="系统至少需要保留一名启用状态的管理员")

        display_name = (
            clean_text(payload.display_name, 50)
            if payload.display_name is not None
            else target["display_name"]
        )
        password_hash = target["password_hash"]
        password_changed = False
        if payload.password is not None and payload.password != "":
            if len(payload.password) < 6:
                raise HTTPException(status_code=400, detail="密码至少需要 6 位")
            password_hash = security.hash_password(payload.password)
            password_changed = True

        conn.execute(
            "UPDATE users SET display_name = ?, role = ?, is_active = ?, password_hash = ? "
            "WHERE id = ?",
            (display_name or target["username"], new_role, new_active, password_hash, user_id),
        )
        if password_changed or not new_active:
            conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
    changes = []
    if new_role != target["role"]:
        changes.append(f"角色调整为{'管理员' if new_role == 'admin' else '普通用户'}")
    if new_active != int(target["is_active"]):
        changes.append("启用账号" if new_active else "停用账号")
    if password_changed:
        changes.append("重置密码")
    db.add_log(
        user["username"],
        "编辑用户",
        target["username"],
        "；".join(changes) or "更新账号信息",
        security.client_ip(request),
    )
    return {"ok": True}


@app.delete("/api/users/{user_id}")
def delete_user(
    user_id: int,
    request: Request,
    user: dict = Depends(security.require_admin),
):
    if user_id == user["id"]:
        raise HTTPException(status_code=400, detail="不能删除当前登录账号")
    with db.LOCK, db.db() as conn:
        target = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if not target:
            raise HTTPException(status_code=404, detail="用户不存在")
        if (
            target["role"] == "admin"
            and int(target["is_active"]) == 1
            and active_admin_count(conn, user_id) == 0
        ):
            raise HTTPException(status_code=400, detail="系统至少需要保留一名启用状态的管理员")
        conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
        conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
    db.add_log(
        user["username"],
        "删除用户",
        target["username"],
        "删除账号及其登录会话",
        security.client_ip(request),
    )
    return {"ok": True}


# ---------------------------------------------------------------------------
# 操作日志
# ---------------------------------------------------------------------------
@app.get("/api/logs")
def list_logs(
    q: str = "",
    username: str = "",
    action: str = "",
    page: int = 1,
    page_size: int = 20,
    user: dict = Depends(security.require_admin),
):
    page_size = page_size if page_size in (10, 20, 50, 100, 200) else 20
    page = max(int(page or 1), 1)
    where = ["1 = 1"]
    params = []
    terms = [term for term in re.split(r"\s+", (q or "").strip()) if term][:5]
    for term in terms:
        like = f"%{term}%"
        where.append(
            "(username LIKE ? OR action LIKE ? OR target LIKE ? OR detail LIKE ? OR ip LIKE ?)"
        )
        params.extend([like] * 5)
    if username:
        where.append("username = ?")
        params.append(username)
    if action:
        where.append("action = ?")
        params.append(action)
    where_sql = " AND ".join(where)
    with db.db() as conn:
        total = conn.execute(
            f"SELECT COUNT(*) AS c FROM logs WHERE {where_sql}", params
        ).fetchone()["c"]
        pages = max(1, math.ceil(total / page_size))
        page = min(page, pages)
        rows = conn.execute(
            f"SELECT * FROM logs WHERE {where_sql} ORDER BY id DESC LIMIT ? OFFSET ?",
            params + [page_size, (page - 1) * page_size],
        ).fetchall()
        users = [
            row["username"]
            for row in conn.execute(
                "SELECT DISTINCT username FROM logs ORDER BY username"
            ).fetchall()
        ]
        actions = [
            row["action"]
            for row in conn.execute(
                "SELECT DISTINCT action FROM logs ORDER BY action"
            ).fetchall()
        ]
    return {
        "items": [dict(row) for row in rows],
        "total": int(total),
        "page": page,
        "pages": pages,
        "page_size": page_size,
        "options": {"users": users, "actions": actions},
    }


# ---------------------------------------------------------------------------
# 站点设置与备份
# ---------------------------------------------------------------------------
@app.get("/api/settings")
def get_settings(user: dict = Depends(security.require_admin)):
    settings = db.get_settings()
    with db.db() as conn:
        orders_count = conn.execute(
            "SELECT COUNT(*) AS c FROM orders WHERE deleted_at IS NULL"
        ).fetchone()["c"]
        trash_count = conn.execute(
            "SELECT COUNT(*) AS c FROM orders WHERE deleted_at IS NOT NULL"
        ).fetchone()["c"]
        users_count = conn.execute("SELECT COUNT(*) AS c FROM users").fetchone()["c"]
    return {
        "settings": {
            "site_name": settings.get("site_name", ""),
            "site_subtitle": settings.get("site_subtitle", ""),
            "logo": settings.get("logo", ""),
            "warning_days": get_warning_days(),
        },
        "stats": {
            "orders": int(orders_count),
            "trash": int(trash_count),
            "users": int(users_count),
            "db_size": os.path.getsize(db.DB_PATH) if os.path.exists(db.DB_PATH) else 0,
            "version": APP_VERSION,
        },
    }


@app.put("/api/settings")
def update_settings(
    payload: SettingsIn,
    request: Request,
    user: dict = Depends(security.require_admin),
):
    site_name = clean_text(payload.site_name, 30)
    if not site_name:
        raise HTTPException(status_code=400, detail="站点名称不能为空")
    subtitle = clean_text(payload.site_subtitle, 60)
    logo = payload.logo or ""
    if logo:
        if not re.match(r"^data:image/(png|jpe?g|webp|gif|svg\+xml);base64,", logo):
            raise HTTPException(status_code=400, detail="Logo 格式不支持")
        if len(logo) > 900000:
            raise HTTPException(status_code=400, detail="Logo 文件不能超过约 600KB")
    warning_days = min(max(int(payload.warning_days or 3), 1), 365)
    db.set_settings(
        {
            "site_name": site_name,
            "site_subtitle": subtitle,
            "logo": logo,
            "warning_days": str(warning_days),
        }
    )
    db.add_log(
        user["username"],
        "修改设置",
        "站点设置",
        f"站点名称：{site_name}；预警天数：{warning_days} 天",
        security.client_ip(request),
    )
    return {"ok": True, "settings": public_settings()}


@app.get("/api/backup")
def download_backup(
    request: Request,
    user: dict = Depends(security.require_admin),
):
    temp_path = os.path.join(
        tempfile.gettempdir(), f"qhe-backup-{uuid.uuid4().hex}.db"
    )
    try:
        with db.LOCK:
            source = db.connect()
            target = sqlite3.connect(temp_path)
            try:
                source.backup(target)
            finally:
                target.close()
                source.close()
        with open(temp_path, "rb") as handle:
            content = handle.read()
    finally:
        if os.path.exists(temp_path):
            os.remove(temp_path)
    db.add_log(
        user["username"],
        "下载备份",
        "数据备份",
        f"生成数据库备份（{len(content)} 字节）",
        security.client_ip(request),
    )
    filename = f"qhe-backup-{datetime.datetime.now().strftime('%Y%m%d-%H%M%S')}.db"
    return StreamingResponse(
        io.BytesIO(content),
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.post("/api/backup/restore")
async def restore_backup(
    request: Request,
    file: UploadFile = File(...),
    user: dict = Depends(security.require_admin),
):
    filename = (file.filename or "").lower()
    if not filename.endswith((".db", ".sqlite", ".sqlite3")):
        raise HTTPException(status_code=400, detail="请上传 .db 格式的备份文件")
    content = await file.read()
    if len(content) > 200 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="备份文件不能超过 200MB")
    temp_path = os.path.join(
        tempfile.gettempdir(), f"qhe-restore-{uuid.uuid4().hex}.db"
    )
    with open(temp_path, "wb") as handle:
        handle.write(content)
    try:
        try:
            probe = sqlite3.connect(temp_path)
            tables = {
                row[0]
                for row in probe.execute(
                    "SELECT name FROM sqlite_master WHERE type = 'table'"
                ).fetchall()
            }
            source_orders = (
                probe.execute("SELECT COUNT(*) FROM orders").fetchone()[0]
                if "orders" in tables
                else 0
            )
            probe.close()
        except sqlite3.DatabaseError as exc:
            raise HTTPException(status_code=400, detail="备份文件不是有效的 SQLite 数据库") from exc
        required = {"users", "orders", "settings", "logs", "sessions"}
        if not required.issubset(tables):
            raise HTTPException(status_code=400, detail="备份文件结构不完整，无法恢复")
        if not source_orders:
            raise HTTPException(
                status_code=400,
                detail=(
                    "备份文件中没有订单数据，恢复已取消。"
                    "请在源库停止服务后再复制数据库，或使用源系统的“下载备份”功能生成完整备份"
                ),
            )

        # 直接用上传文件替换数据库，同时清理旧的 wal/shm，
        # 避免备份数据被旧日志覆盖或滞留在 wal 中。
        with db.LOCK:
            for suffix in ("", "-wal", "-shm"):
                path = db.DB_PATH + suffix
                if os.path.exists(path):
                    os.remove(path)
            with open(db.DB_PATH, "wb") as handle:
                handle.write(content)
            target = db.connect()
            try:
                target.execute("PRAGMA wal_checkpoint(TRUNCATE)")
                order_count = target.execute("SELECT COUNT(*) AS c FROM orders").fetchone()["c"]
            finally:
                target.close()
        db.init_db()
        db.add_log(
            user["username"],
            "恢复备份",
            "数据备份",
            f"使用上传的数据库文件恢复系统数据，共 {order_count} 条订单",
            security.client_ip(request),
        )
    finally:
        if os.path.exists(temp_path):
            os.remove(temp_path)
    message = f"数据恢复成功，共 {order_count} 条订单，请重新登录"
    return {"ok": True, "message": message, "orders": order_count}


# ---------------------------------------------------------------------------
# 静态页面
# ---------------------------------------------------------------------------
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
def index_page():
    return FileResponse(os.path.join(STATIC_DIR, "index.html"))
