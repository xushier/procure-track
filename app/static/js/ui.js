/* 通用 UI 工具：图标、转义、格式化、提示、弹窗、分页 */

const ICONS = {
  box: '<path d="M21 8l-9-5-9 5v8l9 5 9-5V8z"/><path d="M3.3 7.3L12 12l8.7-4.7"/><path d="M12 22V12"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v12"/>',
  edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  restore: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  palette: '<path d="M12 21a9 9 0 1 1 9-9c0 2-1.5 3-3 3h-2a2 2 0 0 0-1.4 3.4c.4.4.4 1.1 0 1.6-.4.6-1 1-2.6 1z"/><circle cx="7.5" cy="11.5" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="7.5" r="1"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  settings: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3"/><path d="M1 14h6M9 8h6M17 16h6"/>',
  database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  logs: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>',
  alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  checkCircle: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3L21 2M16 7l3 3"/>',
  refresh: '<path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.5 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.65 4.36A9 9 0 0 0 20.5 15"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  arrowUp: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  arrowDown: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
  sort: '<path d="M8 5v14M5 8l3-3 3 3"/><path d="M16 19V5M13 16l3 3 3-3"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
  spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/>',
  layers: '<path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5M2 12l10 5 10-5"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  filter: '<path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z"/>',
  refreshCw: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  arrowLeft: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  arrowRight: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  columns: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18"/>',
  panelLeft: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/>',
  chevronsLeft: '<path d="M11 17l-5-5 5-5M18 17l-5-5 5-5"/>',
  chevronsRight: '<path d="M13 17l5-5-5-5M6 17l5-5-5-5"/>',
};

export function icon(name, size = 18, cls = "") {
  return `<svg class="ico ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
}

export function esc(value) {
  return String(value === null || value === undefined ? "" : value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[ch]);
}

const numberFmt = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 4 });
const moneyFmt = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });

export function fmtNumber(value, fallback = "—") {
  if (value === null || value === undefined || value === "" || Number.isNaN(Number(value))) return fallback;
  return numberFmt.format(Number(value));
}

export function fmtMoney(value, fallback = "—") {
  if (value === null || value === undefined || value === "" || Number.isNaN(Number(value))) return fallback;
  return moneyFmt.format(Number(value));
}

export function fmtDate(value, fallback = "—") {
  if (!value) return fallback;
  return String(value).slice(0, 10);
}

export function fmtDateTime(value, fallback = "—") {
  return value || fallback;
}

export function formatBytes(bytes) {
  const value = Number(bytes || 0);
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(2)} MB`;
}

export function todayISO() {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10);
}

export function statusMeta(status) {
  switch (status) {
    case "overdue": return { label: "已逾期", tone: "red" };
    case "warning": return { label: "临期", tone: "amber" };
    case "completed": return { label: "已完结", tone: "gray" };
    default: return { label: "进行中", tone: "blue" };
  }
}

export function statusBadge(order) {
  const meta = statusMeta(order.status);
  let title = meta.label;
  if (order.status === "overdue" && order.days_left !== null && order.days_left !== undefined) {
    title = `已逾期 ${Math.abs(order.days_left)} 天`;
  } else if (order.status === "warning" && order.days_left !== null && order.days_left !== undefined) {
    title = order.days_left === 0 ? "今日到期" : `${order.days_left} 天后到期`;
  } else if (order.status === "completed") {
    title = "剩余入库数量为 0";
  }
  return `<span class="badge ${meta.tone}" title="${esc(title)}"><i class="dot"></i>${meta.label}</span>`;
}

export function roleBadge(role) {
  return role === "admin"
    ? '<span class="badge violet">管理员</span>'
    : '<span class="badge gray">普通用户</span>';
}

export function logTone(action) {
  const text = action || "";
  if (/失败|删除|清空|彻底/.test(text)) return "red";
  if (/恢复|备份|导入/.test(text)) return "amber";
  if (/新增|创建/.test(text)) return "green";
  if (/登录|退出/.test(text)) return "gray";
  if (/修改|编辑|设置|密码/.test(text)) return "blue";
  return "plain";
}

export function toast(message, type = "info") {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const node = document.createElement("div");
  node.className = `toast ${type}`;
  const iconName = type === "success" ? "checkCircle" : type === "error" ? "alert" : type === "warn" ? "alert" : "info";
  node.innerHTML = `<span class="toast-ico">${icon(iconName, 17)}</span><span>${esc(message)}</span>`;
  root.appendChild(node);
  const remove = () => {
    node.classList.add("out");
    setTimeout(() => node.remove(), 200);
  };
  node.addEventListener("click", remove);
  setTimeout(remove, 3600);
}

export function openModal({ title = "", body = "", size = "", onClose = null }) {
  const root = document.getElementById("modal-root");
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.innerHTML = `
    <div class="modal ${size ? `modal-${size}` : ""}" role="dialog" aria-modal="true">
      <div class="modal-head">
        <h3>${esc(title)}</h3>
        <button class="icon-btn" type="button" data-close aria-label="关闭">${icon("x", 18)}</button>
      </div>
      <div class="modal-body">${body}</div>
    </div>`;
  root.appendChild(backdrop);
  document.body.style.overflow = "hidden";
  let closed = false;
  const close = (result) => {
    if (closed) return;
    closed = true;
    backdrop.remove();
    document.body.style.overflow = "";
    document.removeEventListener("keydown", onKey);
    if (onClose) onClose(result);
  };
  const onKey = (event) => {
    if (event.key === "Escape") close();
  };
  document.addEventListener("keydown", onKey);
  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) close();
  });
  backdrop.querySelector("[data-close]").addEventListener("click", () => close());
  return {
    backdrop,
    modal: backdrop.querySelector(".modal"),
    body: backdrop.querySelector(".modal-body"),
    close,
  };
}

export function confirmDialog({ title = "请确认", message = "", confirmText = "确认", danger = false }) {
  return new Promise((resolve) => {
    const modal = openModal({
      title,
      body: `<p class="modal-text">${message}</p>
        <div class="modal-foot" style="padding:16px 0 0;border:0;justify-content:flex-end;">
          <button class="btn btn-ghost" data-cancel type="button">取消</button>
          <button class="btn ${danger ? "btn-danger" : "btn-primary"}" data-ok type="button">${esc(confirmText)}</button>
        </div>`,
      onClose: () => resolve(false),
    });
    modal.body.querySelector("[data-cancel]").addEventListener("click", () => {
      modal.close();
      resolve(false);
    });
    modal.body.querySelector("[data-ok]").addEventListener("click", () => {
      modal.close();
      resolve(true);
    });
  });
}

export function debounce(fn, wait = 300) {
  let timer = null;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), wait);
  };
}

export function pageList(page, pages) {
  if (pages <= 7) {
    return Array.from({ length: pages }, (_, index) => index + 1);
  }
  const items = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(pages - 1, page + 1);
  if (start > 2) items.push("...");
  for (let i = start; i <= end; i += 1) items.push(i);
  if (end < pages - 1) items.push("...");
  items.push(pages);
  return items;
}

export function paginationHtml(page, pages) {
  if (!pages || pages <= 1) {
    return `<div class="pagination">
      <button class="page-btn" type="button" disabled>${icon("chevronLeft", 15)}</button>
      <button class="page-btn active" type="button">1</button>
      <button class="page-btn" type="button" disabled>${icon("chevronRight", 15)}</button>
    </div>`;
  }
  const buttons = pageList(page, pages).map((item) => {
    if (item === "...") return '<span class="page-ellipsis">…</span>';
    return `<button class="page-btn ${item === page ? "active" : ""}" type="button" data-page="${item}">${item}</button>`;
  }).join("");
  return `<div class="pagination">
    <button class="page-btn" type="button" data-page="${page - 1}" ${page <= 1 ? "disabled" : ""} aria-label="上一页">${icon("chevronLeft", 15)}</button>
    ${buttons}
    <button class="page-btn" type="button" data-page="${page + 1}" ${page >= pages ? "disabled" : ""} aria-label="下一页">${icon("chevronRight", 15)}</button>
  </div>`;
}

export function emptyState(iconName, title, description = "") {
  return `<div class="empty-state">
    <div class="empty-ico">${icon(iconName, 24)}</div>
    <h4>${esc(title)}</h4>
    ${description ? `<p>${esc(description)}</p>` : ""}
  </div>`;
}

export function loadingState(text = "正在加载数据…") {
  return `<div class="table-loading"><span class="spinner"></span>${esc(text)}</div>`;
}

export function field(label, control, extra = "") {
  return `<label class="field"><span>${label}</span>${control}${extra}</label>`;
}
