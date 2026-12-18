/* NMTG_DATA_VIEW_SUBCONTRACTOR_STANDALONE_V2 */
(function () {
  "use strict";

  function initializeDataViewVendorDropdowns() {
    if (window.__nmtgDataViewVendorStandaloneV2) {
      return;
    }

    const requiredIds = [
      "modal-vendor-name",
      "stage-modal",
      "ejc-vendor-name",
      "edit-jobcard-modal"
    ];

    const missing = requiredIds.filter(
      id => !document.getElementById(id)
    );

    if (missing.length) {
      console.error(
        "[NMTG] Data View vendor elements missing:",
        missing
      );
      return;
    }

    if (document.querySelector(".nmtg-sc-control")) {
      console.error(
        "[NMTG] Dropdown already exists; duplicate setup prevented."
      );
      return;
    }


/* Stage advancement */
(function () {
  "use strict";

  const OTHER = "__other__";
  let records = [];
  let selectedId = "";
  let legacyValue = "";
  let loaded = false;
  let loading = false;
  let open = false;

  const input = document.getElementById("modal-vendor-name");
  const modal = document.getElementById("stage-modal");

  if (!input || !modal) return;

  const originalDisplay = input.style.display;
  input.style.display = "none";
  input.readOnly = true;
  input.tabIndex = -1;

  const style = document.createElement("style");
  style.textContent = `
    .nmtg-sc-control.p-select {
      display:flex;
      align-items:center;
      justify-content:space-between;
      width:100%;
      min-height:34px;
      padding:0;
      gap:0;
      border:1px solid #cbd5e1;
      border-radius:6px;
      background:#fff;
      color:#334155;
      font:inherit;
      font-size:12.5px;
      font-weight:600;
      text-align:left;
      box-sizing:border-box;
      cursor:pointer;
      transition:border-color .15s,box-shadow .15s;
    }
    .nmtg-sc-control.p-select:hover {
      border-color:#94a3b8;
    }
    .nmtg-sc-control.p-select.open {
      border-color:#10b981;
      box-shadow:0 0 0 1px #10b981;
    }
    .nmtg-sc-control > span:first-child {
      display:block;
      padding:7px 10px;
      flex:1;
      min-width:0;
      overflow:hidden;
      text-overflow:ellipsis;
      white-space:nowrap;
    }
    .nmtg-sc-control .sc-placeholder {
      color:#94a3b8;
      font-weight:400;
    }
    .nmtg-sc-actions {
      display:flex;
      align-items:center;
      gap:8px;
      color:#94a3b8;
      flex-shrink:0;
      padding:0 10px 0 4px;
    }
    .nmtg-sc-clear {
      border:0;
      background:transparent;
      color:#94a3b8;
      font-size:19px;
      cursor:pointer;
      padding:0 3px;
      line-height:1;
    }
    .nmtg-sc-panel.p-select-overlay {
      position:fixed;
      z-index:10060;
      display:none;
      flex-direction:column;
      gap:0;
      box-sizing:border-box;
      padding:5px;
      border:1px solid #e2e8f0;
      border-radius:6px;
      background:#fff;
      color:#334155;
      box-shadow:0 4px 6px -1px rgba(0,0,0,.10),
                 0 2px 4px -2px rgba(0,0,0,.10);
      overflow:hidden;
    }
    .nmtg-sc-panel.p-select-overlay.open {
      display:flex;
    }
    .nmtg-sc-search-wrap {
      position:relative;
      flex-shrink:0;
      padding:3px;
    }
    .nmtg-sc-search.p-select-filter {
      display:block;
      width:100%;
      height:34px;
      padding:6px 35px 6px 10px;
      box-sizing:border-box;
      border:1px solid #cbd5e1;
      border-radius:6px;
      outline:none;
      background:#fff;
      color:#334155;
      font:inherit;
      font-size:12.5px;
    }
    .nmtg-sc-search.p-select-filter:focus {
      border-color:#10b981;
    }
    .nmtg-sc-search-icon {
      position:absolute;
      right:14px;
      top:10px;
      color:#94a3b8;
      font-size:14px;
      pointer-events:none;
    }
    .nmtg-sc-list {
      flex:1;
      min-height:0;
      overflow-y:auto;
      overscroll-behavior:contain;
      padding:3px;
    }
    .nmtg-sc-option.p-select-option {
      display:block;
      width:100%;
      margin:1px 0;
      padding:8px 12px;
      border:0;
      border-radius:4px;
      background:transparent;
      color:#334155;
      font:inherit;
      font-size:12.5px;
      font-weight:600;
      text-align:left;
      cursor:pointer;
      overflow-wrap:anywhere;
    }
    .nmtg-sc-option.p-select-option:hover,
    .nmtg-sc-option.p-select-option:focus {
      background:#f1f5f9;
      outline:none;
    }
    .nmtg-sc-option.p-select-option.selected {
      background:#d1fae5;
      color:#065f46;
    }
    .nmtg-sc-option.p-select-option.other {
      margin-top:5px;
      border-top:1px solid #e2e8f0;
      border-radius:0;
      color:#2563eb;
    }
    .nmtg-sc-empty {
      padding:10px;
      color:#64748b;
      font-size:12.5px;
    }
    .nmtg-sc-add {
      display:none;
      flex-direction:column;
      gap:7px;
      flex-shrink:0;
      padding:8px 4px 3px;
      border-top:1px solid #e2e8f0;
    }
    .nmtg-sc-add.visible {
      display:flex;
    }
    .nmtg-sc-new {
      width:100%;
      height:34px;
      padding:6px 10px;
      box-sizing:border-box;
      border:1px solid #cbd5e1;
      border-radius:6px;
      font:inherit;
      font-size:12.5px;
    }
    .nmtg-sc-save {
      padding:8px 10px;
      border:0;
      border-radius:6px;
      background:#2563eb;
      color:#fff;
      font:inherit;
      font-size:12.5px;
      font-weight:600;
      cursor:pointer;
    }
    .nmtg-sc-save:disabled {
      opacity:.6;
      cursor:wait;
    }
  `;
  document.head.appendChild(style);

  const wrapper = document.createElement("div");
  wrapper.style.width = "100%";

  const control = document.createElement("div");
  control.tabIndex = 0;
  control.setAttribute("role", "button");
  control.className = "nmtg-sc-control p-select";
  control.setAttribute("aria-label", "Choose subcontractor");
  control.setAttribute("aria-haspopup", "listbox");
  control.setAttribute("aria-expanded", "false");

  const text = document.createElement("span");
  text.className = "sc-placeholder";
  text.textContent = "Select Subcontractor";

  const actions = document.createElement("span");
  actions.className = "nmtg-sc-actions";

  const clear = document.createElement("button");
  clear.type = "button";
  clear.className = "nmtg-sc-clear";
  clear.textContent = "\u00d7";
  clear.title = "Clear selection";
  clear.setAttribute("aria-label", "Clear subcontractor");
  clear.style.display = "none";

  const arrow = document.createElement("span");
  arrow.textContent = "\u2304";
  arrow.style.fontSize = "22px";
  arrow.style.lineHeight = "16px";

  actions.append(clear, arrow);
  control.append(text, actions);
  wrapper.appendChild(control);
  input.insertAdjacentElement("afterend", wrapper);

  const panel = document.createElement("div");
  panel.className = "nmtg-sc-panel p-select-overlay";

  const searchWrap = document.createElement("div");
  searchWrap.className = "nmtg-sc-search-wrap";

  const search = document.createElement("input");
  search.type = "search";
  search.className = "nmtg-sc-search p-select-filter";
  search.placeholder = "Search subcontractor...";
  search.setAttribute("aria-label", "Search subcontractors");

  const searchIcon = document.createElement("span");
  searchIcon.className = "nmtg-sc-search-icon";
  searchIcon.textContent = "\u2315";

  searchWrap.append(search, searchIcon);

  const list = document.createElement("div");
  list.className = "nmtg-sc-list";
  list.setAttribute("role", "listbox");

  const addBox = document.createElement("div");
  addBox.className = "nmtg-sc-add";

  const newName = document.createElement("input");
  newName.type = "text";
  newName.className = "nmtg-sc-new";
  newName.maxLength = 255;
  newName.placeholder = "Enter new subcontractor name";

  const addButton = document.createElement("button");
  addButton.type = "button";
  addButton.className = "nmtg-sc-save";
  addButton.textContent = "Add New Subcontractor";

  addBox.append(newName, addButton);
  panel.append(searchWrap, list, addBox);
  document.body.appendChild(panel);

  function notify(message, type) {
    if (typeof showToast === "function") {
      showToast(message, type || "info");
    } else {
      console.log(message);
    }
  }

  function normalize(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
  }

  function updateControl() {
    const found = records.find(
      item => String(item.id) === selectedId
    );

    const value = found ? found.subcontractor_name : legacyValue;

    input.value = value;
    input.dispatchEvent(
      new Event("change", { bubbles:true })
    );

    text.textContent = value || "Select Subcontractor";
    text.classList.toggle("sc-placeholder", !value);
    clear.style.display = value ? "" : "none";
  }

  function selectRecord(id) {
    selectedId = String(id);
    legacyValue = "";
    updateControl();
    closePanel();
  }

  function option(label, value, extraClass) {
    const button = document.createElement("button");
    button.type = "button";
    button.className =
      "nmtg-sc-option" + (extraClass ? " " + extraClass : "");
    button.textContent = label;
    button.classList.add("p-select-option");
    button.setAttribute("role", "option");

    if (String(value) === selectedId) {
      button.classList.add("selected");
      button.setAttribute("aria-selected", "true");
    }

    button.addEventListener("click", function () {
      if (value === OTHER) {
        addBox.classList.add("visible");
        requestAnimationFrame(() => {
          positionPanel();
          newName.focus();
        });
      } else {
        selectRecord(value);
      }
    });

    return button;
  }

  function renderList() {
    list.replaceChildren();

    const query = normalize(search.value);
    const filtered = records.filter(item =>
      normalize(item.subcontractor_name).includes(query)
    );

    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "nmtg-sc-empty";
      empty.textContent = loading
        ? "Loading subcontractors..."
        : "No matching subcontractor";
      list.appendChild(empty);
    }

    filtered.forEach(item => {
      list.appendChild(option(
        item.subcontractor_name,
        item.id
      ));
    });

    list.appendChild(option(
      "+ Other - Add New Subcontractor",
      OTHER,
      "other"
    ));
  }

  function positionPanel() {
    if (!open) return;

    const rect = control.getBoundingClientRect();
    const gap = 4;
    const margin = 8;

    const availableBelow =
      Math.max(0, window.innerHeight - rect.bottom - margin - gap);

    const availableAbove =
      Math.max(0, rect.top - margin - gap);

    const desiredHeight = addBox.classList.contains("visible")
      ? 265
      : 215;

    const openAbove =
      availableBelow < 150 &&
      availableAbove > availableBelow;

    const available = openAbove
      ? availableAbove
      : availableBelow;

    const height = Math.max(
      65,
      Math.min(desiredHeight, available)
    );

    const width = Math.min(
      rect.width,
      window.innerWidth - 2 * margin
    );

    const left = Math.max(
      margin,
      Math.min(rect.left, window.innerWidth - width - margin)
    );

    let top = openAbove
      ? rect.top - height - gap
      : rect.bottom + gap;

    top = Math.max(
      margin,
      Math.min(top, window.innerHeight - height - margin)
    );

    panel.style.width = width + "px";
    panel.style.height = height + "px";
    panel.style.maxHeight = height + "px";
    panel.style.left = left + "px";
    panel.style.top = top + "px";
    panel.style.bottom = "auto";
  }

  function closePanel() {
    open = false;
    panel.classList.remove("open");
    control.classList.remove("open");
    control.setAttribute("aria-expanded", "false");
    addBox.classList.remove("visible");
    search.value = "";
    newName.value = "";
  }

  function openPanel() {
    if (input.disabled) return;
    if (open) {
      closePanel();
      return;
    }

    open = true;
    panel.classList.add("open");
    control.classList.add("open");
    control.setAttribute("aria-expanded", "true");
    addBox.classList.remove("visible");
    search.value = "";
    renderList();
    positionPanel();
    search.focus();

    loadRecords();
  }

  async function loadRecords() {
    if (loading) return;
    loading = true;

    try {
      const response = await fetch("/api/subcontractors");
      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Failed to load subcontractors");
      }

      records = (data.subcontractors || []).slice().sort(
        (a, b) =>
          a.subcontractor_name.localeCompare(
            b.subcontractor_name
          )
      );
      loaded = true;

      if (modal.classList.contains("open")) {
        const current = String(input.value || legacyValue).trim();
        const existing = records.find(
          item => normalize(item.subcontractor_name) ===
            normalize(current)
        );
        if (existing) {
          selectedId = String(existing.id);
          legacyValue = "";
        } else if (!selectedId) {
          legacyValue = current;
        }
        updateControl();
      }
    } catch (error) {
      notify(error.message, "error");
    } finally {
      loading = false;
      if (open) renderList();
    }
  }

  function syncVendorPermission() {
    control.style.opacity = input.disabled ? "0.5" : "";
    control.style.cursor = input.disabled
      ? "not-allowed"
      : "pointer";
    if (input.disabled) closePanel();
  }

  new MutationObserver(syncVendorPermission).observe(
    input,
    {
      attributes: true,
      attributeFilter: ["disabled"]
    }
  );

  syncVendorPermission();

  control.addEventListener("click", function (event) {
    if (event.target === clear) return;
    openPanel();
  });

  control.addEventListener("keydown", function (event) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openPanel();
    }
  });

  clear.addEventListener("click", function (event) {
    event.stopPropagation();
    if (input.disabled) return;
    selectedId = "";
    legacyValue = "";
    updateControl();
    closePanel();
  });

  search.addEventListener("input", function () {
    addBox.classList.remove("visible");
    renderList();
  });

  search.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      closePanel();
      control.focus();
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const first = list.querySelector(
        ".nmtg-sc-option:not(.other)"
      );
      if (first) first.click();
    }
  });

  addButton.addEventListener("click", async function () {
    const name = newName.value.trim();

    if (!name) {
      notify("Enter subcontractor name", "error");
      newName.focus();
      return;
    }

    addButton.disabled = true;
    addButton.textContent = "Saving...";

    try {
      const response = await fetch("/api/subcontractors", {
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({subcontractor_name:name})
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Unable to add subcontractor");
      }

      const item = data.subcontractor;

      if (!item || !item.is_active) {
        throw new Error("Subcontractor is inactive or unavailable");
      }

      if (!records.some(row => String(row.id) === String(item.id))) {
        records.push(item);
        records.sort((a, b) =>
          a.subcontractor_name.localeCompare(
            b.subcontractor_name
          )
        );
      }

      selectRecord(item.id);
      notify(
        data.created
          ? "New subcontractor added successfully"
          : "Existing subcontractor selected",
        "success"
      );
    } catch (error) {
      notify(error.message, "error");
    } finally {
      addButton.disabled = false;
      addButton.textContent = "Add New Subcontractor";
    }
  });

  document.addEventListener("pointerdown", function (event) {
    if (
      open &&
      !panel.contains(event.target) &&
      !control.contains(event.target)
    ) {
      closePanel();
    }
  });

  document.addEventListener("keydown", function (event) {
    if (open && event.key === "Escape") closePanel();
  });

  window.addEventListener("resize", positionPanel);
  window.addEventListener("scroll", positionPanel, true);

  let wasModalOpen = modal.classList.contains("open");

  const observer = new MutationObserver(function () {
    const isModalOpen = modal.classList.contains("open");

    if (isModalOpen && !wasModalOpen) {
      legacyValue = String(input.value || "").trim();
      const existing = records.find(
        item => normalize(item.subcontractor_name) ===
          normalize(legacyValue)
      );
      selectedId = existing ? String(existing.id) : "";
      if (existing) legacyValue = "";
      updateControl();
      closePanel();
      loadRecords();
    }

    if (!isModalOpen && wasModalOpen) {
      closePanel();
    }

    wasModalOpen = isModalOpen;
  });

  observer.observe(modal, {
    attributes:true,
    attributeFilter:["class"]
  });

  loadRecords();
})();

/* Edit Job Card */
(function () {
  "use strict";

  const OTHER = "__other__";
  let records = [];
  let selectedId = "";
  let legacyValue = "";
  let loaded = false;
  let loading = false;
  let open = false;

  const input = document.getElementById("ejc-vendor-name");
  const modal = document.getElementById("edit-jobcard-modal");

  if (!input || !modal) return;

  const originalDisplay = input.style.display;
  input.style.display = "none";
  input.readOnly = true;
  input.tabIndex = -1;

  const style = document.createElement("style");
  style.textContent = `
    .nmtg-sc-control.p-select {
      display:flex;
      align-items:center;
      justify-content:space-between;
      width:100%;
      min-height:34px;
      padding:0;
      gap:0;
      border:1px solid #cbd5e1;
      border-radius:6px;
      background:#fff;
      color:#334155;
      font:inherit;
      font-size:12.5px;
      font-weight:600;
      text-align:left;
      box-sizing:border-box;
      cursor:pointer;
      transition:border-color .15s,box-shadow .15s;
    }
    .nmtg-sc-control.p-select:hover {
      border-color:#94a3b8;
    }
    .nmtg-sc-control.p-select.open {
      border-color:#10b981;
      box-shadow:0 0 0 1px #10b981;
    }
    .nmtg-sc-control > span:first-child {
      display:block;
      padding:7px 10px;
      flex:1;
      min-width:0;
      overflow:hidden;
      text-overflow:ellipsis;
      white-space:nowrap;
    }
    .nmtg-sc-control .sc-placeholder {
      color:#94a3b8;
      font-weight:400;
    }
    .nmtg-sc-actions {
      display:flex;
      align-items:center;
      gap:8px;
      color:#94a3b8;
      flex-shrink:0;
      padding:0 10px 0 4px;
    }
    .nmtg-sc-clear {
      border:0;
      background:transparent;
      color:#94a3b8;
      font-size:19px;
      cursor:pointer;
      padding:0 3px;
      line-height:1;
    }
    .nmtg-sc-panel.p-select-overlay {
      position:fixed;
      z-index:10060;
      display:none;
      flex-direction:column;
      gap:0;
      box-sizing:border-box;
      padding:5px;
      border:1px solid #e2e8f0;
      border-radius:6px;
      background:#fff;
      color:#334155;
      box-shadow:0 4px 6px -1px rgba(0,0,0,.10),
                 0 2px 4px -2px rgba(0,0,0,.10);
      overflow:hidden;
    }
    .nmtg-sc-panel.p-select-overlay.open {
      display:flex;
    }
    .nmtg-sc-search-wrap {
      position:relative;
      flex-shrink:0;
      padding:3px;
    }
    .nmtg-sc-search.p-select-filter {
      display:block;
      width:100%;
      height:34px;
      padding:6px 35px 6px 10px;
      box-sizing:border-box;
      border:1px solid #cbd5e1;
      border-radius:6px;
      outline:none;
      background:#fff;
      color:#334155;
      font:inherit;
      font-size:12.5px;
    }
    .nmtg-sc-search.p-select-filter:focus {
      border-color:#10b981;
    }
    .nmtg-sc-search-icon {
      position:absolute;
      right:14px;
      top:10px;
      color:#94a3b8;
      font-size:14px;
      pointer-events:none;
    }
    .nmtg-sc-list {
      flex:1;
      min-height:0;
      overflow-y:auto;
      overscroll-behavior:contain;
      padding:3px;
    }
    .nmtg-sc-option.p-select-option {
      display:block;
      width:100%;
      margin:1px 0;
      padding:8px 12px;
      border:0;
      border-radius:4px;
      background:transparent;
      color:#334155;
      font:inherit;
      font-size:12.5px;
      font-weight:600;
      text-align:left;
      cursor:pointer;
      overflow-wrap:anywhere;
    }
    .nmtg-sc-option.p-select-option:hover,
    .nmtg-sc-option.p-select-option:focus {
      background:#f1f5f9;
      outline:none;
    }
    .nmtg-sc-option.p-select-option.selected {
      background:#d1fae5;
      color:#065f46;
    }
    .nmtg-sc-option.p-select-option.other {
      margin-top:5px;
      border-top:1px solid #e2e8f0;
      border-radius:0;
      color:#2563eb;
    }
    .nmtg-sc-empty {
      padding:10px;
      color:#64748b;
      font-size:12.5px;
    }
    .nmtg-sc-add {
      display:none;
      flex-direction:column;
      gap:7px;
      flex-shrink:0;
      padding:8px 4px 3px;
      border-top:1px solid #e2e8f0;
    }
    .nmtg-sc-add.visible {
      display:flex;
    }
    .nmtg-sc-new {
      width:100%;
      height:34px;
      padding:6px 10px;
      box-sizing:border-box;
      border:1px solid #cbd5e1;
      border-radius:6px;
      font:inherit;
      font-size:12.5px;
    }
    .nmtg-sc-save {
      padding:8px 10px;
      border:0;
      border-radius:6px;
      background:#2563eb;
      color:#fff;
      font:inherit;
      font-size:12.5px;
      font-weight:600;
      cursor:pointer;
    }
    .nmtg-sc-save:disabled {
      opacity:.6;
      cursor:wait;
    }
  `;
  document.head.appendChild(style);

  const wrapper = document.createElement("div");
  wrapper.style.width = "100%";

  const control = document.createElement("div");
  control.tabIndex = 0;
  control.setAttribute("role", "button");
  control.className = "nmtg-sc-control p-select";
  control.setAttribute("aria-label", "Choose subcontractor");
  control.setAttribute("aria-haspopup", "listbox");
  control.setAttribute("aria-expanded", "false");

  const text = document.createElement("span");
  text.className = "sc-placeholder";
  text.textContent = "Select Subcontractor";

  const actions = document.createElement("span");
  actions.className = "nmtg-sc-actions";

  const clear = document.createElement("button");
  clear.type = "button";
  clear.className = "nmtg-sc-clear";
  clear.textContent = "\u00d7";
  clear.title = "Clear selection";
  clear.setAttribute("aria-label", "Clear subcontractor");
  clear.style.display = "none";

  const arrow = document.createElement("span");
  arrow.textContent = "\u2304";
  arrow.style.fontSize = "22px";
  arrow.style.lineHeight = "16px";

  actions.append(clear, arrow);
  control.append(text, actions);
  wrapper.appendChild(control);
  input.insertAdjacentElement("afterend", wrapper);

  const panel = document.createElement("div");
  panel.className = "nmtg-sc-panel p-select-overlay";

  const searchWrap = document.createElement("div");
  searchWrap.className = "nmtg-sc-search-wrap";

  const search = document.createElement("input");
  search.type = "search";
  search.className = "nmtg-sc-search p-select-filter";
  search.placeholder = "Search subcontractor...";
  search.setAttribute("aria-label", "Search subcontractors");

  const searchIcon = document.createElement("span");
  searchIcon.className = "nmtg-sc-search-icon";
  searchIcon.textContent = "\u2315";

  searchWrap.append(search, searchIcon);

  const list = document.createElement("div");
  list.className = "nmtg-sc-list";
  list.setAttribute("role", "listbox");

  const addBox = document.createElement("div");
  addBox.className = "nmtg-sc-add";

  const newName = document.createElement("input");
  newName.type = "text";
  newName.className = "nmtg-sc-new";
  newName.maxLength = 255;
  newName.placeholder = "Enter new subcontractor name";

  const addButton = document.createElement("button");
  addButton.type = "button";
  addButton.className = "nmtg-sc-save";
  addButton.textContent = "Add New Subcontractor";

  addBox.append(newName, addButton);
  panel.append(searchWrap, list, addBox);
  document.body.appendChild(panel);

  function notify(message, type) {
    if (typeof showToast === "function") {
      showToast(message, type || "info");
    } else {
      console.log(message);
    }
  }

  function normalize(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
  }

  function updateControl() {
    const found = records.find(
      item => String(item.id) === selectedId
    );

    const value = found ? found.subcontractor_name : legacyValue;

    input.value = value;
    input.dispatchEvent(
      new Event("change", { bubbles:true })
    );

    text.textContent = value || "Select Subcontractor";
    text.classList.toggle("sc-placeholder", !value);
    clear.style.display = value ? "" : "none";
  }

  function selectRecord(id) {
    selectedId = String(id);
    legacyValue = "";
    updateControl();
    closePanel();
  }

  function option(label, value, extraClass) {
    const button = document.createElement("button");
    button.type = "button";
    button.className =
      "nmtg-sc-option" + (extraClass ? " " + extraClass : "");
    button.textContent = label;
    button.classList.add("p-select-option");
    button.setAttribute("role", "option");

    if (String(value) === selectedId) {
      button.classList.add("selected");
      button.setAttribute("aria-selected", "true");
    }

    button.addEventListener("click", function () {
      if (value === OTHER) {
        addBox.classList.add("visible");
        requestAnimationFrame(() => {
          positionPanel();
          newName.focus();
        });
      } else {
        selectRecord(value);
      }
    });

    return button;
  }

  function renderList() {
    list.replaceChildren();

    const query = normalize(search.value);
    const filtered = records.filter(item =>
      normalize(item.subcontractor_name).includes(query)
    );

    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "nmtg-sc-empty";
      empty.textContent = loading
        ? "Loading subcontractors..."
        : "No matching subcontractor";
      list.appendChild(empty);
    }

    filtered.forEach(item => {
      list.appendChild(option(
        item.subcontractor_name,
        item.id
      ));
    });

    list.appendChild(option(
      "+ Other - Add New Subcontractor",
      OTHER,
      "other"
    ));
  }

  function positionPanel() {
    if (!open) return;

    const rect = control.getBoundingClientRect();
    const gap = 4;
    const margin = 8;

    const availableBelow =
      Math.max(0, window.innerHeight - rect.bottom - margin - gap);

    const availableAbove =
      Math.max(0, rect.top - margin - gap);

    const desiredHeight = addBox.classList.contains("visible")
      ? 265
      : 215;

    const openAbove =
      availableBelow < 150 &&
      availableAbove > availableBelow;

    const available = openAbove
      ? availableAbove
      : availableBelow;

    const height = Math.max(
      65,
      Math.min(desiredHeight, available)
    );

    const width = Math.min(
      rect.width,
      window.innerWidth - 2 * margin
    );

    const left = Math.max(
      margin,
      Math.min(rect.left, window.innerWidth - width - margin)
    );

    let top = openAbove
      ? rect.top - height - gap
      : rect.bottom + gap;

    top = Math.max(
      margin,
      Math.min(top, window.innerHeight - height - margin)
    );

    panel.style.width = width + "px";
    panel.style.height = height + "px";
    panel.style.maxHeight = height + "px";
    panel.style.left = left + "px";
    panel.style.top = top + "px";
    panel.style.bottom = "auto";
  }

  function closePanel() {
    open = false;
    panel.classList.remove("open");
    control.classList.remove("open");
    control.setAttribute("aria-expanded", "false");
    addBox.classList.remove("visible");
    search.value = "";
    newName.value = "";
  }

  function openPanel() {
    if (input.disabled) return;
    if (open) {
      closePanel();
      return;
    }

    open = true;
    panel.classList.add("open");
    control.classList.add("open");
    control.setAttribute("aria-expanded", "true");
    addBox.classList.remove("visible");
    search.value = "";
    renderList();
    positionPanel();
    search.focus();

    loadRecords();
  }

  async function loadRecords() {
    if (loading) return;
    loading = true;

    try {
      const response = await fetch("/api/subcontractors");
      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Failed to load subcontractors");
      }

      records = (data.subcontractors || []).slice().sort(
        (a, b) =>
          a.subcontractor_name.localeCompare(
            b.subcontractor_name
          )
      );
      loaded = true;

      if (modal.classList.contains("open")) {
        const current = String(input.value || legacyValue).trim();
        const existing = records.find(
          item => normalize(item.subcontractor_name) ===
            normalize(current)
        );
        if (existing) {
          selectedId = String(existing.id);
          legacyValue = "";
        } else if (!selectedId) {
          legacyValue = current;
        }
        updateControl();
      }
    } catch (error) {
      notify(error.message, "error");
    } finally {
      loading = false;
      if (open) renderList();
    }
  }

  function syncVendorPermission() {
    control.style.opacity = input.disabled ? "0.5" : "";
    control.style.cursor = input.disabled
      ? "not-allowed"
      : "pointer";
    if (input.disabled) closePanel();
  }

  new MutationObserver(syncVendorPermission).observe(
    input,
    {
      attributes: true,
      attributeFilter: ["disabled"]
    }
  );

  syncVendorPermission();

  control.addEventListener("click", function (event) {
    if (event.target === clear) return;
    openPanel();
  });

  control.addEventListener("keydown", function (event) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openPanel();
    }
  });

  clear.addEventListener("click", function (event) {
    event.stopPropagation();
    if (input.disabled) return;
    selectedId = "";
    legacyValue = "";
    updateControl();
    closePanel();
  });

  search.addEventListener("input", function () {
    addBox.classList.remove("visible");
    renderList();
  });

  search.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      closePanel();
      control.focus();
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const first = list.querySelector(
        ".nmtg-sc-option:not(.other)"
      );
      if (first) first.click();
    }
  });

  addButton.addEventListener("click", async function () {
    const name = newName.value.trim();

    if (!name) {
      notify("Enter subcontractor name", "error");
      newName.focus();
      return;
    }

    addButton.disabled = true;
    addButton.textContent = "Saving...";

    try {
      const response = await fetch("/api/subcontractors", {
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({subcontractor_name:name})
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Unable to add subcontractor");
      }

      const item = data.subcontractor;

      if (!item || !item.is_active) {
        throw new Error("Subcontractor is inactive or unavailable");
      }

      if (!records.some(row => String(row.id) === String(item.id))) {
        records.push(item);
        records.sort((a, b) =>
          a.subcontractor_name.localeCompare(
            b.subcontractor_name
          )
        );
      }

      selectRecord(item.id);
      notify(
        data.created
          ? "New subcontractor added successfully"
          : "Existing subcontractor selected",
        "success"
      );
    } catch (error) {
      notify(error.message, "error");
    } finally {
      addButton.disabled = false;
      addButton.textContent = "Add New Subcontractor";
    }
  });

  document.addEventListener("pointerdown", function (event) {
    if (
      open &&
      !panel.contains(event.target) &&
      !control.contains(event.target)
    ) {
      closePanel();
    }
  });

  document.addEventListener("keydown", function (event) {
    if (open && event.key === "Escape") closePanel();
  });

  window.addEventListener("resize", positionPanel);
  window.addEventListener("scroll", positionPanel, true);

  let wasModalOpen = modal.classList.contains("open");

  const observer = new MutationObserver(function () {
    const isModalOpen = modal.classList.contains("open");

    if (isModalOpen && !wasModalOpen) {
      legacyValue = String(input.value || "").trim();
      const existing = records.find(
        item => normalize(item.subcontractor_name) ===
          normalize(legacyValue)
      );
      selectedId = existing ? String(existing.id) : "";
      if (existing) legacyValue = "";
      updateControl();
      closePanel();
      loadRecords();
    }

    if (!isModalOpen && wasModalOpen) {
      closePanel();
    }

    wasModalOpen = isModalOpen;
  });

  observer.observe(modal, {
    attributes:true,
    attributeFilter:["class"]
  });

  loadRecords();
})();


    const controls = document.querySelectorAll(
      ".nmtg-sc-control"
    ).length;

    const panels = document.querySelectorAll(
      ".nmtg-sc-panel"
    ).length;

    if (controls !== 2 || panels !== 2) {
      console.error(
        "[NMTG] Dropdown initialization incomplete.",
        { controls, panels }
      );
      return;
    }

    window.__nmtgDataViewVendorStandaloneV2 = true;

    console.info(
      "[NMTG] Data View subcontractor dropdowns ready.",
      { controls, panels }
    );
  }

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      initializeDataViewVendorDropdowns,
      { once: true }
    );
  } else {
    initializeDataViewVendorDropdowns();
  }
})();