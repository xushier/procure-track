import { api, downloadFile } from "../api.js?v=1.1.4";
import { esc, icon, loadingState, confirmDialog, formatBytes, openModal, toast } from "../ui.js?v=1.1.4";

let root = null;
let ctxRef = null;
let settings = null;
let stats = null;
let logoData = "";

export async function render(container, ctx) {
  root = container;
  ctxRef = ctx;
  container.innerHTML = loadingState("正在加载设置…").replace("table-loading", "table-loading").replace("</div>", "</div>");
  try {
    const data = await api("/api/settings");
    settings = data.settings;
    stats = data.stats;
    logoData = settings.logo || "";
    renderPage();
  } catch (error) {
    if (error.status === 401) throw error;
    container.innerHTML = `<div class="card"><div class="empty-state">
      <div class="empty-ico">${icon("alert", 24)}</div><h4>设置加载失败</h4><p>${esc(error.message)}</p>
    </div></div>`;
    toast(error.message, "error");
  }
}

function renderPage() {
  root.innerHTML = `
    <div class="page-head">
      <div>
        <h2>站点与数据</h2>
        <p>自定义站点名称与 Logo，配置交期预警天数，并管理数据备份。</p>
      </div>
    </div>
    <div class="settings-grid">
      <div class="settings-stack">
        <div class="card card-pad">
          <div class="section-title">${icon("settings", 17)}站点信息</div>
          <form id="siteForm" class="form-grid">
            <label class="field"><span>站点名称</span>
              <input class="input" name="site_name" maxlength="30" value="${esc(settings.site_name)}" placeholder="显示在侧边栏与登录页" required />
            </label>
            <label class="field"><span>站点副标题</span>
              <input class="input" name="site_subtitle" maxlength="60" value="${esc(settings.site_subtitle)}" placeholder="如：采购订单 · 在途跟踪" />
            </label>
            <div class="field field-full">
              <span>站点 Logo</span>
              <div class="logo-row">
                <div class="logo-preview" id="logoPreview">${logoPreviewHtml()}</div>
                <div class="logo-actions">
                  <div style="display:flex;gap:8px">
                    <button class="btn btn-ghost btn-sm" type="button" id="btnUploadLogo">${icon("upload", 14)}上传 Logo</button>
                    <button class="btn btn-ghost btn-sm" type="button" id="btnRemoveLogo" ${logoData ? "" : "disabled"}>${icon("x", 14)}移除</button>
                  </div>
                  <div class="hint">建议使用正方形图片（PNG / JPG / SVG / WebP），不超过 512KB。</div>
                </div>
              </div>
              <input class="file-hidden" id="logoFile" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" />
            </div>
            <label class="field"><span>交期预警天数 N</span>
              <input class="input" name="warning_days" type="number" min="1" max="365" step="1" value="${esc(settings.warning_days)}" required />
            </label>
            <div class="field" style="justify-content:flex-end">
              <div class="hint" style="padding-bottom:8px">交货日期进入 N 天内或已逾期，且订单仍未完结时，台账对应行将高亮显示。</div>
            </div>
            <div class="form-actions field-full">
              <button class="btn btn-primary" type="submit" id="btnSaveSite">保存设置</button>
            </div>
          </form>
        </div>

        <div class="card card-pad">
          <div class="section-title">${icon("database", 17)}数据概况</div>
          <div class="info-list">
            <div class="info-item"><span>采购订单</span><strong>${stats.orders} 条</strong></div>
            <div class="info-item"><span>回收站</span><strong>${stats.trash} 条</strong></div>
            <div class="info-item"><span>系统用户</span><strong>${stats.users} 个</strong></div>
            <div class="info-item"><span>数据库大小</span><strong>${formatBytes(stats.db_size)}</strong></div>
            <div class="info-item"><span>当前版本</span><strong>v${esc(stats.version)}</strong></div>
            <div class="info-item"><span>数据存储</span><strong>SQLite</strong></div>
          </div>
        </div>
      </div>

      <div class="settings-stack">
        <div class="card card-pad">
          <div class="section-title">${icon("shield", 17)}数据备份</div>
          <p class="modal-text" style="margin-bottom:14px">
            备份文件包含全部订单、回收站、用户账号、操作日志与站点设置，可直接下载保存。
          </p>
          <div class="backup-actions">
            <button class="btn btn-ghost" type="button" id="btnBackup">${icon("download", 16)}下载数据库备份</button>
          </div>
          <div class="form-section" style="margin-top:18px">${icon("upload", 15)}恢复备份</div>
          <p class="modal-text" style="margin-bottom:12px">
            选择之前下载的 <strong>.db</strong> 备份文件进行恢复。恢复会覆盖当前全部数据，操作完成后需要重新登录。
          </p>
          <div class="backup-actions">
            <button class="btn btn-danger-ghost" type="button" id="btnRestore">${icon("restore", 16)}上传备份并恢复</button>
          </div>
          <input class="file-hidden" id="restoreFile" type="file" accept=".db,.sqlite,.sqlite3" />
          <div class="danger-zone">
            <h4>危险操作</h4>
            <p>恢复备份将使用备份文件中的用户、订单与日志完全替换当前数据库。请务必确认文件来源可靠，并建议在操作前先下载一份当前备份。</p>
          </div>
        </div>

        <div class="card card-pad">
          <div class="section-title">${icon("info", 17)}说明</div>
          <div class="modal-text">
            <p>· 单价 × 采购数量自动计算总价；采购数量 − 累计入库数量自动计算剩余入库数量。</p>
            <p>· 客户需求对应原“备注”列，用于记录客户要求。</p>
            <p>· 预交期、退货日期、退补单号、更新交期暂仅保存展示，不参与计算与预警。</p>
            <p>· 交期预警仅对未完结订单生效，逾期行显示红色，临期行显示琥珀色。</p>
          </div>
        </div>
      </div>
    </div>`;

  bindEvents();
}

function logoPreviewHtml() {
  return logoData ? `<img src="${esc(logoData)}" alt="站点 Logo" />` : icon("box", 26);
}

function bindEvents() {
  const form = root.querySelector("#siteForm");
  const fileInput = root.querySelector("#logoFile");
  root.querySelector("#btnUploadLogo").addEventListener("click", () => fileInput.click());
  root.querySelector("#btnRemoveLogo").addEventListener("click", () => {
    logoData = "";
    updateLogoPreview();
    toast("已移除 Logo，保存后生效", "info");
  });
  fileInput.addEventListener("change", () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast("请选择图片文件", "error");
      return;
    }
    if (file.size > 512 * 1024) {
      toast("Logo 图片不能超过 512KB", "error");
      fileInput.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      logoData = String(reader.result || "");
      updateLogoPreview();
    };
    reader.readAsDataURL(file);
  });

  updateLogoPreview();

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const saveBtn = root.querySelector("#btnSaveSite");
    saveBtn.disabled = true;
    saveBtn.textContent = "保存中…";
    try {
      const result = await api("/api/settings", {
        method: "PUT",
        body: {
          site_name: form.elements.site_name.value.trim(),
          site_subtitle: form.elements.site_subtitle.value.trim(),
          logo: logoData,
          warning_days: Number(form.elements.warning_days.value) || 3,
        },
      });
      settings = { ...settings, ...result.settings };
      await ctxRef.refreshMeta();
      toast("设置已保存", "success");
    } catch (error) {
      toast(error.message, "error");
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = "保存设置";
    }
  });

  root.querySelector("#btnBackup").addEventListener("click", async () => {
    try {
      await downloadFile("/api/backup", "qhe-backup.db");
      toast("备份已开始下载", "success");
    } catch (error) {
      toast(error.message, "error");
    }
  });

  const restoreInput = root.querySelector("#restoreFile");
  root.querySelector("#btnRestore").addEventListener("click", () => restoreInput.click());
  restoreInput.addEventListener("change", async () => {
    const file = restoreInput.files && restoreInput.files[0];
    if (!file) return;
    const ok = await confirmDialog({
      title: "恢复数据备份",
      message: `将使用 <strong>${esc(file.name)}</strong> 覆盖当前全部数据，包括订单、用户、日志与设置。<br />恢复完成后需要重新登录。确定继续吗？`,
      confirmText: "确认恢复",
      danger: true,
    });
    if (!ok) {
      restoreInput.value = "";
      return;
    }
    const body = new FormData();
    body.append("file", file);
    const modal = openModal({
      title: "正在恢复数据",
      body: `<div class="table-loading"><span class="spinner"></span>正在校验备份并恢复数据库，请勿关闭页面…</div>`,
    });
    try {
      const result = await api("/api/backup/restore", { method: "POST", body });
      modal.close();
      toast(result.message || "数据已恢复，页面即将刷新", result.orders ? "success" : "warn");
      setTimeout(() => location.reload(), 1200);
    } catch (error) {
      modal.close();
      restoreInput.value = "";
      toast(error.message, "error");
    }
  });
}

function updateLogoPreview() {
  const preview = root.querySelector("#logoPreview");
  if (preview) preview.innerHTML = logoPreviewHtml();
  const removeBtn = root.querySelector("#btnRemoveLogo");
  if (removeBtn) removeBtn.disabled = !logoData;
}
