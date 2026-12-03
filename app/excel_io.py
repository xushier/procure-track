# -*- coding: utf-8 -*-
"""Excel 导入解析与导出生成。"""
import datetime
import io
import re

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.utils.datetime import from_excel

FIELD_HEADERS = [
    ("doc_type", "单据类型"),
    ("doc_no", "单据编号"),
    ("purchase_date", "采购日期"),
    ("supplier", "供应商"),
    ("material_code", "物料编码"),
    ("material_name", "物料名称"),
    ("spec", "规格型号"),
    ("quantity", "采购数量"),
    ("delivery_date", "交货日期"),
    ("requirement", "客户需求"),
    ("unit_price", "单价"),
    ("total_price", "总价"),
    ("inbound_qty", "累计入库数量"),
    ("remaining_qty", "剩余入库数量"),
    ("pre_delivery", "预交期"),
    ("return_date", "退货日期"),
    ("return_no", "退补单号"),
    ("updated_delivery", "更新交期"),
]

EXPORT_KEYS = [key for key, _ in FIELD_HEADERS]
EXPORT_HEADERS = [header for _, header in FIELD_HEADERS]

HEADER_ALIASES = {header: key for key, header in FIELD_HEADERS}
HEADER_ALIASES["备注"] = "requirement"

DATE_FIELDS = {"purchase_date", "delivery_date", "return_date"}

COLUMN_WIDTHS = [16, 19, 12, 30, 20, 26, 26, 10, 12, 32, 10, 12, 13, 13, 14, 12, 16, 14]

HEADER_FILL = PatternFill("solid", fgColor="1F2937")
HEADER_FONT = Font(color="FFFFFF", bold=True, size=11)
THIN = Side(style="thin", color="D9E1EC")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)


def _text(value):
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value).strip()


def parse_number(value):
    """解析数字，支持 Excel 中形如 =100+1596+1304 的简易公式。"""
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    text = _text(value)
    if not text:
        return None
    if text.startswith("="):
        expression = text[1:]
        if re.fullmatch(r"[0-9+\-*/().\s]+", expression):
            try:
                return float(eval(expression, {"__builtins__": {}}, {}))  # noqa: S307
            except Exception:
                return None
        return None
    cleaned = text.replace(",", "").replace("，", "").replace(" ", "")
    try:
        return float(cleaned)
    except ValueError:
        match = re.search(r"-?\d+(?:\.\d+)?", cleaned)
        return float(match.group()) if match else None


def parse_date(value):
    """解析日期，返回 YYYY-MM-DD；无法识别时返回 None。"""
    if value is None or value == "":
        return None
    if isinstance(value, datetime.datetime):
        return value.date().isoformat()
    if isinstance(value, datetime.date):
        return value.isoformat()
    if isinstance(value, (int, float)):
        try:
            if 20000 <= float(value) <= 80000:
                return from_excel(value).date().isoformat()
        except Exception:
            return None
        return None
    text = _text(value)
    if not text:
        return None
    text = text.split("T")[0].split(" ")[0]
    text = text.replace("年", "-").replace("月", "-").replace("日", "")
    text = text.replace("/", "-").replace(".", "-")
    text = re.sub(r"\s+", "", text)
    match = re.match(r"^(\d{4})-(\d{1,2})-(\d{1,2})$", text)
    if match:
        try:
            return datetime.date(
                int(match.group(1)), int(match.group(2)), int(match.group(3))
            ).isoformat()
        except ValueError:
            return None
    match = re.match(r"^(\d{4})(\d{2})(\d{2})$", text)
    if match:
        try:
            return datetime.date(
                int(match.group(1)), int(match.group(2)), int(match.group(3))
            ).isoformat()
        except ValueError:
            return None
    return None


def parse_text_or_date(value):
    """用于预交期、更新交期等列：日期转标准格式，其他文本原样保留。"""
    if value is None or value == "":
        return ""
    if isinstance(value, (datetime.datetime, datetime.date)):
        return parse_date(value) or ""
    if isinstance(value, int) and not isinstance(value, bool):
        parsed = parse_date(value)
        if parsed:
            return parsed
    if isinstance(value, float) and value.is_integer():
        parsed = parse_date(int(value))
        if parsed:
            return parsed
    return _text(value)


def parse_orders_file(data: bytes):
    """解析 Excel 首个工作表，返回 (订单字典列表, 跳过行数)。"""
    try:
        workbook = load_workbook(io.BytesIO(data), data_only=False, read_only=True)
    except Exception as exc:
        raise ValueError("无法读取 Excel 文件，请确认文件格式为 .xlsx") from exc

    try:
        if not workbook.worksheets:
            raise ValueError("Excel 中没有工作表")
        sheet = workbook.worksheets[0]
        rows = sheet.iter_rows(values_only=True)
        header_row = next(rows, None)
        if header_row is None:
            raise ValueError("Excel 内容为空")

        index = {}
        for position, header in enumerate(header_row):
            name = _text(header).replace("\n", "").replace(" ", "")
            key = HEADER_ALIASES.get(name)
            if key and key not in index:
                index[key] = position

        if not ({"doc_no", "material_code", "material_name"} & set(index)):
            raise ValueError(
                "未识别到有效表头，请确保包含“单据编号/物料编码/物料名称”等列"
            )

        orders = []
        skipped = 0
        for row in rows:
            if row is None:
                skipped += 1
                continue

            def value(key):
                position = index.get(key)
                if position is None or position >= len(row):
                    return None
                return row[position]

            doc_no = _text(value("doc_no"))
            material_code = _text(value("material_code"))
            material_name = _text(value("material_name"))
            if not (doc_no or material_code or material_name):
                skipped += 1
                continue

            quantity = parse_number(value("quantity")) or 0.0
            inbound = parse_number(value("inbound_qty")) or 0.0
            unit_price = parse_number(value("unit_price"))
            total_price = round(unit_price * quantity, 2) if unit_price is not None else None
            remaining = round(quantity - inbound, 2)

            orders.append(
                {
                    "doc_type": _text(value("doc_type")),
                    "doc_no": doc_no,
                    "purchase_date": parse_date(value("purchase_date")),
                    "supplier": _text(value("supplier")),
                    "material_code": material_code,
                    "material_name": material_name,
                    "spec": _text(value("spec")),
                    "quantity": round(quantity, 4),
                    "delivery_date": parse_date(value("delivery_date")),
                    "requirement": _text(value("requirement")),
                    "unit_price": unit_price,
                    "total_price": total_price,
                    "inbound_qty": round(inbound, 4),
                    "remaining_qty": remaining,
                    "pre_delivery": parse_text_or_date(value("pre_delivery")),
                    "return_date": parse_date(value("return_date")),
                    "return_no": _text(value("return_no")),
                    "updated_delivery": parse_text_or_date(value("updated_delivery")),
                }
            )
        return orders, skipped
    finally:
        workbook.close()


def _excel_date(value):
    parsed = parse_date(value)
    if parsed:
        return datetime.date.fromisoformat(parsed)
    return value or ""


def build_orders_workbook(orders) -> io.BytesIO:
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "采购订单"

    sheet.append(EXPORT_HEADERS)
    for cell in sheet[1]:
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = BORDER
    sheet.row_dimensions[1].height = 26

    for order in orders:
        row = []
        for key in EXPORT_KEYS:
            value = order[key] if key in order.keys() else order.get(key)
            if key in DATE_FIELDS:
                row.append(_excel_date(value))
            elif key in ("pre_delivery", "updated_delivery"):
                parsed = parse_date(value)
                row.append(datetime.date.fromisoformat(parsed) if parsed else (value or ""))
            else:
                row.append(value if value is not None else "")
        sheet.append(row)

    for position, width in enumerate(COLUMN_WIDTHS, start=1):
        sheet.column_dimensions[get_column_letter(position)].width = width

    date_indexes = [EXPORT_KEYS.index(key) + 1 for key in
                    ("purchase_date", "delivery_date", "return_date", "pre_delivery", "updated_delivery")]
    number_indexes = [EXPORT_KEYS.index(key) + 1 for key in
                      ("quantity", "unit_price", "total_price", "inbound_qty", "remaining_qty")]

    for row in sheet.iter_rows(min_row=2, max_row=sheet.max_row):
        for cell in row:
            cell.border = BORDER
            cell.alignment = Alignment(vertical="center", wrap_text=False)
            if cell.column in date_indexes:
                cell.number_format = "yyyy-mm-dd"
                cell.alignment = Alignment(horizontal="center", vertical="center")
            elif cell.column in number_indexes:
                cell.number_format = "#,##0.00##"
                cell.alignment = Alignment(horizontal="right", vertical="center")

    sheet.freeze_panes = "A2"
    sheet.auto_filter.ref = f"A1:{get_column_letter(len(EXPORT_HEADERS))}{max(sheet.max_row, 1)}"

    stream = io.BytesIO()
    workbook.save(stream)
    stream.seek(0)
    return stream
