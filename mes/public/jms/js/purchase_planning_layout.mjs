export const defaultLayout = () => ({
    widths: {}, heights: {}, rowHeight: null, columns: [], rows: [], hidden: [], frozen: [],
    formats: { table: {}, rows: {}, columns: {}, cells: {} }, rules: []
});

export function clamp(value, min, max) {
    return Math.min(max, Math.max(min, Math.round(value)));
}

function entries(value) {
    return Object.entries(value && typeof value === "object" && !Array.isArray(value) ? value : {});
}

const choices = {
    fontFamily: ["IBM Plex Sans", "Arial", "system-ui"],
    fontWeight: ["400", "600", "700"],
    fontStyle: ["normal", "italic"],
    textDecoration: ["none", "underline"],
    borderStyle: ["none", "solid", "dashed", "dotted"],
    textAlign: ["left", "center", "right"],
    verticalAlign: ["top", "middle", "bottom"],
    whiteSpace: ["normal", "nowrap"]
};
const limits = { fontSize: [10, 32], borderWidth: [0, 6], padding: [0, 24] };
const colorFields = new Set(["color", "backgroundColor", "borderColor"]);
const colorPattern = /^#[0-9a-f]{6}$/i;

export function cleanFormat(format) {
    const output = {};
    for (const [key, raw] of entries(format)) {
        const value = String(raw).trim();
        if (Object.hasOwn(choices, key) && choices[key].includes(value)) {
            output[key] = value;
        } else if (Object.hasOwn(limits, key) && /^\d+$/.test(value)) {
            output[key] = String(clamp(Number(value), ...limits[key]));
        } else if (colorFields.has(key) && colorPattern.test(value)) {
            output[key] = value;
        }
    }
    return output;
}

export const cellKey = (record, field) => JSON.stringify([record, field]);

function tuple(value) {
    if (typeof value !== "string" || value.length > 1400 || !value.startsWith("[")) return null;
    try {
        const list = JSON.parse(value);
        return Array.isArray(list) && list.length === 2 && list.every(item => typeof item === "string") ? list : null;
    } catch {
        return null;
    }
}

export function cleanLayout(raw, fields) {
    const layout = defaultLayout();
    raw = Object.fromEntries(entries(raw));
    const validField = field => typeof field === "string" && fields.includes(field);
    const validRow = row => tuple(row) !== null;
    const validCell = value => {
        const parts = tuple(value);
        return parts && validRow(parts[0]) && validField(parts[1]);
    };
    const sequence = (items, validate) => Array.isArray(items) ? [...new Set(items.filter(validate))] : [];
    for (const key of ["columns", "hidden", "frozen"]) layout[key] = sequence(raw[key], validField);
    layout.rows = sequence(raw.rows, validRow);
    function dimensions(values, validate, min, max) {
        return Object.fromEntries(entries(values).filter(([key, value]) => validate(key) && Number.isFinite(value))
            .map(([key, value]) => [key, clamp(value, min, max)]));
    }
    layout.widths = dimensions(raw.widths, validField, 55, 1600);
    layout.heights = dimensions(raw.heights, validRow, 32, 250);
    if (Number.isFinite(raw.rowHeight)) layout.rowHeight = clamp(raw.rowHeight, 32, 250);
    layout.formats.table = cleanFormat(raw.formats?.table);
    for (const [scope, validate] of [["rows", validRow], ["columns", validField], ["cells", validCell]]) {
        layout.formats[scope] = Object.fromEntries(entries(raw.formats?.[scope])
            .filter(([key]) => validate(key)).map(([key, value]) => [key, cleanFormat(value)]));
    }
    layout.rules = Array.isArray(raw.rules) ? raw.rules.map(rule => cleanRule(rule, fields)).filter(Boolean).slice(0, 100) : [];
    return layout;
}

export function cleanRule(rule, fields) {
    if (!rule || !fields.includes(rule.field) || !["gt", "lt", "blank", "contains"].includes(rule.match) ||
        !colorPattern.test(rule.color)) return null;
    const value = String(rule.value ?? "").trim().slice(0, 120);
    if (rule.match !== "blank" && !value) return null;
    if (["gt", "lt"].includes(rule.match) && !Number.isFinite(Number(value))) return null;
    return { field: rule.field, match: rule.match, value, color: rule.color };
}

export function ruleMatches(rule, raw) {
    const value = raw.trim();
    const blank = !value || /^[-–—]$/.test(value) || value === "Add remark";
    if (rule.match === "blank") return blank;
    if (rule.match === "contains") return !blank && value.toLowerCase().includes(rule.value.toLowerCase());
    const number = Number(value.replaceAll(",", ""));
    if (blank || !Number.isFinite(number)) return false;
    return rule.match === "gt" ? number > Number(rule.value) : number < Number(rule.value);
}

export function orderedKeys(saved, original) {
    const known = new Set(original);
    return [...new Set([...saved.filter(key => known.has(key)), ...original])];
}

