import { api } from "./api.js?v=1.1.4";
import { bindThemeControls, initTheme, themeControlsHtml } from "./theme.js?v=1.1.4";
import { esc, icon, loadingState, openModal, toast } from "./ui.js?v=1.1.4";
import * as OrdersPage from "./pages/orders.js?v=1.1.4";
import * as TrashPage from "./pages/trash.js?v=1.1.4";
import * as LogsPage from "./pages/logs.js?v=1.1.4";
import * as UsersPage from "./pages/users.js?v=1.1.4";
import * as SettingsPage from "./pages/settings.js?v=1.1.4";
import * as AboutPage from "./pages/about.js?v=1.1.4";

const DEFAULT_META = {
  site_name: "在途采购管理",
  site_subtitle: "采购订单 · 在途跟踪",
  logo: "",
  warning_days: 3,
  version: "1.1.4",
  changelog: [],
};

const ROUTES = {
  orders: {
    title: "采购订单",
    subtitle: "采购台账 · 交期预警 · 入库进度",
    icon: "box",
    module: OrdersPage,
  },
  trash: {
    title: "回收站",
    subtitle: "已删除订单可恢复或彻底删除",
    icon: "trash",
    module: TrashPage,
  },
  logs: {
    title: "操作日志",
    subtitle: "系统关键操作审计记录",
    icon: "logs",
    module: LogsPage,
    admin: true,
  },
  users: {
    title: "用户管理",
    subtitle: "账号、角色与登录状态",
    icon: "users",
    module: UsersPage,
    admin: true,
  },
  settings: {
    title: "系统设置",
    subtitle: "站点信息、交期预警与数据备份",
    icon: "settings",
    module: SettingsPage,
    admin: true,
  },
  about: {
    title: "关于系统",
    subtitle: "版本信息与更新日志",
    icon: "info",
    module: AboutPage,
  },
};

const state = {
  meta: { ...DEFAULT_META },
  me: null,
  route: "",
};

initTheme();

function defaultLogo() {
  return icon("box", 20);
}

function brandLogoHtml(meta = state.meta) {
  return meta.logo
    ? `<img src="${esc(meta.logo)}" alt="${esc(meta.site_name)}" />`
    : defaultLogo();
}

function roleText(role) {
  return role === "admin" ? "管理员" : "普通用户";
}

async function boot() {
  try {
    state.meta = await api("/api/meta");
  } catch (error) {
    state.meta = { ...DEFAULT_META };
  }
  try {
    const data = await api("/api/me");
    state.me = data.user;
    renderShell();
    handleRoute();
  } catch (error) {
    renderLogin();
  }
  document.addEventListener("click", (event) => {
    const wrap = document.querySelector(".user-wrap");
    if (wrap && !wrap.contains(event.target)) {
      const menu = document.getElementById("userMenu");
      if (menu) menu.classList.remove("open");
    }
  });
}

/* ------------------------------- 登录页 ------------------------------- */
function renderLogin() {
  document.title = `登录 · ${state.meta.site_name}`;
  const app = document.getElementById("app");
  app.className = "";
  const lastUser = localStorage.getItem("qhe-last-user") || "";
  app.innerHTML = `
    <div class="auth">
      <section class="auth-brand">
        <div>
          <div class="auth-brand-top">
            <div class="auth-logo-mark">${brandLogoHtml()}</div>
            <div>
              <div class="auth-brand-name">${esc(state.meta.site_name)}</div>
              <div class="auth-brand-sub">${esc(state.meta.site_subtitle || "采购订单 · 在途跟踪")}</div>
            </div>
          </div>
          <div class="auth-hero">
            <h1>让每一笔采购<br /><em>在途进度</em>都清晰可见</h1>
            <p>集中管理采购订单、入库进度与交期预警，随时掌握供应商交付情况，减少遗漏与逾期。</p>
            <div class="auth-points">
              <div class="auth-point"><span class="point-ico">${icon("layers", 14)}</span>采购台账统一管理，筛选、搜索、排序一应俱全</div>
              <div class="auth-point"><span class="point-ico">${icon("clock", 14)}</span>临期与逾期自动高亮，交期风险提前发现</div>
              <div class="auth-point"><span class="point-ico">${icon("shield", 14)}</span>多用户权限、操作日志与数据备份，安全可控</div>
            </div>
          </div>
        </div>
        <div class="auth-brand-foot">
          <span>版本 v${esc(state.meta.version)}</span>
          <span>数据存储于本地服务</span>
        </div>
      </section>
      <section class="auth-panel">
        <div class="auth-theme">${themeControlsHtml()}</div>
        <div class="auth-card">
          <h2>欢迎回来</h2>
          <p class="auth-desc">登录后管理采购订单与交期进度</p>
          <div class="auth-error" id="authError"></div>
          <form id="loginForm" autocomplete="on">
            <label class="field">
              <span>用户名</span>
              <input class="input" id="loginUser" name="username" value="${esc(lastUser)}" autocomplete="username" placeholder="请输入用户名" required />
            </label>
            <label class="field">
              <span>密码</span>
              <input class="input" id="loginPass" name="password" type="password" autocomplete="current-password" placeholder="请输入密码" required />
            </label>
            <button class="btn btn-primary btn-block auth-submit" id="loginBtn" type="submit">登 录</button>
          </form>
          <div class="auth-foot">如忘记密码，请联系系统管理员重置</div>
        </div>
        <div class="auth-version">v${esc(state.meta.version)}</div>
      </section>
    </div>`;
  bindThemeControls(app);

  const form = document.getElementById("loginForm");
  const errorBox = document.getElementById("authError");
  const button = document.getElementById("loginBtn");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const username = document.getElementById("loginUser").value.trim();
    const password = document.getElementById("loginPass").value;
    if (!username || !password) {
      errorBox.textContent = "请输入用户名和密码";
      errorBox.classList.add("show");
      return;
    }
    errorBox.classList.remove("show");
    button.disabled = true;
    button.textContent = "登录中…";
    try {
      const data = await api("/api/login", { method: "POST", body: { username, password } });
      state.me = data.user;
      localStorage.setItem("qhe-last-user", username);
      try {
        state.meta = await api("/api/meta");
      } catch (e) {}
      renderShell();
      if (!location.hash) history.replaceState(null, "", "#/orders");
      handleRoute();
      toast(`欢迎回来，${state.me.display_name || state.me.username}`, "success");
    } catch (error) {
      errorBox.textContent = error.message || "登录失败";
      errorBox.classList.add("show");
      button.disabled = false;
      button.textContent = "登 录";
    }
  });
}

/* ------------------------------- 主框架 ------------------------------- */
function navItem(routeId) {
  const route = ROUTES[routeId];
  return `<a class="nav-item" href="#/${routeId}" data-nav="${routeId}" title="${esc(route.title)}">
    ${icon(route.icon, 17)}<span>${route.title}</span>
  </a>`;
}

function renderShell() {
  const meta = state.meta;
  const isAdmin = state.me && state.me.role === "admin";
  document.title = meta.site_name;
  const app = document.getElementById("app");
  app.className = "";
  const initial = (state.me.display_name || state.me.username || "U").slice(0, 1).toUpperCase();
  const collapsed = localStorage.getItem("qhe-sidebar-collapsed") === "1";
  app.innerHTML = `
    <div class="shell ${collapsed ? "sidebar-collapsed" : ""}" id="shell">
      <div class="sidebar-backdrop" id="sidebarBackdrop"></div>
      <aside class="sidebar">
        <div class="sidebar-brand">
          <div class="brand-mark" data-brand-logo>${brandLogoHtml()}</div>
          <div class="brand-text">
            <div class="brand-name" data-brand-name>${esc(meta.site_name)}</div>
            <div class="brand-sub" data-brand-sub>${esc(meta.site_subtitle || "采购订单 · 在途跟踪")}</div>
          </div>
        </div>
        <nav class="sidebar-nav">
          <div class="nav-label">采购数据</div>
          ${navItem("orders")}
          ${navItem("trash")}
          ${isAdmin ? '<div class="nav-label">系统管理</div>' : ""}
          ${isAdmin ? navItem("logs") + navItem("users") + navItem("settings") : ""}
          <div class="nav-label">帮助</div>
          ${navItem("about")}
        </nav>
        <div class="sidebar-foot">
          <div class="foot-site" data-brand-foot>${esc(meta.site_name)}</div>
          <div class="foot-row"><span>版本 v${esc(meta.version)}</span><span>在途采购</span></div>
        </div>
      </aside>
      <div class="main">
        <header class="topbar">
          <button class="icon-btn only-mobile" id="menuBtn" type="button" title="菜单">${icon("menu", 20)}</button>
          <button class="icon-btn only-desktop" id="sidebarToggle" type="button" title="${collapsed ? "展开侧边栏" : "折叠侧边栏"}">${icon("panelLeft", 18)}</button>
          <div class="topbar-title">
            <h1 id="pageTitle">采购订单</h1>
            <p id="pageSubtitle">采购台账 · 交期预警 · 入库进度</p>
          </div>
          <div class="topbar-actions">
            <span class="warning-pill" title="可在系统设置中调整预警天数"><i class="dot"></i>临期预警 <strong id="warnDays">${esc(meta.warning_days)}</strong> 天</span>
            ${themeControlsHtml()}
            <div class="user-wrap">
              <button class="user-btn" id="userBtn" type="button">
                <span class="avatar">${esc(initial)}</span>
                <span class="user-meta">
                  <strong>${esc(state.me.display_name || state.me.username)}</strong>
                  <small>${roleText(state.me.role)}</small>
                </span>
                ${icon("chevronDown", 15)}
              </button>
              <div class="menu" id="userMenu">
                <div class="menu-head">
                  <strong>${esc(state.me.display_name || state.me.username)}</strong>
                  <small>${esc(state.me.username)} · ${roleText(state.me.role)}</small>
                </div>
                <div class="menu-sep"></div>
                <button class="menu-item" type="button" id="changePwdBtn">${icon("key", 16)}修改密码</button>
                <button class="menu-item danger" type="button" id="logoutBtn">${icon("logout", 16)}退出登录</button>
              </div>
            </div>
          </div>
        </header>
        <main class="content" id="view"></main>
      </div>
    </div>`;

  bindThemeControls(app);
  bindShellEvents();
}

function bindShellEvents() {
  const shell = document.getElementById("shell");
  const menuBtn = document.getElementById("menuBtn");
  const backdrop = document.getElementById("sidebarBackdrop");
  if (menuBtn) menuBtn.addEventListener("click", () => shell.classList.toggle("sidebar-open"));
  if (backdrop) backdrop.addEventListener("click", () => shell.classList.remove("sidebar-open"));

  const sidebarToggle = document.getElementById("sidebarToggle");
  if (sidebarToggle) {
    sidebarToggle.addEventListener("click", () => {
      const collapsed = shell.classList.toggle("sidebar-collapsed");
      localStorage.setItem("qhe-sidebar-collapsed", collapsed ? "1" : "0");
      sidebarToggle.title = collapsed ? "展开侧边栏" : "折叠侧边栏";
    });
  }

  document.querySelectorAll("[data-nav]").forEach((link) => {
    link.addEventListener("click", () => shell.classList.remove("sidebar-open"));
  });

  const userBtn = document.getElementById("userBtn");
  const userMenu = document.getElementById("userMenu");
  userBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    userMenu.classList.toggle("open");
  });

  document.getElementById("changePwdBtn").addEventListener("click", () => {
    userMenu.classList.remove("open");
    openChangePassword();
  });

  document.getElementById("logoutBtn").addEventListener("click", async () => {
    userMenu.classList.remove("open");
    try {
      await api("/api/logout", { method: "POST" });
    } catch (error) {}
    state.me = null;
    history.replaceState(null, "", location.pathname);
    try {
      state.meta = await api("/api/meta");
    } catch (error) {}
    renderLogin();
    toast("已退出登录", "success");
  });
}

function openChangePassword() {
  const modal = openModal({
    title: "修改密码",
    body: `
      <form id="pwdForm" class="form-grid">
        <label class="field field-full"><span>原密码</span>
          <input class="input" name="old_password" type="password" autocomplete="current-password" placeholder="请输入当前密码" required />
        </label>
        <label class="field field-full"><span>新密码</span>
          <input class="input" name="new_password" type="password" autocomplete="new-password" placeholder="至少 6 位字符" required minlength="6" />
        </label>
        <label class="field field-full"><span>确认新密码</span>
          <input class="input" name="confirm_password" type="password" autocomplete="new-password" placeholder="再次输入新密码" required minlength="6" />
        </label>
        <div class="form-actions field-full">
          <button type="button" class="btn btn-ghost" data-cancel>取消</button>
          <button type="submit" class="btn btn-primary">保存新密码</button>
        </div>
      </form>`,
  });
  const form = modal.body.querySelector("#pwdForm");
  form.querySelector("[data-cancel]").addEventListener("click", () => modal.close());
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const next = data.get("new_password");
    if (next !== data.get("confirm_password")) {
      toast("两次输入的新密码不一致", "error");
      return;
    }
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      await api("/api/me/password", {
        method: "POST",
        body: { old_password: data.get("old_password"), new_password: next },
      });
      modal.close();
      toast("密码已更新", "success");
    } catch (error) {
      toast(error.message, "error");
      submit.disabled = false;
    }
  });
}

function updateBrand() {
  document.querySelectorAll("[data-brand-name]").forEach((node) => {
    node.textContent = state.meta.site_name;
  });
  document.querySelectorAll("[data-brand-sub]").forEach((node) => {
    node.textContent = state.meta.site_subtitle || "采购订单 · 在途跟踪";
  });
  document.querySelectorAll("[data-brand-logo]").forEach((node) => {
    node.innerHTML = brandLogoHtml();
  });
  document.querySelectorAll("[data-brand-foot]").forEach((node) => {
    node.textContent = state.meta.site_name;
  });
  const warnDays = document.getElementById("warnDays");
  if (warnDays) warnDays.textContent = state.meta.warning_days;
}

async function refreshMeta() {
  try {
    state.meta = await api("/api/meta");
    updateBrand();
  } catch (error) {}
}

/* ------------------------------- 路由 ------------------------------- */
async function handleRoute() {
  if (!state.me) {
    renderLogin();
    return;
  }
  const raw = (location.hash || "#/orders").replace(/^#\/?/, "");
  const routeId = ROUTES[raw] ? raw : "orders";
  const route = ROUTES[routeId];
  if (route.admin && state.me.role !== "admin") {
    toast("需要管理员权限", "warn");
    location.hash = "#/orders";
    return;
  }
  state.route = routeId;
  document.title = `${route.title} · ${state.meta.site_name}`;
  const titleNode = document.getElementById("pageTitle");
  const subNode = document.getElementById("pageSubtitle");
  if (titleNode) titleNode.textContent = route.title;
  if (subNode) subNode.textContent = route.subtitle;
  document.querySelectorAll("[data-nav]").forEach((node) => {
    node.classList.toggle("active", node.dataset.nav === routeId);
  });
  const view = document.getElementById("view");
  if (!view) return;
  view.innerHTML = loadingState();
  view.classList.remove("page-fade");
  void view.offsetWidth;
  view.classList.add("page-fade");
  try {
    await route.module.render(view, {
      me: state.me,
      meta: state.meta,
      refreshMeta,
    });
  } catch (error) {
    if (error && error.status === 401) {
      state.me = null;
      renderLogin();
      return;
    }
    view.innerHTML = `<div class="card">${loadingState(error.message || "页面加载失败")}</div>`;
    toast(error.message || "页面加载失败", "error");
  }
  window.scrollTo({ top: 0, behavior: "instant" });
}

window.addEventListener("hashchange", () => {
  if (state.me) handleRoute();
});

boot();
