"""Process Master route rules ported from Flask services/process_route_service.py.
Rule numbers refer to the Process Master business rules register."""
import re

ALIASES = {
    "rm": "raw material", "rawmat": "raw material", "rawmaterial": "raw material",
    "qc": "quality check", "qualitycheck": "quality check", "quality": "quality check",
}

INCOMING = {
    "cnc machining": "Finish Operation",
    "finish operation": "Finish Operation",
    "cnc machining 2st side": "CNC Machining 2nd Side",
}

SYSTEM_KEYS = frozenset(("drawing", "raw material", "quality check", "store", "assembly"))


def process_key(value):
    """PM-11, PM-12. Comparison key: collapse whitespace, casefold, apply aliases."""
    name = " ".join(str(value or "").split()).casefold()
    return ALIASES.get(name, name)


def incoming_process_name(value):
    """PM-14. Canonical rename, for incoming routes only. Never for execution history."""
    name = " ".join(str(value or "").split())
    return INCOMING.get(name.casefold(), name)


def manufacturing_steps(step_names):
    """PM-18, PM-19. Steps that are not system stages."""
    return [n for n in step_names if process_key(n) not in SYSTEM_KEYS]


def child_c_policy(item_names):
    """PM-22, PM-23, PM-24. Item names ending in -C after whitespace removal."""
    names = [str(n or "").strip() for n in item_names]
    if not names or any(not n for n in names):
        raise ValueError("ACTIVE_ITEM_NAME_REQUIRED")
    flags = {re.sub(r"\s+", "", n).upper().endswith("-C") for n in names}
    if len(flags) != 1:
        raise ValueError("MIXED_CHILD_C_POLICY")
    return flags.pop()


def build_execution_route(step_names, child_c=False):
    """PM-20, PM-21, PM-25, PM-26, PM-27. No Cutting injection, no truncation, no dedup."""
    return (["Drawing", "Raw Material"] + manufacturing_steps(step_names)
            + ["Quality Check"] + ([] if child_c else ["Store"]))


# ---------------------------------------------------------------------------
# PM-01 .. PM-10, PM-13. Added for the Process Master structure task.
# Error strings are copied from Flask so outputs can be compared verbatim.
# ---------------------------------------------------------------------------

class RouteError(ValueError):
    """Route cannot be safely used for the requested operation (Flask RouteError)."""


def check_master_steps(item_code, steps):
    """PM-02 .. PM-05, PM-06. Port of the step loop in Flask load_master_route.

    item_code: the resolved item code (PM-01 is checked by the caller).
    steps: iterable of (step_no, process_name, row_id). Rows are ordered by
    (step_no, row_id) exactly like Flask's ORDER BY ip.step_no, ip.id.
    Returns a tuple of (step_no, name). Repeats are kept (PM-06).
    """
    out, seen = [], set()
    for step_no, name, _row_id in sorted(steps, key=lambda s: (int(s[0]), s[2] or 0)):
        pos = int(step_no)
        name = str(name or "").strip()
        if pos <= 0 or pos in seen or not name or len(name) > 100:
            raise RouteError("INVALID_MASTER_STEP: %s / %s" % (item_code, pos))
        seen.add(pos)
        out.append((pos, name))
    if not out:
        raise RouteError("PROCESS_ROUTE_NOT_FOUND: " + str(item_code))
    return tuple(out)


def route_position(route, name, occurrence=None):
    """PM-07. One-based position; repeated names require an explicit occurrence."""
    k = process_key(name)
    matches = [i for i, p in enumerate(route, 1) if process_key(p) == k]
    if not matches:
        raise RouteError("PROCESS_NOT_IN_ROUTE: " + str(name))
    if occurrence is None:
        if len(matches) != 1:
            raise RouteError("AMBIGUOUS_PROCESS_OCCURRENCE: " + str(name))
        return matches[0]
    if (not isinstance(occurrence, int) or isinstance(occurrence, bool)
            or not 1 <= occurrence <= len(matches)):
        raise RouteError("INVALID_PROCESS_OCCURRENCE")
    return matches[occurrence - 1]


def strict_key(name):
    """PM-10, PM-13. Strict ledger key, for uniqueness checks only, never for display."""
    return re.sub(r"[^a-z0-9]+", "", process_key(name).replace("ø", "dia"))


# PM-09 / PM-10 messages, copied from Flask services/process_route_sync.py validate().
ROUTE_REQUIRED = "A nonempty Process Master route is required."
INVALID_NAME = "Invalid process name (blank or longer than 100 characters)."
AMBIGUOUS_NAME = "Invalid or ambiguous process name."


def validate_route_names(names):
    """PM-09, PM-10. Port of Flask process_route_sync.validate(); returns stripped names."""
    if not isinstance(names, (tuple, list)) or not names:
        raise RouteError(ROUTE_REQUIRED)
    if any(not isinstance(n, str) or not n.strip() or len(n.strip()) > 100 for n in names):
        raise RouteError(INVALID_NAME)
    names = tuple(n.strip() for n in names)
    identities = {}  # repeated occurrences of the same process are allowed
    for name in names:
        k = strict_key(name)
        identity = process_key(name)
        if not k or (k in identities and identities[k] != identity):
            raise RouteError(AMBIGUOUS_NAME)
        identities[k] = identity
    return names


def prepare_incoming_route(names):
    """PM-09 + PM-14 for an edited/incoming route, as Flask update_master_route line 173:
    validate, apply incoming_process_name, validate again. Not used for execution history (PM-15)."""
    return validate_route_names(tuple(incoming_process_name(n) for n in validate_route_names(names)))
