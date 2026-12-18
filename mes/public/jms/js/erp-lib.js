/* ==========================================================================
   erp-lib.js - Global JS helpers (namespace: ERP.*)
   Loaded from templates/base.html after base.js.
   Backward-compat: window.showToast still works (shims to ERP.toast).
   ========================================================================== */
(function (window, document) {
  "use strict";
  var ERP = window.ERP || {};

  ERP.$  = function (sel, root) { return (root || document).querySelector(sel); };
  ERP.$$ = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };

  const savingRecords = new Set();
  const unresolvedRecords = new Set();

  // A missing response can follow a committed save. Only GETs are used to
  // reconcile it. Never send the original write a second time.
  ERP.saveRequest = async function (url, options, { key, reconcile } = {}) {
    if (key && savingRecords.has(key)) throw new Error("This record is already saving.");
    if (key && unresolvedRecords.has(key)) {
      throw new Error("The previous save could not be confirmed. Reload and verify the saved record before trying again.");
    }
    if (key) savingRecords.add(key);
    try {
      let response, data;
      try {
        response = await fetch(url, options);
        data = await response.json();
      } catch (_) {
        // Fall through to readback for a missing or unusable response.
      }
      if (response && response.status < 500 && typeof data?.success === "boolean") {
        if (response.ok && data.success) return data;
        throw new Error(data.error || "The server rejected the save.");
      }
      try {
        const saved = await reconcile?.();
        if (saved?.success === true) return saved;
      } catch (_) {
        // An interrupted read also leaves the original outcome unknown.
      }
      if (key) unresolvedRecords.add(key);
      const error = new Error("Save outcome unknown. Reload and verify the saved record before trying again.");
      error.outcomeUnknown = true;
      throw error;
    } finally {
      if (key) savingRecords.delete(key);
    }
  };

  ERP.fmt = function (n, decimals) {
    if (n === null || n === undefined || n === "") return "\u2013";
    var num = Number(n);
    if (isNaN(num)) return String(n);
    var d = decimals === undefined ? 0 : decimals;
    return num.toLocaleString("en-IN",
      { minimumFractionDigits: d, maximumFractionDigits: d });
  };

  ERP.esc = function (s) {
    if (s === null || s === undefined) return "";
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  };

  ERP.fmtDate = function (v, fmt) {
    if (!v) return "";
    var d = (v instanceof Date) ? v : new Date(String(v).replace(" ", "T"));
    if (isNaN(d.getTime())) return String(v);
    var dd = String(d.getDate()).padStart(2, "0");
    var mm = String(d.getMonth() + 1).padStart(2, "0");
    var yyyy = d.getFullYear();
    var hh = String(d.getHours()).padStart(2, "0");
    var mi = String(d.getMinutes()).padStart(2, "0");
    fmt = fmt || "dd-mm-yyyy";
    return fmt.replace("yyyy", yyyy).replace("mm", mm)
              .replace("dd", dd).replace("HH", hh).replace("MM", mi);
  };

  function _ensureStack() {
    var st = document.getElementById("erp-toast-stack");
    if (!st) {
      st = document.createElement("div");
      st.id = "erp-toast-stack";
      st.className = "erp-toast-stack";
      document.body.appendChild(st);
    }
    return st;
  }
  var _iconByType = {
    success: "fa-check-circle", ok: "fa-check-circle",
    warn: "fa-exclamation-triangle", warning: "fa-exclamation-triangle",
    error: "fa-times-circle", err: "fa-times-circle",
    info: "fa-info-circle"
  };
  ERP.toast = function (msg, type, opts) {
    opts = opts || {};
    var stack = _ensureStack();
    var t = document.createElement("div");
    t.className = "erp-toast";
    t.setAttribute("data-type", type || "info");
    var icon = _iconByType[type] || "fa-info-circle";
    t.innerHTML =
      '<i class="fa ' + icon + ' erp-toast-icon"></i>' +
      '<button class="erp-toast-close" aria-label="Close">&times;</button>' +
      '<div class="erp-toast-msg">' + ERP.esc(msg) + '</div>';
    stack.appendChild(t);
    var timeout = opts.timeout === undefined ? 3500 : opts.timeout;
    var timer = null;
    function close() {
      if (timer) clearTimeout(timer);
      t.style.opacity = "0"; t.style.transform = "translateX(20px)";
      t.style.transition = "opacity 0.18s, transform 0.18s";
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 200);
    }
    t.querySelector(".erp-toast-close").addEventListener("click", close);
    if (timeout > 0) timer = setTimeout(close, timeout);
    return { close: close };
  };

  ERP.copy = function (text, opts) {
    opts = opts || {};
    var label = opts.label || "Copied";
    function done(ok) {
      if (opts.silent) return;
      if (ok) ERP.toast(label + ": " + text, "success", { timeout: 2000 });
      else    ERP.toast("Copy failed", "error");
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        function () { done(true); }, function () { done(false); });
    } else {
      var ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.left = "-9999px";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(true); }
      catch (e) { done(false); }
      finally { document.body.removeChild(ta); }
    }
  };

  ERP.statusBadge = function (status, opts) {
    opts = opts || {};
    var s = String(status || "").trim();
    if (!s) return '<span class="erp-badge" data-status="muted">\u2013</span>';
    var label = opts.label || s;
    var icon = opts.icon ? '<i class="fa ' + opts.icon + '"></i>' : '';
    return '<span class="erp-badge" data-status="' + ERP.esc(s.toLowerCase()) + '">'
           + icon + ERP.esc(label) + '</span>';
  };

  ERP.emptyMini = function (elemOrId, msg, hint, icon) {
    var el = typeof elemOrId === "string" ? document.getElementById(elemOrId) : elemOrId;
    if (!el) return;
    el.innerHTML =
      '<div class="erp-empty-mini">' +
        '<i class="fa fa-' + (icon || "inbox") + '"></i>' +
        '<div>' + ERP.esc(msg) + '</div>' +
        (hint ? '<div class="hint">' + ERP.esc(hint) + '</div>' : '') +
      '</div>';
  };

  ERP.openDrawer = function (panelId, overlayId) {
    var p = document.getElementById(panelId);
    var o = overlayId ? document.getElementById(overlayId) : null;
    if (p) { p.classList.add("open"); p.setAttribute("aria-hidden", "false"); }
    if (o) { o.classList.add("open"); }
  };
  ERP.closeDrawer = function (panelId, overlayId) {
    var p = document.getElementById(panelId);
    var o = overlayId ? document.getElementById(overlayId) : null;
    if (p) { p.classList.remove("open"); p.setAttribute("aria-hidden", "true"); }
    if (o) { o.classList.remove("open"); }
  };

  ERP.skeleton = {
    show: function (target, rows) {
      var el = typeof target === "string" ? document.getElementById(target) : target;
      if (!el) return;
      rows = rows || 6;
      var html = "";
      for (var i = 0; i < rows; i++) {
        var w = 60 + Math.round(Math.random() * 30);
        html += '<div class="skeleton-line" style="width:' + w + '%;margin:8px 0;"></div>';
      }
      el.innerHTML = html;
    },
    hide: function (target) {
      var el = typeof target === "string" ? document.getElementById(target) : target;
      if (el) el.innerHTML = "";
    }
  };

  /* NMTG_OFFLINE_EXPORT_V1
     SheetJS is served locally by base.html. PDF uses the browser's native
     print-to-PDF flow, so both formats remain available without internet. */
  function exportName(value, fallback, extension) {
    var name = String(value || fallback || "export")
      .replace(/[\\/:*?"<>|]+/g, "-").trim();
    if (!name) name = fallback || "export";
    return name.toLowerCase().endsWith(extension) ? name : name + extension;
  }

  function safeExcelValue(value) {
    if (typeof value !== "string") return value;
    return /^[=+\-@]/.test(value) ? "'" + value : value;
  }

  ERP.export = {
    excel: function (options) {
      options = options || {};
      var XLSX = window.XLSX;
      if (!XLSX || XLSX.version !== "0.20.3" || !XLSX.utils) {
        throw new Error("Local SheetJS 0.20.3 is unavailable.");
      }
      var headers = Array.isArray(options.headers) ? options.headers : [];
      var rows = Array.isArray(options.rows) ? options.rows : [];
      var aoa = [headers].concat(rows).map(function (row) {
        return row.map(safeExcelValue);
      });
      var sheet = XLSX.utils.aoa_to_sheet(aoa);
      if (Array.isArray(options.widths)) {
        sheet["!cols"] = options.widths.map(function (width) {
          return { wch: Math.max(8, Math.min(80, Number(width) || 12)) };
        });
      }
      if (headers.length) {
        sheet["!autofilter"] = {
          ref: XLSX.utils.encode_range({
            s: { r: 0, c: 0 },
            e: { r: rows.length, c: headers.length - 1 }
          })
        };
      }
      var book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        book,
        sheet,
        String(options.sheetName || "Export").slice(0, 31)
      );
      XLSX.writeFile(
        book,
        exportName(options.filename, "export", ".xlsx"),
        { compression: true }
      );
      return rows.length;
    },

    printChallan: function (report) {
      var popup = window.open("", "_blank");
      if (!popup) {
        throw new Error("Allow pop-ups to open the challan print view.");
      }
      popup.opener = null;
      var printDocument = popup.document;
      var esc = ERP.esc;
      function details(entries) {
        return entries.map(function (entry) {
          return "<dt>" + esc(entry[0]) + "</dt><dd>" + esc(entry[1]) + "</dd>";
        }).join("");
      }
      var party = details(report.metadata.slice(0, 2));
      var challan = details(report.metadata.slice(2));
      var headers = report.headers.map(function (label) {
        return "<th scope='col'>" + esc(label) + "</th>";
      }).join("");
      var totalWidth = report.columnWidths.reduce(function (total, width) { return total + width; }, 0);
      var columnWidths = report.columnWidths.map(function (width) {
        return '<col style="width:' + (100 * width / totalWidth).toFixed(4) + '%">';
      }).join("");
      var rows = report.rows.map(function (row) {
        return "<tr>" + row.map(function (value) {
          return "<td>" + esc(value) + "</td>";
        }).join("") + "</tr>";
      });
      var lastRow = rows.pop() || "";

      printDocument.open();
      printDocument.write(`
        <!doctype html>
        <html lang="en">
        <head>
          <meta charset="utf-8">
          <title>${esc(report.filename)}</title>
          <style>${report.printStyles}</style>
          <style>
            p { margin: 0; }
            .challan-date { margin-top: 6px; font-size: 11px; font-weight: 600; color: #222222; }
            .issuer { padding: 7px 16px; border-bottom: 1px solid #cbd7e2; line-height: 1.35; }
            .issuer p + p { margin-top: 2px; }
            .details { display: grid; grid-template-columns: 1.25fr 1fr; gap: 8mm; padding: 9px 12px; }
            .challan-table { padding: 0 12px 10px; }
            dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); align-content: start;
                 gap: 1mm 3mm; margin: 0; }
            dt { font-weight: 700; }
            dd { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
            table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 9pt; }
            thead { display: table-header-group; }
            tr, .final-rows { page-break-inside: avoid; break-inside: avoid; }
            th, td { border: 0.6pt solid #64758a; padding: 1.3mm 2mm; text-align: left;
                      vertical-align: top; overflow-wrap: anywhere; }
            th { background: #edf1f5; print-color-adjust: exact; }
            :is(th, td):nth-last-child(n+2):nth-last-child(-n+4) { text-align: right; }
            td.closeout-cell { border: 0; padding: 3mm 0 0; font-size: 10pt; }
            .closeout { display: flex; justify-content: space-between; align-items: end; }
            .closeout p + p { margin-top: 1mm; }
            .signature { width: 50mm; margin-top: 8mm; padding-top: 1mm;
                         border-top: 0.6pt solid; text-align: center; }
            .challan-remark { margin-top: 3mm; white-space: pre-wrap; overflow-wrap: anywhere; }
            @media print { .challan-table { padding: 0; } }
          </style>
        </head>
        <body>
          <div class="screen-actions no-print">
            <button type="button" id="challan-print" class="screen-btn primary">Print / Save as PDF</button>
          </div>
          <main class="print-sheet">
            <header class="document-header">
              <div class="brand-section">
                <img class="nmtg-logo" src="${esc(report.logo)}" alt="NMTG">
                <div class="company-copy"><div class="company-name">${esc(report.company.displayName)}</div></div>
              </div>
              <div class="document-title">
                <h1>${esc(report.title.toUpperCase())}</h1>
                <div class="challan-date">Date: ${esc(report.date)}</div>
              </div>
            </header>
            <div class="issuer">
              <p>${esc(report.company.legalName)}</p>
              <p>${esc(report.company.registeredAddress)}</p>
              <p><strong>NMTG GSTIN</strong> ${esc(report.company.gstin)}</p>
            </div>
            <div class="details"><dl>${party}</dl><dl>${challan}</dl></div>
            <section class="challan-table">
              <table>
                <colgroup>${columnWidths}</colgroup>
                <thead><tr>${headers}</tr></thead>
                <tbody>${rows.join("")}</tbody>
                <tbody class="final-rows">
                  ${lastRow}
                  <tr><td class="closeout-cell" colspan="${report.headers.length}">
                    <div class="closeout">
                      <div>
                        ${report.totalQty === "" ? "" : "<p><strong>Total quantity</strong> " + esc(report.totalQty) + " Nos.</p>"}
                        ${report.weightSummary.value === "" ? "" : "<p><strong>" + esc(report.weightSummary.label) +
                          "</strong> " + esc(report.weightSummary.value) + " kg</p>"}
                      </div>
                      <p class="signature">Authorized Signatory</p>
                    </div>
                  </td></tr>
                </tbody>
              </table>
              ${report.remark ? '<p class="challan-remark"><strong>Remark:</strong> ' + esc(report.remark) + '</p>' : ""}
            </section>
          </main>
        </body>
        </html>
      `);
      printDocument.close();

      function print() {
        popup.focus();
        popup.print();
      }
      printDocument.getElementById("challan-print").addEventListener("click", print);
      if (report.autoPrint) {
        printDocument.querySelector(".nmtg-logo").decode().then(print, print);
      }
    },

    pdf: function (options) {
      options = options || {};
      var headers = Array.isArray(options.headers) ? options.headers : [];
      var rows = Array.isArray(options.rows) ? options.rows : [];
      var popup = window.open("", "_blank");
      if (!popup) {
        throw new Error("Allow pop-ups to open the offline PDF print view.");
      }
      popup.opener = null;
      var title = ERP.esc(options.title || "JMS Export");
      var metadata = (options.metadata || []).map(function (entry) {
        return "<dt>" + ERP.esc(entry[0]) + "</dt><dd>" + ERP.esc(entry[1]) + "</dd>";
      }).join("");
      if (metadata) metadata = "<dl>" + metadata + "</dl>";
      var head = headers.map(function (value) {
        return "<th>" + ERP.esc(value) + "</th>";
      }).join("");
      function printRow(row, className) {
        return "<tr" + (className ? " class='print-total'" : "") + ">" + row.map(function (value) {
          return "<td>" + ERP.esc(value == null ? "" : value) + "</td>";
        }).join("") + "</tr>";
      }
      var body = rows.map(function (row) { return printRow(row, false); }).join("");
      if (Array.isArray(options.footer)) body += printRow(options.footer, true);
      popup.document.open();
      popup.document.write(
        "<!doctype html><html><head><meta charset='utf-8'><title>" + title +
        "</title><style>@page{size:landscape;margin:10mm}body{font:11px 'IBM Plex Sans',Arial,sans-serif;color:#1f2937}h1{font-size:16px}dl{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:4px 12px}dt,.print-total{font-weight:bold}dd{margin:0;white-space:pre-wrap}table{border-collapse:collapse;width:100%}th,td{border:1px solid #94a3b8;padding:4px 6px;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{background:#1e3a5f;color:#fff;position:sticky;top:0}tr{break-inside:avoid}@media print{button{display:none}th{position:static;print-color-adjust:exact}}</style></head><body><button onclick='window.print()'>Print / Save as PDF</button><h1>" +
        title + "</h1>" + metadata + "<table><thead><tr>" + head + "</tr></thead><tbody>" +
        body + "</tbody></table></body></html>"
      );
      popup.document.close();
      popup.document.title = exportName(options.filename, "export", ".pdf");
      return rows.length;
    }
  };

  // Backward-compat: window.showToast still works, routes to ERP.toast.
  // The existing base.js showToast will be replaced by this shim on load.
  window.showToast = function (msg, type) { ERP.toast(msg, type); };

  window.ERP = ERP;
  console.log("[erp-lib] ready. Helpers:", Object.keys(ERP).join(", "));
})(window, document);

/* ERP_DATEPICKER_V1 */
(function () {
  "use strict";
  if (window.__erpDatePickerV1) { return; }
  window.__erpDatePickerV1 = true;

  var MONTHS = ["January","February","March","April","May","June",
                "July","August","September","October","November","December"];
  var DOW = ["SU","MO","TU","WE","TH","FR","SA"];
  var pop = null, current = null, viewY = 0, viewM = 0, pending = false;

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function toISO(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parseISO(s) {
    var p = String(s || "").split("-");
    if (p.length !== 3) { return null; }
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    return isNaN(d.getTime()) ? null : d;
  }
  function fmt(s) {
    var p = String(s || "").split("-");
    return p.length === 3 ? p[2] + "-" + p[1] + "-" + p[0] : "";
  }

  function closePop() {
    if (current && current.disp) { current.disp.classList.remove("erp-dp-open"); }
    if (pop && pop.parentNode) { pop.parentNode.removeChild(pop); }
    pop = null;
    current = null;
  }

  function render() {
    if (!pop || !current) { return; }
    var native = current.native;
    var sel = parseISO(native.value);
    var today = new Date();
    var min = parseISO(native.min), max = parseISO(native.max);
    var start = new Date(viewY, viewM, 1).getDay();
    var h = "";

    h += '<div class="erp-dp-head">';
    h += '<button type="button" class="erp-dp-nav" data-go="-1">&#8249;</button>';
    h += '<div class="erp-dp-title"><strong>' + MONTHS[viewM] + ',</strong> <span>' + viewY + '</span></div>';
    h += '<button type="button" class="erp-dp-nav" data-go="1">&#8250;</button>';
    h += '</div><div class="erp-dp-dow">';
    for (var i = 0; i < 7; i++) { h += "<span>" + DOW[i] + "</span>"; }
    h += '</div><div class="erp-dp-grid">';
    for (var c = 0; c < 42; c++) {
      var d = new Date(viewY, viewM, 1 + c - start);
      var iso = toISO(d);
      var cls = "erp-dp-day";
      if (d.getMonth() !== viewM) { cls += " muted"; }
      if (sel && iso === toISO(sel)) { cls += " sel"; }
      if (iso === toISO(today)) { cls += " today"; }
      var dis = (min && d < min) || (max && d > max);
      if (dis) { cls += " dis"; }
      h += '<button type="button" class="' + cls + '" data-iso="' + iso + '"'
         + (dis ? " disabled" : "") + ">" + d.getDate() + "</button>";
    }
    h += '</div><div class="erp-dp-foot"><button type="button" class="erp-dp-today">Today</button></div>';
    pop.innerHTML = h;
  }

  function place() {
    if (!pop || !current) { return; }
    var r = current.disp.getBoundingClientRect();
    var ph = pop.offsetHeight || 360, pw = pop.offsetWidth || 300;
    var top = r.bottom + window.scrollY + 10;
    if (r.bottom + ph + 14 > window.innerHeight) { top = r.top + window.scrollY - ph - 10; }
    var left = r.left + window.scrollX;
    left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
    pop.style.top = top + "px";
    pop.style.left = left + "px";
  }

  function pick(iso) {
    var n = current.native;
    n.value = iso;
    n.dispatchEvent(new Event("input", { bubbles: true }));
    n.dispatchEvent(new Event("change", { bubbles: true }));
    closePop();
  }

  function onPopClick(e) {
    if (!e.target || !e.target.closest) { return; }
    var go = e.target.closest("[data-go]");
    if (go) {
      viewM += Number(go.getAttribute("data-go"));
      if (viewM < 0) { viewM = 11; viewY -= 1; }
      if (viewM > 11) { viewM = 0; viewY += 1; }
      render(); place();
      return;
    }
    if (e.target.closest(".erp-dp-today")) { pick(toISO(new Date())); return; }
    var day = e.target.closest(".erp-dp-day");
    if (day && !day.disabled) { pick(day.getAttribute("data-iso")); }
  }

  function open(entry) {
    closePop();
    current = entry;
    entry.disp.classList.add("erp-dp-open");
    pop = document.createElement("div");
    pop.className = "erp-dp-pop";
    pop.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    pop.addEventListener("click", onPopClick);
    document.body.appendChild(pop);
    var d = parseISO(entry.native.value) || new Date();
    viewY = d.getFullYear();
    viewM = d.getMonth();
    render();
    place();
  }

  function attach(native) {
    if (native.getAttribute("data-erpdp")) { return; }
    native.setAttribute("data-erpdp", "1");

    var disp = document.createElement("input");
    disp.type = "text";
    disp.readOnly = true;
    disp.className = (native.className ? native.className + " " : "") + "erp-dp-field";
    var st = native.getAttribute("style");
    if (st) { disp.setAttribute("style", st); }
    disp.placeholder = native.getAttribute("placeholder") || "DD-MM-YYYY";
    if (native.disabled) { disp.disabled = true; }
    native.parentNode.insertBefore(disp, native.nextSibling);
    native.classList.add("erp-dp-native");

    var entry = { native: native, disp: disp };
    function pull() { disp.value = fmt(native.value); }
    pull();

    try {
      var proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
      Object.defineProperty(native, "value", {
        configurable: true,
        get: function () { return proto.get.call(this); },
        set: function (v) { proto.set.call(this, v); pull(); }
      });
    } catch (err) { }

    native.addEventListener("change", pull);
    disp.addEventListener("mousedown", function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (current && current.disp === disp) { closePop(); return; }
      open(entry);
    });
  }

  function scan() {
    var list = document.querySelectorAll('input[type="date"]:not([data-erpdp])');
    for (var i = 0; i < list.length; i++) { attach(list[i]); }
  }

  function schedule() {
    if (pending) { return; }
    pending = true;
    window.requestAnimationFrame(function () { pending = false; scan(); });
  }

  document.addEventListener("mousedown", closePop);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") { closePop(); } });
  window.addEventListener("resize", place);
  window.addEventListener("scroll", place, true);

  function start() {
    scan();
    new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
  window.ERP_DP_SCAN = scan;
})();
/* ERP_FIELD_ARROWNAV_V1 */
(function () {
  "use strict";
  if (window.__erpFieldArrowNavV1) { return; }
  window.__erpFieldArrowNavV1 = true;

  var SEL = "input:not([type=hidden]):not([disabled]),textarea:not([disabled]),[role=combobox]";

  function fields(root) {
    var all = root.querySelectorAll(SEL);
    var out = [];
    for (var i = 0; i < all.length; i++) {
      if (all[i].offsetWidth > 0 || all[i].offsetHeight > 0) { out.push(all[i]); }
    }
    return out;
  }

  function move(root, from, step) {
    var list = fields(root);
    var i = list.indexOf(from);
    if (i < 0) { return; }
    var next = list[i + step];
    if (!next) { return; }
    next.focus();
    if (typeof next.select === "function") {
      try { next.select(); } catch (err) { }
    }
  }

  document.addEventListener("keydown", function (e) {
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) { return; }
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown" && e.key !== "ArrowLeft" && e.key !== "ArrowRight") { return; }

    var t = e.target;
    if (!t || !t.closest) { return; }

    var root = t.closest(".osv-drawer");
    if (!root) { return; }

    var tag = String(t.tagName || "").toUpperCase();
    if (tag === "TEXTAREA") { return; }
    if (t.getAttribute("role") === "combobox" || t.closest(".p-select")) { return; }
    if (tag === "INPUT" && String(t.type || "").toLowerCase() === "date") { return; }

    var step = 0;

    if (e.key === "ArrowDown") { step = 1; }
    if (e.key === "ArrowUp") { step = -1; }

    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      if (tag !== "INPUT") { return; }
      var s = t.selectionStart, en = t.selectionEnd;
      if (s === null || s !== en) { return; }
      var len = String(t.value || "").length;
      if (e.key === "ArrowRight" && s >= len) { step = 1; }
      if (e.key === "ArrowLeft" && s <= 0) { step = -1; }
      if (!step) { return; }
    }

    if (!step) { return; }
    e.preventDefault();
    move(root, t, step);
  });
})();
/* ERP_THEME_V5 */
(function () {
  "use strict";
  var KEY = "jms_theme";
  function isDark() {
    return document.documentElement.classList.contains("jms-dark-theme");
  }
  window.ERP = window.ERP || {};
  window.ERP.theme = function (next) {
    var t = (!next || next === "toggle") ? (isDark() ? "light" : "dark") : next;
    document.documentElement.classList.toggle("jms-dark-theme", t === "dark");
    try { localStorage.setItem(KEY, t); } catch (e) { }
    var ic = document.getElementById("erp-header-theme-icon");
    if (ic) { ic.className = t === "dark" ? "fa fa-sun-o" : "fa fa-moon-o"; }
    return t;
  };
  window.erpTheme = window.ERP.theme;
})();
/* ERP_TABLE_V1 */
(function () {
  "use strict";
  if (window.__erpTableV1) { return; }
  window.__erpTableV1 = true;

  var pop = null;

  function txt(tr, i) {
    var c = tr.cells[i];
    return c ? String(c.textContent || "").replace(/\s+/g, " ").trim() : "";
  }
  function num(v) {
    var s = String(v).replace(/[,\s%]/g, "");
    if (s === "" || isNaN(s)) { return null; }
    return Number(s);
  }
  function body(tb) { return tb.tBodies[0] || tb; }
  function rows(tb) { return Array.prototype.slice.call(body(tb).rows || []); }
  function heads(tb) {
    var hr = tb.tHead && tb.tHead.rows[0];
    return hr ? Array.prototype.slice.call(hr.cells) : [];
  }
  function st(tb) {
    if (!tb.__erpT) { tb.__erpT = { filters: {}, sortCol: -1, dir: 1, chips: null, count: null }; }
    return tb.__erpT;
  }

  function passes(tb, tr, skip) {
    var f = st(tb).filters;
    for (var k in f) {
      var i = Number(k);
      if (i === skip) { continue; }
      if (f[k].indexOf(txt(tr, i)) < 0) { return false; }
    }
    return true;
  }

  function apply(tb) {
    var s = st(tb), n = 0;
    rows(tb).forEach(function (tr) {
      var ok = passes(tb, tr, -1);
      tr.style.display = ok ? "" : "none";
      if (ok) { n += 1; }
    });
    if (s.count) { s.count.textContent = n + (n === 1 ? " record" : " records"); }
    chips(tb);
    marks(tb);
  }

  function marks(tb) {
    var s = st(tb);
    heads(tb).forEach(function (th, i) {
      var b = th.querySelector(".erp-th-sort i");
      if (b) {
        b.className = s.sortCol === i
          ? (s.dir > 0 ? "erp-ic erp-ic-up" : "erp-ic erp-ic-down")
          : "erp-ic erp-ic-both";
      }
      var f = th.querySelector(".erp-th-filter");
      if (f) { f.className = "erp-th-filter" + (s.filters[i] ? " active" : ""); }
    });
  }

  function chips(tb) {
    var s = st(tb);
    if (!s.chips) { return; }
    var hs = heads(tb), out = "";
    for (var k in s.filters) {
      out += '<span class="erp-chip">' + (hs[k] ? hs[k].getAttribute("data-erp-label") : k) +
             ' <strong>' + s.filters[k].length + '</strong></span>';
    }
    s.chips.innerHTML = out
      ? '<span class="erp-chip-lead">Column filters</span>' + out +
        '<button type="button" class="erp-chip-clear">Clear all</button>'
      : "";
    s.chips.style.display = out ? "" : "none";
    var cb = s.chips.querySelector(".erp-chip-clear");
    if (cb) { cb.onclick = function () { st(tb).filters = {}; apply(tb); }; }
  }

  function sortBy(tb, i) {
    var s = st(tb);
    s.dir = (s.sortCol === i) ? -s.dir : 1;
    s.sortCol = i;
    var bd = body(tb);
    rows(tb).sort(function (a, b) {
      var av = txt(a, i), bv = txt(b, i);
      var an = num(av), bn = num(bv);
      if (an !== null && bn !== null) { return (an - bn) * s.dir; }
      return av.localeCompare(bv, undefined, { numeric: true }) * s.dir;
    }).forEach(function (tr) { bd.appendChild(tr); });
    marks(tb);
  }

  function closePop() {
    if (pop && pop.parentNode) { pop.parentNode.removeChild(pop); }
    pop = null;
  }

  function openFilter(tb, i, anchor) {
    closePop();
    var s = st(tb);
    var seen = {}, vals = [];
    rows(tb).forEach(function (tr) {
      if (!passes(tb, tr, i)) { return; }
      var v = txt(tr, i);
      if (!seen[v]) { seen[v] = 1; vals.push(v); }
    });
    vals.sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); });
    var draft = s.filters[i] ? s.filters[i].slice() : vals.slice();

    pop = document.createElement("div");
    pop.className = "erp-tf-pop";
    pop.innerHTML =
      '<div class="erp-tf-head"><strong>' + (heads(tb)[i].getAttribute("data-erp-label") || "") +
      '</strong><button type="button" class="erp-tf-x" aria-label="Close">&times;</button></div>' +
      '<div class="erp-tf-sort"><button type="button" data-s="1">Sort A to Z</button>' +
      '<button type="button" data-s="-1">Sort Z to A</button></div>' +
      '<div class="erp-tf-search"><input type="text" placeholder="Search values"></div>' +
      '<div class="erp-tf-sel"><button type="button" data-all="1">Select all</button>' +
      '<button type="button" data-all="0">Deselect all</button></div>' +
      '<div class="erp-tf-list"></div>' +
      '<div class="erp-tf-foot"><button type="button" class="erp-tf-clear">Clear</button>' +
      '<button type="button" class="erp-tf-apply">Apply</button></div>';
    document.body.appendChild(pop);

    var list = pop.querySelector(".erp-tf-list");
    function draw(q) {
      var h = "";
      vals.forEach(function (v) {
        if (q && v.toLowerCase().indexOf(q) < 0) { return; }
        h += '<label><input type="checkbox" value="' + v.replace(/"/g, "&quot;") + '"' +
             (draft.indexOf(v) >= 0 ? " checked" : "") + '><span>' + (v === "" ? "(Blanks)" : v) + '</span></label>';
      });
      list.innerHTML = h || '<div class="erp-tf-none">No values</div>';
    }
    draw("");

    list.addEventListener("change", function (e) {
      var v = e.target.value, on = e.target.checked;
      if (on && draft.indexOf(v) < 0) { draft.push(v); }
      if (!on) { draft = draft.filter(function (x) { return x !== v; }); }
    });
    pop.querySelector(".erp-tf-search input").addEventListener("input", function (e) {
      draw(String(e.target.value || "").toLowerCase());
    });
    pop.addEventListener("click", function (e) {
      var t = e.target;
      if (t.closest(".erp-tf-x")) { closePop(); return; }
      if (t.getAttribute("data-s")) { sortBy(tb, i); closePop(); return; }
      if (t.getAttribute("data-all") === "1") { draft = vals.slice(); draw(""); return; }
      if (t.getAttribute("data-all") === "0") { draft = []; draw(""); return; }
      if (t.closest(".erp-tf-clear")) { delete st(tb).filters[i]; apply(tb); closePop(); return; }
      if (t.closest(".erp-tf-apply")) {
        if (draft.length === vals.length) { delete st(tb).filters[i]; }
        else { st(tb).filters[i] = draft.slice(); }
        apply(tb); closePop();
      }
    });
    pop.addEventListener("mousedown", function (e) { e.stopPropagation(); });

    var r = anchor.getBoundingClientRect();
    var h = pop.offsetHeight || 420;
    var top = r.bottom + window.scrollY + 6;
    if (r.bottom + h + 14 > window.innerHeight) {
      top = Math.max(10 + window.scrollY, r.top + window.scrollY - h - 6);
    }
    pop.style.top = top + "px";
    pop.style.left = Math.max(8, Math.min(r.left + window.scrollX, window.innerWidth - 300)) + "px";
  }

  document.addEventListener("mousedown", closePop);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") { closePop(); } });

  window.ERP = window.ERP || {};

  window.ERP.table = function (sel, opts) {
    var tb = typeof sel === "string" ? document.querySelector(sel) : sel;
    if (!tb || tb.getAttribute("data-erp-table")) { return tb; }
    tb.setAttribute("data-erp-table", "1");
    tb.classList.add("erp-table");
    opts = opts || {};
    var s = st(tb);

    var bar = document.createElement("div");
    bar.className = "erp-chipbar";
    bar.style.display = "none";
    tb.parentNode.insertBefore(bar, tb);
    s.chips = bar;
    if (opts.count) {
      s.count = typeof opts.count === "string" ? document.querySelector(opts.count) : opts.count;
    }

    heads(tb).forEach(function (th, i) {
      if (opts.skip && opts.skip.indexOf(i) >= 0) { return; }
      var lab = String(th.textContent || "").trim();
      th.setAttribute("data-erp-label", lab);
      th.innerHTML =
        '<div class="erp-th"><button type="button" class="erp-th-sort"><span>' + lab +
        '</span><i class="erp-ic erp-ic-both"></i></button>' +
        '<button type="button" class="erp-th-filter" aria-label="Filter ' + lab + '"></button></div>';
      th.querySelector(".erp-th-sort").addEventListener("click", function () { sortBy(tb, i); });
      th.querySelector(".erp-th-filter").addEventListener("mousedown", function (e) {
        e.preventDefault(); e.stopPropagation();
        openFilter(tb, i, e.currentTarget);
      });
    });

    apply(tb);
    return tb;
  };

  window.ERP.tableRefresh = function (sel) {
    var tb = typeof sel === "string" ? document.querySelector(sel) : sel;
    if (tb && tb.__erpT) { apply(tb); }
  };
})();
