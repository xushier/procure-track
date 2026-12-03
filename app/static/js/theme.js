import { icon } from "./ui.js?v=1.1.1";

const ACCENTS = [
  { id: "blue", name: "海洋蓝", color: "#2563eb" },
  { id: "teal", name: "青碧", color: "#0d9488" },
  { id: "violet", name: "紫罗兰", color: "#7c3aed" },
  { id: "green", name: "森林绿", color: "#16a34a" },
  { id: "orange", name: "暖橙", color: "#ea580c" },
  { id: "rose", name: "玫瑰红", color: "#e11d48" },
];

let boundDocument = false;

export function currentTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function initTheme() {
  const stored = localStorage.getItem("qhe-theme");
  if (stored === "light" || stored === "dark") {
    document.documentElement.dataset.theme = stored;
  }
  const accent = localStorage.getItem("qhe-accent");
  if (accent && ACCENTS.some((item) => item.id === accent)) {
    document.documentElement.dataset.accent = accent;
  }
}

function updateThemeButtons() {
  const dark = currentTheme() === "dark";
  document.querySelectorAll(".js-theme-toggle").forEach((button) => {
    button.innerHTML = icon(dark ? "sun" : "moon", 18);
    button.title = dark ? "切换到明亮模式" : "切换到暗色模式";
  });
}

function updateAccentButtons() {
  const active = document.documentElement.dataset.accent || "blue";
  document.querySelectorAll(".js-accent").forEach((button) => {
    button.classList.toggle("active", button.dataset.accent === active);
  });
}

function closePopovers(except) {
  document.querySelectorAll(".popover.open").forEach((popover) => {
    if (popover !== except) popover.classList.remove("open");
  });
}

export function themeControlsHtml() {
  const dark = currentTheme() === "dark";
  const active = document.documentElement.dataset.accent || "blue";
  return `
    <button type="button" class="icon-btn js-theme-toggle" title="${dark ? "切换到明亮模式" : "切换到暗色模式"}">
      ${icon(dark ? "sun" : "moon", 18)}
    </button>
    <div class="popover-host">
      <button type="button" class="icon-btn js-accent-toggle" title="更换主题色">${icon("palette", 18)}</button>
      <div class="popover">
        <div class="popover-title">主题色</div>
        <div class="swatches">
          ${ACCENTS.map((item) => `
            <button type="button" class="swatch js-accent ${item.id === active ? "active" : ""}" data-accent="${item.id}" title="${item.name}">
              <i style="background:${item.color}"></i><span>${item.name}</span>
            </button>`).join("")}
        </div>
      </div>
    </div>`;
}

export function bindThemeControls(root = document) {
  root.querySelectorAll(".js-theme-toggle").forEach((button) => {
    button.addEventListener("click", () => {
      const next = currentTheme() === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      localStorage.setItem("qhe-theme", next);
      updateThemeButtons();
    });
  });

  root.querySelectorAll(".js-accent-toggle").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      const popover = button.parentElement.querySelector(".popover");
      const willOpen = !popover.classList.contains("open");
      closePopovers(popover);
      popover.classList.toggle("open", willOpen);
    });
  });

  root.querySelectorAll(".js-accent").forEach((button) => {
    button.addEventListener("click", () => {
      const accent = button.dataset.accent;
      document.documentElement.dataset.accent = accent;
      localStorage.setItem("qhe-accent", accent);
      updateAccentButtons();
      closePopovers();
    });
  });

  updateThemeButtons();
  updateAccentButtons();

  if (!boundDocument) {
    boundDocument = true;
    document.addEventListener("click", (event) => {
      const inside = event.target.closest(".popover, .js-accent-toggle");
      if (!inside) closePopovers();
    });
  }
}
