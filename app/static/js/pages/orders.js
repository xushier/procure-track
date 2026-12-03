import { api, downloadFile } from "../api.js?v=1.1.4";
import {
  confirmDialog, debounce, emptyState, esc, fmtDate, fmtMoney, fmtNumber,
  icon, loadingState, openModal, paginationHtml, statusBadge, toast,
} from "../ui.js?v=1.1.4";
import { createCombobox, createDatePicker, createSelect } from "../controls.js?v=1.1.4";

const LS_VIEW = "qhe-orders-view";
const LS_COLUMNS = "qhe-orders-columns";
const LAZY_BATCH = 50;

function readHiddenColumns() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_COLUMNS) || "[]");
    return new Set(Array.isArray(raw) ? raw : []);
  } catch (error) {
    return new Set();
  }
}

const state = {
  view: localStorage.getItem(LS_VIEW) === "paged" ? "paged" : "lazy",
  page: 1,
  pageSize: 20,
  q: "",
  docType: "",
  supplier: "",
  status: "",
  dateFrom: "",
  dateTo: "",
  sort: "id",
  order: "asc",
  hidden: readHiddenColumns(),
};

let options = {
  doc_types: [],
  doc_nos: [],
  suppliers: [],
  material_codes: [],
  material_names: [],
  specs: [],
};
let warningDays = 3;
let root = null;
let ctxRef = null;
let loadSeq = 0;
let loadedItems = [];
let lastData = null;
let loadingMore = false;
let filterControls = {};
let colDocListener = null;

const COLUMNS = [
  { key: "status", label: "状态", sort: false, cls: "col-status" },
  { key: "doc_type", label: "单据类型", sort: true },
  { key: "doc_no", label: "单据编号", sort: true },
  { key: "purchase_date", label: "采购日期", sort: true },
  { key: "supplier", label: "供应商", sort: true },
  { key: "material_code", label: "物料编码", sort: true },
  { key: "material_name", label: "物料名称", sort: true },
  { key: "spec", label: "规格型号", sort: true },
  { key: "quantity", label: "采购数量", sort: true, num: true },
  { key: "unit_price", label: "单价", sort: true, num: true },
  { key: "total_price", label: "总价", sort: true, num: true },
  { key: "inbound_qty", label: "累计入库", sort: true, num: true },
  { key: "remaining_qty", label: "剩余入库", sort: true, num: true },
  { key: "delivery_date", label: "交货日期", sort: true },
  { key: "requirement", label: "客户需求", sort: false, cls: "col-note" },
  { key: "pre_delivery", label: "预交期", sort: false },
  { key: "return_date", label: "退货日期", sort: false },
  { key: "return_no", label: "退补单号", sort: false },
  { key: "updated_delivery", label: "更新交期", sort: false },
  { key: "actions", label: "操作", sort: false, actions: true },
];

const STATUS_OPTIONS = [
  { value: "normal", label: "进行中" },
  { value: "warning", label: "临期" },
  { value: "overdue", label: "已逾期" },
  { value: "unfinished", label: "未完结" },
  { value: "completed", label: "已完结" },
];

const CELLS = {
  status: (order) => `<td>${statusBadge(order)}</td>`,
  doc_type: (order) => `<td>${dash(order.doc_type)}</td>`,
  doc_no: (order) => `<td><span class="cell-main">${dash(order.doc_no)}</span></td>`,
  purchase_date: (order) => `<td>${dash(order.purchase_date && fmtDate(order.purchase_date))}</td>`,
  supplier: (order) => `<td><span class="cell-ellipsis" title="${esc(order.supplier)}">${dash(order.supplier)}</span></td>`,
  material_code: (order) => `<td><span class="cell-ellipsis" title="${esc(order.material_code)}">${dash(order.material_code)}</span></td>`,
  material_name: (order) => `<td><span class="cell-main cell-ellipsis" title="${esc(order.material_name)}">${dash(order.material_name)}</span></td>`,
  spec: (order) => `<td><span class="cell-ellipsis" title="${esc(order.spec)}">${dash(order.spec)}</span></td>`,
  quantity: (order) => `<td class="num">${fmtNumber(order.quantity)}</td>`,
  unit_price: (order) => `<td class="num">${order.unit_price === null ? '<span class="muted">—</span>' : `¥${fmtMoney(order.unit_price)}`}</td>`,
  total_price: (order) => `<td class="num"><strong>${order.total_price === null ? '<span class="muted">—</span>' : `¥${fmtMoney(order.total_price)}`}</strong></td>`,
  inbound_qty: (order) => `<td class="num">${fmtNumber(order.inbound_qty)}</td>`,
  remaining_qty: (order) => `<td class="num ${Number(order.remaining_qty) > 0 ? "" : "muted"}">${fmtNumber(order.remaining_qty)}</td>`,
  delivery_date: (order) => {
    if (!order.delivery_date) return '<td><span class="muted">—</span></td>';
    const tone = order.status === "overdue" ? "text-danger" : order.status === "warning" ? "text-warning" : "";
    return `<td><span class="${tone}">${esc(fmtDate(order.delivery_date))}</span></td>`;
  },
  requirement: (order) => `<td class="cell-note" title="${esc(order.requirement)}">${dash(order.requirement)}</td>`,
  pre_delivery: (order) => `<td>${dash(order.pre_delivery)}</td>`,
  return_date: (order) => `<td>${dash(order.return_date && fmtDate(order.return_date))}</td>`,
  return_no: (order) => `<td>${dash(order.return_no)}</td>`,
  updated_delivery: (order) => `<td>${dash(order.updated_delivery)}</td>`,
  actions: (order) => `<td class="actions">
      <button class="icon-btn" type="button" data-edit="${order.id}" title="编辑订单">${icon("edit", 16)}</button>
      <button class="icon-btn danger" type="button" data-del="${order.id}" title="移入回收站">${icon("trash", 16)}</button>
    </td>`,
};

function dash(value) {
  return value ? esc(value) : '<span class="muted">—</span>';
}

function visibleColumns() {
  return COLUMNS.filter((column) => column.actions || !state.hidden.has(column.key));
}

function hasFilter() {
  return Boolean(state.q || state.docType || state.supplier || state.status || state.dateFrom || state.dateTo);
}

function buildParams() {
  const params = new URLSearchParams();
  if (state.q.trim()) params.set("q", state.q.trim());
  if (state.docType) params.set("doc_type", state.docType);
  if (state.supplier) params.set("supplier", state.supplier);
  if (state.status) params.set("status", state.status);
  if (state.dateFrom) params.set("date_from", state.dateFrom);
  if (state.dateTo) params.set("date_to", state.dateTo);
  params.set("sort", state.sort);
  params.set("order", state.order);
  return params;
}

function fetchData(page) {
  const params = buildParams();
  params.set("page", page);
  params.set("page_size", state.view === "lazy" ? LAZY_BATCH : state.pageSize);
  return api(`/api/orders?${params.toString()}`);
}

export async function render(container, ctx) {
  root = container;
  ctxRef = ctx;
  warningDays = ctx.meta.warning_days || 3;
  loadedItems = [];
  lastData = null;
  loadingMore = false;

  container.innerHTML = `
    <div class="page-head">
      <div class="page-actions" style="margin-left:auto">
        <div class="col-wrap" id="colWrap">
          <button class="btn btn-ghost" id="btnColumns" type="button">${icon("columns", 16)}列设置</button>
          <div class="col-menu" id="colMenu">
            <div class="popover-title">显示列</div>
            <div class="col-list" id="colList"></div>
            <div class="col-actions">
              <button class="btn btn-ghost btn-sm" id="colAll" type="button">全部显示</button>
            </div>
          </div>
        </div>
        <button class="btn btn-ghost" id="btnImport" type="button">${icon("upload", 16)}导入 Excel</button>
        <button class="btn btn-ghost" id="btnExport" type="button">${icon("download", 16)}导出结果</button>
        <button class="btn btn-primary" id="btnAdd" type="button">${icon("plus", 16)}新增订单</button>
      </div>
    </div>
    <div class="stats-grid" id="statsGrid">
      ${["订单总数", "未完结订单", "临期 / 逾期", "采购总金额"].map((label) => `
        <div class="stat-card">
          <div class="stat-ico"><span class="spinner"></span></div>
          <div class="stat-body"><div class="stat-label">${label}</div><div class="stat-value">—</div><div class="stat-sub">加载中</div></div>
        </div>`).join("")}
    </div>
    <div class="card filter-card">
      <div class="filter-bar">
        <div class="search-box">
          ${icon("search", 16)}
          <input class="input" id="fSearch" placeholder="搜索单号 / 物料 / 规格 / 供应商 / 客户需求" value="${esc(state.q)}" />
        </div>
        <div id="fDocType"></div>
        <div id="fSupplier"></div>
        <div id="fStatus"></div>
        <div class="date-range">
          <div id="fFrom"></div>
          <span>至</span>
          <div id="fTo"></div>
        </div>
        <button class="btn btn-ghost" id="btnReset" type="button">${icon("refresh", 15)}重置</button>
      </div>
      <div class="table-meta">
        <div class="legend">
          <span class="legend-item"><i class="dot red"></i>已逾期</span>
          <span class="legend-item"><i class="dot amber"></i>临期（${warningDays} 天内）</span>
          <span class="legend-item"><i class="dot gray"></i>仅未完结订单高亮</span>
        </div>
        <div class="table-meta-right">
          <div class="view-switch" id="viewSwitch">
            <button type="button" data-view="lazy" class="${state.view === "lazy" ? "active" : ""}" title="滚动到底部自动加载">懒加载</button>
            <button type="button" data-view="paged" class="${state.view === "paged" ? "active" : ""}" title="分页浏览">分页</button>
          </div>
          <div id="resultInfo">正在加载…</div>
        </div>
      </div>
      <div class="table-wrap" id="tableWrap">${loadingState()}</div>
      <div class="table-footer" id="tableFooter"></div>
    </div>`;

  mountFilterControls();
  renderColumnMenu();
  bindEvents();
  await load();
}

function mountFilterControls() {
  filterControls = {
    docType: createSelect({
      options: options.doc_types,
      value: state.docType,
      clearLabel: "全部单据类型",
      searchable: true,
      onChange: (value) => {
        state.docType = value;
        state.page = 1;
        load();
      },
    }),
    supplier: createSelect({
      options: options.suppliers,
      value: state.supplier,
      clearLabel: "全部供应商",
      searchable: true,
      onChange: (value) => {
        state.supplier = value;
        state.page = 1;
        load();
      },
    }),
    status: createSelect({
      options: STATUS_OPTIONS,
      value: state.status,
      clearLabel: "全部状态",
      onChange: (value) => {
        state.status = value;
        state.page = 1;
        load();
      },
    }),
    dateFrom: createDatePicker({
      value: state.dateFrom,
      placeholder: "交期起",
      onChange: (value) => {
        state.dateFrom = value;
        state.page = 1;
        load();
      },
    }),
    dateTo: createDatePicker({
      value: state.dateTo,
      placeholder: "交期止",
      onChange: (value) => {
        state.dateTo = value;
        state.page = 1;
        load();
      },
    }),
  };
  root.querySelector("#fDocType").appendChild(filterControls.docType.element);
  root.querySelector("#fSupplier").appendChild(filterControls.supplier.element);
  root.querySelector("#fStatus").appendChild(filterControls.status.element);
  root.querySelector("#fFrom").appendChild(filterControls.dateFrom.element);
  root.querySelector("#fTo").appendChild(filterControls.dateTo.element);
}

function renderColumnMenu() {
  const list = root.querySelector("#colList");
  if (!list) return;
  list.innerHTML = COLUMNS.filter((column) => !column.actions).map((column) => `
    <label class="col-item">
      <input type="checkbox" data-col="${column.key}" ${state.hidden.has(column.key) ? "" : "checked"} />
      <span>${column.label}</span>
    </label>`).join("");
}

function persistColumns() {
  localStorage.setItem(LS_COLUMNS, JSON.stringify(Array.from(state.hidden)));
}

function closeColumnMenu() {
  const menu = root?.querySelector("#colMenu");
  if (menu) menu.classList.remove("open");
  if (colDocListener) {
    document.removeEventListener("click", colDocListener);
    colDocListener = null;
  }
}

function openColumnMenu() {
  closeColumnMenu();
  const menu = root.querySelector("#colMenu");
  if (!menu) return;
  menu.classList.add("open");
  colDocListener = (event) => {
    if (!root.isConnected) {
      closeColumnMenu();
      return;
    }
    const wrap = root.querySelector("#colWrap");
    if (!wrap || !wrap.contains(event.target)) closeColumnMenu();
  };
  setTimeout(() => document.addEventListener("click", colDocListener), 0);
}

function bindEvents() {
  const search = root.querySelector("#fSearch");
  const handleSearch = debounce(() => {
    state.q = search.value;
    state.page = 1;
    load();
  }, 320);
  search.addEventListener("input", handleSearch);
  search.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      state.q = search.value;
      state.page = 1;
      load();
    }
  });

  root.querySelector("#btnReset").addEventListener("click", () => {
    state.q = "";
    state.docType = "";
    state.supplier = "";
    state.status = "";
    state.dateFrom = "";
    state.dateTo = "";
    state.sort = "id";
    state.order = "asc";
    state.page = 1;
    root.querySelector("#fSearch").value = "";
    filterControls.docType.setValue("");
    filterControls.supplier.setValue("");
    filterControls.status.setValue("");
    filterControls.dateFrom.setValue("");
    filterControls.dateTo.setValue("");
    load();
  });

  root.querySelector("#btnAdd").addEventListener("click", () => openOrderModal(null));
  root.querySelector("#btnImport").addEventListener("click", openImportModal);
  root.querySelector("#btnExport").addEventListener("click", exportOrders);

  root.querySelector("#btnColumns").addEventListener("click", (event) => {
    event.stopPropagation();
    const menu = root.querySelector("#colMenu");
    if (menu.classList.contains("open")) closeColumnMenu();
    else openColumnMenu();
  });
  root.querySelector("#colList").addEventListener("change", (event) => {
    const input = event.target.closest("[data-col]");
    if (!input) return;
    if (input.checked) state.hidden.delete(input.dataset.col);
    else state.hidden.add(input.dataset.col);
    persistColumns();
    renderTable();
  });
  root.querySelector("#colAll").addEventListener("click", () => {
    state.hidden.clear();
    persistColumns();
    renderColumnMenu();
    renderTable();
  });

  root.querySelector("#viewSwitch").addEventListener("click", (event) => {
    const button = event.target.closest("[data-view]");
    if (!button || button.dataset.view === state.view) return;
    state.view = button.dataset.view;
    localStorage.setItem(LS_VIEW, state.view);
    root.querySelectorAll("#viewSwitch [data-view]").forEach((node) => {
      node.classList.toggle("active", node.dataset.view === state.view);
    });
    state.page = 1;
    load();
  });

  const tableWrap = root.querySelector("#tableWrap");
  tableWrap.addEventListener("click", (event) => {
    const sortHeader = event.target.closest("[data-sort]");
    if (sortHeader) {
      const key = sortHeader.dataset.sort;
      if (state.sort === key) {
        state.order = state.order === "asc" ? "desc" : "asc";
      } else {
        state.sort = key;
        state.order = "asc";
      }
      state.page = 1;
      load();
      return;
    }
    const editButton = event.target.closest("[data-edit]");
    if (editButton) {
      const order = loadedItems.find((item) => String(item.id) === editButton.dataset.edit);
      if (order) openOrderModal(order);
      return;
    }
    const deleteButton = event.target.closest("[data-del]");
    if (deleteButton) {
      const order = loadedItems.find((item) => String(item.id) === deleteButton.dataset.del);
      if (order) deleteOrder(order);
    }
  });

  tableWrap.addEventListener("dblclick", (event) => {
    if (event.target.closest("button")) return;
    const row = event.target.closest("tr[data-id]");
    if (!row) return;
    const order = loadedItems.find((item) => String(item.id) === row.dataset.id);
    if (order) openOrderModal(order);
  });

  tableWrap.addEventListener("scroll", () => {
    if (state.view !== "lazy" || loadingMore || !lastData) return;
    if (loadedItems.length >= lastData.total) return;
    if (tableWrap.scrollTop + tableWrap.clientHeight >= tableWrap.scrollHeight - 140) loadMore();
  }, { passive: true });

  const footer = root.querySelector("#tableFooter");
  footer.addEventListener("click", (event) => {
    const more = event.target.closest("[data-load-more]");
    if (more) {
      loadMore();
      return;
    }
    const button = event.target.closest("[data-page]");
    if (!button || button.disabled) return;
    state.page = Number(button.dataset.page);
    load();
    const card = root.querySelector(".filter-card");
    if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

async function load() {
  if (state.view === "lazy") state.page = 1;
  const seq = ++loadSeq;
  loadingMore = false;
  const tableWrap = root.querySelector("#tableWrap");
  if (tableWrap) tableWrap.innerHTML = loadingState();
  const footer = root.querySelector("#tableFooter");
  if (footer) footer.innerHTML = "";
  try {
    const data = await fetchData(state.view === "lazy" ? 1 : state.page);
    if (seq !== loadSeq) return;
    lastData = data;
    loadedItems = data.items;
    state.page = data.page;
    warningDays = data.warning_days;
    updateOptions(data.options || {});
    renderStats(data.stats);
    renderTable();
    renderFooter();
    updateMetaInfo(data);
  } catch (error) {
    if (seq !== loadSeq) return;
    if (error.status === 401) throw error;
    if (tableWrap) {
      tableWrap.innerHTML = `<div class="empty-state">
        <div class="empty-ico">${icon("alert", 24)}</div>
        <h4>数据加载失败</h4>
        <p>${esc(error.message || "请稍后重试")}</p>
        <button class="btn btn-ghost btn-sm" type="button" data-retry>重新加载</button>
      </div>`;
      const retry = tableWrap.querySelector("[data-retry]");
      if (retry) retry.addEventListener("click", load);
    }
    toast(error.message || "数据加载失败", "error");
  }
}

async function loadMore() {
  if (state.view !== "lazy" || loadingMore || !lastData) return;
  if (loadedItems.length >= lastData.total) return;
  loadingMore = true;
  renderFooter();
  const seq = loadSeq;
  const nextPage = (lastData.page || 1) + 1;
  try {
    const data = await fetchData(nextPage);
    if (seq !== loadSeq) return;
    const seen = new Set(loadedItems.map((item) => item.id));
    loadedItems = loadedItems.concat(data.items.filter((item) => !seen.has(item.id)));
    lastData = { ...data, items: loadedItems };
    renderStats(data.stats);
    renderTable();
  } catch (error) {
    if (seq === loadSeq) toast(error.message || "加载失败", "error");
  } finally {
    if (seq === loadSeq) {
      loadingMore = false;
      renderFooter();
    }
  }
}

function updateOptions(next) {
  const merged = { ...options };
  ["doc_types", "doc_nos", "suppliers", "material_codes", "material_names", "specs"].forEach((key) => {
    if (Array.isArray(next[key])) merged[key] = next[key];
  });
  const changed = JSON.stringify(merged) !== JSON.stringify(options);
  options = merged;
  if (!changed) return;
  filterControls.docType?.setOptions(options.doc_types);
  filterControls.supplier?.setOptions(options.suppliers);
}

function renderStats(stats) {
  const grid = root.querySelector("#statsGrid");
  if (!grid) return;
  const cards = [
    { label: "订单总数", value: fmtNumber(stats.total), sub: `采购数量 ${fmtNumber(stats.quantity)}`, iconName: "layers", tone: "" },
    { label: "未完结订单", value: fmtNumber(stats.unfinished), sub: `已完结 ${fmtNumber(stats.completed)} 条`, iconName: "clock", tone: "" },
    { label: "临期 / 逾期", value: `${fmtNumber(stats.warning)} / ${fmtNumber(stats.overdue)}`, sub: `预警阈值 ${warningDays} 天`, iconName: "alert", tone: "red" },
    { label: "采购总金额", value: `¥${fmtMoney(stats.amount)}`, sub: "当前筛选结果合计", iconName: "database", tone: "green" },
  ];
  grid.innerHTML = cards.map((card) => `
    <div class="stat-card">
      <div class="stat-ico ${card.tone}">${icon(card.iconName, 19)}</div>
      <div class="stat-body">
        <div class="stat-label">${card.label}</div>
        <div class="stat-value">${card.value}</div>
        <div class="stat-sub">${card.sub}</div>
      </div>
    </div>`).join("");
}

function updateMetaInfo(data) {
  const info = root.querySelector("#resultInfo");
  if (info) {
    const filters = [state.q && "关键词", state.docType && "单据类型", state.supplier && "供应商", state.status && "状态", (state.dateFrom || state.dateTo) && "交期范围"].filter(Boolean);
    info.innerHTML = `共 <strong>${fmtNumber(data.total)}</strong> 条结果${filters.length ? ` · 已应用 ${filters.length} 项筛选` : ""}`;
  }
  const legend = root.querySelector(".legend");
  if (legend) {
    legend.innerHTML = `
      <span class="legend-item"><i class="dot red"></i>已逾期</span>
      <span class="legend-item"><i class="dot amber"></i>临期（${warningDays} 天内）</span>
      <span class="legend-item"><i class="dot gray"></i>仅未完结订单高亮</span>`;
  }
}

function headerHtml() {
  return visibleColumns().map((column) => {
    const cls = [column.sort ? "sortable" : "", column.sort && state.sort === column.key ? "sort-active" : "", column.num ? "num" : "", column.actions ? "actions" : "", column.cls || ""].filter(Boolean).join(" ");
    if (!column.sort) {
      return `<th class="${cls}">${column.label}</th>`;
    }
    const sortIcon = state.sort === column.key
      ? icon(state.order === "asc" ? "arrowUp" : "arrowDown", 12)
      : icon("sort", 12);
    return `<th class="${cls}" data-sort="${column.key}">
      <span class="th-inner">${column.label}<span class="sort-ico">${sortIcon}</span></span>
    </th>`;
  }).join("");
}

function rowHtml(order) {
  const statusClass = order.status === "overdue" ? "row-overdue" : order.status === "warning" ? "row-warning" : "";
  return `<tr class="${statusClass}" data-id="${order.id}">
    ${visibleColumns().map((column) => CELLS[column.key](order)).join("")}
  </tr>`;
}

function renderTable() {
  const wrap = root.querySelector("#tableWrap");
  if (!wrap) return;
  if (!loadedItems.length) {
    wrap.innerHTML = emptyState(
      "box",
      hasFilter() ? "没有匹配的订单" : "暂无订单数据",
      hasFilter() ? "尝试调整筛选条件，或点击“重置”查看全部订单" : "点击右上角“新增订单”，或导入 Excel 文件开始使用"
    );
    return;
  }
  const scrollTop = wrap.scrollTop;
  wrap.innerHTML = `<table class="data-table">
    <thead><tr>${headerHtml()}</tr></thead>
    <tbody>${loadedItems.map(rowHtml).join("")}</tbody>
  </table>`;
  wrap.scrollTop = scrollTop;
}

function lazyStatusHtml() {
  if (!lastData) return "";
  if (loadedItems.length >= lastData.total) return '<span class="lazy-done">已全部加载</span>';
  if (loadingMore) return '<span class="spinner"></span><span>加载中…</span>';
  return '<button class="btn btn-ghost btn-sm" type="button" data-load-more>加载更多</button>';
}

function renderFooter() {
  const footer = root.querySelector("#tableFooter");
  if (!footer || !lastData) return;
  if (state.view === "lazy") {
    footer.innerHTML = `
      <div class="foot-info">
        <span>已加载 <strong>${fmtNumber(loadedItems.length)}</strong> / 共 <strong>${fmtNumber(lastData.total)}</strong> 条</span>
      </div>
      <div class="lazy-status">${lazyStatusHtml()}</div>`;
    return;
  }
  footer.innerHTML = `
    <div class="foot-info">
      <span>共 <strong>${fmtNumber(lastData.total)}</strong> 条 · 第 ${lastData.page} / ${lastData.pages} 页</span>
      <span class="page-size">每页 <span id="pageSizeCtl"></span> 条</span>
    </div>
    ${paginationHtml(lastData.page, lastData.pages)}`;
  const sizeCtl = createSelect({
    options: [10, 20, 50, 100, 200].map((size) => ({ value: String(size), label: String(size) })),
    value: String(state.pageSize),
    size: "sm",
    onChange: (value) => {
      state.pageSize = Number(value) || 20;
      state.page = 1;
      load();
    },
  });
  footer.querySelector("#pageSizeCtl").appendChild(sizeCtl.element);
}

/* ------------------------------ 新增 / 编辑 ------------------------------ */
function orderValue(order, key) {
  if (!order) return "";
  const value = order[key];
  return value === null || value === undefined ? "" : String(value);
}

function openOrderModal(order) {
  const isEdit = Boolean(order);
  const modal = openModal({
    title: isEdit ? "编辑订单" : "新增订单",
    size: "lg",
    body: `
      <form id="orderForm" class="form-grid" autocomplete="off">
        <div class="form-section">${icon("file", 16)}基本信息</div>
        <div class="field"><span>单据类型</span><div data-field="doc_type"></div></div>
        <div class="field"><span>单据编号</span><div data-field="doc_no"></div></div>
        <div class="field"><span>采购日期</span><div data-field="purchase_date"></div></div>
        <div class="field"><span>供应商</span><div data-field="supplier"></div></div>

        <div class="form-section">${icon("box", 16)}物料与金额 <small>总价 = 单价 × 采购数量</small></div>
        <div class="field"><span>物料编码</span><div data-field="material_code"></div></div>
        <div class="field"><span>物料名称</span><div data-field="material_name"></div></div>
        <div class="field field-full"><span>规格型号</span><div data-field="spec"></div></div>
        <label class="field"><span>采购数量</span>
          <input class="input" name="quantity" type="number" min="0" step="any" value="${esc(orderValue(order, "quantity"))}" placeholder="0" />
        </label>
        <label class="field"><span>单价（元）</span>
          <input class="input" name="unit_price" type="number" min="0" step="any" value="${esc(orderValue(order, "unit_price"))}" placeholder="留空表示未填写" />
        </label>
        <label class="field"><span>总价（自动计算）</span>
          <input class="input" name="total_price_display" id="calcTotal" readonly value="" />
        </label>
        <label class="field"><span>累计入库数量</span>
          <input class="input" name="inbound_qty" type="number" min="0" step="any" value="${esc(orderValue(order, "inbound_qty"))}" placeholder="0" />
        </label>
        <label class="field"><span>剩余入库数量（自动计算）</span>
          <input class="input" name="remaining_qty_display" id="calcRemaining" readonly value="" />
        </label>
        <div class="field field-full">
          <div class="computed-row">${icon("info", 14)}累计入库数量 + 剩余入库数量 = 采购数量；总价由单价与采购数量实时计算。</div>
        </div>

        <div class="form-section">${icon("clock", 16)}交期与客户需求</div>
        <div class="field"><span>交货日期</span><div data-field="delivery_date"></div></div>
        <label class="field"><span>客户需求</span>
          <textarea class="textarea" name="requirement" placeholder="原“备注”列，用于记录客户需求">${esc(orderValue(order, "requirement"))}</textarea>
        </label>

        <div class="form-section">${icon("layers", 16)}其他信息 <small>以下字段暂不参与逻辑处理，仅保存与展示</small></div>
        <label class="field"><span>预交期</span>
          <input class="input" name="pre_delivery" value="${esc(orderValue(order, "pre_delivery"))}" placeholder="可填写日期或说明" />
        </label>
        <div class="field"><span>退货日期</span><div data-field="return_date"></div></div>
        <label class="field"><span>退补单号</span>
          <input class="input" name="return_no" value="${esc(orderValue(order, "return_no"))}" placeholder="退补单号" />
        </label>
        <label class="field"><span>更新交期</span>
          <input class="input" name="updated_delivery" value="${esc(orderValue(order, "updated_delivery"))}" placeholder="可填写日期或说明" />
        </label>

        <div class="form-actions field-full">
          <button class="btn btn-ghost" type="button" data-cancel>取消</button>
          <button class="btn btn-primary" type="submit">${isEdit ? "保存修改" : "创建订单"}</button>
        </div>
      </form>`,
  });

  const form = modal.body.querySelector("#orderForm");
  const totalDisplay = form.querySelector("#calcTotal");
  const remainingDisplay = form.querySelector("#calcRemaining");

  const fields = {
    doc_type: createCombobox({
      options: options.doc_types,
      value: orderValue(order, "doc_type"),
      placeholder: "输入或选择单据类型",
    }),
    doc_no: createCombobox({
      options: options.doc_nos,
      value: orderValue(order, "doc_no"),
      placeholder: "输入或选择单据编号",
    }),
    purchase_date: createDatePicker({
      value: orderValue(order, "purchase_date").slice(0, 10),
      placeholder: "选择采购日期",
    }),
    supplier: createCombobox({
      options: options.suppliers,
      value: orderValue(order, "supplier"),
      placeholder: "输入或选择供应商",
    }),
    material_code: createCombobox({
      options: options.material_codes,
      value: orderValue(order, "material_code"),
      placeholder: "输入或选择物料编码",
    }),
    material_name: createCombobox({
      options: options.material_names,
      value: orderValue(order, "material_name"),
      placeholder: "输入或选择物料名称",
    }),
    spec: createCombobox({
      options: options.specs,
      value: orderValue(order, "spec"),
      placeholder: "输入或选择规格型号",
    }),
    delivery_date: createDatePicker({
      value: orderValue(order, "delivery_date").slice(0, 10),
      placeholder: "选择交货日期",
    }),
    return_date: createDatePicker({
      value: orderValue(order, "return_date").slice(0, 10),
      placeholder: "选择退货日期",
    }),
  };

  Object.entries(fields).forEach(([key, control]) => {
    const slot = form.querySelector(`[data-field="${key}"]`);
    if (slot) slot.appendChild(control.element);
  });

  const recalc = () => {
    const quantity = Number(form.elements.quantity.value || 0);
    const inbound = Number(form.elements.inbound_qty.value || 0);
    const priceText = form.elements.unit_price.value.trim();
    const price = priceText === "" ? null : Number(priceText);
    totalDisplay.value = price === null || Number.isNaN(price)
      ? ""
      : `¥${fmtMoney(Number.isFinite(price * quantity) ? price * quantity : 0)}`;
    remainingDisplay.value = Number.isFinite(quantity - inbound) ? fmtNumber(quantity - inbound) : "";
  };
  form.elements.quantity.addEventListener("input", recalc);
  form.elements.unit_price.addEventListener("input", recalc);
  form.elements.inbound_qty.addEventListener("input", recalc);
  recalc();

  form.querySelector("[data-cancel]").addEventListener("click", () => modal.close());
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const get = (name) => {
      if (fields[name]) return fields[name].getValue();
      return form.elements[name].value.trim();
    };
    const quantity = Number(get("quantity") || 0);
    const inbound = Number(get("inbound_qty") || 0);
    const priceText = get("unit_price");
    if (!Number.isFinite(quantity) || quantity < 0) {
      toast("采购数量必须为非负数字", "error");
      return;
    }
    if (!Number.isFinite(inbound) || inbound < 0) {
      toast("累计入库数量必须为非负数字", "error");
      return;
    }
    if (priceText !== "" && (!Number.isFinite(Number(priceText)) || Number(priceText) < 0)) {
      toast("单价必须为非负数字", "error");
      return;
    }
    const payload = {
      doc_type: get("doc_type"),
      doc_no: get("doc_no"),
      purchase_date: get("purchase_date") || null,
      supplier: get("supplier"),
      material_code: get("material_code"),
      material_name: get("material_name"),
      spec: get("spec"),
      quantity,
      delivery_date: get("delivery_date") || null,
      requirement: get("requirement"),
      unit_price: priceText === "" ? null : Number(priceText),
      inbound_qty: inbound,
      pre_delivery: get("pre_delivery"),
      return_date: get("return_date") || null,
      return_no: get("return_no"),
      updated_delivery: get("updated_delivery"),
    };
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    submit.textContent = "保存中…";
    try {
      await api(isEdit ? `/api/orders/${order.id}` : "/api/orders", {
        method: isEdit ? "PUT" : "POST",
        body: payload,
      });
      modal.close();
      toast(isEdit ? "订单已更新" : "订单已创建", "success");
      state.page = 1;
      await load();
    } catch (error) {
      toast(error.message, "error");
      submit.disabled = false;
      submit.textContent = isEdit ? "保存修改" : "创建订单";
    }
  });
}

async function deleteOrder(order) {
  const ok = await confirmDialog({
    title: "移入回收站",
    message: `确定将订单 <strong>${esc(order.doc_no || order.material_name || `#${order.id}`)}</strong> 移入回收站吗？<br />删除后可在回收站中恢复。`,
    confirmText: "移入回收站",
    danger: true,
  });
  if (!ok) return;
  try {
    await api(`/api/orders/${order.id}`, { method: "DELETE" });
    toast("订单已移入回收站", "success");
    await load();
  } catch (error) {
    toast(error.message, "error");
  }
}

/* ------------------------------ 导入 / 导出 ------------------------------ */
function openImportModal() {
  const isAdmin = ctxRef?.me?.role === "admin";
  let selectedFile = null;
  const modal = openModal({
    title: "导入 Excel",
    size: "md",
    body: `
      <form id="importForm">
        <label class="upload-box" id="uploadBox">
          ${icon("upload", 22)}
          <strong>点击选择 Excel 文件</strong>
          <small>支持 .xlsx / .xlsm，系统自动识别表头，单文件不超过 20MB</small>
          <input class="file-hidden" id="importFile" name="file" type="file" accept=".xlsx,.xlsm" />
        </label>
        <div id="fileInfo"></div>
        <div class="radio-row">
          <label class="radio-option">
            <input type="radio" name="mode" value="append" checked />
            <span><strong>追加导入</strong><small>保留现有订单，将文件中的数据追加到台账</small></span>
          </label>
          <label class="radio-option">
            <input type="radio" name="mode" value="replace" ${isAdmin ? "" : "disabled"} />
            <span><strong>覆盖导入（仅管理员）</strong><small>清空现有订单（含回收站）后重新导入</small></span>
          </label>
        </div>
        <div class="hint-box info">导入时会自动计算总价与剩余入库数量；“预交期 / 退货日期 / 退补单号 / 更新交期”仅保存展示，暂不参与逻辑。</div>
        <div class="form-actions">
          <button class="btn btn-ghost" type="button" data-cancel>取消</button>
          <button class="btn btn-primary" id="importSubmit" type="submit" disabled>开始导入</button>
        </div>
      </form>`,
  });

  const form = modal.body.querySelector("#importForm");
  const fileInput = modal.body.querySelector("#importFile");
  const fileInfo = modal.body.querySelector("#fileInfo");
  const submit = modal.body.querySelector("#importSubmit");

  fileInput.addEventListener("change", () => {
    selectedFile = fileInput.files && fileInput.files[0] ? fileInput.files[0] : null;
    if (selectedFile) {
      fileInfo.innerHTML = `<div class="upload-file">${icon("file", 16)}<span>${esc(selectedFile.name)}</span><span class="muted">${(selectedFile.size / 1024).toFixed(1)} KB</span></div>`;
      submit.disabled = false;
    } else {
      fileInfo.innerHTML = "";
      submit.disabled = true;
    }
  });

  const uploadBox = modal.body.querySelector("#uploadBox");
  ["dragover", "dragenter"].forEach((name) => {
    uploadBox.addEventListener(name, (event) => {
      event.preventDefault();
      uploadBox.style.borderColor = "var(--accent)";
    });
  });
  ["dragleave", "drop"].forEach((name) => {
    uploadBox.addEventListener(name, (event) => {
      event.preventDefault();
      uploadBox.style.borderColor = "";
    });
  });
  uploadBox.addEventListener("drop", (event) => {
    const file = event.dataTransfer.files && event.dataTransfer.files[0];
    if (!file) return;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    fileInput.files = transfer.files;
    fileInput.dispatchEvent(new Event("change"));
  });

  modal.body.querySelector("[data-cancel]").addEventListener("click", () => modal.close());
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!selectedFile) {
      toast("请先选择 Excel 文件", "warn");
      return;
    }
    const mode = new FormData(form).get("mode") || "append";
    const body = new FormData();
    body.append("file", selectedFile);
    body.append("mode", mode);
    submit.disabled = true;
    submit.textContent = "导入中…";
    try {
      const result = await api("/api/orders/import", { method: "POST", body });
      modal.close();
      toast(`成功导入 ${result.imported} 条订单${result.skipped ? `，跳过 ${result.skipped} 行` : ""}`, "success");
      state.page = 1;
      await load();
    } catch (error) {
      toast(error.message, "error");
      submit.disabled = false;
      submit.textContent = "开始导入";
    }
  });
}

async function exportOrders() {
  try {
    await downloadFile(`/api/orders/export?${buildParams().toString()}`, "purchase-orders.xlsx");
    toast("导出成功，文件已开始下载", "success");
  } catch (error) {
    toast(error.message, "error");
  }
}
