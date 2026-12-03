import { api } from "../api.js?v=1.1.5";
import {
  confirmDialog, debounce, emptyState, esc, fmtDate, fmtNumber, icon,
  loadingState, paginationHtml, toast,
} from "../ui.js?v=1.1.5";
import { createSelect } from "../controls.js?v=1.1.5";

const state = { page: 1, pageSize: 20, q: "" };
let currentData = null;
let root = null;
let ctxRef = null;
let loadSeq = 0;

export async function render(container, ctx) {
  root = container;
  ctxRef = ctx;
  const isAdmin = ctx.me.role === "admin";

  container.innerHTML = `
    <div class="page-head">
      <div>
        <h2>已删除订单</h2>
        <p>删除的订单会保留在这里，可随时恢复；彻底删除后不可找回。</p>
      </div>
      <div class="page-actions">
        ${isAdmin ? `<button class="btn btn-danger-ghost" id="btnEmpty" type="button">${icon("trash", 16)}清空回收站</button>` : ""}
      </div>
    </div>
    <div class="card filter-card">
      <div class="filter-bar">
        <div class="search-box">
          ${icon("search", 16)}
          <input class="input" id="trashSearch" placeholder="搜索单号 / 物料 / 规格 / 供应商 / 客户需求" value="${esc(state.q)}" />
        </div>
        <div class="table-meta" style="border:0;background:transparent;padding:0;margin-left:auto;">
          <div id="trashInfo">正在加载…</div>
        </div>
      </div>
      <div class="table-wrap" id="trashTable">${loadingState()}</div>
      <div class="table-footer" id="trashFooter"></div>
    </div>`;

  bindEvents(isAdmin);
  await load();
}

function bindEvents(isAdmin) {
  const search = root.querySelector("#trashSearch");
  search.addEventListener("input", debounce(() => {
    state.q = search.value;
    state.page = 1;
    load();
  }, 320));

  const wrap = root.querySelector("#trashTable");
  wrap.addEventListener("click", async (event) => {
    const restoreBtn = event.target.closest("[data-restore]");
    if (restoreBtn) {
      const order = (currentData?.items || []).find((item) => String(item.id) === restoreBtn.dataset.restore);
      if (order) await restoreOrder(order);
      return;
    }
    const purgeBtn = event.target.closest("[data-purge]");
    if (purgeBtn) {
      const order = (currentData?.items || []).find((item) => String(item.id) === purgeBtn.dataset.purge);
      if (order) await purgeOrder(order);
    }
  });

  const footer = root.querySelector("#trashFooter");
  footer.addEventListener("click", (event) => {
    const button = event.target.closest("[data-page]");
    if (!button || button.disabled) return;
    state.page = Number(button.dataset.page);
    load();
  });

  if (isAdmin) {
    const emptyBtn = root.querySelector("#btnEmpty");
    if (emptyBtn) {
      emptyBtn.addEventListener("click", async () => {
        const ok = await confirmDialog({
          title: "清空回收站",
          message: "将<strong>彻底删除回收站中的全部订单</strong>，该操作不可恢复。确定继续吗？",
          confirmText: "彻底删除",
          danger: true,
        });
        if (!ok) return;
        try {
          const result = await api("/api/trash/empty", { method: "POST" });
          toast(`已彻底删除 ${result.count} 条订单`, "success");
          state.page = 1;
          await load();
        } catch (error) {
          toast(error.message, "error");
        }
      });
    }
  }
}

async function load() {
  const seq = ++loadSeq;
  const wrap = root.querySelector("#trashTable");
  if (wrap) wrap.innerHTML = loadingState();
  const params = new URLSearchParams();
  if (state.q.trim()) params.set("q", state.q.trim());
  params.set("page", state.page);
  params.set("page_size", state.pageSize);
  try {
    const data = await api(`/api/trash?${params.toString()}`);
    if (seq !== loadSeq) return;
    currentData = data;
    state.page = data.page;
    renderTable(data);
    renderFooter(data);
    const info = root.querySelector("#trashInfo");
    if (info) info.textContent = `共 ${fmtNumber(data.total)} 条已删除订单`;
  } catch (error) {
    if (seq !== loadSeq) return;
    if (error.status === 401) throw error;
    if (wrap) {
      wrap.innerHTML = emptyState("alert", "回收站加载失败", error.message || "请稍后重试");
    }
    toast(error.message, "error");
  }
}

function renderTable(data) {
  const wrap = root.querySelector("#trashTable");
  if (!wrap) return;
  if (!data.items.length) {
    wrap.innerHTML = emptyState(
      "trash",
      state.q ? "没有匹配的已删除订单" : "回收站是空的",
      state.q ? "尝试更换关键词" : "被删除的订单会自动出现在这里"
    );
    return;
  }
  const isAdmin = ctxRef.me.role === "admin";
  const rows = data.items.map((order) => `
    <tr>
      <td>${order.doc_type ? esc(order.doc_type) : '<span class="muted">—</span>'}</td>
      <td><span class="cell-main">${order.doc_no ? esc(order.doc_no) : '<span class="muted">—</span>'}</span></td>
      <td><span class="cell-ellipsis" title="${esc(order.material_name)}">${order.material_name ? esc(order.material_name) : '<span class="muted">—</span>'}</span></td>
      <td><span class="cell-ellipsis" title="${esc(order.spec)}">${order.spec ? esc(order.spec) : '<span class="muted">—</span>'}</span></td>
      <td class="num">${fmtNumber(order.quantity)}</td>
      <td>${order.delivery_date ? esc(fmtDate(order.delivery_date)) : '<span class="muted">—</span>'}</td>
      <td class="muted">${esc(order.deleted_at || "—")}</td>
      <td>${esc(order.deleted_by || "—")}</td>
      <td class="actions" style="width:120px">
        <button class="icon-btn accent" type="button" data-restore="${order.id}" title="恢复订单">${icon("restore", 16)}</button>
        ${isAdmin ? `<button class="icon-btn danger" type="button" data-purge="${order.id}" title="彻底删除">${icon("trash", 16)}</button>` : ""}
      </td>
    </tr>`).join("");
  wrap.innerHTML = `<table class="data-table">
    <thead><tr>
      <th>单据类型</th><th>单据编号</th><th>物料名称</th><th>规格型号</th>
      <th class="num">采购数量</th><th>交货日期</th><th>删除时间</th><th>删除人</th>
      <th class="actions" style="width:120px">操作</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function renderFooter(data) {
  const footer = root.querySelector("#trashFooter");
  if (!footer) return;
  footer.innerHTML = `
    <div class="foot-info">
      <span>共 <strong>${fmtNumber(data.total)}</strong> 条 · 第 ${data.page} / ${data.pages} 页</span>
      <span class="page-size">每页 <span id="trashPageSizeCtl"></span> 条</span>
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
  footer.querySelector("#trashPageSizeCtl").appendChild(sizeCtl.element);
}

async function restoreOrder(order) {
  const ok = await confirmDialog({
    title: "恢复订单",
    message: `确定恢复订单 <strong>${esc(order.doc_no || order.material_name || `#${order.id}`)}</strong> 吗？`,
    confirmText: "恢复",
  });
  if (!ok) return;
  try {
    await api(`/api/orders/${order.id}/restore`, { method: "POST" });
    toast("订单已恢复", "success");
    await load();
  } catch (error) {
    toast(error.message, "error");
  }
}

async function purgeOrder(order) {
  const ok = await confirmDialog({
    title: "彻底删除订单",
    message: `将<strong>永久删除</strong>订单 <strong>${esc(order.doc_no || order.material_name || `#${order.id}`)}</strong>，此操作不可恢复。`,
    confirmText: "永久删除",
    danger: true,
  });
  if (!ok) return;
  try {
    await api(`/api/orders/${order.id}/purge`, { method: "DELETE" });
    toast("订单已彻底删除", "success");
    await load();
  } catch (error) {
    toast(error.message, "error");
  }
}
