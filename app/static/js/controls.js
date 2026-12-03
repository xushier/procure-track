/* 自定义交互控件：下拉选择、可搜索组合框、日期选择 */
import { esc, icon, todayISO } from "./ui.js?v=1.1.1";

const openControls = new Set();

function closeOthers(except) {
  openControls.forEach((control) => {
    if (control !== except) control.close();
  });
}

document.addEventListener("click", (event) => {
  openControls.forEach((control) => {
    if (!control.element.contains(event.target)) control.close();
  });
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeOthers(null);
});

function normalizeOptions(items) {
  return (items || []).map((item) => {
    if (item && typeof item === "object") {
      const value = String(item.value ?? "");
      return { value, label: String(item.label ?? value) };
    }
    return { value: String(item ?? ""), label: String(item ?? "") };
  });
}

function normalizeISODate(value) {
  const text = String(value || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
}

function nextEnabledIndex(list, start, step) {
  const count = list.length;
  if (!count) return -1;
  let index = start;
  for (let i = 0; i < count; i += 1) {
    index = (index + step + count) % count;
    if (!list[index].disabled) return index;
  }
  return -1;
}

function setupOpenState(element, onOpen) {
  let open = false;
  const api = {
    element,
    get isOpen() {
      return open;
    },
    open() {
      closeOthers(api);
      const trigger = element.querySelector(".ctl-trigger, .ctl-input-wrap");
      open = true;
      element.classList.add("open");
      element.classList.remove("align-right", "drop-up");
      if (trigger) {
        const rect = trigger.getBoundingClientRect();
        const below = window.innerHeight - rect.bottom;
        element.classList.toggle("drop-up", below < 300 && rect.top > below);
        const panel = element.querySelector(".ctl-panel");
        const panelWidth = panel ? panel.offsetWidth : 0;
        if (panelWidth && rect.left + panelWidth > document.documentElement.clientWidth - 12) {
          element.classList.add("align-right");
        }
      }
      const triggerNode = element.querySelector(".ctl-trigger");
      if (triggerNode) triggerNode.setAttribute("aria-expanded", "true");
      openControls.add(api);
      if (onOpen) onOpen();
    },
    close() {
      if (!open) return;
      open = false;
      element.classList.remove("open");
      const triggerNode = element.querySelector(".ctl-trigger");
      if (triggerNode) triggerNode.setAttribute("aria-expanded", "false");
      openControls.delete(api);
    },
    toggle() {
      if (open) api.close();
      else api.open();
    },
  };
  return api;
}

function moveFocus(optionsNode, state, step) {
  const list = optionsNode._items || [];
  if (!list.length) return;
  state.focusedIndex = nextEnabledIndex(
    list,
    state.focusedIndex < 0 ? (step > 0 ? -1 : 0) : state.focusedIndex,
    step,
  );
  optionsNode.querySelectorAll(".ctl-option").forEach((node, index) => {
    node.classList.toggle("focused", index === state.focusedIndex);
  });
  const focused = optionsNode.querySelectorAll(".ctl-option")[state.focusedIndex];
  if (focused) focused.scrollIntoView({ block: "nearest" });
}

/* ------------------------------ 下拉选择 ------------------------------ */
export function createSelect({
  options = [],
  value = "",
  placeholder = "请选择",
  clearLabel = "",
  searchable = false,
  disabled = false,
  size = "",
  onChange = null,
} = {}) {
  let items = normalizeOptions(options);
  let current = value === null || value === undefined ? "" : String(value);
  const focusState = { focusedIndex: -1 };

  const element = document.createElement("div");
  element.className = ["ctl", "ctl-select", size ? `ctl-${size}` : ""].filter(Boolean).join(" ");
  element.innerHTML = `
    <button type="button" class="ctl-trigger" aria-haspopup="listbox" aria-expanded="false">
      <span class="ctl-value"></span>
      <span class="ctl-caret">${icon("chevronDown", 15)}</span>
    </button>
    <div class="ctl-panel">
      ${searchable ? '<div class="ctl-search"><input class="input ctl-search-input" placeholder="搜索…" autocomplete="off" /></div>' : ""}
      <div class="ctl-options" role="listbox"></div>
    </div>`;
  const trigger = element.querySelector(".ctl-trigger");
  const valueNode = element.querySelector(".ctl-value");
  const optionsNode = element.querySelector(".ctl-options");
  const searchInput = element.querySelector(".ctl-search-input");
  if (disabled) trigger.disabled = true;

  function labelFor(val) {
    if (val === "") return clearLabel || placeholder;
    const found = items.find((item) => item.value === val);
    return found ? found.label : val;
  }

  function updateLabel() {
    valueNode.textContent = labelFor(current);
    valueNode.classList.toggle("placeholder", current === "" && !clearLabel);
  }

  function buildList() {
    const query = (searchInput?.value || "").trim().toLowerCase();
    const list = [];
    if (clearLabel && !query) list.push({ value: "", label: clearLabel });
    items
      .filter((item) => !query || item.label.toLowerCase().includes(query))
      .forEach((item) => list.push(item));
    if (current !== "" && !query && !list.some((item) => item.value === current)) {
      list.unshift({ value: current, label: current });
    }
    return list;
  }

  function renderOptions() {
    const list = buildList();
    if (!list.length) {
      optionsNode._items = [];
      optionsNode.innerHTML = '<div class="ctl-empty">无匹配项</div>';
      return;
    }
    optionsNode._items = list;
    focusState.focusedIndex = -1;
    optionsNode.innerHTML = list.map((item) => `
      <button type="button" class="ctl-option ${item.value === current ? "selected" : ""}" data-value="${esc(item.value)}" role="option">
        <span class="ctl-option-label">${esc(item.label)}</span>
        <span class="check">${icon("check", 14)}</span>
      </button>`).join("");
  }

  const state = setupOpenState(element, () => {
    if (searchInput) {
      searchInput.value = "";
      setTimeout(() => searchInput.focus(), 0);
    }
    renderOptions();
  });

  function choose(val) {
    current = val;
    updateLabel();
    state.close();
    if (onChange) onChange(current);
  }

  trigger.addEventListener("click", () => {
    if (!disabled) state.toggle();
  });
  trigger.addEventListener("keydown", (event) => {
    if (disabled) return;
    if (["Enter", " ", "ArrowDown", "ArrowUp"].includes(event.key)) {
      event.preventDefault();
      state.open();
      if (!searchInput) moveFocus(optionsNode, focusState, event.key === "ArrowUp" ? -1 : 1);
    }
  });
  searchInput?.addEventListener("input", renderOptions);
  searchInput?.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      moveFocus(optionsNode, focusState, event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const list = optionsNode._items || [];
      const index = focusState.focusedIndex >= 0 ? focusState.focusedIndex : 0;
      if (list[index]) choose(list[index].value);
    }
  });
  optionsNode.addEventListener("click", (event) => {
    const option = event.target.closest("[data-value]");
    if (option) choose(option.dataset.value);
  });

  updateLabel();
  renderOptions();

  return {
    element,
    getValue: () => current,
    setValue(next) {
      current = next === null || next === undefined ? "" : String(next);
      updateLabel();
      if (state.isOpen) renderOptions();
    },
    setOptions(next) {
      items = normalizeOptions(next);
      updateLabel();
      if (state.isOpen) renderOptions();
    },
    close: state.close,
  };
}

/* ------------------------------ 可搜索组合框 ------------------------------ */
export function createCombobox({
  options = [],
  value = "",
  placeholder = "输入或选择",
  allowCreate = true,
  onChange = null,
} = {}) {
  let items = normalizeOptions(options);
  let searching = false;
  const focusState = { focusedIndex: -1 };

  const element = document.createElement("div");
  element.className = "ctl ctl-combo";
  element.innerHTML = `
    <div class="ctl-input-wrap">
      <input class="input ctl-input" autocomplete="off" placeholder="${esc(placeholder)}" />
      <span class="ctl-caret">${icon("chevronDown", 15)}</span>
    </div>
    <div class="ctl-panel">
      <div class="ctl-options" role="listbox"></div>
    </div>`;
  const input = element.querySelector(".ctl-input");
  const optionsNode = element.querySelector(".ctl-options");
  input.value = value === null || value === undefined ? "" : String(value);

  function renderOptions() {
    const query = searching ? input.value.trim() : "";
    const lower = query.toLowerCase();
    const list = items.filter((item) => !lower || item.label.toLowerCase().includes(lower));
    const exact = items.some((item) => item.label === query);
    const createRow = allowCreate && query && !exact
      ? `<button type="button" class="ctl-option ctl-create" data-create="1">
          <span class="ctl-option-label">创建 “${esc(query)}”</span>${icon("plus", 14)}
        </button>`
      : "";
    const rows = list.slice(0, 200).map((item) => `
      <button type="button" class="ctl-option ${item.value === input.value.trim() ? "selected" : ""}" data-value="${esc(item.value)}" role="option">
        <span class="ctl-option-label">${esc(item.label)}</span>
        <span class="check">${icon("check", 14)}</span>
      </button>`).join("");
    optionsNode.innerHTML = createRow || rows ? createRow + rows : '<div class="ctl-empty">无匹配项，可直接输入创建</div>';
    optionsNode._items = Array.from(optionsNode.querySelectorAll(".ctl-option")).map((node) => ({
      value: node.dataset.create ? input.value.trim() : node.dataset.value,
      label: node.dataset.create ? input.value.trim() : node.dataset.value,
      create: Boolean(node.dataset.create),
    }));
    focusState.focusedIndex = -1;
  }

  const state = setupOpenState(element, () => {
    searching = false;
    renderOptions();
  });

  function commit(text, fire = true) {
    input.value = text;
    state.close();
    if (fire && onChange) onChange(input.value.trim());
  }

  input.addEventListener("focus", () => state.open());
  input.addEventListener("click", () => {
    if (!state.isOpen) state.open();
  });
  input.addEventListener("input", () => {
    searching = true;
    state.open();
    renderOptions();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!state.isOpen) state.open();
      moveFocus(optionsNode, focusState, event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter") {
      if (!state.isOpen) return;
      event.preventDefault();
      const list = optionsNode._items || [];
      const item = focusState.focusedIndex >= 0 ? list[focusState.focusedIndex] : null;
      if (item) commit(item.create ? input.value.trim() : item.value);
      else commit(input.value.trim());
    } else if (event.key === "Escape") {
      state.close();
    }
  });
  optionsNode.addEventListener("mousedown", (event) => event.preventDefault());
  optionsNode.addEventListener("click", (event) => {
    const create = event.target.closest("[data-create]");
    if (create) {
      commit(input.value.trim());
      return;
    }
    const option = event.target.closest("[data-value]");
    if (option) commit(option.dataset.value);
  });

  return {
    element,
    getValue: () => input.value.trim(),
    setValue(next) {
      input.value = next === null || next === undefined ? "" : String(next);
      if (state.isOpen) renderOptions();
    },
    setOptions(next) {
      items = normalizeOptions(next);
      if (state.isOpen) renderOptions();
    },
    close: state.close,
  };
}

/* ------------------------------ 日期选择 ------------------------------ */
export function createDatePicker({
  value = "",
  placeholder = "选择日期",
  clearable = true,
  onChange = null,
} = {}) {
  let current = normalizeISODate(value);
  let viewYear = 0;
  let viewMonth = 0;

  function syncView() {
    const base = current || todayISO();
    const parts = base.split("-").map(Number);
    viewYear = parts[0];
    viewMonth = parts[1] - 1;
  }
  syncView();

  const element = document.createElement("div");
  element.className = "ctl ctl-date";
  element.innerHTML = `
    <button type="button" class="ctl-trigger">
      <span class="ctl-leading">${icon("calendar", 15)}</span>
      <span class="ctl-value"></span>
      ${clearable ? `<span class="ctl-clear" title="清除日期">${icon("x", 13)}</span>` : ""}
      <span class="ctl-caret">${icon("chevronDown", 15)}</span>
    </button>
    <div class="ctl-panel date-panel">
      <div class="cal-head">
        <button class="cal-nav" type="button" data-nav="-12" title="上一年">${icon("chevronsLeft", 14)}</button>
        <button class="cal-nav" type="button" data-nav="-1" title="上个月">${icon("chevronLeft", 14)}</button>
        <div class="cal-title"></div>
        <button class="cal-nav" type="button" data-nav="1" title="下个月">${icon("chevronRight", 14)}</button>
        <button class="cal-nav" type="button" data-nav="12" title="下一年">${icon("chevronsRight", 14)}</button>
      </div>
      <div class="cal-week"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div>
      <div class="cal-grid"></div>
      <div class="cal-foot">
        <button type="button" data-today>今天</button>
        ${clearable ? '<button type="button" data-clear>清除</button>' : ""}
      </div>
    </div>`;
  const trigger = element.querySelector(".ctl-trigger");
  const valueNode = element.querySelector(".ctl-value");
  const titleNode = element.querySelector(".cal-title");
  const grid = element.querySelector(".cal-grid");
  const clearBtn = element.querySelector(".ctl-clear");

  const state = setupOpenState(element, () => {
    syncView();
    renderCalendar();
  });

  function updateLabel() {
    valueNode.textContent = current || placeholder;
    valueNode.classList.toggle("placeholder", !current);
    element.classList.toggle("has-value", Boolean(current));
  }

  function renderCalendar() {
    titleNode.textContent = `${viewYear} 年 ${viewMonth + 1} 月`;
    const first = new Date(viewYear, viewMonth, 1);
    const offset = (first.getDay() + 6) % 7;
    const start = new Date(viewYear, viewMonth, 1 - offset);
    const todayValue = todayISO();
    let html = "";
    for (let i = 0; i < 42; i += 1) {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      const cls = [
        date.getMonth() !== viewMonth ? "out" : "",
        iso === todayValue ? "today" : "",
        iso === current ? "selected" : "",
      ].filter(Boolean).join(" ");
      html += `<button class="cal-day ${cls}" type="button" data-date="${iso}">${date.getDate()}</button>`;
    }
    grid.innerHTML = html;
  }

  function choose(iso) {
    current = iso;
    updateLabel();
    state.close();
    if (onChange) onChange(current);
  }

  trigger.addEventListener("click", (event) => {
    if (event.target.closest(".ctl-clear")) return;
    state.toggle();
  });
  clearBtn?.addEventListener("click", (event) => {
    event.stopPropagation();
    choose("");
  });
  element.querySelector(".cal-head").addEventListener("click", (event) => {
    const button = event.target.closest("[data-nav]");
    if (!button) return;
    const step = Number(button.dataset.nav);
    if (Math.abs(step) === 12) {
      viewYear += step / 12;
    } else {
      viewMonth += step;
      if (viewMonth < 0) {
        viewMonth = 11;
        viewYear -= 1;
      } else if (viewMonth > 11) {
        viewMonth = 0;
        viewYear += 1;
      }
    }
    renderCalendar();
  });
  grid.addEventListener("click", (event) => {
    const day = event.target.closest("[data-date]");
    if (day) choose(day.dataset.date);
  });
  element.querySelector("[data-today]").addEventListener("click", () => choose(todayISO()));
  element.querySelector("[data-clear]")?.addEventListener("click", () => choose(""));

  updateLabel();
  renderCalendar();

  return {
    element,
    getValue: () => current,
    setValue(next) {
      current = normalizeISODate(next);
      updateLabel();
      if (state.isOpen) {
        syncView();
        renderCalendar();
      }
    },
    close: state.close,
  };
}
