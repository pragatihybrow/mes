/* =====================================================================
   SHARED STAGE CHANGE MODAL
   Lifted out of page5.js so any page can drive the stage change.
   Host page must include templates/_stage_modal.html and stage-modal.css.
   After a successful change it calls window.JMS_STAGE_CHANGED() if set.
   ===================================================================== */
(function () {
  "use strict";
  if (window.__jmsStageModal) { return; }
  window.__jmsStageModal = true;

  var modalData = null;
  var pending = null;

  function toast(message, kind) {
    if (window.ERP && typeof window.ERP.toast === "function") {
      window.ERP.toast(message, kind || "success");
    } else {
      console.log("[" + (kind || "info") + "] " + message);
    }
  }

  function el(id) { return document.getElementById(id); }

  function parseQty(value) {
    if (value === null || value === undefined || value === "") { return null; }
    var qty = Number(String(value).replace(/,/g, "").trim());
    return Number.isFinite(qty) ? qty : null;
  }

  function plannedQtyOf(item) {
    var jc = parseQty(item && item.job_card_qty);
    if (jc !== null && jc > 0) { return jc; }
    var so = parseQty(item && item.so_qty);
    if (so !== null && so > 0) { return so; }
    return null;
  }

  function isGaurang() {
    if (typeof window.isGaurangSpecialUser === "function") {
      try { return window.isGaurangSpecialUser(); } catch (e) { }
    }
    var u = String(window.JMS_CURRENT_USERNAME || "").trim().toLowerCase();
    return window.JMS_IS_GAURANG_SPECIAL === true ||
           window.JMS_IS_GAURANG_SPECIAL === "true" ||
           u === "gaurang";
  }

  function validateActual() {
    var planned = parseQty(el("modal-planned-qty") && el("modal-planned-qty").value);
    var raw = el("modal-actual-qty") && el("modal-actual-qty").value;
    if (raw === "" || raw == null) { return true; }

    var actual = parseQty(raw);
    if (actual == null) { toast("Please enter a valid Actual Qty", "error"); return false; }
    if (actual < 0) { toast("Actual Qty cannot be negative", "error"); return false; }
    if (planned != null && actual > planned) {
      toast("Actual Qty cannot be more than Planned Qty", "error");
      return false;
    }
    return true;
  }

  function selectRmReason(reason) {
    var testBtn = el("rm-btn-testing");
    var shortBtn = el("rm-btn-shortage");
    var input = el("rm-hold-reason-value");
    if (!input) { return; }

    if (input.value === reason) {
      input.value = "";
      if (testBtn) { testBtn.style.background = "#eff6ff"; testBtn.style.borderColor = "#bfdbfe"; testBtn.style.color = "#1d4ed8"; }
      if (shortBtn) { shortBtn.style.background = "#fffbeb"; shortBtn.style.borderColor = "#fde68a"; shortBtn.style.color = "#92400e"; }
      return;
    }

    input.value = reason;
    if (reason === "testing") {
      if (testBtn) { testBtn.style.background = "#1d4ed8"; testBtn.style.borderColor = "#1d4ed8"; testBtn.style.color = "#ffffff"; }
      if (shortBtn) { shortBtn.style.background = "#fffbeb"; shortBtn.style.borderColor = "#fde68a"; shortBtn.style.color = "#92400e"; }
    } else {
      if (shortBtn) { shortBtn.style.background = "#92400e"; shortBtn.style.borderColor = "#92400e"; shortBtn.style.color = "#ffffff"; }
      if (testBtn) { testBtn.style.background = "#eff6ff"; testBtn.style.borderColor = "#bfdbfe"; testBtn.style.color = "#1d4ed8"; }
    }
  }

  function showRmReasonIfNeeded(nextStage) {
    var section = el("rm-reason-section");
    var input = el("rm-hold-reason-value");
    if (!section) { return; }
    var isRm = String(nextStage || "").trim().toLowerCase() === "raw material";
    section.style.display = isRm ? "block" : "none";
    if (!isRm && input) { input.value = ""; }
    if (isRm) { selectRmReason(""); }
  }

  function toggleSubcontractVendor(checked) {
    var row = el("vendor-row");
    if (row) { row.style.display = checked ? "block" : "none"; }
  }

  function updateExpectedDate() {
    var days = parseInt(el("modal-lead-days") && el("modal-lead-days").value, 10);
    var label = el("modal-expected-date-label");
    if (!label) { return; }
    if (!days || days < 1) { label.textContent = ""; return; }
    var d = new Date();
    d.setDate(d.getDate() + days);
    label.textContent = "Expected " + d.toLocaleDateString("en-IN", {
      day: "2-digit", month: "short", year: "numeric"
    });
  }

  async function openSharedStageModal(jcNo, itemName) {
    try {
      var res = await fetch("/api/quality_check/fetch/" + encodeURIComponent(jcNo), {
        credentials: "same-origin", cache: "no-store"
      });
      var data = await res.json();
      if (!data.success) { toast(data.error || "Could not load job card", "error"); return; }

      modalData = data;
      var item = (data.items || []).find(function (it) { return it.item_name === itemName; });
      if (!item) { toast("Item not found on this job card", "error"); return; }

      if (!isGaurang() && Array.isArray(data.my_accessible_processes)) {
        var currentWip = String(item.wip_status || "").trim().toLowerCase();
        var ok = data.my_accessible_processes.some(function (p) {
          return String(p).trim().toLowerCase() === currentWip;
        });
        if (!ok) {
          toast("You do not have permission to move items out of '" + item.wip_status + "'.", "error");
          return;
        }
      }

      if (String(item.wip_status || "").trim().toLowerCase() === "store") {
        toast("This item is in Store.", "info");
        return;
      }

      var wipIdx = item.wip_process_index == null ? -1 : item.wip_process_index;
      if (wipIdx === -1) { toast("All stages completed for this item.", "info"); return; }

      var processes = item.processes || [];
      var nextStage = (wipIdx + 1 < processes.length) ? processes[wipIdx + 1] : "Store";
      var currentWIP = item.wip_status || "Pending";

      pending = { jcNo: jcNo, itemName: itemName, currentStage: currentWIP, newStage: nextStage };

      var planned = plannedQtyOf(item);
      var actualInput = el("modal-actual-qty");
      el("modal-planned-qty").value = planned == null ? "" : planned;

      var autoActual = item.actual_qty || "";
      if (!autoActual || String(autoActual) === "0") { autoActual = planned == null ? "" : planned; }
      actualInput.value = autoActual;
      actualInput.min = "0";
      actualInput.max = planned == null ? "" : planned;

      el("modal-current-process").textContent = currentWIP;
      el("modal-next-process").textContent = nextStage;
      el("modal-title").textContent = "Change Stage?";
      el("modal-note").innerHTML =
        '<div class="logged-user-content">' +
        '<div class="logged-user-label">Stage change will be recorded by</div>' +
        '<div class="logged-user-name">' +
        String(window.JMS_CURRENT_USER || window.JMS_CURRENT_USERNAME || "User").trim() +
        "</div></div>";
      el("modal-note").className = "modal-note logged-user-note";

      if (el("subcontract-section")) { el("subcontract-section").style.display = "block"; }
      if (el("modal-confirm-btn")) { el("modal-confirm-btn").textContent = "Confirm"; }
      if (el("subcontract-checkbox")) { el("subcontract-checkbox").checked = false; }
      if (el("vendor-row")) { el("vendor-row").style.display = "none"; }
      if (el("modal-vendor-name")) { el("modal-vendor-name").value = ""; }
      if (el("modal-lead-days")) { el("modal-lead-days").value = ""; }
      if (el("modal-expected-date-label")) { el("modal-expected-date-label").textContent = ""; }
      if (el("modal-stage-remark")) { el("modal-stage-remark").value = ""; }

      showRmReasonIfNeeded(nextStage);
      el("stage-modal").classList.add("open");
    } catch (e) {
      toast("Error: " + (e.message || e), "error");
    }
  }

  function closeSharedStageModal() {
    if (el("stage-modal")) { el("stage-modal").classList.remove("open"); }
    pending = null;
    if (el("modal-stage-remark")) { el("modal-stage-remark").value = ""; }
  }

  function confirmSharedStageChange() {
    if (!pending) { return; }
    var rm = el("rm-hold-reason-value") ? el("rm-hold-reason-value").value : null;
    pending.rm_hold_reason = rm || null;
    if (!validateActual()) { return; }
    el("csm-from").textContent = pending.currentStage;
    el("csm-to").textContent = pending.newStage;
    el("confirm-stage-modal").classList.add("open");
  }

  function closeSharedConfirmModal() {
    if (el("confirm-stage-modal")) { el("confirm-stage-modal").classList.remove("open"); }
  }

  async function proceedSharedStageChange() {
    closeSharedConfirmModal();
    if (!pending) { return; }
    if (!validateActual()) { return; }

    var jcNo = pending.jcNo;
    var itemName = pending.itemName;
    var newStage = pending.newStage;

    var supervisor = String(
      (el("shared-bottom-supervisor") && el("shared-bottom-supervisor").value) ||
      window.JMS_CURRENT_USER || window.JMS_CURRENT_USERNAME || "System"
    ).trim();

    var actualQty = parseInt(el("modal-actual-qty") && el("modal-actual-qty").value, 10) || 0;
    var stageRemark = String((el("modal-stage-remark") && el("modal-stage-remark").value) || "").trim();
    var toSub = (el("subcontract-checkbox") && el("subcontract-checkbox").checked) || false;
    var vendor = String((el("modal-vendor-name") && el("modal-vendor-name").value) || "").trim();
    var leadDays = parseInt(el("modal-lead-days") && el("modal-lead-days").value, 10) || 0;

    try {
      var res;
      if (toSub) {
        if (!vendor) { toast("Please enter vendor name for subcontracting", "error"); return; }
        if (!leadDays || leadDays < 1) { toast("Please enter lead days for subcontracting", "error"); return; }
        res = await fetch("/api/wip/subcontract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            job_card_no: jcNo, item_name: itemName, process: newStage,
            vendor_name: vendor, lead_days: leadDays, changed_by: supervisor,
            stage_remark: stageRemark, rm_hold_reason: pending.rm_hold_reason || null
          })
        });
      } else {
        res = await fetch("/api/wip/update", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            job_card_no: jcNo, item_name: itemName, new_stage: newStage,
            changed_by: supervisor, actual_qty: actualQty,
            rejected_qty: 0, rework_qty: 0, rework_remarks: "",
            stage_remark: stageRemark
          })
        });
      }

      var data = await res.json();
      if (data.success) {
        closeSharedStageModal();
        toast(data.message || "Stage updated", "success");
        if (typeof window.JMS_STAGE_CHANGED === "function") { window.JMS_STAGE_CHANGED(); }
        else if (typeof window.loadData === "function") { window.loadData(); }
      } else {
        toast(data.error || "Update failed", "error");
      }
    } catch (e) {
      toast("Error: " + (e.message || e), "error");
    }
  }

  window.openSharedStageModal = openSharedStageModal;
  window.closeSharedStageModal = closeSharedStageModal;
  window.confirmSharedStageChange = confirmSharedStageChange;
  window.closeSharedConfirmModal = closeSharedConfirmModal;
  window.closeSharedConfirmStageModal = closeSharedConfirmModal;
  window.proceedSharedStageChange = proceedSharedStageChange;
  window.selectRmReason = selectRmReason;
  window.toggleSubcontractVendor = toggleSubcontractVendor;
  window.updateExpectedDate = updateExpectedDate;
})();