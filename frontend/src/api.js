const root = document.getElementById("app");
const csrf = (root && root.dataset && root.dataset.csrfToken) || "";

export async function call(method, params) {
  const url = new URL("/api/method/mes.api." + method, window.location.origin);
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, v);
  });
  const res = await fetch(url.toString(), {
    method: "GET",
    headers: { Accept: "application/json", "X-Frappe-CSRF-Token": csrf },
    credentials: "same-origin",
  });
  if (!res.ok) throw new Error(method + " failed with HTTP " + res.status);
  const data = await res.json();
  return data.message;
}

export const currentUser = (root && root.dataset && root.dataset.fullName) || "";
