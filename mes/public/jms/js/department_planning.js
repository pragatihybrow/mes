/* NMTG_DEPARTMENT_PLANNING_SCREEN_PRINT_V1 */
(function () {
  "use strict";

  const screen = document.getElementById("department-planning-root");
  const print = document.getElementById("department-planning-print");
  if (!screen && !print) return;

  const isPrint = !!print;
  const params = new URLSearchParams(window.location.search);
  let loadedRows = [];
  let metadata = null;
  let lastRequest = 0;

  const byId = id => document.getElementById(id);
  const val = id => byId(id) ? byId(id).value : "";

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;",
      '"': "&quot;", "'": "&#39;"
    })[c]);
  }

  function niceDate(value) {
    if (!value) return "-";
    const p = String(value).slice(0, 10).split("-");
    return p.length === 3 ? p[2] + "-" + p[1] + "-" + p[0] : String(value);
  }

  function todayLocal() {
    const d = new Date();
    const y = d.getFullYear();
    return y + "-" + String(d.getMonth() + 1).padStart(2, "0") +
      "-" + String(d.getDate()).padStart(2, "0");
  }

  function selection() {
    if (isPrint) {
      return {
        period: params.get("period") || "weekly",
        date: params.get("date") || todayLocal(),
        department: params.get("department") || "All",
        product: params.get("product") || "All",
        search: params.get("search") || ""
      };
    }
    return {
      period: val("dp-period"),
      date: val("dp-date"),
      department: val("dp-department"),
      product: val("dp-product"),
      search: val("dp-search").trim()
    };
  }

  function showRows(rows) {
    const sel = selection();
    const search = sel.search.toLowerCase();
    if (!search) return rows;
    return rows.filter(r =>
      [r.customer_name, r.so_no, r.work_order_no,
       r.parent_code, r.assembly_name, r.product_family,
       r.department].some(x => String(x || "").toLowerCase().includes(search))
    );
  }

  function render() {
    const rows = showRows(loadedRows);
    const target = isPrint ? byId("dp-print-tbody") : byId("dp-tbody");
    if (!target) return;

    const html = rows.map((r, index) => {
      const qty = r.calculated_fg_qty == null
        ? '<span class="dp-qty-unknown">Verify</span>'
        : esc(r.calculated_fg_qty);
      const items = [
        index + 1, niceDate(r.target_date), r.department,
        r.customer_name, r.so_no, r.work_order_no,
        r.product_family, r.assembly_name, r.parent_code
      ].map(esc);
      const cells = items.map((v, i) =>
        '<td' + (i === 2 ? ' class="dp-dept"' : '') + '>' + v + '</td>'
      ).join("");
      const tail = isPrint
        ? "<td>" + qty + "</td><td>" + esc(niceDate(r.delivery_date)) + "</td>"
        : "<td>" + qty + "</td><td>" + esc(niceDate(r.delivery_date)) +
          "</td><td>" + esc(r.lead_days) + "</td>";
      return "<tr>" + cells + tail + "</tr>";
    }).join("");

    const colspan = isPrint ? 11 : 12;
    target.innerHTML = html ||
      '<tr><td colspan="' + colspan + '">No planned work for this selection.</td></tr>';

    if (isPrint) {
      const s = selection();
      const now = new Date().toLocaleString("en-IN");
      byId("dp-print-meta").textContent =
        s.period.toUpperCase() + " | " +
        niceDate(metadata.from_date) + " to " + niceDate(metadata.to_date) +
        " | " + s.department + " | " + s.product +
        " | Records: " + rows.length + " | Printed: " + now;
      byId("dp-print-now").disabled = !!metadata.truncated;
      byId("dp-print-message").textContent = metadata.truncated
        ? "WARNING: Source records truncated. Printing disabled."
        : "Department targets based on customer delivery date.";
      return;
    }

    byId("dp-total-tasks").textContent = rows.length.toLocaleString("en-IN");
    byId("dp-total-products").textContent = new Set(rows.map(r =>
      [r.so_no, r.work_order_no, r.parent_code, r.assembly_name].join("|")
    )).size.toLocaleString("en-IN");
    byId("dp-qty-warning").textContent = rows.filter(r =>
      r.calculated_fg_qty == null || r.fg_qty_status !== "OK"
    ).length.toLocaleString("en-IN");
    byId("dp-window").textContent =
      niceDate(metadata.from_date) + " to " + niceDate(metadata.to_date);
    byId("dp-count").textContent = rows.length + " department tasks";

    const excluded = metadata.excluded || {};
    const totalExcluded = Object.values(excluded).reduce((a, b) => a + Number(b || 0), 0);
    byId("dp-message").textContent = metadata.truncated
      ? "WARNING: Source data limit reached. Report may be incomplete; printing disabled."
      : "Planning loaded. Source groups needing verification: " +
        totalExcluded + " (classification, date conflict or invalid date).";
    byId("dp-print").disabled = !!metadata.truncated;
  }

  async function load() {
    const s = selection();
    const token = ++lastRequest;
    const request = new URLSearchParams({
      period: s.period, date: s.date,
      department: s.department, product: s.product
    });
    if (!isPrint) byId("dp-message").textContent = "Loading plan...";

    try {
      const response = await fetch(
        "/api/department-planning/rows?" + request.toString(),
        { credentials: "same-origin" }
      );
      const json = await response.json();
      if (token !== lastRequest) return;
      if (!response.ok || !json.success) {
        throw Error(json.error || "Unable to load plan");
      }
      metadata = json;
      loadedRows = json.data || [];
      render();
    } catch (error) {
      if (token !== lastRequest) return;
      if (isPrint) {
        byId("dp-print-message").textContent = "Unable to load: " + error.message;
        byId("dp-print-now").disabled = true;
      } else {
        byId("dp-message").textContent = "Error: " + error.message;
        byId("dp-print").disabled = true;
        byId("dp-tbody").innerHTML =
          '<tr><td colspan="12">Unable to load planning data.</td></tr>';
      }
    }
  }

  if (isPrint) {
    byId("dp-print-now").addEventListener("click", () => window.print());
  } else {
    byId("dp-date").value = todayLocal();

    ["dp-period", "dp-date", "dp-department", "dp-product"].forEach(id =>
      byId(id).addEventListener("change", load)
    );
    byId("dp-search").addEventListener("input", () => {
      if (metadata) render();
    });
    byId("dp-refresh").addEventListener("click", load);
    byId("dp-print").addEventListener("click", () => {
      if (!metadata || metadata.truncated) return;
      const url = "/department-planning/print?" +
        new URLSearchParams(selection()).toString();
      window.open(url, "_blank", "noopener");
    });
  }

  load();
})();
