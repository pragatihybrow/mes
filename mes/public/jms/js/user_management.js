// ── User Management ─────────────────────────────────────────────────────────
let allUsers = [];
let currentUserId = null; // populated from a hidden marker if needed
let viewingUserId = null;
let pendingRoleChange = null; // { fromRole, toRole }
let permissionMaster = { processes: [], pages: [], fields: [] };
let viewingPermissions = { processes: [], pages: [], fields: [] };

// ── Load users ───────────────────────────────────────────────────────────────
async function loadUsers() {
  document.getElementById("users-table-body").innerHTML =
    `<tr><td colspan="5">${renderTableSkeleton(5)}</td></tr>`;
  try {
    const res = await fetch("/api/users");
    const data = await res.json();
    if (!data.success) { showToast(data.error || "Load failed", "error"); return; }

    allUsers = data.users;
    renderUsersTable(allUsers);
  } catch (e) {
    showToast("Server error", "error");
  }
}

async function loadPermissionMaster() {
  try {
    const res = await fetch("/api/permissions/meta");
    const data = await res.json();
    if (data.success) permissionMaster = {
      processes: data.processes || [],
      pages: data.pages || [],
      fields: data.fields || [],
    };
  } catch (e) {
    // Keep the existing user list usable even if permission metadata fails.
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function getInitials(name, fallback) {
  const source = (name || fallback || "").trim();
  if (!source) return "?";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function renderUsersTable(users) {
  const tbody = document.getElementById("users-table-body");
  if (!users.length) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="5">
      <div class="empty-state">
        <i class="fa fa-users" aria-hidden="true"></i>
        <strong>No users found</strong>
        <span>Click "+ Add New User" to create the first account.</span>
      </div>
    </td></tr>`;
    return;
  }

  tbody.innerHTML = users.map(u => {
    const isActive = u.is_active === 1;
    const statusBadge = isActive
      ? '<span class="status-badge active">Active</span>'
      : '<span class="status-badge inactive">Inactive</span>';
    const toggleLabel = isActive ? "Deactivate" : "Activate";
    const toggleClass = isActive ? "" : "reactivate";
    const initials = getInitials(u.full_name, u.username);

    return `<tr style="cursor:pointer" onclick="openUserDetail(${u.id})">
      <td>
        <div class="user-cell">
          <span class="avatar-chip ${escapeHtml(u.role)}">${initials}</span>
          <div class="user-cell-text">
            <span class="user-cell-name">${escapeHtml(u.full_name || u.username)}</span>
            <span class="user-cell-username">@${escapeHtml(u.username)}</span>
          </div>
        </div>
      </td>
      <td><span class="role-badge ${escapeHtml(u.role)}">${escapeHtml(u.role)}</span></td>
      <td>${statusBadge}</td>
      <td>
        <button class="btn-toggle-active ${toggleClass}" onclick="event.stopPropagation(); toggleUserActive(${u.id})">
          ${toggleLabel}
        </button>
      </td>
    </tr>`;
  }).join("");
}

// ── Add User Modal ────────────────────────────────────────────────────────────
function openAddUserModal() {
  document.getElementById("u-username").value = "";
  document.getElementById("u-password").value = "";
  document.getElementById("u-full-name").value = "";
  document.getElementById("u-role").value = "";
  document.getElementById("add-user-modal").classList.add("open");
}

function closeAddUserModal() {
  document.getElementById("add-user-modal").classList.remove("open");
}

async function saveNewUser() {
  const username = document.getElementById("u-username").value.trim();
  const password = document.getElementById("u-password").value;
  const fullName = document.getElementById("u-full-name").value.trim();
  const role = document.getElementById("u-role").value;

  if (!username) { showToast("Username is required!", "error"); return; }
  if (!password || password.length < 6) { showToast("Password must be at least 6 characters!", "error"); return; }
  if (!role) { showToast("Please select a role!", "error"); return; }

  const btn = document.getElementById("add-user-save-btn");
  btn.disabled = true;
  btn.textContent = "Creating...";

  try {
    const res = await fetch("/api/users/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password, full_name: fullName, role })
    });
    const data = await res.json();
    if (data.success) {
      showToast(data.message, "success");
      closeAddUserModal();
      loadUsers();
    } else {
      showToast(data.error, "error");
    }
  } catch (e) {
    showToast("Server error", "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Create User";
  }
}

// ── Toggle Active/Inactive ────────────────────────────────────────────────────
async function toggleUserActive(userId) {
  try {
    const res = await fetch(`/api/users/${userId}/toggle-active`, { method: "POST" });
    const data = await res.json();
    if (data.success) {
      showToast(data.message, "success");
      loadUsers();
    } else {
      showToast(data.error, "error");
    }
  } catch (e) {
    showToast("Server error", "error");
  }
}

// ── User Detail Modal ─────────────────────────────────────────────────────────
function openUserDetail(userId) {
  const u = allUsers.find(u => u.id === userId);
  if (!u) return;
  viewingUserId = userId;
  document.getElementById("ud-avatar").textContent = getInitials(u.full_name, u.username);
  document.getElementById("ud-username").textContent = `@${u.username}`;
  document.getElementById("ud-full-name").textContent = u.full_name || u.username;
  document.getElementById("ud-role").innerHTML = `<span class="role-badge ${escapeHtml(u.role)}">${escapeHtml(u.role)}</span>`;
  document.getElementById("ud-status").innerHTML = u.is_active === 1
    ? '<span class="status-badge active">Active</span>'
    : '<span class="status-badge inactive">Inactive</span>';
  hideEditRole();
  loadAndRenderPermissions(userId);
  document.getElementById("user-detail-modal").classList.add("open");
}

function closeUserDetail() {
  document.getElementById("user-detail-modal").classList.remove("open");
  viewingUserId = null;
  viewingPermissions = { processes: [], pages: [], fields: [] };
}

async function loadAndRenderPermissions(userId) {
  const section = document.getElementById("permissions-section");
  if (section) section.style.display = "block";
  try {
    if (!(permissionMaster.processes || []).length && !(permissionMaster.fields || []).length) {
      await loadPermissionMaster();
    }
    const res = await fetch(`/api/users/${userId}/permissions`);
    const data = await res.json();
    if (!data.success) {
      showToast(data.error || "Could not load permissions", "error");
      return;
    }
    viewingPermissions = {
      processes: data.process_access || [],
      pages: (data.page_access || []).map(p => ({ page_name: p, can_access: 1 })),
      fields: (data.field_access || []).map(f => ({ page_name: f.page_name, field_name: f.field_name, can_edit: 1 })),
    };
    renderPermissionEditor();
  } catch (e) {
    showToast("Server error", "error");
  }
}

function permissionLabel(text) {
  return escapeHtml(String(text || "").replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase()));
}

function permChip(kind, value, label, checked, extraAttrs = "") {
  return `<label class="perm-chip">
    <input type="checkbox" data-permission-kind="${kind}" ${extraAttrs} value="${escapeHtml(value)}" ${checked ? "checked" : ""}>
    <span class="chip-check">✓</span>
    <span>${label}</span>
  </label>`;
}

function renderPermissionEditor() {
  const processSet = new Set(viewingPermissions.processes || []);
  const pageSet = new Set((viewingPermissions.pages || []).filter(p => Number(p.can_access) === 1).map(p => p.page_name));
  const fieldSet = new Set((viewingPermissions.fields || []).filter(f => Number(f.can_edit) === 1).map(f => `${f.page_name}::${f.field_name}`));

  const processHost = document.getElementById("permission-process-list");
  if (processHost) {
    processHost.innerHTML = (permissionMaster.processes || []).map(proc =>
      permChip("process", proc, escapeHtml(proc), processSet.has(proc))
    ).join("") || `<div class="perm-empty">No processes found</div>`;
  }

  const pageHost = document.getElementById("permission-page-list");
  if (pageHost) {
    pageHost.innerHTML = (permissionMaster.pages || []).map(page =>
      permChip("page", page.page_name, escapeHtml(page.label || page.page_name), pageSet.has(page.page_name))
    ).join("") || `<div class="perm-empty">No pages found</div>`;
  }

  const fieldHost = document.getElementById("permission-field-list");
  if (fieldHost) {
    fieldHost.innerHTML = (permissionMaster.fields || []).map(field => {
      const key = `${field.page_name}::${field.field_name}`;
      const label = `${escapeHtml(field.page_name)} / ${permissionLabel(field.label || field.field_name)}`;
      const attrs = `data-page-name="${escapeHtml(field.page_name)}" data-field-name="${escapeHtml(field.field_name)}"`;
      return permChip("field", key, label, fieldSet.has(key), attrs);
    }).join("") || `<div class="perm-empty">No fields found</div>`;
  }
}

async function savePermissions() {
  if (!viewingUserId) return;

  const processes = Array.from(document.querySelectorAll('[data-permission-kind="process"]:checked')).map(el => el.value);
  const pages = Array.from(document.querySelectorAll('[data-permission-kind="page"]')).map(el => ({
    page_name: el.value,
    can_access: el.checked ? 1 : 0
  }));
  const fields = Array.from(document.querySelectorAll('[data-permission-kind="field"]')).map(el => ({
    page_name: el.dataset.pageName,
    field_name: el.dataset.fieldName,
    can_view: 1,
    can_edit: el.checked ? 1 : 0
  }));

  const btn = document.getElementById("permissions-save-btn");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Saving...";
  }

  try {
    const process_access = processes;
    const page_access = pages.filter(p => p.can_access === 1).map(p => p.page_name);
    const field_access = fields.filter(f => f.can_edit === 1).map(f => ({
      page_name: f.page_name,
      field_name: f.field_name,
    }));

    const res = await fetch(`/api/users/${viewingUserId}/permissions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ process_access, page_access, field_access })
    });
    const data = await res.json();
    if (data.success) {
      showToast(data.message || "Permissions saved", "success");
      loadAndRenderPermissions(viewingUserId);
    } else {
      showToast(data.error || "Save failed", "error");
    }
  } catch (e) {
    showToast("Server error", "error");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Save Rights";
    }
  }
}

function showEditRole() {
  const u = allUsers.find(u => u.id === viewingUserId);
  if (!u) return;
  highlightRolePill(u.role);
  document.getElementById("edit-role-section").style.display = "block";
  document.getElementById("detail-modal-footer").style.display = "none";
}

function hideEditRole() {
  document.getElementById("edit-role-section").style.display = "none";
  document.getElementById("detail-modal-footer").style.display = "flex";
}

function highlightRolePill(role) {
  [
    "admin", "plant_head", "supervisor", "operator", "purchase",
    "ppc", "quality", "assembly", "packaging", "store", "sales",
    "dispatch"
  ].forEach(r => {
    document.getElementById(`role-pill-${r}`).classList.toggle("selected", r === role);
  });
}

function selectRolePill(newRole) {
  const u = allUsers.find(u => u.id === viewingUserId);
  if (!u || newRole === u.role) return; // clicking the current role is a no-op
  pendingRoleChange = { fromRole: u.role, toRole: newRole };
  highlightRolePill(newRole); // preview the selection visually
  document.getElementById("role-confirm-msg").innerHTML =
    `Change <strong>${escapeHtml(u.username)}</strong>'s role from ` +
    `<span class="role-badge ${escapeHtml(u.role)}">${escapeHtml(u.role)}</span> to ` +
    `<span class="role-badge ${escapeHtml(newRole)}">${escapeHtml(newRole)}</span>?`;
  document.getElementById("role-confirm-modal").classList.add("open");
}

function cancelRoleChange() {
  document.getElementById("role-confirm-modal").classList.remove("open");
  const u = allUsers.find(u => u.id === viewingUserId);
  if (u) highlightRolePill(u.role); // revert pill highlight to actual current role
  pendingRoleChange = null;
}

async function confirmRoleChange() {
  if (!pendingRoleChange || !viewingUserId) return;
  const { toRole } = pendingRoleChange;
  const btn = document.getElementById("role-confirm-btn");
  btn.disabled = true;
  btn.textContent = "Saving...";

  try {
    const res = await fetch(`/api/users/${viewingUserId}/update-role`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: toRole })
    });
    const data = await res.json();
    if (data.success) {
      showToast(data.message, "success");
      document.getElementById("role-confirm-modal").classList.remove("open");
      closeUserDetail();
      loadUsers();
    } else {
      showToast(data.error, "error");
    }
  } catch (e) {
    showToast("Server error", "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Confirm";
    pendingRoleChange = null;
  }
}

// ── Init ──────────────────────────────────────────────────────────────────────
loadPermissionMaster();
loadUsers();

function renderTableSkeleton(rowCount = 1) {
  let rows = "";
  for (let i = 0; i < rowCount; i++) {
    rows += `<div class="skeleton-table-row">
      <div class="skeleton-line medium"></div>
      <div class="skeleton-line short"></div>
      <div class="skeleton-line short"></div>
      <div class="skeleton-line medium"></div>
      <div class="skeleton-line short"></div>
    </div>`;
  }
  return `<div class="skeleton-wrap">${rows}</div>`;
}
