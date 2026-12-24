// NMTG_STANDARD_TABLE_V1

export const PAGE_SIZES = [25, 50, 100, 250, 500];

export function useNMTGTable() {
    function pageInfo(total, page, pageSize, visibleRows) {
        const count = Math.max(0, Number(total) || 0);
        const size = Math.max(1, Number(pageSize) || 25);
        const current = Math.max(1, Number(page) || 1);
        const offset = (current - 1) * size;

        return {
            first: visibleRows ? offset + 1 : 0,
            last: visibleRows
                ? Math.min(offset + visibleRows, count)
                : 0,
            pages: Math.max(1, Math.ceil(count / size))
        };
    }

    function cellValue(row, column) {
        const value = row[column.key];

        return typeof column.format === "function"
            ? column.format(value, row)
            : (value ?? "");
    }

    function recordKey(row, key) {
        return typeof key === "function"
            ? key(row)
            : row[key];
    }

    function sortIcon(column, sort) {
        if (!sort || sort.key !== column.key)
            return "pi pi-sort-alt";

        return sort.direction === "desc"
            ? "pi pi-sort-amount-down"
            : "pi pi-sort-amount-up-alt";
    }

    return { pageInfo, cellValue, recordKey, sortIcon };
}

// NMTG_TABLE_ENGINE_V1

export function tableValue(row, column) {
    return typeof column.value === "function"
        ? column.value(row)
        : row[column.key];
}

export function filterKey(value, column) {
    return String(
        typeof column.normalizeFilter === "function"
            ? column.normalizeFilter(value)
            : (value ?? "")
    );
}

export function filterRows(
    rows, columns, search = "", filters = {}, skipKey = null
) {
    const q = String(search).trim().toLowerCase();

    return rows.filter(row => {
        if (q && !columns.some(c =>
            c.searchable !== false &&
            String(tableValue(row, c) ?? "")
                .toLowerCase().includes(q)
        )) return false;

        return columns.every(c => {
            if (c.key === skipKey) return true;

            const selected = Object.hasOwn(filters, c.key)
                ? filters[c.key] : null;

            if (!Array.isArray(selected) || !selected.length)
                return true;

            const key = filterKey(tableValue(row, c), c);

            return selected.some(v => filterKey(v, c) === key);
        });
    });
}

export function sortRows(rows, columns, sort) {
    const column = columns.find(c => c.key === sort?.key);

    if (!column) return rows.slice();

    const direction = sort.direction === "desc" ? -1 : 1;

    return rows.slice().sort((a, b) => {
        const x = tableValue(a, column);
        const y = tableValue(b, column);

        if (typeof x === "number" && typeof y === "number")
            return (x - y) * direction;

        return String(x ?? "").localeCompare(
            String(y ?? ""), undefined, { numeric: true }
        ) * direction;
    });
}

export function filterOptions(
    rows, columns, column, search = "", filters = {}
) {
    const values = new Map();

    for (const row of filterRows(
        rows, columns, search, filters, column.key
    )) {
        const value = String(tableValue(row, column) ?? "");
        const key = filterKey(value, column);

        if (!values.has(key)) values.set(key, value);
    }

    return Array.from(values.values()).sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
    );
}

export function paginateRows(rows, page = 1, pageSize = 25) {
    const size = Math.max(1, Math.floor(Number(pageSize) || 25));
    const pages = Math.max(1, Math.ceil(rows.length / size));
    const current = Math.min(
        pages, Math.max(1, Math.floor(Number(page) || 1))
    );
    const offset = (current - 1) * size;

    return {
        rows: rows.slice(offset, offset + size),
        total: rows.length,
        page: current,
        pageSize: size,
        pages
    };
}
