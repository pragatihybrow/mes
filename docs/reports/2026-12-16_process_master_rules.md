# Process Master rules PM-01 to PM-17: structure, validation, normalisation

Date: 2026-12-16 (revision 2) · Site: `frontend` · App: `nmtg_mes`

Flask reference, imported as the `services` package from `/tmp/flaskref`:
- `services/process_route_service.py`, 201 lines, byte-identical to the earlier copy.
- `services/process_route_sync.py`, 256 lines.

Rules source: `/tmp/mes_rules/process_master_rules.md`
Full per-check results: `/tmp/mes_reports/2026-12-16_process_master_rules_results.json`
Harness: `bench --site frontend execute nmtg_mes.process_master_compare.run --kwargs "{'out': '<path>'}"`

**Summary.** All 17 rules are now handled:
- **Compared with Flask:** PM-01 to PM-14 and PM-16. 958,690 checks, 0 failures, across all 13,172 routes. Source parity also passed: 13,197 of 13,197.
- **PM-17** is tested on Frappe only, as instructed: 8 of 8 pass. The insert/no-insert decision per name is compared against Flask's lookup run as a SELECT on MySQL.
- **PM-15** is a policy rule, checked by reading the code.

Changes since revision 1:
- PM-09, PM-10 and PM-13 are now compared with Flask `validate()` and `key()`, not the register.
- The `INVALID_ROUTE` placeholder is replaced by Flask's two real messages.
- The PM-16 `ø` divergence reported in revision 1 is fixed: the lookup now uses the source collation `utf8mb4_0900_ai_ci`, so it matches what Flask matches.

**Safety.** Flask `update_master_route` was never called. The harness replaces it with a stub that raises.
- PM-16 used a plain SELECT on `jms_demo2`. Flask's `FOR UPDATE` was removed, so no locks were taken on production.
- PM-17 ran on Frappe only, inside a savepoint that was rolled back. MES Process count was 65 before and after.

---

## 1. Rules implemented and where they live

`route_rules.py` = `nmtg_mes/route_rules.py`.
`controller` = `nmtg_mes/nmtg_mes/doctype/mes_item_process_route/mes_item_process_route.py`.

| Rule | What | Flask source | Frappe code | Runs on save |
|---|---|---|---|---|
| PM-01 | Item must exist: `ITEM_NOT_FOUND: <code>`; blank gives `CHILD_CODE_REQUIRED` | service `load_master_route` | controller `resolve_item` (l.44), via `MESItemProcessRoute.get_master_steps` (l.36), `load_master_route` (l.55) | yes |
| PM-02 | `step_no > 0`, else `INVALID_MASTER_STEP: <code> / <pos>` | service `load_master_route` | route_rules `check_master_steps` (l.62) | yes |
| PM-03 | `step_no` unique, same error | same | same | yes |
| PM-04 | Name non-blank after strip, ≤ 100, same error | same | same | yes |
| PM-05 | Zero steps gives `PROCESS_ROUTE_NOT_FOUND: <code>`; no default route | same | same | yes |
| PM-06 | Repeats preserved; order `(step_no, id)` | same | same | yes |
| PM-07 | `route_position` | service `route_position` | route_rules `route_position` (l.83) | helper |
| PM-08 | Master via job card `child_code` | service `load_job_card_master` | controller `load_job_card_master` (l.68) | helper |
| PM-09 | `A nonempty Process Master route is required.` / `Invalid process name (blank or longer than 100 characters).`; returns stripped names | sync `validate` (l.21) | route_rules `validate_route_names` (l.110), called from `MESItemProcessRoute.validate` (l.28) | yes |
| PM-10 | Strict-key clash or blank key: `Invalid or ambiguous process name.` | sync `validate` | route_rules `validate_route_names` | yes |
| PM-11 | `process_key` | service `process_key` | route_rules `process_key` (l.19), existing, unchanged | n/a |
| PM-12 | Alias map | service `process_key` | route_rules `ALIASES`, existing, unchanged | n/a |
| PM-13 | Strict ledger key | sync `key` (l.12) | route_rules `strict_key` (l.99) | via PM-10 |
| PM-14 | `incoming_process_name`; on the edit path, `validate → rename → validate` | service + sync `update_master_route` l.173 | route_rules `incoming_process_name` (l.25, existing), `prepare_incoming_route` (l.127) | edit path only, see Q3 |
| PM-15 | Execution history never renamed | sync l.200-201, `plan_suffix` "never move/rename an ID" | nothing renames; `incoming_process_name` is used only by `prepare_incoming_route`, which only the edit-path helper calls | n/a |
| PM-16 | `LOWER(TRIM())` lookup + `process_key` identity check: `Ambiguous process identity: <name>` | sync `update_master_route` l.223-226 | controller `resolve_process` (l.78), `SOURCE_COLLATION` (l.24) | edit-path helper |
| PM-17 | Insert process when no match | sync l.228 | controller `resolve_process(create=True)`, `resolve_route_processes` (l.101) | edit-path helper |

`resolve_route_processes(names, create)` runs Flask's edit-path order: PM-09, then PM-14, then PM-09 again (l.173), then PM-16/PM-17 for each name in route order (l.221-228). It neither writes route steps nor syncs job cards; job card sync is PM-28 onward, which is out of scope.

## 2. Test results per rule

Method:
- The same input goes to Flask and to the Frappe port, and outputs are compared verbatim as `('ok', value)` or `('err', message)`.
- The Flask DB readers get a fake cursor serving exactly the rows the Frappe side sees.
- PM-01 to PM-06 and the PM-10 controller check run the **real controller** (`doc.validate()`) on in-memory documents.

| Rule | Checks | Pass | Fail | Compared with | Inputs |
|---|---:|---:|---:|---|---|
| PM-01 | 26,347 | 26,347 | 0 | Flask `load_master_route` | each of 13,172 routes with its item replaced by a non-existent code; `load_master_route` on every code + `''`, `'   '`, unknown |
| PM-02 | 26,344 | 26,344 | 0 | Flask | every route with step_no `0` and `-1` |
| PM-03 | 8,325 | 8,325 | 0 | Flask | every route with ≥ 2 steps, step 2 renumbered as step 1 |
| PM-04 | 65,860 | 65,860 | 0 | Flask | every route: name `''`, whitespace, 101 chars, 100 chars, padded 100 chars |
| PM-05 | 13,672 | 13,672 | 0 | Flask | every route emptied; 500 real items with no route |
| PM-06 | 13,172 | 13,172 | 0 | Flask | every route unchanged; 293 routes contain repeats, all preserved |
| PM-07 | 561,071 | 561,071 | 0 | Flask `route_position` | every distinct name of every route, occurrences `None`, `1..k`, `0`, `k+1`, `True`, `'1'`, `1.0`, case and space variants, absent names; execution routes of 2,000 routes |
| PM-08 | 9 | 9 | 0 | Flask `load_job_card_master` | all 6 MES Job Cards, `''`, `'  '`, unknown |
| PM-09 | 79,059 | 79,059 | 0 | Flask sync `validate` | every route as list, as tuple, padded, + blank name, + 101-char name, + `None`; 36 edge routes (`[]`, `()`, a string, `None`, `5`, a set, bytes, ints, NBSP, zero-width space, `ß`) |
| PM-09+14 | 35,063 | 35,063 | 0 | Flask `validate(rename(validate()))` (l.173) | every route base, padded and with a hyphen clash; the 36 edge routes, including `cnc machining`, `CNC Machining 2st side` |
| PM-10 | 30,547 | 30,547 | 0 | Flask sync `validate` | every route + a punctuation-only name (`--`); every route with a spaced name + its hyphenated twin, through `validate()` **and** through the real controller vs Flask `load_master_route` + `validate` |
| PM-11 | 49,081 | 49,081 | 0 | Flask `process_key` | 65 process names, all 48,993 steps, 23 edge values |
| PM-12 | 7 | 7 | 0 | Flask | the 7 alias spellings |
| PM-13 | 105 | 105 | 0 | Flask sync `key` | 65 process names, all edge strings, `Ø-Turning  2`, `ØD Grinding`, `O.D. Grinding`, full-width digits, `²`, `Ⅻ`, `None`, `0`, `12` |
| PM-14 | 49,088 | 49,088 | 0 | Flask `incoming_process_name` | as PM-11 |
| PM-16 | 940 | 940 | 0 | Flask l.223-226 on **MySQL** (SELECT, no `FOR UPDATE`) | 470 probes: 65 names × upper, lower, padded, tab, double-space, `ö`/`á`, `ø`, hyphenated + aliases and specials. Each probe is compared twice: raw lookup, and the full edit pipeline (l.173 then l.223-228, raising at the first ambiguous name as Flask does) |
| PM-17 | 8 | 8 | 0 | Flask insert/no-insert decision from the MySQL lookup; insert executed on Frappe only | see below |
| Source parity | 13,197 | 13,197 | 0 | Flask `load_master_route` on MySQL rows | every source item code (13,172 ok, 25 `ITEM_NOT_FOUND`) |
| Real save | 3 | 3 | 0 | expected Flask message | `doc.save()` unchanged passes; duplicate step_no and step_no 0 rejected with Flask's message (rolled back) |

How the PM-16/PM-17 reference works: these rules exist only inline in `update_master_route`, which must not run. The reference copies lines 223-228 verbatim, minus `FOR UPDATE`. Where Flask would INSERT, it returns `('insert', name)` instead of executing anything. The harness refuses to run if those source lines, or line 173, are no longer present verbatim in the Flask file.

Examples for the rules that changed in this revision (expected = Flask, actual = Frappe, all pass):

| Rule | Input | Flask | Frappe |
|---|---|---|---|
| PM-09 | `[]`, `"Drilling"` (string), `None`, `5`, `{"Drilling"}` | `A nonempty Process Master route is required.` | same |
| PM-09 | `["Drilling", "   "]`, `["X"*101]`, `[None]`, `[b"Drilling"]` | `Invalid process name (blank or longer than 100 characters).` | same |
| PM-09 | `["  " + "X"*100 + "  "]` | ok, stripped to 100 chars | same |
| PM-10 | `["CNC-Turning", "CNC Turning"]` | `Invalid or ambiguous process name.` | same |
| PM-10 | `["Ø Turning", "Dia Turning"]`, `["Øturning", "diaturning"]` | `Invalid or ambiguous process name.` | same |
| PM-10 | `["---"]`, `["-", "Drilling"]` (blank key) | `Invalid or ambiguous process name.` | same |
| PM-10 | controller: route `NACLS0000002` + step `Rough-Turning` | `Invalid or ambiguous process name.` | same, raised by `doc.validate()` (`frappe.throw`) |
| PM-09+14 | `["cnc machining", "Finish Operation"]` | ok, `('Finish Operation', 'Finish Operation')` | same |
| PM-13 | `Ø-Turning  2` / `ØD Grinding` / `１２` / `²` | `diaturning2` / `diadgrinding` / `''` / `''` | same |
| PM-16 | `Analing` / `FORGING` | id 1 / id 26 | same |
| PM-16 | `Førging` | `Ambiguous process identity: Førging` | same |
| PM-16 | `Raw  Material`, `rm`, `cnc machining` (raw lookup) | no match: would insert | same |
| PM-17 | route `[Analing, __PM17 New Process__, cnc machining]` | names after l.173: `Analing, __PM17 New Process__, Finish Operation`; decisions `id, insert, id` | same names; same decisions; exactly 1 MES Process created |
| PM-17 | created record | `process_name` only | `process_name='__PM17 New Process__'`, `default_days=0`, `legacy_id=0` (no MySQL row) |
| PM-17 | second edit with `__pm17 NEW process__` | matches the row inserted earlier, no 2nd insert | same |
| PM-17 | `Førging` with create | raises before any insert | same; count unchanged |
| PM-17 | after rollback | | MES Process count 65 = before |

Full-data checks:
- All 13,172 routes pass Flask `validate()` unchanged, so enabling the save-time check rejects no existing route.
- No two of the 65 process names share a strict key with different identity.

## 3. Counts: source vs target

| | MySQL `jms_demo2` | Frappe | Note |
|---|---:|---:|---|
| items / MES Item | 19,613 | 19,613 | |
| processes / MES Process | 65 | 65 | names identical by legacy_id |
| item_processes rows / route steps | 49,072 | 48,993 | 79 rows belong to the 25 items below |
| distinct item_code in item_processes / MES Item Process Route | 13,197 | 13,172 | 25 codes are not in `items`; Flask raises `ITEM_NOT_FOUND` for exactly these 25 (source parity). First 10: NCONS0000897, NCONS0000963, NCONS0000964, NCONS0000976, NCONS0000992, NCONS0000993, NCONS0001034, NCONS0001035, NCONS0001036, NCONS0001071 |
| steps with legacy_id | | 48,993 of 48,993 | |

Idempotency: `import_routes` was re-run after the revision-2 changes. Result: created 0, updated 0, unchanged 13,172.

## 4. Not reproducible, and why

1. **PM-17 is not compared by running Flask's INSERT.** That is forbidden: it would write to `jms_demo2`. What is compared is Flask's decision for each name: match, ambiguous, or insert. That decision comes from Flask's own lookup, run read-only on MySQL. The insert itself is exercised only on Frappe and rolled back. Flask's `cursor.lastrowid` has no Frappe equivalent: Frappe returns the new document name.
2. **PM-16 locking.** Flask takes `FOR UPDATE` row locks inside the caller's transaction. `resolve_process` does not take them, because in Frappe the caller owns the transaction. A future edit endpoint should lock if concurrent edits matter.
3. **PM-01 / PM-16 on a real save.** Frappe validates Link fields before `validate()`. So a non-existent item or process gets Frappe's link error first, though the save is still rejected. `ITEM_NOT_FOUND` is raised verbatim by `load_master_route` and by `validate()` called directly.
4. **PM-15** is a prohibition with no output, so it is checked by reading the code.
5. **Collation outside the PM-16 query.** MES Item lookups (PM-01) still use the site default `utf8mb4_unicode_ci`, not MySQL's `0900_ai_ci`. All 13,197 real codes resolve identically. An accented item code (such as `ø`) could resolve differently; none exist.

Revision-1 items now resolved:
- PM-09, PM-10, PM-13, PM-16 and PM-17 had no Flask source; they are now compared.
- PM-09's message is now Flask's actual text.
- The PM-16 `ø` collation divergence is fixed with `COLLATE utf8mb4_0900_ai_ci`. MariaDB 11.8 supports it and gives the same results as MySQL 8.0.46 on `ø`, `ö`, `ß` and `Æ`.

## 5. Open questions for the Flask developer

- **Q1. Alias names create duplicate processes (PM-12 vs PM-16/17).**
  - Editing a route with `RM`, `QC` or `quality` finds no row: the SQL compares raw names, and no process is called "rm". Flask then **inserts a new process `RM`**, whose `process_key` is `raw material`, the same identity as the existing `Raw Material` system stage.
  - The port reproduces this. Is it intended, or should PM-14 also map aliases to canonical names?
- **Q2. PM-14 is applied on the edit path only.** Flask's `update_master_route` renames (l.173) and then **stores** the renamed names. The Frappe controller's `validate()` does **not** rename, for two reasons:
  - `validate()` also runs on migration import, and Flask never renames existing masters (`load_master_route` reads them as stored).
  - Renaming on import would make `import_routes` non-idempotent.

  The rename is available through `prepare_incoming_route` / `resolve_route_processes` for the future edit screen. Confirm this split is correct.
- **Q3. `CNC Machining 2st Side` exists as a process.** PM-14 renames it to `CNC Machining 2nd Side` on edit. Should the misspelt process row be retired once no master uses it?
- **Q4. PM-10 uses `ø` as a diameter sign** (`Ø Turning` ≡ `Dia Turning`). But the PM-16 lookup under `ai_ci` treats `ø` as `o`, so `Førging` is an identity clash with `Forging`. Intended?
- **Q5. Strict key drops non-ASCII characters.** Full-width digits and `²` reduce to an empty key and are rejected as ambiguous; `ß` and accented letters are dropped. Port matches Flask; confirm this is acceptable for names typed on shop-floor devices.
- **Q6. The 25 `NCONS…` item codes in `item_processes` with no `items` row** are unreachable in Flask (`ITEM_NOT_FOUND`). Clean up at source, or expected?

## 6. Files created or changed

| File | Status | Lines | Change |
|---|---|---:|---|
| `apps/nmtg_mes/nmtg_mes/route_rules.py` | changed | 130 (was 49) | appended `RouteError`, `check_master_steps`, `route_position`, `strict_key`, Flask PM-09/PM-10 messages, `validate_route_names` (port of sync `validate`), `prepare_incoming_route` (sync l.173); existing functions untouched |
| `apps/nmtg_mes/nmtg_mes/nmtg_mes/doctype/mes_item_process_route/mes_item_process_route.py` | changed | 107 (was 9) | controller `validate()`, `get_master_steps`; `resolve_item`, `load_master_route`, `load_job_card_master`, `resolve_process` (pinned collation), `resolve_route_processes` |
| `apps/nmtg_mes/nmtg_mes/process_master_compare.py` | created | 562 | comparison harness: Flask `services` package import, `update_master_route` stubbed out, source-line guard for the PM-16/17 reference, SELECT-only MySQL, all Frappe writes rolled back |
| `apps/nmtg_mes/nmtg_mes/migrate_jms.py` | unchanged | 277 | |
| `/tmp/mes_reports/2026-12-16_process_master_rules.md` | rewritten | this file | |
| `/tmp/mes_reports/2026-12-16_process_master_rules_results.json` | rewritten | | full per-rule results (failures lists empty) |

No doctype JSON, schema, Flask file or MySQL object was changed. All MySQL access was SELECT via `frappe_ro`. Nothing has been committed to git.
