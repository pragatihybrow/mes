# Process Master business rules register (PM-01 to PM-27)

Source files in the Flask system:
- services/process_route_service.py  (201 lines) read-only route model
- services/process_route_sync.py     (256 lines) guarded master edit and job card sync
- routes/process_master.py           (3672 lines) HTTP endpoints

## Route structure

PM-01 The item must exist in `items`, else ITEM_NOT_FOUND. (load_master_route)
PM-02 step_no must be greater than 0, else INVALID_MASTER_STEP.
PM-03 step_no must be unique within the item, else INVALID_MASTER_STEP.
PM-04 Process name must be non-blank and 100 characters or fewer, else INVALID_MASTER_STEP.
PM-05 A route with zero steps raises PROCESS_ROUTE_NOT_FOUND. A default route is never supplied.
PM-06 A process may repeat within one route. Occurrences are preserved, never deduplicated.
PM-07 route_position(route, name, occurrence=None): one-based position of a process in a route.
      Zero matches raises PROCESS_NOT_IN_ROUTE. If occurrence is None and there is more than one
      match, raises AMBIGUOUS_PROCESS_OCCURRENCE. An occurrence that is not an int, is a bool, or
      falls outside 1..len(matches) raises INVALID_PROCESS_OCCURRENCE. Matching is on process_key.
PM-08 Job card stages are never used as the master route. The master is always resolved through
      job_cards.child_code. (load_job_card_master)
PM-09 On save the route must be a non-empty tuple or list, and every name a non-blank string of
      100 characters or fewer, else RouteError. (validate in process_route_sync)
PM-10 In validate(), each name is reduced to a strict key:
      key(name) = re.sub(r'[^a-z0-9]+', '', process_key(name).replace('o-slash','dia'))
      where o-slash is the character U+00F8. If two names in the same route share a strict key but
      differ in process_key identity, raise "Invalid or ambiguous process name." A blank strict key
      is also rejected.

## Name normalisation

PM-11 process_key(value): collapse all whitespace runs to single spaces, strip, casefold.
PM-12 Alias map applied to the result of PM-11: rm, rawmat, rawmaterial become "raw material";
      qc, qualitycheck, quality become "quality check".
PM-13 Strict ledger key, as given in PM-10. Used for uniqueness checks only, not for display.
PM-14 incoming_process_name(value), applied to incoming and edited routes only. Whitespace is
      collapsed, then the casefolded name is looked up:
        "cnc machining"          -> "Finish Operation"
        "finish operation"       -> "Finish Operation"
        "cnc machining 2st side" -> "CNC Machining 2nd Side"
      Anything else returns the whitespace-collapsed original.
PM-15 Execution history is never renamed. PM-14 never applies to existing job_card_process_days rows.
PM-16 On save a process is matched by:
      SELECT id, process_name FROM processes WHERE LOWER(TRIM(process_name)) = LOWER(TRIM(%s))
      More than one row, or a row whose process_key differs from the incoming name's process_key,
      raises "Ambiguous process identity: <name>".
PM-17 If no process row matches, a new row is inserted into processes with that name and its id used.

## System stages and execution route

PM-18 SYSTEM_KEYS = drawing, raw material, quality check, store, assembly. Compared on process_key.
PM-19 Manufacturing steps are the master steps whose process_key is not in SYSTEM_KEYS.
PM-20 Execution route = ("Drawing", "Raw Material") + manufacturing step names in master order
      + ("Quality Check",) + ("Store",) unless child_c.
PM-21 Store is omitted when child_c is true.
PM-22 child_c is true when the item name, with all whitespace removed and uppercased, ends in "-C".
PM-23 All active item names on a job card must agree on child_c, else MIXED_CHILD_C_POLICY.
PM-24 An empty name list, or any blank name, raises ACTIVE_ITEM_NAME_REQUIRED.
PM-25 Assembly is not a job card execution stage.
PM-26 Cutting is never injected into the execution route.
PM-27 No 25-step truncation and no name deduplication.

Rules PM-28 to PM-65 cover job card synchronisation, protection, write sequence and schema guards.
They are out of scope for this task.
﻿
## Audit

PM-66 Every save of a Process Master route writes an audit record with the user's remark, whether or not the route changed. (routes/process_master.py _central_pm_update_item writes UPDATE_ITEM on every save; process_route_sync.py also writes CENTRAL_ROUTE_SYNC_V1 when the route changed.)

