import { api } from "../api.js?v=1.1.4";
import {
  debounce, emptyState, esc, icon, loadingState, logTone, paginationHtml, toast,
} from "../ui.js?v=1.1.4";
import { createSelect } from "../controls.js?v=1.1.4";

const state = { page: 1, pageSize: 20, q: "", username: "", action: "" };
let options = { users: [], actions: [] };
let root = null;
let loadSeq = 0;
let userCtl = null;
let actionCtl = null;

export async function render(container) {
  root = container;
  container.innerHTML = `
    <div class="card filter-card">
      <div class="filter-bar">
        <div class="search-box">
          ${icon("search", 16)}
          <input class="input" id="logSearch" placeholder="搜索操作人 / 动作 / 对象 / 详情 / IP" value="${esc(state.q)}" />
        </div>
        <div id="logUserCtl"></div>
        <div id="logActionCtl"></div>
        <button class="btn btn-ghost" id="logReset" type="button">${icon("refresh", 15)}重置</button>
      </div>
      <div class="table-meta">
        <div class="legend"><span>记录系统登录、数据变更、导入导出、备份恢复等关键操作</span></div>
        <div id="logInfo">正在加载…</div>
      </div>
      <div class="table-wrap" id="logTable">${loadingState()}</div>
      <div class="table-footer" id="logFooter"></div>
    </div>`;
  userCtl = createSelect({
    options: options.users,
    value: state.username,
    clearLabel: "全部操作人",
    searchable: true,
    onChange: (value) => {
      state.username = value;
      state.page = 1;
      load();
    },
  });
  actionCtl = createSelect({
    options: options.actions,
    value: state.action,
    clearLabel: "全部动作",
    searchable: true,
    onChange: (value) => {
      state.action = value;
      state.page = 1;
      load();
    },
  });
  root.querySelector("#logUserCtl").appendChild(userCtl.element);
  root.querySelector("#logActionCtl").appendChild(actionCtl.element);
  bindEvents();
  await load();
}

function bindEvents() {
  const search = root.querySelector("#logSearch");
  search.addEventListener("input", debounce(() => {
    state.q = search.value;
    state.page = 1;
    load();
  }, 320));
  search.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      state.q = search.value;
      state.page = 1;
      load();
    }
  });
  root.querySelector("#logReset").addEventListener("click", () => {
    state.q = "";
    state.username = "";
    state.action = "";
    state.page = 1;
    root.querySelector("#logSearch").value = "";
    userCtl.setValue("");
    actionCtl.setValue("");
    load();
  });

  const footer = root.querySelector("#logFooter");
  footer.addEventListener("click", (event) => {
    const button = event.target.closest("[data-page]");
    if (!button || button.disabled) return;
    state.page = Number(button.dataset.page);
    load();
  });
}

async function load() {
  const seq = ++loadSeq;
  const wrap = root.querySelector("#logTable");
  if (wrap) wrap.innerHTML = loadingState();
  const params = new URLSearchParams();
  if (state.q.trim()) params.set("q", state.q.trim());
  if (state.username) params.set("username", state.username);
  if (state.action) params.set("action", state.action);
  params.set("page", state.page);
  params.set("page_size", state.pageSize);
  try {
    const data = await api(`/api/logs?${params.toString()}`);
    if (seq !== loadSeq) return;
    state.page = data.page;
    syncOptions(data.options);
    renderTable(data);
    renderFooter(data);
    const info = root.querySelector("#logInfo");
    if (info) info.innerHTML = `共 <strong>${data.total}</strong> 条日志`;
  } catch (error) {
    if (seq !== loadSeq) return;
    if (error.status === 401) throw error;
    if (wrap) wrap.innerHTML = emptyState("alert", "日志加载失败", error.message || "请稍后重试");
    toast(error.message, "error");
  }
}

function syncOptions(next) {
  const changed = JSON.stringify(next) !== JSON.stringify(options);
  options = next;
  if (!changed) return;
  userCtl?.setOptions(options.users);
  actionCtl?.setOptions(options.actions);
}

function renderTable(data) {
  const wrap = root.querySelector("#logTable");
  if (!wrap) return;
  if (!data.items.length) {
    wrap.innerHTML = emptyState("logs", "暂无操作日志", state.q || state.username || state.action ? "尝试调整筛选条件" : "系统操作记录将显示在这里");
    return;
  }
  const rows = data.items.map((log) => `
    <tr>
      <td class="muted nowrap">${esc(log.at)}</td>
      <td><span class="cell-main">${esc(log.username || "—")}</span></td>
      <td><span class="badge ${logTone(log.action)}">${esc(log.action || "—")}</span></td>
      <td><span class="cell-ellipsis" title="${esc(log.target)}">${esc(log.target || "—")}</span></td>
      <td><span class="log-detail cell-ellipsis" title="${esc(log.detail)}">${esc(log.detail || "—")}</span></td>
      <td class="code-tag">${esc(log.ip || "—")}</td>
    </tr>`).join("");
  wrap.innerHTML = `<table class="data-table">
    <thead><tr>
      <th>时间</th><th>操作人</th><th>动作</th><th>对象</th><th>详情</th><th>IP 地址</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function renderFooter(data) {
  const footer = root.querySelector("#logFooter");
  if (!footer) return;
  footer.innerHTML = `
    <div class="foot-info">
      <span>共 <strong>${data.total}</strong> 条 · 第 ${data.page} / ${data.pages} 页</span>
      <span class="page-size">每页 <span id="logPageSizeCtl"></span> 条</span>
    </div>
    ${paginationHtml(data.page, data.pages)}`;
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
  footer.querySelector("#logPageSizeCtl").appendChild(sizeCtl.element);
}
