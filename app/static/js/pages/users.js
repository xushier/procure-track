import { api } from "../api.js?v=1.1.5";
import {
  confirmDialog, emptyState, esc, icon, loadingState, openModal, roleBadge, toast,
} from "../ui.js?v=1.1.5";
import { createSelect } from "../controls.js?v=1.1.5";

let root = null;
let ctxRef = null;
let items = [];

export async function render(container, ctx) {
  root = container;
  ctxRef = ctx;
  container.innerHTML = `
    <div class="page-head">
      <div>
        <h2>账号与权限</h2>
        <p>管理员可管理全部账号；普通用户可维护采购订单数据。</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary" id="btnAddUser" type="button">${icon("plus", 16)}新增用户</button>
      </div>
    </div>
    <div class="card">
      <div class="table-wrap" id="userTable">${loadingState()}</div>
    </div>`;
  root.querySelector("#btnAddUser").addEventListener("click", () => openUserModal(null));
  root.querySelector("#userTable").addEventListener("click", (event) => {
    const editBtn = event.target.closest("[data-edit-user]");
    if (editBtn) {
      const user = items.find((item) => String(item.id) === editBtn.dataset.editUser);
      if (user) openUserModal(user);
      return;
    }
    const resetBtn = event.target.closest("[data-reset-user]");
    if (resetBtn) {
      const user = items.find((item) => String(item.id) === resetBtn.dataset.resetUser);
      if (user) openResetModal(user);
      return;
    }
    const delBtn = event.target.closest("[data-del-user]");
    if (delBtn) {
      const user = items.find((item) => String(item.id) === delBtn.dataset.delUser);
      if (user) deleteUser(user);
    }
  });
  await load();
}

async function load() {
  const wrap = root.querySelector("#userTable");
  try {
    const data = await api("/api/users");
    items = data.items;
    renderTable();
  } catch (error) {
    if (error.status === 401) throw error;
    if (wrap) wrap.innerHTML = emptyState("alert", "用户列表加载失败", error.message || "请稍后重试");
    toast(error.message, "error");
  }
}

function renderTable() {
  const wrap = root.querySelector("#userTable");
  if (!wrap) return;
  if (!items.length) {
    wrap.innerHTML = emptyState("users", "暂无用户");
    return;
  }
  const meId = ctxRef.me.id;
  const rows = items.map((user) => `
    <tr>
      <td>
        <span class="cell-main">${esc(user.username)}</span>
        ${user.id === meId ? '<span class="badge violet" style="margin-left:8px">当前账号</span>' : ""}
      </td>
      <td>${esc(user.display_name || user.username)}</td>
      <td>${roleBadge(user.role)}</td>
      <td>${user.is_active ? '<span class="badge green"><i class="dot"></i>启用</span>' : '<span class="badge gray"><i class="dot"></i>停用</span>'}</td>
      <td class="muted">${esc(user.created_at || "—")}</td>
      <td class="muted">${esc(user.last_login_at || "从未登录")}</td>
      <td class="actions" style="width:132px">
        <button class="icon-btn" type="button" data-edit-user="${user.id}" title="编辑账号">${icon("edit", 16)}</button>
        ${user.id !== meId ? `<button class="icon-btn" type="button" data-reset-user="${user.id}" title="重置密码">${icon("key", 16)}</button>` : ""}
        ${user.id !== meId ? `<button class="icon-btn danger" type="button" data-del-user="${user.id}" title="删除账号">${icon("trash", 16)}</button>` : ""}
      </td>
    </tr>`).join("");
  wrap.innerHTML = `<table class="data-table">
    <thead><tr>
      <th>用户名</th><th>显示名称</th><th>角色</th><th>状态</th><th>创建时间</th><th>最后登录</th>
      <th class="actions" style="width:132px">操作</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>`;

}

function openUserModal(user) {
  const isEdit = Boolean(user);
  const isSelf = isEdit && user.id === ctxRef.me.id;
  const modal = openModal({
    title: isEdit ? `编辑用户 · ${user.username}` : "新增用户",
    body: `
      <form id="userForm" class="form-grid">
        <label class="field"><span>用户名</span>
          <input class="input" name="username" value="${esc(isEdit ? user.username : "")}" ${isEdit ? "disabled" : ""} placeholder="2-32 位，可含中英文、数字" />
        </label>
        <label class="field"><span>显示名称</span>
          <input class="input" name="display_name" value="${esc(isEdit ? user.display_name || "" : "")}" placeholder="用于界面展示" />
        </label>
        <div class="field"><span>角色</span><div id="userRoleCtl"></div></div>
        <div class="field"><span>状态</span><div id="userActiveCtl"></div></div>
        ${isSelf
          ? `<div class="field field-full"><div class="hint-box info">修改自己的密码请使用右上角用户菜单中的“修改密码”。</div></div>`
          : `<label class="field field-full"><span>${isEdit ? "重置密码（留空则不修改）" : "登录密码"}</span>
              <input class="input" name="password" type="password" autocomplete="new-password" placeholder="至少 6 位字符" />
            </label>`}
        <div class="form-actions field-full">
          <button class="btn btn-ghost" type="button" data-cancel>取消</button>
          <button class="btn btn-primary" type="submit">${isEdit ? "保存修改" : "创建用户"}</button>
        </div>
      </form>`,
  });
  const form = modal.body.querySelector("#userForm");
  const roleCtl = createSelect({
    options: [
      { value: "user", label: "普通用户" },
      { value: "admin", label: "管理员" },
    ],
    value: isEdit ? user.role : "user",
  });
  const activeCtl = createSelect({
    options: [
      { value: "1", label: "启用" },
      { value: "0", label: "停用" },
    ],
    value: isEdit ? (user.is_active ? "1" : "0") : "1",
    disabled: !isEdit,
  });
  modal.body.querySelector("#userRoleCtl").appendChild(roleCtl.element);
  modal.body.querySelector("#userActiveCtl").appendChild(activeCtl.element);
  form.querySelector("[data-cancel]").addEventListener("click", () => modal.close());
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const get = (name) => form.elements[name].value.trim();
    const password = get("password");
    if (!isEdit && password.length < 6) {
      toast("登录密码至少需要 6 位", "error");
      return;
    }
    if (isEdit && password && password.length < 6) {
      toast("密码至少需要 6 位", "error");
      return;
    }
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      if (isEdit) {
        const payload = {
          display_name: get("display_name"),
          role: roleCtl.getValue(),
          is_active: activeCtl.getValue() !== "0",
        };
        if (password) payload.password = password;
        await api(`/api/users/${user.id}`, { method: "PUT", body: payload });
        toast("用户信息已更新", "success");
      } else {
        await api("/api/users", {
          method: "POST",
          body: {
            username: get("username"),
            display_name: get("display_name"),
            role: roleCtl.getValue(),
            password,
          },
        });
        toast("用户已创建", "success");
      }
      modal.close();
      await load();
    } catch (error) {
      toast(error.message, "error");
      submit.disabled = false;
    }
  });
}

function openResetModal(user) {
  const modal = openModal({
    title: `重置密码 · ${user.username}`,
    body: `
      <form id="resetForm" class="form-grid">
        <label class="field field-full"><span>新密码</span>
          <input class="input" name="password" type="password" autocomplete="new-password" placeholder="至少 6 位字符" required minlength="6" />
        </label>
        <label class="field field-full"><span>确认新密码</span>
          <input class="input" name="confirm" type="password" autocomplete="new-password" placeholder="再次输入新密码" required minlength="6" />
        </label>
        <div class="hint-box info field-full">重置密码后，该用户的所有登录会话将失效，需要使用新密码重新登录。</div>
        <div class="form-actions field-full">
          <button class="btn btn-ghost" type="button" data-cancel>取消</button>
          <button class="btn btn-primary" type="submit">重置密码</button>
        </div>
      </form>`,
  });
  const form = modal.body.querySelector("#resetForm");
  form.querySelector("[data-cancel]").addEventListener("click", () => modal.close());
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const password = form.elements.password.value;
    if (password !== form.elements.confirm.value) {
      toast("两次输入的密码不一致", "error");
      return;
    }
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      await api(`/api/users/${user.id}`, { method: "PUT", body: { password } });
      modal.close();
      toast("密码已重置", "success");
      await load();
    } catch (error) {
      toast(error.message, "error");
      submit.disabled = false;
    }
  });
}

async function deleteUser(user) {
  const ok = await confirmDialog({
    title: "删除用户",
    message: `确定删除账号 <strong>${esc(user.username)}</strong> 吗？该用户将无法再登录，历史操作日志会保留。`,
    confirmText: "删除账号",
    danger: true,
  });
  if (!ok) return;
  try {
    await api(`/api/users/${user.id}`, { method: "DELETE" });
    toast("用户已删除", "success");
    await load();
  } catch (error) {
    toast(error.message, "error");
  }
}
