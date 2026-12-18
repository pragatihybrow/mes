# Job card timeline rules: Flask vs Frappe

Date: 2026-12-17 (revision 2: JC-27 PDF timeline added) · Site: `frontend` · App: `nmtg_mes`

Flask source: `/tmp/flaskref/routes/job_cards.py` (7,866 lines). References, both verbatim line-range extracts:
- `/tmp/flaskref/jc_pure.py` (205 lines, made by `extract_jc_pure.py`): the pure helpers and JC-15.
- `/tmp/flaskref/jc_pdf.py` (874 lines, made by `extract_jc_pdf.py`): the JC-27 PDF path.

Full results:
- `/tmp/mes_reports/2026-12-17_job_card_rules_results.json` (helpers, JC-15)
- `/tmp/mes_reports/2026-12-17_job_card_rules_jc27_results.json` (JC-27)

Harnesses:
- `bench --site frontend execute nmtg_mes.job_card_compare.run`
- `bench --site frontend execute nmtg_mes.job_card_pdf_compare.run`

**Summary.** Both ports match Flask exactly.
- **Pure helpers and JC-15:** 348,969 comparisons, 0 differences.
- **JC-27, the PDF upload path:** 157,262 comparisons, 0 differences.
- **Together:** 506,231 comparisons, 0 differences.
- **The harnesses catch mistakes.** Each port was deliberately broken in memory and the harness reported differences:
  - the helpers, twice: 157 and 2,008 differences;
  - JC-27, once (collapsing repeats): 13,504 differences.
- **Nothing was touched:** no MySQL access, no Frappe writes, `route_rules.py` and all doctypes unchanged.

On real data, **JC-27 gives the same timeline as the Process Master execution route (PM-20) for 13,170 of 13,172 routes**, and for all 13,172 when the item is `-C`. **JC-15 disagrees on 6,553** (Q1). The open questions below include JC-27 behaviour that differs from the task description: Quality Check doubling, a junk label turning into a stage, no PM-14 renames, and a second `-C` path.

---

## 1. Rules implemented and where they live

Port: `nmtg_mes/job_card_rules.py`.

| Rule | Flask (`routes/job_cards.py`, lines) | Port (line) | What |
|---|---|---|---|
| constants | 35, 40-42, 43-69 | l.10-20 | `PROCESS_COUNT`, `FIXED_PROCESS_FLOW`, `FINAL_PROCESS_PREFIX/SUFFIX`, `KNOWN_PROCESS_NAMES` |
| JC-? | `normalize_text` 72-83 | l.46 | display text clean-up |
| JC-? | `normalize_key` 86-94 | l.62 | comparison key |
| JC-? | `_is_ignored_raw_value` 106-150 | `is_ignored_raw_value` l.70 | labels, numbers, dates, letterhead |
| JC-? | `_canonical_process_name` 257-269 | `canonical_process_name` l.88 | map to a known name |
| JC-? | `_dedupe_processes` 283-293 | `dedupe_processes` l.104 | first occurrence by key |
| JC-? | `_sequence_process_key` 296-306 | `sequence_process_key` l.117 | key + rm / qc aliases |
| JC-15 | `build_final_process_sequence` 462-487 | l.123 | CSV path: Drawing, Raw Material, Cutting + steps + Quality Check, Store; dedup; cap 25 |
| JC-27 | `PDF_PROCESS_NAME_EXCEPTIONS` 310-321 | l.154 | 10 names always in the PDF vocabulary |
| JC-27 | `_load_pdf_process_reference_names` 324-407, without its database reads | `pdf_reference_names` l.187 | vocabulary for cleaning PDF labels |
| JC-27 | `_canonicalize_pdf_process_candidate` 410-459 | `canonicalize_pdf_process_candidate` l.206 | exact approved name, else longest approved prefix at a word/digit/punctuation boundary |
| JC-27 | `is_bad_stage_name`, nested in `insert_missing_process_day_rows` 895-1242 | `is_bad_stage_name` l.172 | junk stage names (M/c. No, OK Qty, numbers, …) |
| JC-27 | `-C` test inside `insert_missing_process_day_rows` (l.1068-1106) | `is_child_c_item` l.234 | first active item name, uppercased, whitespace removed, ends `-C` |
| **JC-27** | upload block **7113-7145** + `insert_missing_process_day_rows` (`use_as_is=True`, `preserve_occurrences=True`) | **`build_pdf_timeline(pdf_processes, child_c=False, *, reference_names)`** l.240 | stages inserted for a new PDF job card |

What `build_pdf_timeline` returns, step by step as in Flask:
1. Canonicalise each PDF name and drop blanks, then append Quality Check and Store (7113-7135).
2. Normalise; drop junk; map to a known name (exact matches only); keep repeats.
3. Force Drawing and Raw Material to the front, removing any Drawing or Raw Material (or `RM`) the PDF lists.
4. Drop junk again and remove **every** Assembly. For a `-C` item, also remove **every** Store.
5. Skip names whose key is empty. The result is exactly the rows Flask's insert loop writes for a new job card.

Deviations from the task text, all to match the Flask code:
- **Line range:** the cited range was 7113–7146. Line 7146 is the outer `else:` of the CSV path, so the block extracted is **7113–7145**.
- **Signature:** `build_pdf_timeline` also needs `reference_names`. It is a required keyword argument, so a call without it fails loudly instead of quietly producing a different route from production. Build it with `pdf_reference_names(process_master_names, process_names)`.
- **`-C`:** Flask decides `-C` inside the function from the database. The port takes `child_c` as a flag, and `is_child_c_item(first_active_item_name)` computes it.

## 2. Test results per rule

### Pure helpers and JC-15 (revision 1, unchanged)

| Function | Checks | Differ |
|---|---:|---:|
| constants | 5 | 0 |
| `normalize_text`, `normalize_key`, `_sequence_process_key`, `_is_ignored_raw_value` | 50,095 each | 0 |
| `_canonical_process_name` (contains on/off) | 100,190 | 0 |
| `_dedupe_processes` | 24,197 | 0 |
| JC-15 `build_final_process_sequence` | 24,197 | 0 |
| **Subtotal** | **348,969** | **0** |

Inputs: 65 processes, 48,993 route steps, 56 job card stages, 900 name variants, 81 edge values, and 24,197 lists. Example outputs are in revision 1 (`/tmp/mes_reports/…_results.json`).

### JC-27 PDF timeline

How the reference runs: **Flask's real code**, the upload block plus `insert_missing_process_day_rows`, `_load_pdf_process_reference_names` and their helpers, runs against an in-memory **fake cursor**.
- The fake cursor answers only the SQL statements this path uses, and raises on anything else. No database is involved.
- It reports the timeline columns as present, so Flask's `ALTER TABLE` branch never runs. It models a **new job card**: no existing stage rows, empty `process_default_days`.
- The stage names Flask `INSERT`s are compared with `build_pdf_timeline`.
- `_initial_process_can_start_now` imports `routes.quality_check` at run time. That module is stubbed: it only decides whether the first stage's clock starts, never the route.

| Group | Checks | Differ | Inputs |
|---|---:|---:|---|
| Reference names (loader) | 202 | 0 | process_master empty + 65 processes; 3,000 routes as `p1..p25` rows + 65 processes; 200 random |
| `canonicalize_pdf_process_candidate` | 99,170 | 0 | 65 names, 48,993 steps, edge and junk names, 455 suffixed variants (` 2`, `-2`, `:x`, `(3)`, `x`, `/a`, ` - op 10`), × 2 reference sets |
| Six job cards' stage lists | 18 | 0 | each list with the job card's real first item, a plain item and a `-C` item |
| 13,172 routes as PDF lists | 26,344 | 0 | every route × (plain item, `-C` item) |
| Routes with additions | 24,000 | 0 | 2,000 routes × {+Assembly, Cutting first, +Quality Check, Drawing/RM first, Store mid-route, junk mixed in} × (plain, `-C`) |
| Routes with process_master vocabulary | 2,000 | 0 | 2,000 routes with the larger reference set |
| Edge cases | 528 | 0 | 22 lists × 12 item names × 2 reference sets (below) |
| Random | 5,000 | 0 | seeded random PDF lists of 0-30 entries, random items and reference sets |
| **Subtotal** | **157,262** | **0** | |

Edge cases (Flask = Frappe; ordinary item unless marked `-C`):

| Case | PDF list | Stages |
|---|---|---|
| empty | `[]` | Drawing, Raw Material, Quality Check, Store |
| empty, `-C` | `[]` | Drawing, Raw Material, Quality Check |
| Cutting absent | Forging, Slitting | Drawing, Raw Material, Forging, Slitting, Quality Check, Store (**no Cutting added**) |
| Cutting present | Cutting, Forging, Slitting | Drawing, Raw Material, Cutting, Forging, Slitting, Quality Check, Store |
| repeats | Slitting, CNC Machining 1st Side, Slitting, Slitting | all four kept, in order |
| Assembly | Assembly, Forging, Assembly, Slitting | Drawing, Raw Material, Forging, Slitting, Quality Check, Store (**every Assembly removed**) |
| junk | Forging, M/c. No, OK Qty, 12, Remarks, Slitting | Drawing, Raw Material, Forging, Slitting, Quality Check, Store |
| Store mid-route, `-C` | Forging, Store, Slitting | Drawing, Raw Material, Forging, Slitting, Quality Check (**every Store removed**) |
| name suffixes | CNC Machining 1st Side - 2, VMC(3), Drilling: 4 holes, Forging123 | … CNC Machining 1st Side, VMC, Drilling, Forging … |
| `None` instead of a list | `None` | `TypeError` in both |
| `-C` test on item names | `Part A-C`, `PART A - C`, `part a-c`, `Part A-C `, `Nut of N4071 ID 62 x OD 110 - C` | `-C` |
| | `Part A-CC`, `Part A C` | not `-C` |

Job card 0000112534's real first item, `Nut of N4071 ID 62 x OD 110 - C`, is `-C`; its timeline ends at Quality Check.

### Harness checks (deliberate bugs, in memory only)

| Bug introduced in the port | Differences reported |
|---|---:|
| `normalize_key` with `casefold()` | 157 |
| `PROCESS_COUNT = 24` | 2,008 |
| JC-27: collapse repeated processes | 13,504 (15 of 18 job card lists, 588 of 26,344 routes, 9,601 additions, 158 edge, 3,061 random) |

## 3. Counts

| | Count |
|---|---:|
| MES Process names / PDF vocabulary from them (with exceptions) | 65 / 67 |
| Routes / route steps used as input | 13,172 / 48,993 |
| Job cards / stage rows / first-item names used as input | 6 / 56 / 6 |
| Comparisons: helpers + JC-15 / JC-27 / total | 348,969 / 157,262 / **506,231** |
| Differences | **0** |

JC-27 compared with the Process Master execution route (PM-20, `route_rules.build_execution_route`), feeding each route in as a PDF list:

| | Same | Different |
|---|---:|---:|
| ordinary item | 13,170 | 2 (routes that list Store, e.g. NCONS0002141 `[Store]` gives `Drawing, Raw Material, Store, Quality Check, Store`) |
| `-C` item | 13,172 | 0 |

## 4. Not reproducible, and why

1. **The `process_master` vocabulary.** Flask cleans PDF names against the legacy `process_master` table's `p1..p25` columns, plus `processes` and the exception list. `process_master` is not in Frappe and MySQL is off-limits. The comparison runs with (a) `processes` only, which is what Frappe has, and (b) a stand-in built from 3,000 routes. Both match. Before go-live, the `process_master` names must be imported, or Frappe's canonicalisation can differ from Flask's for names only that table knows.
2. **Job cards that already have stage rows.** `insert_missing_process_day_rows` keeps completed history and appends only missing occurrences when rows exist. Only the new-job-card case (the PDF upload) is ported and compared.
3. **Blank PDF lists.** Flask skips the upload row before this code runs (lines 6975-6988, `errors += 1`); that guard is in the caller and is not ported. `build_pdf_timeline([])` returns `Drawing, Raw Material, Quality Check, Store`, as Flask's block would. A future upload endpoint must refuse blank lists itself.
4. **First-stage clock and default days.** The `in_time` start and `process_default_days` lookups are database-dependent and outside the route. They are not ported.

## 5. Open questions for the Flask developer

- **Q1. Which builder for new job cards?** JC-15 (CSV) differs from PM-20 on 6,553 of 13,172 routes: Cutting injected, repeats removed, Assembly kept. JC-27 (PDF) matches PM-20 on all but 2. Is the CSV path still used?
- **Q2. Quality Check and Store can appear twice (JC-27).** The upload appends Quality Check and Store without checking whether the PDF already lists them. Repeats are preserved, so a PDF ending `…, Quality Check` gives `…, Quality Check, Quality Check, Store`, and one ending `Quality Check, Store` gives both twice. 5 of the 6 imported job cards' stage lists contain Quality Check (4 of them followed by Store). Do real PDF process lists ever include Quality Check or Store, or does the PDF parser remove them?
- **Q3. `QC` in a PDF becomes its own stage.** `QC` is not in the PDF vocabulary, so `Forging, QC` gives `… Forging, QC, Quality Check, Store`.
- **Q4. A junk label becomes a real stage.** Canonicalisation runs *before* the junk filter. `Inspection Status` (a column label) is prefix-matched to `Inspection` and becomes an **Inspection stage**. Should junk be removed first?
- **Q5. No PM-14 renames on the PDF path.** `cnc machining` becomes `CNC Machining`, not `Finish Operation`. `CNC Machining 2st Side` stays misspelt, because it is in `PDF_PROCESS_NAME_EXCEPTIONS`. The Process Master renames both (PM-14). Intended?
- **Q6. Two `-C` mechanisms.** The path ported here decides `-C` from the first active item name and removes every Store. A separate PDF path (`pdf_child_c_route`, lines 6971-7027 and 7101-7111) triggers on the parser flag `pdf_item_details_has_child_c`. It **drops Drawing, Raw Material and Cutting** from the PDF and does not add Drawing or Raw Material. Which applies when they disagree? That path is not ported.
- **Q7. `-C` differs from PM-22/23.** JC-27 looks only at the **first** active item. Process Master `child_c_policy` requires all items to agree (`MIXED_CHILD_C_POLICY`). Should mixed items be rejected on the PDF path too?
- **Q8. Prefix matching truncates names.** `Forging123` becomes `Forging`, `Drilling: 4 holes` becomes `Drilling`, `VMC(3)` becomes `VMC`. Intended?
- **Q9. `"r/wqty"` in `BAD_STAGE_KEYS` can never match**, because `normalize_key` strips `/`. Harmless, since `r/w qty` is caught by the fragment list.
- Revision 1 questions still open: `normalize_key` mojibake dead code; contains-matching (`Restore` becomes `Store`); two key functions disagree; accents dropped from keys; JC-15 docstring mentions Assembly; `FIXED_PROCESS_FLOW` unused; JC register numbers for the `JC-?` functions; a string passed instead of a list is iterated by character (also true for JC-27).

## 6. Files created or changed

| File | Status | Lines | Purpose |
|---|---|---:|---|
| `apps/nmtg_mes/nmtg_mes/job_card_rules.py` | changed | 277 (was 145) | + JC-27: `PDF_PROCESS_NAME_EXCEPTIONS`, `BAD_STAGE_KEYS`, `is_bad_stage_name`, `pdf_reference_names`, `canonicalize_pdf_process_candidate`, `is_child_c_item`, `build_pdf_timeline` |
| `apps/nmtg_mes/nmtg_mes/job_card_pdf_compare.py` | created | 266 | JC-27 harness (fake cursor, read-only) |
| `apps/nmtg_mes/nmtg_mes/job_card_compare.py` | unchanged | 173 | helpers / JC-15 harness |
| `/tmp/flaskref/jc_pdf.py` | created | 874 | verbatim JC-27 extract |
| `/tmp/flaskref/extract_jc_pdf.py` | created | 60 | extractor for `jc_pdf.py` |
| `/tmp/flaskref/jc_pure.py`, `extract_jc_pure.py` | unchanged | 205 | revision 1 reference |
| `/tmp/mes_reports/2026-12-17_job_card_rules.md` | rewritten | this file | |
| `/tmp/mes_reports/2026-12-17_job_card_rules_jc27_results.json` | created | | JC-27 results |

`route_rules.py`, all doctypes, the Flask source and MySQL are untouched. No Frappe writes were made. Nothing is committed to git.
