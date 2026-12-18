/* NMTG Attendance page - existing JMS session and sidebar. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const root = byId('att-app');
  if (!root) return;

  const body = byId('att-body');
  const message = byId('att-message');
  const summary = byId('att-summary');
  const saveButton = byId('att-save');
  const dateInput = byId('att-date');
  const departmentInput = byId('att-department');
  const statusInput = byId('att-status');
  const searchInput = byId('att-search');

  const shiftOptions = [
    ['General', 'General · 9.5h'],
    ['Day', 'Day · 8h'],
    ['Night', 'Night · 8h']
  ];
  const adjustmentOptions = [
    [0, 'None'], [30, '30 min'], [45, '45 min'],
    [60, '1 hour'], [90, '1.5 hours'], [120, '2 hours'],
    [150, '2.5 hours'], [180, '3 hours'], [240, '4 hours'],
    [300, '5 hours'], [360, '6 hours']
  ];
  const shiftMinutes = { General:570, Day:480, Night:480 };

  let rows = [];
  let token = '';
  let canEdit = false;
  let loadedDate = '';
  let loading = false;
  let savedSummary = null;
  let requestNumber = 0;

  function localDate() {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, s =>
      ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s])
    );
  }

  function timeLabel(minutes) {
    if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return '—';
    const sign = minutes < 0 ? '-' : '';
    minutes = Math.abs(minutes);
    return sign + Math.floor(minutes/60) + 'h ' +
      String(minutes%60).padStart(2,'0') + 'm';
  }

  function state(row) {
    return JSON.stringify([row.status,row.shift,row.overtime,row.leave,row.remarks]);
  }
  function isDirty(row) { return state(row) !== row.original; }
  function changed() { return rows.filter(isDirty); }

  function notify(value,type='') {
    message.textContent = value;
    message.dataset.type = type;
  }

  function updateSaveState() {
    const count = changed().length;
    byId('att-dirty').textContent =
      `${count} unsaved change${count===1?'':'s'}`;
    saveButton.disabled = !canEdit || loading || count===0;
    saveButton.textContent = loading ? 'Working…' : 'Save changes';
  }

  function renderSummary() {
    if (!savedSummary) {
      summary.replaceChildren();
      return;
    }
    const items = [
      ['Employees',savedSummary.total],
      ['Present',savedSummary.present],
      ['Absent',savedSummary.absent],
      ['Unrecorded',savedSummary.unrecorded],
      ['Overtime',timeLabel(savedSummary.overtime_minutes)],
      ['Short leave',timeLabel(savedSummary.short_leave_minutes)],
      ['Net time',timeLabel(savedSummary.net_minutes)]
    ];
    summary.innerHTML = items.map(([label,value]) =>
      `<div class="att-stat">
        <div class="att-stat-label">Saved ${escapeHtml(label)}</div>
        <div class="att-stat-value">${escapeHtml(value)}</div>
      </div>`
    ).join('');
  }

  function options(items,current,blank=false) {
    const list = blank ? [['','Choose shift'],...items] : items;
    return list.map(([value,label]) =>
      `<option value="${escapeHtml(value)}"${
        String(value)===String(current ?? '')?' selected':''
      }>${escapeHtml(label)}</option>`
    ).join('');
  }

  function renderTable() {
    const query = searchInput.value.trim().toLowerCase();
    const department = departmentInput.value;
    const filterStatus = statusInput.value;

    const visible = rows.filter(r =>
      (!department || r.department===department) &&
      (!filterStatus || (r.status||'Unrecorded')===filterStatus) &&
      (!query ||
        `${r.employee_name} ${r.department}`.toLowerCase().includes(query))
    );

    if (!visible.length) {
      body.innerHTML =
        '<tr><td colspan="9" class="att-empty">No employees match the selected filters.</td></tr>';
      return;
    }

    body.innerHTML = visible.map(r => {
      const present = r.status==='Present';
      const editable = canEdit && !loading;
      const base = present && r.shift ? shiftMinutes[r.shift] : null;
      const net = base===null
        ? (r.status==='Absent'?0:null)
        : base+r.overtime-r.leave;

      const disabled = !editable?' disabled':'';
      const disabledForPresent = !editable || !present?' disabled':'';
      const revision = Number(r.revision||0);

      const statusOptions = [
        ['','Unrecorded'],['Present','Present'],['Absent','Absent']
      ];
      const statusMarkup = statusOptions.map(([v,label]) =>
        `<option value="${v}"${
          v===(r.status||'')?' selected':''
        }${v==='' && revision>0?' disabled':''}>${label}</option>`
      ).join('');

      return `<tr data-id="${Number(r.employee_id)}"
          class="${isDirty(r)?'att-edited':''}">
        <td>${Number(r.displayOrder)}</td>
        <td>${escapeHtml(r.employee_name)}</td>
        <td>${escapeHtml(r.department)}</td>
        <td><select data-field="status" aria-label="Status for ${escapeHtml(r.employee_name)}"${disabled}>${statusMarkup}</select></td>
        <td><select data-field="shift" aria-label="Shift for ${escapeHtml(r.employee_name)}"${disabledForPresent}>${options(shiftOptions,r.shift,true)}</select></td>
        <td><select data-field="overtime" aria-label="Overtime for ${escapeHtml(r.employee_name)}"${disabledForPresent}>${options(adjustmentOptions,r.overtime)}</select></td>
        <td><select data-field="leave" aria-label="Short leave for ${escapeHtml(r.employee_name)}"${disabledForPresent}>${options(adjustmentOptions,r.leave)}</select></td>
        <td class="att-net">${escapeHtml(timeLabel(net))}</td>
        <td><input class="att-remarks" data-field="remarks"
          maxlength="1000" value="${escapeHtml(r.remarks)}"
          aria-label="Remarks for ${escapeHtml(r.employee_name)}"
          ${!editable || !r.status?'disabled':''}></td>
      </tr>`;
    }).join('');
  }

  function rebuildDepartments() {
    const chosen = departmentInput.value;
    const all = [...new Set(rows.map(r=>r.department))].sort();
    departmentInput.innerHTML =
      '<option value="">All departments</option>' +
      all.map(d=>`<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
    departmentInput.value = all.includes(chosen)?chosen:'';
  }

  async function load(ask=true) {
    if (ask && changed().length &&
        !window.confirm('Discard unsaved attendance changes?')) {
      dateInput.value = loadedDate;
      return;
    }

    const selected = dateInput.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(selected)) {
      dateInput.value = loadedDate||localDate();
      notify('Select a valid attendance date.','error');
      return;
    }

    const currentRequest = ++requestNumber;
    loading = true;
    updateSaveState();
    notify('Loading attendance…');

    try {
      const response = await fetch(
        `/api/attendance/day?date=${encodeURIComponent(selected)}`,
        {credentials:'same-origin',cache:'no-store'}
      );
      const result = await response.json();

      if (currentRequest!==requestNumber) return;
      if (!response.ok || !result.success) {
        throw Error(result.error||`HTTP ${response.status}`);
      }

      rows = result.rows.map((r,index)=>{
        const row = {
          ...r,
          displayOrder:index+1,
          status:r.status||null,
          shift:r.shift||null,
          overtime:Number(r.overtime_minutes||0),
          leave:Number(r.short_leave_minutes||0),
          remarks:r.remarks||''
        };
        row.original = state(row);
        return row;
      });

      token = result.csrf_token;
      canEdit = Boolean(result.can_edit);
      loadedDate = result.date;
      savedSummary = result.summary;

      rebuildDepartments();
      renderSummary();
      renderTable();

      notify(
        canEdit
          ? `Loaded ${rows.length} employees for ${loadedDate}.`
          : 'Attendance is read-only for this account.',
        'success'
      );
    } catch(error) {
      if (currentRequest!==requestNumber) return;
      rows = [];
      savedSummary = null;
      token = '';
      canEdit = false;
      renderSummary();
      renderTable();
      notify(`Could not load attendance: ${error.message}`,'error');
    } finally {
      if (currentRequest===requestNumber) {
        loading = false;
        renderTable();
        updateSaveState();
      }
    }
  }

  body.addEventListener('change',event=>{
    const field = event.target.dataset.field;
    if (!field || field==='remarks' || !canEdit || loading) return;

    const rowElement = event.target.closest('tr[data-id]');
    const row = rows.find(r=>
      r.employee_id===Number(rowElement?.dataset.id)
    );
    if (!row) return;

    if (field==='status') {
      row.status = event.target.value||null;
      if (row.status!=='Present') {
        row.shift=null;
        row.overtime=0;
        row.leave=0;
      } else if (row.shift===null) {
        row.overtime=0;
        row.leave=0;
      }
      if (row.status===null) row.remarks='';
    } else if (field==='shift') {
      row.shift=event.target.value||null;
    } else if (field==='overtime') {
      row.overtime=Number(event.target.value);
    } else if (field==='leave') {
      row.leave=Number(event.target.value);
    }

    updateSaveState();
    renderTable();
  });

  body.addEventListener('input',event=>{
    if (event.target.dataset.field!=='remarks' || !canEdit || loading) return;

    const rowElement = event.target.closest('tr[data-id]');
    const row = rows.find(r=>
      r.employee_id===Number(rowElement?.dataset.id)
    );
    if (!row) return;

    row.remarks=event.target.value;
    rowElement.classList.toggle('att-edited',isDirty(row));
    updateSaveState();
  });

  async function save() {
    if (loading || !canEdit || !token) return;

    const edits=changed();
    if (!edits.length) return;

    for (const row of edits) {
      if (!row.status || (row.status==='Present' && !row.shift)) {
        notify(
          `Select attendance status and shift for ${row.employee_name}.`,
          'error'
        );
        return;
      }
    }

    loading=true;
    updateSaveState();
    notify(`Saving ${edits.length} attendance record(s)…`);

    const payload=edits.map(r=>({
      employee_id:Number(r.employee_id),
      expected_revision:Number(r.revision||0),
      status:r.status,
      shift:r.shift,
      overtime_minutes:r.overtime,
      short_leave_minutes:r.leave,
      remarks:r.remarks
    }));

    try {
      const response=await fetch('/api/attendance/day',{
        method:'POST',
        credentials:'same-origin',
        cache:'no-store',
        headers:{
          'Content-Type':'application/json',
          'X-Attendance-CSRF':token
        },
        body:JSON.stringify({date:loadedDate,entries:payload})
      });
      const result=await response.json();

      if (!response.ok || !result.success) {
        throw Error(result.error||`HTTP ${response.status}`);
      }

      rows.forEach(r=>{r.original=state(r);});
      loading=false;
      await load(false);
      notify(`${edits.length} attendance record(s) saved successfully.`,'success');
    } catch(error) {
      notify(`Save failed: ${error.message}`,'error');
    } finally {
      loading=false;
      updateSaveState();
    }
  }

  dateInput.value=localDate();
  dateInput.addEventListener('change',()=>load(true));
  byId('att-refresh').addEventListener('click',()=>load(true));
  saveButton.addEventListener('click',save);
  searchInput.addEventListener('input',renderTable);
  departmentInput.addEventListener('change',renderTable);
  statusInput.addEventListener('change',renderTable);

  window.addEventListener('beforeunload',event=>{
    if (!changed().length) return;
    event.preventDefault();
    event.returnValue='';
  });

  load(false);
})();