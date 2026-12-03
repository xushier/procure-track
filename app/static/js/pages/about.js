import { esc, icon } from "../ui.js?v=1.1.1";

const FEATURES = [
  { icon: "layers", title: "采购台账", desc: "集中维护采购订单，支持搜索、筛选、排序、列显隐与懒加载 / 分页浏览。" },
  { icon: "clock", title: "交期预警", desc: "自定义预警天数 N，临期与逾期订单自动高亮，仅对未完结订单生效。" },
  { icon: "upload", title: "导入导出", desc: "兼容 Excel 表头，支持追加 / 覆盖导入，并按当前筛选条件导出。" },
  { icon: "trash", title: "回收站", desc: "订单删除后进入回收站，可恢复或由管理员彻底删除。" },
  { icon: "users", title: "多用户", desc: "管理员与普通用户角色分离，账号启用、停用与密码管理。" },
  { icon: "logs", title: "操作日志", desc: "记录登录、数据变更、导入导出、备份恢复等关键操作。" },
  { icon: "database", title: "备份恢复", desc: "一键下载 SQLite 数据库备份，上传备份文件即可完整恢复。" },
  { icon: "palette", title: "外观定制", desc: "站点名称与 Logo 自定义，明暗模式、六种主题色与可折叠侧边栏。" },
  { icon: "shield", title: "权限与安全", desc: "PBKDF2 密码哈希、HttpOnly 会话 Cookie 与管理员权限校验。" },
];

const TECH = ["Python 3.12", "FastAPI", "SQLite", "openpyxl", "原生 JavaScript", "Docker", "响应式设计"];

export async function render(container, ctx) {
  const meta = ctx.meta;
  const version = meta.version || "1.0.0";
  const changelog = meta.changelog || [];
  const logo = meta.logo
    ? `<img src="${esc(meta.logo)}" alt="${esc(meta.site_name)}" />`
    : icon("box", 30);

  container.innerHTML = `
    <div class="card" style="margin-bottom:16px">
      <div class="about-hero">
        <div class="about-logo">${logo}</div>
        <div>
          <h2>${esc(meta.site_name)}</h2>
          <p>${esc(meta.site_subtitle || "采购订单 · 在途跟踪")} · 轻量级采购在途管理平台</p>
        </div>
        <div class="about-version">
          <div class="v">v${esc(version)}</div>
          <small>构建日期 ${esc(meta.build || "2026-12-03")}</small>
        </div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <div class="card-head"><div><h3>功能概览</h3><p>覆盖采购在途管理的核心场景</p></div></div>
      <div class="feature-grid">
        ${FEATURES.map((feature) => `
          <div class="feature-item">
            <div class="f-ico">${icon(feature.icon, 18)}</div>
            <h4>${feature.title}</h4>
            <p>${feature.desc}</p>
          </div>`).join("")}
      </div>
    </div>

    <div class="settings-grid">
      <div class="card">
        <div class="card-head"><div><h3>版本与更新日志</h3><p>记录系统功能演进</p></div></div>
        <div class="timeline">
          ${changelog.map((entry) => `
            <div class="timeline-item">
              <div class="timeline-head">
                <strong>v${esc(entry.version)}</strong>
                <span class="badge violet">${esc(entry.title || "")}</span>
                <span class="date">${esc(entry.date || "")}</span>
              </div>
              <ul class="timeline-list">
                ${(entry.items || []).map((item) => `<li>${esc(item)}</li>`).join("")}
              </ul>
            </div>`).join("")}
        </div>
      </div>

      <div class="settings-stack">
        <div class="card">
          <div class="card-head"><div><h3>技术栈</h3><p>轻量、可离线部署</p></div></div>
          <div class="tech-chips">
            ${TECH.map((item) => `<span class="chip">${esc(item)}</span>`).join("")}
          </div>
        </div>
        <div class="card card-pad">
          <div class="section-title">${icon("info", 17)}部署说明</div>
          <div class="modal-text">
            <p>· 使用 Docker Compose 一键部署，数据持久化在挂载卷中。</p>
            <p>· 默认管理员账号为 <strong>admin</strong>，初始密码可通过环境变量设置。</p>
            <p>· 首次启动会自动导入内置的采购订单 Excel 数据（仅当订单表为空时）。</p>
            <p>· 所有日期按东八区（Asia/Shanghai）计算，交期预警在页面加载时更新。</p>
          </div>
        </div>
      </div>
    </div>

    <div class="about-foot">${esc(meta.site_name)} · v${esc(version)} · 基于 FastAPI 与 SQLite 构建</div>`;
}
