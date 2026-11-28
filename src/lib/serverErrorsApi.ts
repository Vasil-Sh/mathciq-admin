import { api } from "./apiClient";

/** One kind of server error (same source + message without numbers), as kept by the backend. */
export interface ServerError { id: number; source: "api" | "process" | "console" | "client"; message: string; detail: string; path: string; status?: number | null; severity?: "critical" | "warning" | "info"; hint?: string; count: number; firstAt: string; lastAt: string }
export const fetchServerErrors = async () => (await api.get<{ errors: ServerError[] }>("/admin/server-errors?limit=100")).errors || [];
export const resolveServerError = (id: number | "all") => api.delete(`/admin/server-errors/${id}`);

/** A screen that crashed in the browser: sent to the backend so it shows up next to the server errors. Same error — once per page load. */
const sent = new Set<string>();
export const reportClientError = (e: Error, path: string) => {
  const k = `${path}|${e.message}`; if (sent.has(k)) return; sent.add(k);
  api.post("/admin/client-errors", { message: e.message || String(e), stack: e.stack || "", path }).catch(() => {});
};
